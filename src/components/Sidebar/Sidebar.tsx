import React from 'react';
import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import './Sidebar.scss';

interface ChatHistoryItem {
  id: string;
  name: string;
  messages: any[];
  timestamp: number;
}

interface SidebarProps {
  isCollapsed: boolean;
  onToggle: () => void;
  chatHistory: ChatHistoryItem[];
  currentChatId: string;
  onNewChat: () => void;
  onSelectChat: (chatId: string) => void;
  onDeleteChat: (chatId: string) => void;
  onDeleteAll: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isCollapsed,
  onToggle,
  chatHistory,
  currentChatId,
  onNewChat,
  onSelectChat,
  onDeleteChat,
  onDeleteAll
}) => {
  return (
    <aside className={`sidebar ${isCollapsed ? 'collapsed' : ''}`}>
      <div className="sidebar-header">
        <h1 className="app-title" style={{ display: isCollapsed ? 'none' : 'block' }}>
          翻译助手
        </h1>
        <button className="sidebar-toggle-btn" onClick={onToggle} title={isCollapsed ? '展开侧边栏' : '收起侧边栏'}>
          {isCollapsed ? <ChevronRight size={20} /> : <ChevronLeft size={20} />}
        </button>
      </div>
      
      <div className="sidebar-actions">
        <button className="new-chat-btn" onClick={onNewChat}>
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 5v14"/>
            <path d="M5 12h14"/>
          </svg>
          <span style={{ display: isCollapsed ? 'none' : 'inline' }}>New chat</span>
        </button>
        
        <button className="delete-all-btn" onClick={onDeleteAll}>
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="3 6 5 6 21 6"/>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
            <line x1="10" x2="10" y1="11" y2="17"/>
            <line x1="14" x2="14" y1="11" y2="17"/>
          </svg>
          <span style={{ display: isCollapsed ? 'none' : 'inline' }}>Delete all</span>
        </button>
      </div>
      
      <div className="history-section">
        <h2 className="history-title" style={{ display: isCollapsed ? 'none' : 'block' }}>
          HISTORY
        </h2>
        <div className="history-subtitle" style={{ display: isCollapsed ? 'none' : 'block' }}>
          LAST 30 DAYS
        </div>
        
        <div className="history-list">
          {chatHistory.map((chat) => (
            <div 
              key={chat.id} 
              className={`history-item ${chat.id === currentChatId ? 'active' : ''}`}
              style={{ display: isCollapsed ? 'none' : 'flex' }}
            >
              <div 
                className="history-item-content" 
                onClick={() => onSelectChat(chat.id)}
              >
                {chat.name}
              </div>
              <button 
                className="history-item-delete" 
                onClick={() => onDeleteChat(chat.id)}
                title="Delete chat"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          {chatHistory.length === 0 && (
            <div className="empty-history">
              <div className="history-item" style={{ display: isCollapsed ? 'none' : 'block' }}>
                New chat
              </div>
            </div>
          )}
        </div>
      </div>
      
      <div className="sidebar-footer">
        <div className="user-info">
          <div className="user-avatar">G</div>
          <span className="user-name" style={{ display: isCollapsed ? 'none' : 'inline' }}>
            Guest
          </span>
        </div>
      </div>
    </aside>
  );
};
