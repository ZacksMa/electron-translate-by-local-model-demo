import React from 'react';
import { Copy, RotateCcw } from 'lucide-react';
import type { Message, Language } from '../type/translation';
import { LANGUAGES } from '../type/translation';
import './MessageBubble.scss';

const LANGUAGE_NAMES: Record<string, string> = {
  'zh': '中文',
  'en': '英语',
  'ja': '日语',
  'ko': '韩语',
  'fr': '法语',
  'de': '德语',
  'ru': '俄语',
  'es': '西班牙语',
  'it': '意大利语'
};

interface MessageBubbleProps {
  message: Message;
  onRetranslate: (id: string) => void;
  onCopy: (text: string) => void;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({ message, onRetranslate, onCopy }) => {
  const handleCopy = () => {
    onCopy(message.content);
  };

  const handleCopyTranslation = () => {
    if (message.translation) {
      onCopy(message.translation);
    }
  };

  const formatTime = (ts: number) => {
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  };

  return (
    <div className="message-container">
      {/* 用户消息 + 译文 在同一个气泡中 */}
      <div className="message-bubble user">
        <div className="message-header">
          <span className="message-lang">
            {message.detectedLanguage ? LANGUAGE_NAMES[message.detectedLanguage] || message.detectedLanguage : '未知'}
          </span>
          <span>{formatTime(message.timestamp)}</span>
        </div>
        
        <div className="message-content">
          <div className="content-section">
            <div className="section-label">正文</div>
            <p>{message.content}</p>
          </div>
          
          {/* 翻译loading状态 */}
          {message.isLoading && (
            <div className="loading-inline">
              <div className="loading-spinner-small"></div>
              <div className="loading-text">正在翻译中...</div>
            </div>
          )}
          
          {message.translation && !message.isLoading && (
            <>
              <div className="translation-divider"></div>
              <div className="content-section">
                <div className="section-label">译文</div>
                <p>{message.translation}</p>
              </div>
            </>
          )}
        </div>
        
        <div className="message-actions">
          <button className="action-btn" onClick={handleCopy} title="复制原文">
            <Copy size={14} />
          </button>
          {message.translation && !message.isLoading && (
            <button className="action-btn" onClick={() => onRetranslate(message.id)} title="重新翻译">
              <RotateCcw size={14} />
            </button>
          )}
          {message.translation && !message.isLoading && (
            <button className="action-btn" onClick={handleCopyTranslation} title="复制译文">
              <Copy size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface LanguageSelectorProps {
  value: Language;
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
}

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({ value, onChange }) => {
  return (
    <select
      className="language-select"
      value={value}
      onChange={onChange}
    >
      {LANGUAGES.map(lang => (
        <option key={lang.code} value={lang.code}>
          {lang.name}
        </option>
      ))}
    </select>
  );
};

interface VoiceInputButtonProps {
  isListening: boolean;
  onToggle: () => void;
}

export const VoiceInputButton: React.FC<VoiceInputButtonProps> = ({ isListening, onToggle }) => {
  return (
    <button
      className={`voice-btn ${isListening ? 'listening' : ''}`}
      onClick={onToggle}
      title={isListening ? '停止语音输入' : '开始语音输入'}
    >
      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/>
        <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
        <line x1="12" x2="12" y1="19" y2="22"/>
      </svg>
    </button>
  );
};

interface InputAreaProps {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  onSubmit: () => void;
  onTranslate: () => void;
  isTranslating: boolean;
}

export const InputArea: React.FC<InputAreaProps> = ({
  value,
  onChange,
  onSubmit,
  onTranslate,
  isTranslating
}) => {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onTranslate();
    }
  };

  return (
    <div className="text-input-section">
      <div className="text-input-container">
        <textarea
          className="text-input"
          value={value}
          onChange={onChange}
          onKeyDown={handleKeyDown}
          placeholder="输入文字进行翻译... (Enter 翻译)"
          rows={1}
        />
        <button
          className={`send-btn ${isTranslating ? 'disabled' : ''}`}
          onClick={onTranslate}
          disabled={!value.trim() || isTranslating}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m5 12 14-7-7 14v-7H5Z"/>
          </svg>
        </button>
      </div>
    </div>
  );
};
