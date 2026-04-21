import { useState, useCallback, useRef, useEffect } from 'react';
import type { Language } from '../type/translation';
import { TranslationEngine, type StreamCallback } from '../lib/local-inference/engine/TranslationEngine';
import { ModelManager } from '../lib/local-inference/ModelManager';

interface ModelState {
  initialized: boolean;
  loading: boolean;
  error: string | null;
  progress: number;
}

interface UseTranslationReturn {
  translate: (text: string, targetLang: Language, sourceLang?: string) => Promise<string>;
  translateStream: (
    text: string,
    targetLang: Language,
    sourceLang: string,
    onStream: StreamCallback
  ) => Promise<string>;
  translateSegments: (
    text: string,
    targetLang: Language,
    sourceLang: string,
    callbacks: {
      onSegment?: (segment: string, index: number) => void;
      onStream?: StreamCallback;
      onComplete?: (fullText: string) => void;
    }
  ) => Promise<string>;
  translateWithFormat: (
    text: string,
    targetLang: Language,
    sourceLang: string,
    callbacks: {
      onProgress?: (translatedSoFar: string) => void;
      onComplete?: (fullText: string) => void;
    }
  ) => Promise<string>;
  isTranslating: boolean;
  error: string | null;
  availableModels: string[];
  initModel: (sourceLang: string, targetLang: string) => Promise<void>;
  isModelReady: boolean;
  modelState: ModelState;
  disposeModel: () => void;
  checkModelStatus: () => Promise<boolean>;
  stopTranslation: () => void;
}

export function useTranslation(): UseTranslationReturn {
  const [isTranslating, setIsTranslating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [availableModels] = useState<string[]>(['qwen3-0.6b']);
  const [isModelReady, setIsModelReady] = useState(false);
  const [modelState, setModelState] = useState<ModelState>({
    initialized: false,
    loading: false,
    error: null,
    progress: 0
  });
  const translationEngineRef = useRef<TranslationEngine | null>(null);
  const modelManagerRef = useRef<ModelManager | null>(null);
  const initPromiseRef = useRef<Promise<void> | null>(null);
  const statusCheckIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // 初始化引擎和管理器
  useEffect(() => {
    translationEngineRef.current = TranslationEngine.getInstance();
    modelManagerRef.current = ModelManager.getInstance();
    
    // 初始检查模型状态
    checkModelStatus();
    
    // 清理函数 - 只在组件真正卸载时调用，而不是重新渲染时
    return () => {
      if (statusCheckIntervalRef.current) {
        clearInterval(statusCheckIntervalRef.current);
      }
      // 注意：不要在这里 dispose TranslationEngine
      // 因为这会在每次重新渲染时被调用，导致模型被释放
    };
  }, []); 

  // 检查模型状态
  const checkModelStatus = useCallback(async (): Promise<boolean> => {
    if (!modelManagerRef.current) return false;
    
    try {
      const ready = await modelManagerRef.current.isModelReady('qwen3-0.6b');
      setIsModelReady(ready);
      return ready;
    } catch (err) {
      console.error('Failed to check model status:', err);
      return false;
    }
  }, []);

  // 初始化模型
  const initModel = useCallback(async (sourceLang: string, targetLang: string) => {
    // 确保引擎和管理器已初始化
    if (!translationEngineRef.current) {
      translationEngineRef.current = TranslationEngine.getInstance();
    }
    if (!modelManagerRef.current) {
      modelManagerRef.current = ModelManager.getInstance();
    }

    if (initPromiseRef.current) return initPromiseRef.current;

    initPromiseRef.current = (async () => {
      try {
        setModelState(prev => ({ ...prev, loading: true, error: null, progress: 0 }));

        // 检查模型是否已下载，没有则先下载
        const modelReady = await modelManagerRef.current!.isModelReady('qwen3-0.6b');
        if (!modelReady) {
          console.log('[Translation] Model not found, downloading from HuggingFace...');
          setModelState(prev => ({ ...prev, progress: 10 }));
          await modelManagerRef.current!.downloadModel('qwen3-0.6b', (progress) => {
            setModelState(prev => ({ ...prev, progress: 10 + progress.percent * 0.8 }));
          });
          console.log('[Translation] Model downloaded successfully');
        }

        setModelState(prev => ({ ...prev, progress: 90 }));
        console.log('[Translation] Initializing Qwen3-0.6B model...');
        await translationEngineRef.current!.init(sourceLang, targetLang, 'qwen3-0.6b');

        setModelState({
          initialized: true,
          loading: false,
          error: null,
          progress: 100
        });
        setIsModelReady(true);
        console.log('[Translation] Qwen3-0.6B model initialized successfully');
      } catch (err) {
        console.error('Failed to initialize translation model:', err);
        const errorMessage = err instanceof Error ? err.message : 'Failed to initialize model';
        setError(errorMessage);
        setModelState(prev => ({
          ...prev,
          loading: false,
          error: errorMessage
        }));
        initPromiseRef.current = null;
        throw err;
      }
    })();

    return initPromiseRef.current;
  }, []);

  // 翻译
  const translate = useCallback(async (
    text: string,
    targetLang: Language,
    sourceLang: string = 'auto'
  ): Promise<string> => {
    // 确保引擎已初始化
    if (!translationEngineRef.current) {
      translationEngineRef.current = TranslationEngine.getInstance();
    }
    
    setIsTranslating(true);
    setError(null);

    try {
      // 语言检测
      const detectedSourceLang = sourceLang === 'auto' ? detectLanguage(text) : sourceLang;
      
      if (detectedSourceLang === targetLang) {
        setIsTranslating(false);
        return text;
      }
      
      // 确保模型已初始化
      if (!isModelReady) {
        await initModel(detectedSourceLang, targetLang);
      } else {
        // 模型已初始化，只更新语言对
        try {
          await translationEngineRef.current.init(detectedSourceLang, targetLang);
        } catch (err) {
          console.error('Failed to update language pair:', err);
        }
      }
      
      const result = await translationEngineRef.current.translate(text, {
        sourceLanguage: detectedSourceLang,
        targetLanguage: targetLang
      });

      setIsTranslating(false);
      return result.text;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Translation failed';
      setError(errorMessage);
      setIsTranslating(false);
      throw err;
    }
  }, [isModelReady, initModel]);

  // 流式翻译
  const translateStream = useCallback(async (
    text: string,
    targetLang: Language,
    sourceLang: string,
    onStream: StreamCallback
  ): Promise<string> => {
    // 确保引擎已初始化
    if (!translationEngineRef.current) {
      translationEngineRef.current = TranslationEngine.getInstance();
    }

    setIsTranslating(true);
    setError(null);

    try {
      const detectedSourceLang = sourceLang === 'auto' ? detectLanguage(text) : sourceLang;

      if (detectedSourceLang === targetLang) {
        setIsTranslating(false);
        return text;
      }

      // 确保模型已初始化
      if (!isModelReady) {
        await initModel(detectedSourceLang, targetLang);
      } else {
        // 模型已初始化，只更新语言对
        try {
          await translationEngineRef.current.init(detectedSourceLang, targetLang);
        } catch (err) {
          console.error('Failed to update language pair:', err);
        }
      }

      const result = await translationEngineRef.current.translateStream(text, {
        sourceLanguage: detectedSourceLang,
        targetLanguage: targetLang
      }, onStream);

      setIsTranslating(false);
      return result.text;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Translation failed';
      setError(errorMessage);
      setIsTranslating(false);
      throw err;
    }
  }, [isModelReady, initModel]);

  // 分段翻译（按句子分割后逐句翻译）
  const translateSegments = useCallback(async (
    text: string,
    targetLang: Language,
    sourceLang: string,
    callbacks: {
      onSegment?: (segment: string, index: number) => void;
      onStream?: StreamCallback;
      onComplete?: (fullText: string) => void;
    }
  ): Promise<string> => {
    // 确保引擎已初始化
    if (!translationEngineRef.current) {
      translationEngineRef.current = TranslationEngine.getInstance();
    }

    setIsTranslating(true);
    setError(null);

    try {
      const detectedSourceLang = sourceLang === 'auto' ? detectLanguage(text) : sourceLang;

      if (detectedSourceLang === targetLang) {
        setIsTranslating(false);
        return text;
      }

      if (!isModelReady) {
        await initModel(detectedSourceLang, targetLang);
      }

      const result = await translationEngineRef.current.translateSegments(text, {
        sourceLanguage: detectedSourceLang,
        targetLanguage: targetLang
      }, callbacks);

      setIsTranslating(false);
      return result.text;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Translation failed';
      setError(errorMessage);
      setIsTranslating(false);
      throw err;
    }
  }, [isModelReady, initModel]);

  // 带格式保留的翻译（按段落翻译，保留换行和空行）
  const translateWithFormat = useCallback(async (
    text: string,
    targetLang: Language,
    sourceLang: string,
    callbacks: {
      onProgress?: (translatedSoFar: string) => void;
      onComplete?: (fullText: string) => void;
    }
  ): Promise<string> => {
    // 确保引擎已初始化
    if (!translationEngineRef.current) {
      translationEngineRef.current = TranslationEngine.getInstance();
    }

    setIsTranslating(true);
    setError(null);

    try {
      const detectedSourceLang = sourceLang === 'auto' ? detectLanguage(text) : sourceLang;

      if (detectedSourceLang === targetLang) {
        setIsTranslating(false);
        return text;
      }

      if (!isModelReady) {
        await initModel(detectedSourceLang, targetLang);
      }

      const result = await translationEngineRef.current.translateWithFormat(text, {
        sourceLanguage: detectedSourceLang,
        targetLanguage: targetLang
      }, callbacks);

      setIsTranslating(false);
      return result.text;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Translation failed';
      setError(errorMessage);
      setIsTranslating(false);
      throw err;
    }
  }, [isModelReady, initModel]);

  // 清理模型
  const disposeModel = useCallback(() => {
    if (translationEngineRef.current) {
      try {
        translationEngineRef.current.dispose();
        setIsModelReady(false);
        setModelState({
          initialized: false,
          loading: false,
          error: null,
          progress: 0
        });
      } catch (err) {
        console.error('Failed to dispose model:', err);
        throw err;
      }
    }
  }, []);

  // 停止翻译
  const stopTranslation = useCallback(() => {
    console.log('Stopping translation...');
    if (translationEngineRef.current) {
      try {
        translationEngineRef.current.stop();
        setIsTranslating(false);
        setError(null);
      } catch (err) {
        console.error('Failed to stop translation:', err);
      }
    }
  }, []);

  return {
    translate,
    translateStream,
    translateSegments,
    translateWithFormat,
    isTranslating,
    error,
    availableModels,
    initModel,
    isModelReady,
    modelState,
    disposeModel,
    checkModelStatus,
    stopTranslation
  };
}

export function detectLanguage(text: string): string {
  const chineseRegex = /[\u4e00-\u9fff]/;
  const japaneseRegex = /[\u3040-\u309f\u30a0-\u30ff]/;
  const koreanRegex = /[\uac00-\ud7af]/;
  const cyrillicRegex = /[\u0400-\u04ff]/;

  if (chineseRegex.test(text)) return 'zh';
  if (japaneseRegex.test(text)) return 'ja';
  if (koreanRegex.test(text)) return 'ko';
  if (cyrillicRegex.test(text)) return 'ru';
  return 'en';
}
