import type { ModelManifestEntry } from './modelManifest';

// ─── ASR Types ───────────────────────────────────────────────────────────────────

/** VAD (Voice Activity Detection) configuration for ASR. */
export interface VadWebConfig {
  /** VAD threshold (0-1). Lower = more sensitive. */
  threshold?: number;
  /** Minimum speech duration (ms). Shorter segments rejected. */
  minSpeechDurationMs?: number;
  /** Minimum silence duration (ms) to end a speech segment. */
  minSilenceDurationMs?: number;
  /** Maximum segment duration (ms). Longer segments split. */
  maxSpeechDurationMs?: number;
  /** Padding around speech segments (ms). Added to start/end. */
  paddingMs?: number;
  /** Override VAD model path (for custom models). */
  vadModelPath?: string;
  /** Negative threshold for speech detection (silero-vad specific). */
  negativeThreshold?: number;
}

/** Base ASR worker initialization message. */
export interface AsrWorkerInitMessage {
  type: 'init';
  /** Blob URLs for model files. */
  fileUrls: Record<string, string>;
  /** VAD configuration. */
  vadConfig?: VadWebConfig;
}

/** Whisper WebGPU ASR worker initialization message. */
export interface WhisperWebgpuWorkerInitMessage extends AsrWorkerInitMessage {
  /** HuggingFace model ID (e.g. 'Xenova/whisper-tiny.en'). */
  hfModelId: string;
  /** Target language for transcription. */
  language?: string;
  /** Model dtype (e.g. 'q4', 'q4f16'). */
  dtype: string | Record<string, string>;
  /** ONNX Runtime WASM base URL. */
  ortWasmBaseUrl: string;
  /** VAD model URL. */
  vadModelUrl: string;
}

/** Cohere Transcribe WebGPU ASR worker initialization message. */
export interface CohereTranscribeWorkerInitMessage extends AsrWorkerInitMessage {
  /** HuggingFace model ID (e.g. 'onnx-community/cohere-transcribe-03-2026-ONNX'). */
  hfModelId: string;
  /** Source language for transcription. */
  language: string;
  /** Model dtype (e.g. 'q4', 'q4f16'). */
  dtype: string;
  /** ONNX Runtime WASM base URL. */
  ortWasmBaseUrl: string;
  /** VAD model URL. */
  vadModelUrl: string;
}

/** Granite Speech WebGPU ASR worker initialization message. */
export interface GraniteSpeechWorkerInitMessage extends AsrWorkerInitMessage {
  /** HuggingFace model ID. */
  hfModelId: string;
  /** Source language for transcription. */
  language?: string;
  /** Task type ('transcribe' or 'translate'). */
  task: 'transcribe' | 'translate';
  /** Target language for translation. */
  targetLanguage?: string;
  /** Model dtype. */
  dtype: string;
  /** ONNX Runtime WASM base URL. */
  ortWasmBaseUrl: string;
  /** VAD model URL. */
  vadModelUrl: string;
}

/** Sherpa-ONNX ASR worker initialization message. */
export interface SherpaOnnxWorkerInitMessage extends AsrWorkerInitMessage {
  /** ASR engine type (e.g. 'whisper', 'sensevoice'). */
  asrEngine: string;
  /** Base URL for bundled runtime files. */
  runtimeBaseUrl: string;
  /** Data package metadata (from package-metadata.json). */
  dataPackageMetadata: any;
}

/** Audio data message for ASR workers. */
export interface AsrWorkerAudioMessage {
  type: 'audio';
  /** Audio samples as Int16Array. */
  samples: Int16Array;
  /** Sample rate (e.g. 24000). */
  sampleRate: number;
}

/** Flush message for ASR workers (force recognition of current segment). */
export interface AsrWorkerFlushMessage {
  type: 'flush';
}

/** Dispose message for ASR workers. */
export interface AsrWorkerDisposeMessage {
  type: 'dispose';
}

/** ASR worker input message union. */
export type AsrWorkerInMessage =
  | WhisperWebgpuWorkerInitMessage
  | CohereTranscribeWorkerInitMessage
  | GraniteSpeechWorkerInitMessage
  | SherpaOnnxWorkerInitMessage
  | AsrWorkerAudioMessage
  | AsrWorkerFlushMessage
  | AsrWorkerDisposeMessage;

/** ASR worker ready message. */
export interface AsrWorkerReadyMessage {
  type: 'ready';
  /** Model load time in milliseconds. */
  loadTimeMs: number;
  /** Device used (e.g. 'webgpu', 'cpu'). */
  device?: string;
  /** Model ID. */
  modelId?: string;
}

/** ASR worker status message. */
export interface AsrWorkerStatusMessage {
  type: 'status';
  /** Status message. */
  message: string;
  /** Model ID (optional). */
  modelId?: string;
}

/** ASR worker error message. */
export interface AsrWorkerErrorMessage {
  type: 'error';
  /** Error message. */
  error: string;
  /** Request ID (optional). */
  id?: string;
}

/** ASR worker speech start message. */
export interface AsrWorkerSpeechStartMessage {
  type: 'speech_start';
}

/** ASR worker result message. */
export interface AsrWorkerResultMessage {
  type: 'result';
  /** Transcribed text. */
  text: string;
  /** Start sample index (optional). */
  startSample?: number;
  /** Duration in milliseconds. */
  durationMs: number;
  /** Recognition time in milliseconds. */
  recognitionTimeMs: number;
  /** Request ID (optional). */
  id?: string;
}

/** ASR worker disposed message. */
export interface AsrWorkerDisposedMessage {
  type: 'disposed';
}

/** Base ASR worker output message. */
export type AsrWorkerOutMessage =
  | AsrWorkerReadyMessage
  | AsrWorkerStatusMessage
  | AsrWorkerErrorMessage
  | AsrWorkerSpeechStartMessage
  | AsrWorkerResultMessage
  | AsrWorkerDisposedMessage;

/** Streaming ASR worker partial result message. */
export interface StreamingAsrWorkerPartialMessage {
  type: 'partial';
  /** Partial transcribed text. */
  text: string;
  /** Request ID (optional). */
  id?: string;
}

/** Streaming ASR worker output message (includes partial results). */
export type StreamingAsrWorkerOutMessage = AsrWorkerOutMessage | StreamingAsrWorkerPartialMessage;

/** ASR engine interface. */
export interface IAsrEngine {
  /** Initialize the ASR engine. */
  init(modelId: string, vadConfig?: VadWebConfig, language?: string, taskConfig?: { task: 'transcribe' | 'translate'; targetLanguage?: string }): Promise<{ loadTimeMs: number }>;
  /** Feed audio samples to the ASR engine. */
  feedAudio(samples: Int16Array, sampleRate: number): void;
  /** Flush any pending speech segment. */
  flush(): void;
  /** Dispose the ASR engine. */
  dispose(): void;
  /** Check if the ASR engine is ready. */
  get ready(): boolean;
  /** Get the current model. */
  get model(): ModelManifestEntry | null;
  /** Set result callback. */
  onResult: ((result: { text: string; startSample?: number; durationMs: number; recognitionTimeMs: number }) => void) | null;
  /** Set partial result callback. */
  onPartialResult: ((text: string) => void) | null;
  /** Set speech start callback. */
  onSpeechStart: (() => void) | null;
  /** Set status callback. */
  onStatus: ((message: string) => void) | null;
  /** Set error callback. */
  onError: ((error: string) => void) | null;
}

// ─── TTS Types ───────────────────────────────────────────────────────────────────

/** TTS worker initialization message. */
export interface TtsWorkerInitMessage {
  type: 'init';
  /** Blob URLs for model files. */
  fileUrls: Record<string, string>;
  /** TTS engine type. */
  engine: string;
  /** Model configuration. */
  config?: any;
  /** Runtime base URL. */
  runtimeBaseUrl?: string;
}

/** TTS worker synthesis message. */
export interface TtsWorkerSynthesizeMessage {
  type: 'synthesize';
  /** Text to synthesize. */
  text: string;
  /** Speaker ID (optional). */
  speakerId?: number;
  /** Request ID. */
  id: string;
}

/** TTS worker dispose message. */
export interface TtsWorkerDisposeMessage {
  type: 'dispose';
}

/** TTS worker input message union. */
export type TtsWorkerInMessage =
  | TtsWorkerInitMessage
  | TtsWorkerSynthesizeMessage
  | TtsWorkerDisposeMessage;

/** TTS worker ready message. */
export interface TtsWorkerReadyMessage {
  type: 'ready';
  /** Model load time in milliseconds. */
  loadTimeMs: number;
}

/** TTS worker status message. */
export interface TtsWorkerStatusMessage {
  type: 'status';
  /** Status message. */
  message: string;
}

/** TTS worker error message. */
export interface TtsWorkerErrorMessage {
  type: 'error';
  /** Error message. */
  error: string;
  /** Request ID (optional). */
  id?: string;
}

/** TTS worker result message. */
export interface TtsWorkerResultMessage {
  type: 'result';
  /** Synthesized audio as ArrayBuffer. */
  audio: ArrayBuffer;
  /** Sample rate. */
  sampleRate: number;
  /** Request ID. */
  id: string;
  /** Synthesis time in milliseconds. */
  synthesisTimeMs: number;
}

/** TTS worker disposed message. */
export interface TtsWorkerDisposedMessage {
  type: 'disposed';
}

/** TTS worker output message union. */
export type TtsWorkerOutMessage =
  | TtsWorkerReadyMessage
  | TtsWorkerStatusMessage
  | TtsWorkerErrorMessage
  | TtsWorkerResultMessage
  | TtsWorkerDisposedMessage;

// ─── Translation Types ───────────────────────────────────────────────────────────

/** Translation worker initialization message. */
export interface TranslationWorkerInitMessage {
  type: 'init';
  /** Blob URLs for model files. */
  fileUrls: Record<string, string>;
  /** HuggingFace model ID. */
  hfModelId: string;
  /** Source language. */
  sourceLang: string;
  /** Target language. */
  targetLang: string;
  /** Model dtype. */
  dtype?: string;
  /** ONNX Runtime WASM base URL. */
  ortWasmBaseUrl?: string;
}

/** Translation worker translate message. */
export interface TranslationWorkerTranslateMessage {
  type: 'translate';
  /** Text to translate. */
  text: string;
  /** Source language. */
  sourceLang: string;
  /** Target language. */
  targetLang: string;
  /** Request ID. */
  id: string;
}

/** Translation worker streaming translate message. */
export interface TranslationWorkerStreamMessage {
  type: 'translateStream';
  /** Text to translate. */
  text: string;
  /** Source language. */
  sourceLang: string;
  /** Target language. */
  targetLang: string;
  /** Request ID. */
  id: string;
}

/** Translation worker dispose message. */
export interface TranslationWorkerDisposeMessage {
  type: 'dispose';
}

/** Translation worker input message union. */
export type TranslationWorkerInMessage =
  | TranslationWorkerInitMessage
  | TranslationWorkerTranslateMessage
  | TranslationWorkerStreamMessage
  | TranslationWorkerDisposeMessage;

/** Translation worker ready message. */
export interface TranslationWorkerReadyMessage {
  type: 'ready';
  /** Model load time in milliseconds. */
  loadTimeMs: number;
  /** Device used. */
  device: string;
  /** Model ID. */
  modelId: string;
}

/** Translation worker status message. */
export interface TranslationWorkerStatusMessage {
  type: 'status';
  /** Status message. */
  status: string;
  /** Model ID. */
  modelId: string;
  /** Device (optional). */
  device?: string;
}

/** Translation worker error message. */
export interface TranslationWorkerErrorMessage {
  type: 'error';
  /** Error message. */
  error: string;
  /** Request ID (optional). */
  id?: string;
}

/** Translation worker result message. */
export interface TranslationWorkerResultMessage {
  type: 'result';
  /** Source text. */
  sourceText: string;
  /** Translated text. */
  translatedText: string;
  /** Inference time in milliseconds. */
  inferenceTimeMs: number;
  /** Request ID. */
  id: string;
}

/** Translation worker stream message. */
export interface TranslationWorkerStreamResultMessage {
  type: 'stream';
  /** Delta text. */
  delta: string;
  /** Full translated text. */
  fullText: string;
  /** Request ID. */
  id: string;
}

/** Translation worker disposed message. */
export interface TranslationWorkerDisposedMessage {
  type: 'disposed';
}

/** Translation worker output message union. */
export type TranslationWorkerOutMessage =
  | TranslationWorkerReadyMessage
  | TranslationWorkerStatusMessage
  | TranslationWorkerErrorMessage
  | TranslationWorkerResultMessage
  | TranslationWorkerStreamResultMessage
  | TranslationWorkerDisposedMessage;
