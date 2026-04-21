/**
 * Qwen Translation Worker — Qwen2.5-0.5B-Instruct via WebGPU
 *
 * Production worker for multilingual translation using a decoder-only LLM.
 * Model files are pre-downloaded into IndexedDB and served via blob URL cache
 * (same pattern as the Opus-MT translation worker).
 */

import { pipeline, env } from '@huggingface/transformers';

// Disable WASM proxy (we're already in a worker).
// wasmPaths is set in the init handler from the main thread's resolved URL.
if (env.backends?.onnx?.wasm) {
  env.backends.onnx.wasm.proxy = false;
}

// ─── Language name map for prompts ─────────────────────────────────────────

const LANG_NAMES: Record<string, string> = {
  ja: 'Japanese', zh: 'Chinese', en: 'English', ko: 'Korean',
  de: 'German', fr: 'French', es: 'Spanish', ru: 'Russian',
  ar: 'Arabic', pt: 'Portuguese', th: 'Thai', vi: 'Vietnamese',
  id: 'Indonesian', tr: 'Turkish', nl: 'Dutch', pl: 'Polish',
  it: 'Italian', hi: 'Hindi', sv: 'Swedish', da: 'Danish',
  fi: 'Finnish', hu: 'Hungarian', ro: 'Romanian', no: 'Norwegian',
  uk: 'Ukrainian', cs: 'Czech', et: 'Estonian', af: 'Afrikaans',
};

// Native language names to reinforce target language for small models
const NATIVE_NAMES: Record<string, string> = {
  ja: '日本語', zh: '中文', en: 'English', ko: '한국어',
  de: 'Deutsch', fr: 'Français', es: 'Español', ru: 'Русский',
  ar: 'العربية', pt: 'Português', th: 'ไทย', vi: 'Tiếng Việt',
};

// Language-specific filler words (only included when language is source or target
// to avoid confusing small models with unrelated scripts)
const LANG_FILLERS: Record<string, string[]> = {
  en: ['um', 'uh', 'well', 'like'],
  ja: ['えーと', 'あのー', 'まあ'],
  zh: ['那个', '嗯', '就是'],
  ko: ['음', '그', '저기'],
};

// ─── Message types ─────────────────────────────────────────────────────────

interface InitMessage {
  type: 'init';
  hfModelId: string;
  fileUrls: Record<string, string>;
  sourceLang: string;
  targetLang: string;
  dtype?: string;
  ortWasmBaseUrl?: string;
}

interface TranslateMessage {
  type: 'translate';
  id: string;
  text: string;
  sourceLang: string;
  targetLang: string;
}

interface TranslateStreamMessage {
  type: 'translateStream';
  id: string;
  text: string;
  sourceLang: string;
  targetLang: string;
}

interface DisposeMessage {
  type: 'dispose';
}

interface StopMessage {
  type: 'stop';
}

type WorkerMessage = InitMessage | TranslateMessage | TranslateStreamMessage | DisposeMessage | StopMessage;

let generator: any = null;
let currentModelId: string = '';

// ─── Blob URL cache (same pattern as translation.worker.ts) ────────────────

function createBlobUrlCache(fileUrls: Record<string, string>) {
  return {
    async match(request: string | Request | undefined): Promise<Response | undefined> {
      if (!request) return undefined;
      const url = typeof request === 'string' ? request : request.url;

      // Try to match HuggingFace path pattern: /resolve/main/
      const resolveMainMarker = '/resolve/main/';
      let filename: string | undefined;
      let idx = url.indexOf(resolveMainMarker);
      if (idx !== -1) {
        filename = url.slice(idx + resolveMainMarker.length);
      }

      // If no match, try to extract filename from local path pattern
      // e.g., /src/models/qwen3-0.6b/tokenizer.json
      if (!filename) {
        const localPathMatch = url.match(/\/src\/models\/[^/]+\/(.+)$/);
        if (localPathMatch) {
          filename = localPathMatch[1];
        }
      }

      if (!filename) return undefined;

      const blobUrl = fileUrls[filename];
      if (!blobUrl) {
        console.warn(`Blob URL cache miss: ${filename}`);
        return undefined;
      }

      console.log(`Blob URL cache hit: ${filename}`);
      return fetch(blobUrl);
    },
    async put(_request: string | Request, _response: Response): Promise<void> {},
  };
}

// ─── Init handler ──────────────────────────────────────────────────────────

async function handleInit(msg: InitMessage) {
  try {
    const startTime = performance.now();
    self.postMessage({ type: 'status', status: 'loading', modelId: msg.hfModelId });

    // Set ORT WASM paths from main thread's resolved URL
    if (msg.ortWasmBaseUrl && env.backends?.onnx?.wasm) {
      env.backends.onnx.wasm.wasmPaths = msg.ortWasmBaseUrl;
    }

    // WebGPU check
    const gpu = (self as any).navigator?.gpu;
    if (!gpu) {
      self.postMessage({ type: 'error', error: 'WebGPU not available. Qwen translation requires WebGPU.' });
      return;
    }
    const adapter = await gpu.requestAdapter();
    if (!adapter) {
      self.postMessage({ type: 'error', error: 'No WebGPU adapter found. Qwen translation requires WebGPU.' });
      return;
    }

    // Configure Transformers.js to use blob URL cache
    env.allowRemoteModels = false;
    env.allowLocalModels = true;
    env.useBrowserCache = false;
    env.useCustomCache = true;
    env.customCache = createBlobUrlCache(msg.fileUrls);

    self.postMessage({ type: 'status', status: 'loading', modelId: msg.hfModelId, device: 'webgpu' });

    generator = await (pipeline as any)('text-generation', msg.hfModelId, {
      dtype: msg.dtype || 'q4',
      device: 'webgpu',
    });

    const elapsed = Math.round(performance.now() - startTime);
    currentModelId = msg.hfModelId;
    self.postMessage({ type: 'ready', modelId: msg.hfModelId, loadTimeMs: elapsed, device: 'webgpu' });
  } catch (error: any) {
    self.postMessage({ type: 'error', error: error.message || String(error) });
  }
}

// ─── Prompt builder ────────────────────────────────────────────────────────

function buildPrompt(sourceLang: string, targetLang: string, text: string): { systemPrompt: string; userPrompt: string } {
  const srcName = LANG_NAMES[sourceLang] || sourceLang;
  const tgtName = LANG_NAMES[targetLang] || targetLang;

  // /no_think is Qwen3-specific; Qwen2.5 doesn't understand it and it corrupts language instructions
  const isQwen3 = currentModelId.toLowerCase().includes('qwen3');
  const noThink = isQwen3 ? ' /no_think' : '';

  // Build filler list from only source/target languages to avoid confusing small models
  const langs = new Set([sourceLang, targetLang]);
  const fillers = Array.from(langs).flatMap(l => LANG_FILLERS[l] || []);
  if (!fillers.length) fillers.push('um', 'uh');
  const fillerList = fillers.join(', ');

  // Use native name (e.g. "中文 (Chinese)") to reinforce target language
  const nativeTgt = NATIVE_NAMES[targetLang];
  const tgtLabel = nativeTgt ? `${nativeTgt} (${tgtName})` : tgtName;

  const systemPrompt =
    `You are a translator. Translate the speech transcript inside <transcript> tags from ${srcName} to ${tgtLabel}.${noThink}\n` +
    `Drop fillers (${fillerList}). Fix stuttering and repetitions.\n` +
    `Output ONLY the ${tgtLabel} translation. No explanation, no refusal.`;

  const userPrompt = `<transcript>${text}</transcript>`;

  return { systemPrompt, userPrompt };
}

// ─── Translate handler ─────────────────────────────────────────────────────

async function handleTranslate(msg: TranslateMessage) {
  if (!generator) {
    self.postMessage({ type: 'error', id: msg.id, error: 'Qwen model not loaded' });
    return;
  }

  try {
    const startTime = performance.now();
    const { systemPrompt, userPrompt } = buildPrompt(msg.sourceLang, msg.targetLang, msg.text);

    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    const result = await generator(messages, {
      max_new_tokens: 256,
      do_sample: false,
      temperature: 0.0,
      tokenizer_encode_kwargs: { enable_thinking: false },
    });

    const elapsed = Math.round(performance.now() - startTime);

    // Extract generated text from chat output
    let translatedText = '';
    if (Array.isArray(result) && result.length > 0) {
      const output = result[0] as any;
      if (output.generated_text) {
        if (Array.isArray(output.generated_text)) {
          const lastMsg = output.generated_text[output.generated_text.length - 1];
          translatedText = lastMsg?.content || '';
        } else {
          translatedText = output.generated_text;
        }
      }
    }

    // Strip <think> blocks: closed ones, and unclosed trailing ones (hit max_new_tokens)
    translatedText = translatedText.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();

    // Same output format as Opus-MT worker
    self.postMessage({
      type: 'result',
      id: msg.id,
      sourceText: msg.text,
      translatedText,
      inferenceTimeMs: elapsed,
      systemPrompt,
    });
  } catch (error: any) {
    self.postMessage({ type: 'error', id: msg.id, error: error.message || String(error) });
  }
}

// ─── Stream translate handler (for real-time streaming output) ──────────────

async function handleTranslateStream(msg: TranslateStreamMessage) {
  console.log('=== handleTranslateStream called ===');
  console.log('Message:', msg);
  if (!generator) {
    console.error('Generator not loaded');
    self.postMessage({ type: 'error', id: msg.id, error: 'Qwen model not loaded' });
    return;
  }

  try {
    const startTime = performance.now();
    const { systemPrompt, userPrompt } = buildPrompt(msg.sourceLang, msg.targetLang, msg.text);
    console.log('Built prompts:');
    console.log('System prompt:', systemPrompt);
    console.log('User prompt:', userPrompt);

    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    console.log('Starting generator call with messages:', messages);
    const result = await generator(messages, {
      max_new_tokens: 256,
      do_sample: false,
      temperature: 0.0,
      tokenizer_encode_kwargs: { enable_thinking: false },
    });

    console.log('Generator result:', JSON.stringify(result, null, 2));

    const elapsed = Math.round(performance.now() - startTime);

    // Extract generated text from chat output
    let translatedText = '';
    if (Array.isArray(result) && result.length > 0) {
      console.log('Result is array, length:', result.length);
      const output = result[0] as any;
      console.log('First element:', JSON.stringify(output, null, 2));
      if (output.generated_text) {
        console.log('generated_text found:', JSON.stringify(output.generated_text, null, 2));
        if (Array.isArray(output.generated_text)) {
          console.log('generated_text is array, length:', output.generated_text.length);
          const lastMsg = output.generated_text[output.generated_text.length - 1];
          console.log('Last message:', JSON.stringify(lastMsg, null, 2));
          translatedText = lastMsg?.content || '';
        } else {
          translatedText = output.generated_text;
        }
      } else {
        console.log('No generated_text found in output');
      }
    } else {
      console.log('Result is not array or empty:', result);
    }

    console.log('Extracted translatedText:', translatedText);

    // Strip </think> blocks: closed ones, and unclosed trailing ones (hit max_new_tokens)
    translatedText = translatedText.replace(/<\/think>[\s\S]*?(<\/think>|$)/g, '').trim();

    console.log('After stripping think blocks:', translatedText);

    // Send stream messages for frontend streaming display
    // For Chinese, send every character; for English, send every 2 words
    const isChinese = /[\u4e00-\u9fff]/.test(translatedText);
    let currentIndex = 0;
    
    const sendNextPart = () => {
      if (currentIndex >= translatedText.length) {
        // Send final result
        console.log('Sending final result message with translatedText:', translatedText);
        self.postMessage({
          type: 'result',
          id: msg.id,
          sourceText: msg.text,
          translatedText,
          inferenceTimeMs: elapsed,
          systemPrompt,
        });
        return;
      }
      
      let nextIndex = currentIndex + 1;
      
      if (isChinese) {
        // For Chinese, send every character
        nextIndex = currentIndex + 1;
      } else {
        // For English, send every 2 words
        const words = translatedText.split(/\s+/);
        let wordCount = 0;
        let charCount = 0;
        
        for (let i = currentIndex; i < translatedText.length; i++) {
          if (translatedText[i] === ' ') {
            wordCount++;
            if (wordCount >= 2) {
              nextIndex = i + 1;
              break;
            }
          }
          charCount++;
        }
        
        if (wordCount < 2) {
          nextIndex = translatedText.length;
        }
      }
      
      const partialText = translatedText.substring(0, nextIndex);
      console.log('Sending stream message:', partialText);
      self.postMessage({
        type: 'stream',
        id: msg.id,
        delta: partialText.substring(currentIndex),
        fullText: partialText,
      });
      
      currentIndex = nextIndex;
      setTimeout(sendNextPart, 10);
    };
    
    sendNextPart();
  } catch (error: any) {
    console.error('Error in handleTranslateStream:', error);
    self.postMessage({ type: 'error', id: msg.id, error: error.message || String(error) });
  }
}

// ─── Dispose handler ───────────────────────────────────────────────────────

async function handleDispose() {
  if (generator) {
    await generator?.dispose?.();
    generator = null;
  }
  self.postMessage({ type: 'disposed' });
}

// ─── Message router ────────────────────────────────────────────────────────

self.onmessage = async (event: MessageEvent<WorkerMessage>) => {
  try {
    const msg = event.data;
    console.log('Worker received message:', msg);
    switch (msg.type) {
      case 'init':
        await handleInit(msg);
        break;
      case 'translate':
        await handleTranslate(msg);
        break;
      case 'translateStream':
        await handleTranslateStream(msg);
        break;
      case 'dispose':
        await handleDispose();
        break;
      case 'stop':
        // 停止当前翻译请求
        console.log('Received stop message');
        break;
      default:
        console.warn(`Unknown message type: ${(msg as unknown as { type: string }).type}`);
    }
  } catch (error: any) {
    console.error('Error processing message:', error);
    self.postMessage({ type: 'error', error: error.message || String(error) });
  }
};