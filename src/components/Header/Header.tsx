import React from 'react';
import { LanguageSelector } from '../TranslationComponents';
import type { Language } from '../../type/translation';
import './Header.scss';

interface HeaderProps {
  targetLanguage: Language;
  onLanguageChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  autoTranslate: boolean;
  onAutoTranslateChange: (checked: boolean) => void;
}

export const Header: React.FC<HeaderProps> = ({ 
  targetLanguage, 
  onLanguageChange, 
  autoTranslate, 
  onAutoTranslateChange 
}) => {
  return (
    <header className="main-header">
      <div className="header-controls">
        <div className="translate-toggle">
          <input
            type="checkbox"
            id="autoTranslate"
            checked={autoTranslate}
            onChange={(e) => onAutoTranslateChange(e.target.checked)}
          />
          <label htmlFor="autoTranslate" style={{width: '100px'}}>AI 翻译</label>
        </div>
        {
          autoTranslate &&  <LanguageSelector
          value={targetLanguage}
          onChange={onLanguageChange}
        />
        }
       
      </div>
    </header>
  );
};
