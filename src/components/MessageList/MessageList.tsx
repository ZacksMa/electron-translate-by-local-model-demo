import React, { useRef, useEffect, useCallback, useMemo } from 'react';
import { MessageBubble } from '../TranslationComponents';
import type { Message } from '../../type/translation';
import { List as VirtualizedList, AutoSizer, CellMeasurer, CellMeasurerCache } from 'react-virtualized';
import type { ListRowProps } from 'react-virtualized';
import './MessageList.scss';

interface MessageListProps {
  messages: Message[];
  onRetranslate: (messageId: string) => void;
  onCopy: (text: string) => void;
}

export const MessageList: React.FC<MessageListProps> = ({ messages, onRetranslate, onCopy }) => {
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<VirtualizedList>(null);

  const cache = useMemo(() => new CellMeasurerCache({
    fixedWidth: true,
    defaultHeight: 100,
  }), []);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    if (listRef.current && messages.length > 0) {
      listRef.current.scrollToRow(messages.length - 1);
    }
  }, [messages.length]);

  useEffect(() => {
    scrollToBottom();
  }, [scrollToBottom, messages.length]);

  const rowRenderer = useCallback(({ index, key, parent, style }: ListRowProps) => {
    const message = messages[index];
    return (
      <CellMeasurer
        cache={cache}
        columnIndex={0}
        key={key}
        parent={parent}
        rowIndex={index}
      >
        <div style={style}>
          <MessageBubble
            message={message}
            onRetranslate={onRetranslate}
            onCopy={onCopy}
          />
        </div>
      </CellMeasurer>
    );
  }, [messages, cache, onRetranslate, onCopy]);

  if (messages.length === 0) {
    return (
      <div className="messages-container">
        <div className="empty-state">
          <div className="empty-state-content">
            <h3>开始你的翻译之旅</h3>
            <p>输入文字并按 Enter 键进行翻译</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="messages-container">
      <div className="conversation-list" style={{ height: '100%' }}>
        <AutoSizer>
          {({ height, width }: { height: number; width: number }) => (
            <VirtualizedList
              ref={listRef}
              width={width}
              height={height}
              rowCount={messages.length}
              rowHeight={cache.rowHeight}
              rowRenderer={rowRenderer}
              deferredMeasurementCache={cache}
            />
          )}
        </AutoSizer>
      </div>
      <div ref={messagesEndRef} />
    </div>
  );
};
