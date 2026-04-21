export interface Message {
  id: string;
  content: string;
  timestamp: number;
  detectedLanguage?: string;
  translation?: string;
  targetLanguage?: string;
  isLoading?: boolean;
}

export interface TranslationState {
  isTranslating: boolean;
  isListening: boolean;
  targetLanguage: Language;
  sourceLanguage: string;
}

export type Language = 'zh' | 'en' | 'ja' | 'ko' | 'fr' | 'de' | 'ru' | 'es' | 'it';

export interface LanguageOption {
  code: Language;
  name: string;
  nativeName: string;
}

export const LANGUAGES: LanguageOption[] = [
  { code: 'zh', name: 'Chinese', nativeName: '中文' },
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語' },
  { code: 'ko', name: 'Korean', nativeName: '한국어' },
  { code: 'fr', name: 'French', nativeName: 'Français' },
  { code: 'de', name: 'German', nativeName: 'Deutsch' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский' },
  { code: 'es', name: 'Spanish', nativeName: 'Español' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano' },
];

export interface ModelStatus {
  whisperLoaded: boolean;
  translatorLoaded: boolean;
  currentTranslatorModel?: string;
}

declare global {
  interface Window {
    electronAPI: {
      onToggleVoiceInput: (callback: () => void) => () => void;
      onToggleTranslation: (callback: () => void) => () => void;
      onNewChat: (callback: () => void) => () => void;
      onShowAbout: (callback: () => void) => () => void;
      onMainProcessMessage: (callback: (message: string) => void) => () => void;
      getAppPath: () => Promise<string>;
      getPlatform: () => Promise<string>;
      translate: (text: string, targetLang: string, sourceLang?: string) => Promise<string>;
      initTranslationModel: () => Promise<void>;
      isTranslationModelReady: () => Promise<boolean>;
      getTranslationModelState: () => Promise<{
        initialized: boolean;
        loading: boolean;
        error: string | null;
        progress: number;
      }>;
      disposeTranslationModel: () => Promise<void>;
      // Speech service methods
      initSpeechModel: () => Promise<void>;
      isSpeechModelReady: () => Promise<boolean>;
      getSpeechModelState: () => Promise<{
        initialized: boolean;
        loading: boolean;
        error: string | null;
        progress: number;
      }>;
      recognizeSpeech: (audioData: ArrayBuffer) => Promise<string>;
      synthesizeSpeech: (text: string, language: string) => Promise<string>;
      disposeSpeechModel: () => Promise<void>;
    };
  }
}