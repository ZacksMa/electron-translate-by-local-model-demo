/**
 * Model manifest — Central registry of supported local models.
 *
 * Defines available models, their variants, and download paths.
 * Used by ModelManager for downloads and by engines for initialization.
 */

// ─── Types ───────────────────────────────────────────────────────────────────

export interface ModelFileEntry {
  filename: string;
  sizeBytes: number;
}

export interface ModelVariant {
  key: string;
  files: ModelFileEntry[];
  dtype: string | Record<string, string>;
  requiredFeatures?: string[];
  isDefault?: boolean;
}

export interface ModelManifestEntry {
  modelId: string;
  name: string;
  type: 'asr' | 'asr-stream' | 'tts' | 'translation';
  variants: Record<string, ModelVariant>;
  cdnPath?: string;
  hfModelId?: string;
  description?: string;
  languages?: string[];
  maxInputTokens?: number;
  defaultLanguage?: string;
  asrWorkerType?: string;
  asrEngine?: string;
  multilingual?: boolean;
}

// ─── Download URL Configuration ─────────────────────────────────────────────

const SELF_HOSTED_ASR_BASE = 'https://huggingface.co/datasets/jiangzhuo9357/sherpa-onnx-asr-models/tree/main';
const SELF_HOSTED_TTS_BASE = 'https://huggingface.co/datasets/jiangzhuo9357/sherpa-onnx-tts-models/tree/main';
const HF_HUB_BASE = 'https://huggingface.co';

/**
 * CDN base URLs. Override defaults with env vars for self-hosted CDN mirrors.
 */
function getSelfHostedAsrBase(): string {
  return (import.meta as any).env?.VITE_ASR_CDN_BASE || SELF_HOSTED_ASR_BASE;
}

function getSelfHostedTtsBase(): string {
  return (import.meta as any).env?.VITE_TTS_CDN_BASE || SELF_HOSTED_TTS_BASE;
}

function getHfHubBase(): string {
  return (import.meta as any).env?.VITE_HF_HUB_BASE
    || (import.meta as any).env?.VITE_TRANSLATION_CDN_BASE
    || HF_HUB_BASE;
}

// ─── Manifest ───────────────────────────────────────────────────────────────

const manifest: ModelManifestEntry[] = [
  // Translation models
  {
    modelId: 'qwen3-0.6b',
    name: 'Qwen3 0.6B',
    type: 'translation',
    description: 'Small, fast translation model with good quality',
    languages: ['en', 'zh', 'ja', 'ko', 'fr', 'de', 'ru', 'es', 'it'],
    defaultLanguage: 'en',
    variants: {
      'q4': {
        key: 'q4',
        isDefault: true,
        files: [
          { filename: 'config.json', sizeBytes: 10240 },
          { filename: 'generation_config.json', sizeBytes: 1024 },
          { filename: 'tokenizer.json', sizeBytes: 10000000 },
          { filename: 'tokenizer_config.json', sizeBytes: 10240 },
          { filename: 'onnx/model_q4.onnx', sizeBytes: 919096585 },
        ],
        dtype: 'q4',
      },
    },
    hfModelId: 'onnx-community/Qwen3-0.6B-ONNX',
  },
  
  // ASR models
  {
    modelId: 'whisper-tiny',
    name: 'Whisper Tiny (99+ languages)',
    type: 'asr',
    description: 'Small, fast speech recognition model',
    languages: ['multilingual'],
    multilingual: true,
    defaultLanguage: 'en',
    cdnPath: 'wasm-whisper-tiny',
    variants: {
      'default': {
        key: 'default',
        isDefault: true,
        files: [
          { filename: 'sherpa-onnx-wasm-main-vad-asr.data', sizeBytes: 153613465 },
          { filename: 'package-metadata.json', sizeBytes: 304 },
        ],
        dtype: 'default',
      },
    },
    asrEngine: 'whisper',
  },
  {
    modelId: 'whisper-tiny-webgpu',
    type: 'asr',
    name: 'Whisper Tiny (WebGPU, 99+ languages)',
    languages: ['multilingual'],
    multilingual: true,
    defaultLanguage: 'en',
    hfModelId: 'Xenova/whisper-tiny',
    asrWorkerType: 'whisper-webgpu',
    variants: {
      'q4': {
        key: 'q4',
        dtype: { encoder_model: 'q4', decoder_model_merged: 'q4' },
        files: [
          { filename: 'config.json', sizeBytes: 2248 },
          { filename: 'generation_config.json', sizeBytes: 3716 },
          { filename: 'preprocessor_config.json', sizeBytes: 339 },
          { filename: 'tokenizer.json', sizeBytes: 2480466 },
          { filename: 'tokenizer_config.json', sizeBytes: 282683 },
          { filename: 'onnx/encoder_model_q4.onnx', sizeBytes: 9006044 },
          { filename: 'onnx/decoder_model_merged_q4.onnx', sizeBytes: 86739474 },
          { filename: 'normalizer.json', sizeBytes: 52666 },
          { filename: 'added_tokens.json', sizeBytes: 2082 },
          { filename: 'special_tokens_map.json', sizeBytes: 2194 },
          { filename: 'vocab.json', sizeBytes: 1036584 },
          { filename: 'merges.txt', sizeBytes: 493869 },
        ],
      },
    },
  },
];

// ─── Constants ──────────────────────────────────────────────────────────────

export const ASR_BUNDLED_RUNTIME_PATH = './wasm/sherpa-onnx/';
export const ASR_STREAM_BUNDLED_RUNTIME_PATH = './wasm/sherpa-onnx-streaming/';

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Get a manifest entry by model ID */
export function getManifestEntry(modelId: string): ModelManifestEntry | undefined {
  return manifest.find(m => m.modelId === modelId);
}

/** Get models by type */
export function getManifestByType(type: 'asr' | 'asr-stream' | 'tts' | 'translation'): ModelManifestEntry[] {
  return manifest.filter(m => m.type === type);
}

/** Get download URL for a model file */
export function getModelDownloadUrl(entry: ModelManifestEntry, filename: string): string {
  // Third-party HF Hub models (Whisper WebGPU, Opus-MT, Qwen)
  if (entry.hfModelId) {
    return `${getHfHubBase()}/${entry.hfModelId}/resolve/main/${filename}`;
  }

  // Self-hosted HF dataset models (sherpa-onnx ASR, streaming ASR, TTS)
  if (entry.cdnPath) {
    return entry.type === 'tts'
      ? `${getSelfHostedTtsBase()}/${entry.cdnPath}/${filename}`
      : `${getSelfHostedAsrBase()}/${entry.cdnPath}/${filename}`;
  }

  throw new Error(`No download path for model ${entry.modelId}`);
}

/** Select the best variant for the current device */
export function selectVariant(
  entry: ModelManifestEntry,
  deviceFeatures: string[]
): string {
  // Filter variants compatible with this device
  const compatibleVariants = Object.entries(entry.variants)
    .filter(([_, variant]) => {
      if (!variant.requiredFeatures) return true;
      return variant.requiredFeatures.every(f => deviceFeatures.includes(f));
    })
    .map(([key]) => key);

  // Pick default if available and compatible
  const defaultVariant = Object.entries(entry.variants)
    .find(([_, variant]) => variant.isDefault);
  if (defaultVariant && compatibleVariants.includes(defaultVariant[0])) {
    return defaultVariant[0];
  }

  // Fallback to first compatible variant
  return compatibleVariants[0] || Object.keys(entry.variants)[0];
}

/** Get the baseline variant (for fallback) */
export function getBaselineVariant(entry: ModelManifestEntry): string {
  const defaultVariant = Object.entries(entry.variants)
    .find(([_, variant]) => variant.isDefault);
  return defaultVariant?.[0] || Object.keys(entry.variants)[0];
}

/** List all models */
export function listModels(): ModelManifestEntry[] {
  return manifest;
}

/** List models by type */
export function listModelsByType(type: 'asr' | 'tts' | 'translation'): ModelManifestEntry[] {
  return manifest.filter(m => m.type === type);
}
