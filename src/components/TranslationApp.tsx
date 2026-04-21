import React, { useState, useEffect } from 'react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { MessageList } from './MessageList';
import { InputArea } from './InputArea';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { useTranslation, detectLanguage } from '../hooks/useTranslation';
import { Loader } from './Loader';
import type { Message, Language } from '../type/translation';
import { LANGUAGES } from '../type/translation';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from './ui/dialog';
import './TranslationApp.scss';

interface ChatHistoryItem {
  id: string;
  name: string;
  messages: Message[];
  timestamp: number;
}

export const TranslationApp: React.FC = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [targetLanguage, setTargetLanguage] = useState<Language>('en');
  const [chatHistory, setChatHistory] = useState<ChatHistoryItem[]>([]);
  const [currentChatId, setCurrentChatId] = useState<string>('');
  const [isModelLoading, setIsModelLoading] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [autoTranslate, setAutoTranslate] = useState(false);
  const [showRetranslateDialog, setShowRetranslateDialog] = useState(false);
  const [retranslateMessageId, setRetranslateMessageId] = useState<string | null>(null);
  const [retranslateTargetLanguage, setRetranslateTargetLanguage] = useState<Language>('en');

  const { translateWithFormat, isTranslating, initModel, isModelReady, modelState, stopTranslation } = useTranslation();
  const { transcript, isListening, startListening, stopListening, error: speechError } = useSpeechRecognition();

  // 从localStorage加载历史记录
  useEffect(() => {
    const loadChatHistory = () => {
      try {
        const savedHistory = localStorage.getItem('chatHistory');
        if (savedHistory) {
          const parsedHistory = JSON.parse(savedHistory) as ChatHistoryItem[];
          setChatHistory(parsedHistory);
          
          // 如果有历史记录，加载最新的对话
          if (parsedHistory.length > 0) {
            const latestChat = parsedHistory[0];
            setCurrentChatId(latestChat.id);
            setMessages(latestChat.messages);
          } else {
            // 创建新对话
            handleNewChat();
          }
        } else {
          // 没有历史记录，创建新对话
          handleNewChat();
        }
      } catch (error) {
        console.error('Failed to load chat history:', error);
        // 创建新对话
        handleNewChat();
      }
    };

    loadChatHistory();
  }, []);

  // 保存历史记录到localStorage
  useEffect(() => {
    if (currentChatId) {
      try {
        setChatHistory(prevHistory => {
          const updatedHistory = prevHistory.map(chat =>
            chat.id === currentChatId
              ? { ...chat, messages, timestamp: Date.now() }
              : chat
          );
          localStorage.setItem('chatHistory', JSON.stringify(updatedHistory));
          return updatedHistory;
        });
      } catch (error) {
        console.error('Failed to save chat history:', error);
      }
    }
  }, [messages, currentChatId]);

  // 应用启动时立即预加载模型
  useEffect(() => {
    let mounted = true;
    
    const preloadModel = async () => {
      // 只有在模型还未准备好且不在加载中时才加载
      if (!isModelReady && !isModelLoading && !modelState.loading) {
        setIsModelLoading(true);
        console.log('[TranslationApp] System starting, preloading model...');
        
        try {
          // 使用Promise确保只加载一次
          await initModel('zh', 'en');
          
          if (mounted) {
            console.log('[TranslationApp] Model preloaded successfully, ready to translate');
          }
        } catch (err) {
          if (mounted) {
            console.error('[TranslationApp] Failed to preload model:', err);
          }
        } finally {
          if (mounted) {
            setIsModelLoading(false);
          }
        }
      }
    };

    // 组件挂载后立即开始加载模型（不延迟）
    preloadModel();

    return () => {
      mounted = false;
    };
  }, []); // 监听语音识别结果
  useEffect(() => {
    if (transcript && isListening) {
      // 语音识别进行时，更新输入框
      setInputText(transcript);
    }
  }, [transcript, isListening]);

  const handleTranslate = async (messageId: string, text: string, sourceLang?: string, translateTargetLanguage?: Language) => {
    try {
      console.log('Starting translation for:', text);
      setMessages(prev => prev.map(msg =>
        msg.id === messageId
          ? { ...msg, isLoading: true }
          : msg
      ));
      
      const langToUse = translateTargetLanguage || targetLanguage;
      
      const translation = await translateWithFormat(
        text,
        langToUse,
        sourceLang || 'auto',
        {
          onProgress: (translatedSoFar: string) => {
            console.log('Progress update:', translatedSoFar);
            setMessages(prev => prev.map(msg =>
              msg.id === messageId
                ? { ...msg, translation: translatedSoFar, targetLanguage: langToUse, isLoading: false }
                : msg
            ));
          },
          onComplete: (fullText: string) => {
            console.log('Translation complete:', fullText);
            setMessages(prev => prev.map(msg =>
              msg.id === messageId
                ? { ...msg, translation: fullText, targetLanguage: langToUse, isLoading: false }
                : msg
            ));
          }
        }
      );
      console.log('Translation returned:', translation);
    } catch (error) {
      console.error('Translation error:', error);
      setMessages(prev => prev.map(msg =>
        msg.id === messageId
          ? { ...msg, isLoading: false }
          : msg
      ));
    }
  };

  const handleTranslateCurrent = async () => {
    if (!inputText.trim()) return;

    const detectedLang = detectLanguage(inputText);
    const newMessage: Message = {
      id: Date.now().toString(),
      content: inputText,
      timestamp: Date.now(),
      detectedLanguage: detectedLang
    };

    setMessages(prev => [...prev, newMessage]);
    setInputText('');

    // 只有在autoTranslate启用时才触发翻译
    if (autoTranslate) {
      await handleTranslate(newMessage.id, inputText, detectedLang);
    }
  };

  const handleRetranslate = (messageId: string) => {
    // 打开重新翻译dialog
    setRetranslateMessageId(messageId);
    setRetranslateTargetLanguage(targetLanguage); // 默认使用当前目标语言
    setShowRetranslateDialog(true);
  };

  const handleRetranslateConfirm = async () => {
    if (retranslateMessageId) {
      const message = messages.find(msg => msg.id === retranslateMessageId);
      if (message) {
        // 执行翻译，直接使用选择的目标语言
        await handleTranslate(retranslateMessageId, message.content, message.detectedLanguage, retranslateTargetLanguage);
      }
      // 关闭dialog
      setShowRetranslateDialog(false);
      setRetranslateMessageId(null);
    }
  };

  const handleStopTranslation = () => {
    console.log('Stopping translation...');
    // 调用 useTranslation 钩子返回的 stopTranslation 函数
    stopTranslation();
  };

  const handleSpeechStop = () => {
    // 语音停止时，如果启用了自动翻译且输入框有内容，触发翻译
    if (autoTranslate && inputText.trim()) {
      const detectedLang = detectLanguage(inputText);
      const newMessage: Message = {
        id: Date.now().toString(),
        content: inputText,
        timestamp: Date.now(),
        detectedLanguage: detectedLang
      };
      setMessages(prev => [...prev, newMessage]);
      setInputText('');
      handleTranslate(newMessage.id, inputText, detectedLang);
    }
  };

  const handleNewChat = () => {
    const newChatId = Date.now().toString();
    const now = new Date();
    const timeString = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    const newChat: ChatHistoryItem = {
      id: newChatId,
      name: `新对话 ${timeString}`,
      messages: [],
      timestamp: Date.now()
    };

    setCurrentChatId(newChatId);
    setMessages([]);
    setChatHistory(prev => [newChat, ...prev]);
    localStorage.setItem('chatHistory', JSON.stringify([newChat, ...chatHistory]));
  };

  const handleSelectChat = (chatId: string) => {
    const selectedChat = chatHistory.find(chat => chat.id === chatId);
    if (selectedChat) {
      setCurrentChatId(chatId);
      setMessages(selectedChat.messages);
    }
  };

  const handleDeleteChat = (chatId: string) => {
    const updatedHistory = chatHistory.filter(chat => chat.id !== chatId);
    setChatHistory(updatedHistory);
    localStorage.setItem('chatHistory', JSON.stringify(updatedHistory));

    // 如果删除的是当前对话，加载最新的对话或创建新对话
    if (chatId === currentChatId) {
      if (updatedHistory.length > 0) {
        const latestChat = updatedHistory[0];
        setCurrentChatId(latestChat.id);
        setMessages(latestChat.messages);
      } else {
        handleNewChat();
      }
    }
  };

  const handleDeleteAll = () => {
    setChatHistory([]);
    localStorage.removeItem('chatHistory');
    handleNewChat();
  };

  const handleToggleSidebar = () => {
    setIsSidebarCollapsed(prev => !prev);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text).catch(err => {
      console.error('Failed to copy text:', err);
    });
  };

  return (
    <div className="translation-app">
      {(isModelLoading || modelState.loading) && (
        <Loader 
          message="正在加载翻译模型..." 
          progress={modelState.progress || undefined}
        />
      )}

      <Sidebar
        isCollapsed={isSidebarCollapsed}
        onToggle={handleToggleSidebar}
        chatHistory={chatHistory}
        currentChatId={currentChatId}
        onNewChat={handleNewChat}
        onSelectChat={handleSelectChat}
        onDeleteChat={handleDeleteChat}
        onDeleteAll={handleDeleteAll}
      />

      <main className="main-content">
        <Header
          targetLanguage={targetLanguage}
          onLanguageChange={(e) => setTargetLanguage(e.target.value as Language)}
          autoTranslate={autoTranslate}
          onAutoTranslateChange={setAutoTranslate}
        />

        <MessageList
          messages={messages}
          onRetranslate={handleRetranslate}
          onCopy={copyToClipboard}
        />

        <InputArea
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onSubmit={handleTranslateCurrent}
          isTranslating={isTranslating}
          onStopTranslation={handleStopTranslation}
          onSpeechStop={handleSpeechStop}
        />
      </main>

      {speechError && (
        <div className="error-toast">
          语音识别错误: {speechError}
        </div>
      )}

      {/* 重新翻译Dialog */}
      <Dialog open={showRetranslateDialog} onClose={() => setShowRetranslateDialog(false)}>
        <DialogContent className="bg-gray-900 border-gray-800">
          <DialogHeader>
            <DialogTitle>重新翻译</DialogTitle>
            <DialogDescription>
              选择目标语言进行重新翻译
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4">
            <select
              className="language-select"
              value={retranslateTargetLanguage}
              onChange={(e) => setRetranslateTargetLanguage(e.target.value as Language)}
            >
              {LANGUAGES.map(lang => (
                <option key={lang.code} value={lang.code}>
                  {lang.name}
                </option>
              ))}
            </select>
          </div>
          <DialogFooter>
            <button
              className="action-btn secondary"
              onClick={() => setShowRetranslateDialog(false)}
            >
              取消
            </button>
            <button
              className="action-btn primary white-bg"
              onClick={handleRetranslateConfirm}
            >
              确定
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
