import React, { useState, useEffect } from 'react';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';
import { Send, Mic, MicOff, Pause, Download } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '../ui/dialog';
import { Button } from '../ui/button';
import { ModelManager } from '../../lib/local-inference/ModelManager';
import './InputArea.scss';

interface InputAreaProps {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  onSubmit: () => void;
  isTranslating: boolean;
  onStopTranslation?: () => void;
  onSpeechStop?: () => void;
}

export const InputArea: React.FC<InputAreaProps> = ({ value, onChange, onSubmit, isTranslating, onStopTranslation, onSpeechStop }) => {
  const [isListening, setIsListening] = useState(false);
  const [showModelDownloadPrompt, setShowModelDownloadPrompt] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const { 
    transcript, 
    startListening, 
    stopListening, 
    error: speechError
  } = useSpeechRecognition();

  // Handle model download completion
  useEffect(() => {
    if (!isDownloading && downloadProgress === 100) {
      // Start listening after model is downloaded
      startListening();
    }
  }, [isDownloading, downloadProgress, startListening]);

  const handleModelDownload = async () => {
    try {
      setIsDownloading(true);
      setDownloadProgress(0);
      setShowModelDownloadPrompt(false);

      // Get model manager instance
      const modelManager = ModelManager.getInstance();

      // Download model if not ready
      if (!await modelManager.isModelReady('whisper-tiny-webgpu')) {
        console.log('[Speech] Downloading Whisper Tiny model...');
        await modelManager.downloadModel('whisper-tiny-webgpu', (progress) => {
          setDownloadProgress(progress.percent);
        });
      }

      setIsDownloading(false);
      setDownloadProgress(100);
      console.log('[Speech] ASR model downloaded successfully');
    } catch (err) {
      console.error('Error downloading model:', err);
      setIsDownloading(false);
    }
  };

  // Update input value when transcript changes
  useEffect(() => {
    // 只有在语音识别正在进行时才更新输入框
    // 这样用户可以在语音停止后编辑输入框
    if (transcript && isListening) {
      const event = {
        target: {
          value: transcript
        }
      } as React.ChangeEvent<HTMLTextAreaElement>;
      onChange(event);
    }
  }, [transcript, onChange, isListening]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSubmit();
    }
  };

  const handleSpeechStart = async () => {
    try {
      // Check if model is ready
      const modelManager = ModelManager.getInstance();
      const isModelReady = await modelManager.isModelReady('whisper-tiny-webgpu');
      
      if (!isModelReady) {
        // Show model download prompt
        setShowModelDownloadPrompt(true);
      } else {
        // Start listening directly
        setIsListening(true);
        startListening();
      }
    } catch (err) {
      console.error('Error checking model status:', err);
      setIsListening(true);
      startListening();
    }
  };

  const handleSpeechStop = () => {
    setIsListening(false);
    stopListening();
    // 调用父组件传递的onSpeechStop函数
    if (onSpeechStop) {
      onSpeechStop();
    }
  };

  const handleStopTranslation = () => {
    if (onStopTranslation) {
      onStopTranslation();
    }
  };

  // Handle Electron global shortcut events
  useEffect(() => {
    const handleToggleVoiceInput = () => {
      if (isListening) {
        handleSpeechStop();
      } else if (!isTranslating) {
        handleSpeechStart();
      }
    };

    // Add event listener for Electron IPC events via electronAPI
    if (window.electronAPI?.onToggleVoiceInput) {
      const unsubscribe = window.electronAPI.onToggleVoiceInput(handleToggleVoiceInput);
      return unsubscribe;
    }
  }, [isListening, isTranslating, handleSpeechStart, handleSpeechStop]);

  console.log(showModelDownloadPrompt,'showModelDownloadPrompt');
  return (
    <div className="text-input-section">
      <div className="text-input-container">
        <textarea
          className="text-input"
          value={value}
          onChange={onChange}
          onKeyDown={handleKeyDown}
          placeholder="Ask anything..."
          rows={1}
        />
        <div className="input-actions">
          <div className="model-info">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
              <polyline points="3.27 6.96 12 12.01 20.73 6.96"/>
              <line x1="12" x2="12" y1="22.08" y2="12"/>
            </svg>
            <span>Qwen3 0.6B</span>
          </div>
          <div className="action-buttons">
            <button
              className={`voice-btn ${isListening ? 'active' : ''}`}
              onClick={isListening ? handleSpeechStop : handleSpeechStart}
              disabled={isTranslating}
              title={isListening ? "停止语音录入" : "开始语音录入"}
            >
              {isListening ? <MicOff size={24} color="#ffffff"/> : <Mic size={24} color="#ffffff"/>}
            </button>
            {isTranslating ? (
              <button
                className="stop-btn"
                onClick={handleStopTranslation}
                title="停止翻译"
              >
                <Pause size={24} color="#ffffff"/>
              </button>
            ) : (
              <button
                className={`send-btn ${isTranslating ? 'disabled' : ''}`}
                onClick={onSubmit}
                disabled={!value.trim() || isTranslating}
                title="发送"
              >
                <Send size={24} color="#ffffff"/>
              </button>
            )}
          </div>
        </div>
      </div>
      {speechError && (
        <div className="speech-error">
          语音识别错误: {speechError}
        </div>
      )}

      {/* Model Download Dialog */}
      <Dialog open={showModelDownloadPrompt} onClose={() => setShowModelDownloadPrompt(false)}>
        <DialogContent className="bg-gray-900 border-gray-800">
          <DialogHeader>
            <DialogTitle>需要下载语音识别模型</DialogTitle>
            <DialogDescription>
              首次使用语音识别功能需要下载 Whisper Tiny 模型，大小约 150MB。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button 
              variant="secondary" 
              onClick={() => setShowModelDownloadPrompt(false)}
            >
              取消
            </Button>
            <Button 
              onClick={handleModelDownload}
            >
              <Download size={16} className="mr-2" />
              下载模型
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Model Download Loading Dialog */}
      <Dialog open={isDownloading}>
        <DialogContent className="bg-gray-900 border-gray-800">
          <DialogHeader>
            <DialogTitle>正在下载语音识别模型</DialogTitle>
            <DialogDescription>
              请稍候，模型正在下载中...
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4">
            <div className="w-full bg-gray-800 rounded-full h-2.5">
              <div 
                className="bg-green-600 h-2.5 rounded-full transition-all duration-300" 
                style={{ width: `${downloadProgress}%` }}
              ></div>
            </div>
            <div className="mt-2 text-center text-sm text-gray-400">
              {Math.round(downloadProgress)}%
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
