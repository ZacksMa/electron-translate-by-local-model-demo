/**
 * TranslationEngine — Main thread wrapper for the translation Web Worker.
 * Provides a simple async API for translating text via Opus-MT.
 *
 * Model files are loaded from IndexedDB as blob URLs (same pattern as ASR/TTS).
 */

import { ModelManager } from '../ModelManager';
import { splitSentences, splitParagraphs, reconstructText, detectLocale } from '../../../utils/splitSentences';

export interface TranslationResult {
  text: string;
  sourceLanguage: string;
  targetLanguage: string;
  durationMs: number;
}

export type StreamCallback = (partialText: string) => void;

type ErrorCallback = (error: string) => void;

// Singleton instance
let instance: TranslationEngine | null = null;

export class TranslationEngine {
  private worker: Worker | null = null;
  private isReady = false;
  private currentModelId: string | null = null;
  private sourceLang = '';
  private targetLang = '';
  private pendingRequests = new Map<string, {
    resolve: (result: TranslationResult) => void;
    reject: (error: Error) => void;
    onStream?: StreamCallback;
  }>();
  private requestCounter = 0;
  private isProcessing = false;
  private taskQueue: Array<() => Promise<void>> = [];

  // Singleton pattern
  static getInstance(): TranslationEngine {
    if (!instance) {
      instance = new TranslationEngine();
    }
    return instance;
  }

  private constructor() {
    // Private constructor to enforce singleton pattern
  }

  onError: ErrorCallback | null = null;

  /**
   * Initialize with a language pair (e.g. 'ja', 'en').
   * Loads model files from IndexedDB and passes blob URLs to the worker.
   * Selects Opus-MT worker (pair-specific WASM) or Qwen worker (multilingual WebGPU)
   * based on the matched manifest entry.
   *
   * @param sourceLang - Source language code
   * @param targetLang - Target language code
   * @param modelId - Optional specific model ID to use (from user selection).
   */
  async init(sourceLang: string, targetLang: string, modelId: string = 'qwen3-0.6b'): Promise<{ loadTimeMs: number; device: string }> {
    // If already loaded with same model, skip (Qwen is multilingual)
    if (this.isReady && this.currentModelId === modelId) {
      // Update language pair but don't reinitialize
      this.sourceLang = sourceLang;
      this.targetLang = targetLang;
      return { loadTimeMs: 0, device: 'webgpu' };
    }

    // Dispose previous worker if switching models
    if (this.worker) {
      this.dispose();
    }

    this.sourceLang = sourceLang;
    this.targetLang = targetLang;

    // Load model file blob URLs from local filesystem
    const manager = ModelManager.getInstance();
    const { dtype } = await manager.getModelVariantInfo(modelId);
    const fileUrls = await manager.getModelBlobUrls(modelId);
    
    // Check if we have any files loaded
    if (Object.keys(fileUrls).length === 0) {
      throw new Error(`Translation model "${modelId}" is not found. Please ensure all model files are included in the project.`);
    }

    return new Promise((resolve, reject) => {
      // Create the Web Worker
      this.worker = new Worker(
        new URL('../workers/qwen-translation.worker.ts', import.meta.url),
        { type: 'module' }
      );

      this.worker.onmessage = (event) => {
        const msg = event.data;
        console.log('TranslationEngine received worker message:', msg);
        switch (msg.type) {
          case 'ready':
            this.isReady = true;
            this.currentModelId = modelId;
            // Revoke blob URLs after worker has loaded (frees memory)
            manager.revokeBlobUrls(fileUrls);
            resolve({ loadTimeMs: msg.loadTimeMs, device: msg.device || 'webgpu' });
            break;

          case 'result': {
            const pending = this.pendingRequests.get(msg.id);
            console.log('Processing result message, pending:', pending);
            if (pending) {
              this.pendingRequests.delete(msg.id);
              pending.resolve({
                text: msg.translatedText,
                sourceLanguage: sourceLang,
                targetLanguage: targetLang,
                durationMs: msg.inferenceTimeMs,
              });
            }
            break;
          }

          case 'stream': {
            const pending = this.pendingRequests.get(msg.id);
            console.log('Processing stream message, pending:', pending, 'fullText:', msg.fullText);
            if (pending?.onStream) {
              pending.onStream(msg.fullText);
            }
            break;
          }

          case 'error': {
            if (msg.id) {
              const pending = this.pendingRequests.get(msg.id);
              if (pending) {
                this.pendingRequests.delete(msg.id);
                pending.reject(new Error(msg.error));
              }
            } else {
              this.onError?.(msg.error);
              if (!this.isReady) {
                manager.revokeBlobUrls(fileUrls);
                reject(new Error(msg.error));
              }
            }
            break;
          }

          case 'disposed':
            break;
        }
      };

      this.worker.onerror = (error) => {
        const message = error.message || 'Worker error';
        this.onError?.(message);
        if (!this.isReady) {
          manager.revokeBlobUrls(fileUrls);
          reject(new Error(message));
        }
      };

      // Send init message with blob URLs + language info + dtype from variant
      this.worker.postMessage({ 
        type: 'init', 
        hfModelId: modelId, 
        fileUrls, 
        sourceLang, 
        targetLang, 
        dtype, 
        ortWasmBaseUrl: new URL('./wasm/ort/', window.location.href).href 
      });
    });
  }

  /**
   * Translate text. Returns a Promise with the result.
   */
  async translate(
    text: string,
    options: { sourceLanguage: string; targetLanguage: string }
  ): Promise<TranslationResult> {
    if (!this.worker || !this.isReady) {
      await this.init(options.sourceLanguage, options.targetLanguage, this.currentModelId || 'qwen3-0.6b');
    }

    return new Promise((resolve, reject) => {
      this.addTask(async () => {
        const id = `tr_${++this.requestCounter}`;

        return new Promise((innerResolve, innerReject) => {
          this.pendingRequests.set(id, { 
            resolve: (result) => {
              innerResolve(undefined);
              resolve(result);
            }, 
            reject: (error) => {
              innerReject(error);
              reject(error);
            } 
          });
          this.worker!.postMessage({
            type: 'translate',
            id,
            text,
            sourceLang: options.sourceLanguage,
            targetLang: options.targetLanguage,
          });
        });
      });
    });
  }

  /**
   * Translate text with streaming callback for real-time partial results.
   */
  async translateStream(
    text: string,
    options: { sourceLanguage: string; targetLanguage: string },
    onStream: StreamCallback
  ): Promise<TranslationResult> {
    console.log('translateStream called with:', { text, options });
    if (!this.worker || !this.isReady) {
      await this.init(options.sourceLanguage, options.targetLanguage, this.currentModelId || 'qwen3-0.6b');
    }

    return new Promise((resolve, reject) => {
      this.addTask(async () => {
        const id = `tr_${++this.requestCounter}`;

        return new Promise((innerResolve, innerReject) => {
          console.log('Sending translateStream message to worker, id:', id);
          this.pendingRequests.set(id, { 
            resolve: (result) => {
              innerResolve(undefined);
              resolve(result);
            }, 
            reject: (error) => {
              innerReject(error);
              reject(error);
            },
            onStream
          });
          this.worker!.postMessage({
            type: 'translateStream',
            id,
            text,
            sourceLang: options.sourceLanguage,
            targetLang: options.targetLanguage,
          });
        });
      });
    });
  }

  /**
   * Translate text in segments (sentences) with streaming.
   * Splits text by sentence boundaries and translates each segment sequentially,
   * calling onSegment for each completed segment and onStream for streaming tokens.
   */
  async translateSegments(
    text: string,
    options: { sourceLanguage: string; targetLanguage: string },
    callbacks: {
      onSegment?: (segment: string, index: number) => void;
      onStream?: (partialText: string) => void;
      onComplete?: (fullText: string) => void;
    }
  ): Promise<TranslationResult> {
    console.log('translateSegments called with:', { text, options });
    const locale = detectLocale(options.sourceLanguage);
    const segments = splitSentences(text, locale);
    console.log('Split into segments:', segments);

    if (segments.length === 0) {
      console.log('No segments, returning empty result');
      return { text: '', sourceLanguage: options.sourceLanguage, targetLanguage: options.targetLanguage, durationMs: 0 };
    }

    if (segments.length === 1) {
      console.log('Single segment, using translateStream (streaming)');
      const result = await this.translateStream(text, options, (partialText) => {
        if (callbacks.onStream) {
          callbacks.onStream(partialText);
        }
      });
      console.log('Single segment result:', result);
      if (callbacks.onComplete) {
        callbacks.onComplete(result.text);
      }
      return result;
    }

    let fullTranslation = '';
    let totalDurationMs = 0;
    const startTime = performance.now();

    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i].trim();
      if (!segment) continue;

      console.log(`Translating segment ${i + 1}/${segments.length}:`, segment);
      
      // Create a wrapper callback that accumulates the full translation
      const wrappedOnStream = (segmentText: string) => {
        // Call the original onStream with the accumulated text
        if (callbacks.onStream) {
          // Ensure we're only updating with the current segment's text
          // to avoid race conditions
          const currentFullTranslation = fullTranslation + segmentText;
          callbacks.onStream(currentFullTranslation);
        }
      };
      
      // Use translateStream for streaming effect
      const result = await this.translateStream(segment, options, wrappedOnStream);
      fullTranslation += result.text;
      totalDurationMs += result.durationMs;

      if (callbacks.onSegment) {
        callbacks.onSegment(result.text, i);
      }
    }

    totalDurationMs = Math.round(performance.now() - startTime);

    if (callbacks.onComplete) {
      console.log('Calling onComplete with:', fullTranslation);
      callbacks.onComplete(fullTranslation);
    }

    console.log('translateSegments returning:', fullTranslation);
    return {
      text: fullTranslation,
      sourceLanguage: options.sourceLanguage,
      targetLanguage: options.targetLanguage,
      durationMs: totalDurationMs,
    };
  }

  /**
   * Translate text by paragraphs while preserving formatting (empty lines, line breaks).
   * Each paragraph is translated independently, then reconstructed with original formatting.
   */
  async translateWithFormat(
    text: string,
    options: { sourceLanguage: string; targetLanguage: string },
    callbacks: {
      onProgress?: (translatedSoFar: string) => void;
      onComplete?: (fullText: string) => void;
    }
  ): Promise<TranslationResult> {
    console.log('translateWithFormat called with:', { textLength: text.length, options });

    // Split into paragraphs while preserving structure
    const paragraphs = splitParagraphs(text);
    console.log('Split into paragraphs:', paragraphs);

    // Filter only text paragraphs for translation
    const textParagraphs = paragraphs.filter(p => p.type === 'text');

    if (textParagraphs.length === 0) {
      return { text, sourceLanguage: options.sourceLanguage, targetLanguage: options.targetLanguage, durationMs: 0 };
    }

    const translatedParagraphs: string[] = [];
    let totalDurationMs = 0;
    const startTime = performance.now();

    for (let i = 0; i < textParagraphs.length; i++) {
      const paragraph = textParagraphs[i];
      console.log(`Translating paragraph ${i + 1}/${textParagraphs.length}:`, paragraph.content.substring(0, 50) + '...');

      // Translate each paragraph using sentence-based translation
      const result = await this.translateSegments(
        paragraph.content,
        options,
        {
          onSegment: (segmentText: string, segmentIndex: number) => {
            // Update the current paragraph with the new segment
            if (!translatedParagraphs[i]) {
              translatedParagraphs[i] = '';
            }
            translatedParagraphs[i] += segmentText;

            // Reconstruct with formatting
            const reconstructed = reconstructText(paragraphs, translatedParagraphs);

            if (callbacks.onProgress) {
              callbacks.onProgress(reconstructed);
            }
          },
          onStream: (partialText: string) => {
            // Update the current paragraph with the partial text
            if (!translatedParagraphs[i]) {
              translatedParagraphs[i] = '';
            }
            // For streaming, we need to update the current paragraph with the partial text
            // This will show the streaming effect as words are being generated
            const currentParagraph = translatedParagraphs[i];
            const segmentCount = currentParagraph.split('. ').length - 1;
            const segments = partialText.split('. ');
            if (segments.length > segmentCount) {
              translatedParagraphs[i] = segments.slice(0, segmentCount + 1).join('. ');
            } else {
              translatedParagraphs[i] = partialText;
            }

            // Reconstruct with formatting
            const reconstructed = reconstructText(paragraphs, translatedParagraphs);

            if (callbacks.onProgress) {
              callbacks.onProgress(reconstructed);
            }
          },
          onComplete: (fullText: string) => {
            translatedParagraphs[i] = fullText;

            // Reconstruct with formatting for final update of this paragraph
            const reconstructed = reconstructText(paragraphs, translatedParagraphs);

            if (callbacks.onProgress) {
              callbacks.onProgress(reconstructed);
            }
          }
        }
      );

      totalDurationMs += result.durationMs;
    }

    // Final reconstruction
    const finalText = reconstructText(paragraphs, translatedParagraphs);
    totalDurationMs = Math.round(performance.now() - startTime);

    if (callbacks.onComplete) {
      callbacks.onComplete(finalText);
    }

    console.log('translateWithFormat returning:', finalText.substring(0, 100) + '...');
    return {
      text: finalText,
      sourceLanguage: options.sourceLanguage,
      targetLanguage: options.targetLanguage,
      durationMs: totalDurationMs,
    };
  }

  get ready(): boolean {
    return this.isReady;
  }

  get modelId(): string | null {
    return this.currentModelId;
  }

  /**
   * Process the next task in the queue
   */
  private async processQueue(): Promise<void> {
    if (this.isProcessing || this.taskQueue.length === 0) {
      return;
    }

    this.isProcessing = true;
    const task = this.taskQueue.shift();

    try {
      if (task) {
        await task();
      }
    } catch (error) {
      console.error('Error processing task:', error);
    } finally {
      this.isProcessing = false;
      // Process next task in queue
      this.processQueue();
    }
  }

  /**
   * Add a task to the queue
   */
  private addTask(task: () => Promise<void>): void {
    this.taskQueue.push(task);
    this.processQueue();
  }

  /**
   * Stop all ongoing translation requests
   */
  stop(): void {
    console.log('Stopping translation engine...');
    // Reject all pending requests
    this.pendingRequests.forEach((pending) => {
      pending.reject(new Error('Translation stopped by user'));
    });
    this.pendingRequests.clear();
    
    // Clear task queue
    this.taskQueue = [];
    
    // Reset processing flag
    this.isProcessing = false;
    
    // Don't dispose the worker, just stop current requests
    // This allows the model to remain loaded for subsequent translations
    if (this.worker) {
      this.worker.postMessage({ type: 'stop' });
    }
  }

  dispose(): void {
    if (this.worker) {
      this.worker.postMessage({ type: 'dispose' });
      this.worker.terminate();
      this.worker = null;
    }
    this.isReady = false;
    this.currentModelId = null;
    this.sourceLang = '';
    this.targetLang = '';
    this.isProcessing = false;
    this.taskQueue = [];

    // Reject all pending requests
    for (const [, pending] of this.pendingRequests) {
      pending.reject(new Error('TranslationEngine disposed'));
    }
    this.pendingRequests.clear();
  }
}
