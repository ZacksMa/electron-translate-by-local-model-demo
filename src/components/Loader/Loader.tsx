import React from 'react';
import './Loader.scss';

interface LoaderProps {
  message?: string;
  progress?: number;
}

export const Loader: React.FC<LoaderProps> = ({
  message = '正在加载 AI 模型...',
  progress
}) => {
  return (
    <div className="loader-overlay">
      <div className="loader-container">
        <div className="loader-animation">
          <div className="loader-ring">
            <div className="loader-ring-inner"></div>
          </div>
          <div className="loader-dots">
            <span className="dot"></span>
            <span className="dot"></span>
            <span className="dot"></span>
          </div>
        </div>
        
        <div className="loader-brand">
          <div className="loader-logo">
            <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M12 2L2 7L12 12L22 7L12 2Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M2 17L12 22L22 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M2 12L12 17L22 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
          <h1 className="loader-title">翻译助手</h1>
        </div>
        
        <p className="loader-message">{message}</p>
        
        {progress !== undefined && (
          <div className="loader-progress">
            <div className="loader-progress-bar">
              <div 
                className="loader-progress-fill" 
                style={{ width: `${progress}%` }}
              ></div>
            </div>
            <span className="loader-progress-text">{progress}%</span>
          </div>
        )}
        
        <div className="loader-hint">
          首次加载可能需要几分钟，请耐心等待
        </div>
      </div>
    </div>
  );
};