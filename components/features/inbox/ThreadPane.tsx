'use client';

import React, { useRef, useEffect, useState } from 'react';
import { Conversation, DraftImage, FailedImage } from '@/lib/types/inbox';
import type { StaffLabelAction } from '@/lib/services/contextTagRules';
import type { ContextTagRule } from '@/lib/types/contextTags';
import { CustomerAvatar } from './CustomerAvatar';
import { LabelBar } from './LabelBar';
import { PhotoTray } from './PhotoTray';
import { MessageImage } from './MessageImage';
import { inlineImageUrl } from '@/lib/services/inboxAi';
import { IconChevrons } from '@/components/ui/Icons';
import Link from 'next/link';
import { Switch } from '@/components/ui/Switch';
import { ConversationSources } from './ConversationSources';

interface ThreadPaneProps {
  conversation: Conversation;
  onBack?: () => void;
  onSendMessage: (text: string) => Promise<boolean> | void;
  onUseAiSuggestion: (text: string) => Promise<boolean> | void;
  isSending?: boolean;
  onLoadOlder?: () => Promise<void>;
  aiEnabled?: boolean;
  savingAi?: boolean;
  onToggleAutoReply?: (enabled: boolean) => Promise<void>;
  draftText: string;
  onDraftChange: (text: string) => void;
  onToast: (msg: string) => void;
  onCustomerSendMessage?: (text: string) => Promise<void> | void;
  onGenerateAiSuggestion: () => Promise<void>;
  labelRules?: ContextTagRule[];
  onSaveStaffLabels?: (action: StaffLabelAction) => Promise<void>;
  /** Ảnh sẽ gửi kèm (AI gợi ý + chọn từ máy) và các thao tác trên khay. */
  images?: DraftImage[];
  onAddFiles?: (files: File[]) => void;
  onRemoveImage?: (key: string) => void;
  failedImages?: FailedImage[];
  onResendImage?: (imageId: string) => Promise<void> | void;
}

const CUSTOMER_PROMPT_CHIPS = [
  { icon: '😠', text: 'Shop giao sai màu lần thứ hai rồi, em rất bực! Em muốn gặp nhân viên.', desc: 'Khiếu nại cần xử lý' },
  { icon: '😟', text: 'Em hơi lo không biết đơn của em có kịp đến trước thứ sáu không?', desc: 'Lo lắng' },
  { icon: '😊', text: 'Cảm ơn shop nha, em đã hiểu rồi!', desc: 'Tích cực' },
  { icon: '👕', text: 'Áo AT-01 giá bao nhiêu?', desc: 'Tư vấn bình thường' },
  { icon: '🔄', text: 'Shop có chính sách đổi size như thế nào?', desc: 'Hỏi chính sách, không phải khiếu nại' },
  { icon: '👋', text: 'Chào shop, có ai ở đây không?', desc: 'Xã giao' },
];

export function ThreadPane({
  conversation,
  onBack,
  onSendMessage,
  onUseAiSuggestion,
  draftText,
  onDraftChange,
  onToast,
  onCustomerSendMessage,
  onGenerateAiSuggestion,
  isSending = false,
  onLoadOlder,
  aiEnabled = false,
  savingAi = false,
  onToggleAutoReply,
  labelRules,
  onSaveStaffLabels,
  images = [],
  onAddFiles,
  onRemoveImage,
  failedImages = [],
  onResendImage,
}: ThreadPaneProps) {
  const messagesRef = useRef<HTMLDivElement>(null);
  const previousConversationRef = useRef<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Mặc định cho phép người dùng đóng vai khách hàng hỏi ngay
  const [demoRole, setRole] = useState<'customer' | 'shop'>('customer');
  const role = conversation.messenger ? 'shop' : demoRole;
  const currentConversationRef = useRef(conversation.id);
  const mountedRef = useRef(false);
  const previousFirstMessageRef = useRef<string | undefined>(undefined);
  const previousHeightRef = useRef(0);
  const isThinkingAi = conversation.aiStatus === 'analyzing';
  const firstMessageId = conversation.messages[0]?.id;

  useEffect(() => {
    mountedRef.current = true;
    currentConversationRef.current = conversation.id;
    return () => { mountedRef.current = false; };
  }, [conversation.id]);

  useEffect(() => {
    const messages = messagesRef.current;
    if (!messages) return;
    const switchedConversation = previousConversationRef.current !== conversation.id;
    previousConversationRef.current = conversation.id;
    const firstId = firstMessageId;
    const prepended = !switchedConversation && previousFirstMessageRef.current !== firstId;
    const nearBottom = previousHeightRef.current - messages.scrollTop - messages.clientHeight < 100;
    if (prepended) messages.scrollTop += messages.scrollHeight - previousHeightRef.current;
    else if (switchedConversation || nearBottom) messages.scrollTo({
      top: messages.scrollHeight, behavior: switchedConversation ? 'instant' : 'smooth',
    });
    previousFirstMessageRef.current = firstId;
    previousHeightRef.current = messages.scrollHeight;
  }, [conversation.id, conversation.messages.length, firstMessageId, conversation.aiSuggestion, isThinkingAi, role]);

  const handleAskGemini = async () => {
    if (!isThinkingAi) await onGenerateAiSuggestion();
  };

  const handleSend = async () => {
    if ((!draftText.trim() && !(images.length && role !== 'customer')) || isThinkingAi || isSending) return;
    const text = draftText.trim();
    const conversationId = conversation.id;

    if (role === 'customer') {
      if (onCustomerSendMessage) {
        onDraftChange('');
        await onCustomerSendMessage(text);
      } else {
        onToast('Tính năng gửi tin nhắn khách hàng chưa sẵn sàng.');
      }
    } else {
      const sent = await onSendMessage(text);
      if (sent !== false && mountedRef.current && currentConversationRef.current === conversationId) onDraftChange('');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleQuickChipClick = async (chipText: string) => {
    if (isThinkingAi) return;
    setRole('customer');
    if (onCustomerSendMessage) {
      await onCustomerSendMessage(chipText);
    }
  };

  const handleEditSuggestion = (text: string) => {
    onDraftChange(text);
    setRole('shop'); // chuyển sang vai Shop để chỉnh sửa và gửi
    if (inputRef.current) {
      inputRef.current.focus();
    }
    onToast('Đã chèn nội dung AI vào khung soạn thảo và chuyển sang chế độ Shop');
  };

  const isFb = conversation.channel === 'facebook';
  // Zalo cá nhân (worker zca-js): nhận và gửi tin chữ; ảnh, nhãn, AI tự trả lời và phân tích AI chưa làm.
  const isZalo = !isFb && !!conversation.messenger;

  return (
    <div className="thread-pane">
      {/* Header */}
      <div className="thread-header">
        {onBack && <button type="button" className="thread-back" aria-label="Quay lại danh sách hội thoại" onClick={onBack}><IconChevrons aria-hidden="true" width="20" height="20" style={{ transform: 'rotate(180deg)' }} /></button>}
        <div className="thread-who">
          <div className="conv-avatar-wrap">
            <CustomerAvatar className="conv-avatar" name={conversation.name} initials={conversation.avatar} url={conversation.avatarUrl} />
            <div className={`channel-dot ${isFb ? 'cd-fb' : 'cd-zalo'}`}>
              {isFb ? 'f' : 'Z'}
            </div>
          </div>
          <div>
            <div className="name" title={conversation.threadWho.name}>{conversation.threadWho.name}</div>
            <div className="sub"><span className="thread-context">{conversation.threadWho.sub}</span><span className="thread-platform">{isFb ? 'Messenger' : isZalo ? 'Zalo' : 'Zalo OA'}</span></div>
          </div>
        </div>

        <div className="thread-header-actions">
        {conversation.threadWho.badgeTag && (
          <span className={`tag tag-${conversation.threadWho.badgeTag.type}`}>
            {conversation.threadWho.badgeTag.label}
          </span>
        )}
          {conversation.isUnreplied && !isZalo && (
            <button type="button" className="btn btn-outline btn-sm" onClick={handleAskGemini} disabled={isThinkingAi}>
              {isThinkingAi ? 'Đang phân tích...' : 'Phân tích AI'}
            </button>
          )}
        </div>
      </div>

      {conversation.messenger && !isZalo && onToggleAutoReply && <div className="thread-ai-control">
        <div><strong>AI tự động trả lời</strong><p role="status">{savingAi ? 'Đang lưu…'
          : !aiEnabled ? 'AI đang tắt trong cấu hình chung'
          : !conversation.autoReply ? 'Đang tắt cho hội thoại này'
          : conversation.waitingConfirmation ? 'Chờ nhân viên trả lời · AI không tự gửi'
          : 'Đang bật · Chỉ trả lời tin mới đủ căn cứ'}</p></div>
        <Switch checked={conversation.autoReply === true} disabled={savingAi} label="AI tự động trả lời cho hội thoại này" onChange={enabled => void onToggleAutoReply(enabled)} />
        {!aiEnabled && <Link href="/cau-hinh-ai?tab=settings&ai=chat">Mở cấu hình AI</Link>}
      </div>}

      {/* Messages */}
      <div className="thread-messages" ref={messagesRef}>
        {conversation.messenger?.hasOlder && onLoadOlder && (
          <button className="btn btn-outline btn-sm" onClick={onLoadOlder}>Tải tin cũ hơn</button>
        )}
        {conversation.messages.map((msg) => {
          if (msg.isDivider) {
            return (
              <div key={msg.id} className="thread-divider">
                {msg.text}
              </div>
            );
          }

          const hasInlineImage = Boolean(msg.attachments?.some((attachment) => inlineImageUrl(attachment)));
          return (
            <div key={msg.id} className={`msg-row ${msg.sender}`}>
              <div className="msg-bubble">{msg.text === '[Tệp đính kèm]' && hasInlineImage ? null : msg.text}
                {msg.attachments?.map((attachment, index) => inlineImageUrl(attachment) ? (
                  <div key={index}><MessageImage url={inlineImageUrl(attachment)!} /></div>
                ) : attachment.url && /^https:\/\//i.test(attachment.url) ? (
                  <div key={index}><a href={attachment.url} target="_blank" rel="noopener noreferrer">Mở {attachment.type}</a></div>
                ) : <div key={index}>[{attachment.type === 'image' ? 'Ảnh' : attachment.type}]</div>)}
              </div>
              <div className="msg-meta">
                {msg.isAiReply && <span className="msg-ai-tag">AI Gemini trả lời</span>}
                <span>{msg.time}</span>
                {msg.aiSource && <span>· {msg.aiSource}</span>}
              </div>
            </div>
          );
        })}
      </div>

      {/* Compose + AI Suggestion */}
      <div className="thread-compose">
        <div className="compose-tools">
        <ConversationSources context={conversation.sourceContext} />
        {conversation.isUnreplied && conversation.analysis && (conversation.analysis.needsHuman || conversation.analysis.canAutoReply === false) && <p className="thread-missing-facts"><strong>Cần xác nhận:</strong> {conversation.analysis.reason}</p>}
        {/* Đang chờ Gemini suy nghĩ */}
        {isThinkingAi && (
          <div className="ai-loading-box">
            <span>🤖</span>
            <span>AI đang nhận diện cảm xúc, xếp ưu tiên và tạo câu trả lời...</span>
          </div>
        )}
        {conversation.aiStatus === 'error' && (
          <div className="ai-error-box" role="alert">
            <span>{conversation.aiError || 'AI chưa phân tích được tin nhắn.'}</span>
            <button type="button" className="btn btn-outline btn-sm" onClick={handleAskGemini}>Thử lại</button>
          </div>
        )}

        {/* Khối gợi ý câu trả lời của AI */}
        {conversation.aiSuggestion && !isThinkingAi && (
          <div className="ai-suggestion">
            <div className="ai-suggestion-head">
              <span className="ai-suggestion-label">{conversation.aiSuggestion.label}</span>
              <span className="ai-suggestion-source">{conversation.aiSuggestion.source}</span>
            </div>
            <div className="ai-suggestion-text">{conversation.aiSuggestion.text}</div>
            <div className="ai-suggestion-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onUseAiSuggestion(conversation.aiSuggestion!.text)}
                disabled={isSending}
              >
                Gửi ngay câu này (Tư cách Shop)
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => handleEditSuggestion(conversation.aiSuggestion!.text)}
              >
                Chỉnh sửa trước khi gửi
              </button>
            </div>
          </div>
        )}

        {/* Thanh chọn chế độ đóng vai */}
        <div className="role-switch-bar">
          {!conversation.messenger && <div className="role-toggle-group">
            <button
              type="button"
              className={`role-btn ${role === 'customer' ? 'active-customer' : ''}`}
              onClick={() => setRole('customer')}
              title="Đóng vai khách hỏi để xem AI đề xuất"
            >
              👤 Khách hỏi
            </button>
            <button
              type="button"
              className={`role-btn ${role === 'shop' ? 'active-shop' : ''}`}
              onClick={() => setRole('shop')}
              title="Gửi câu trả lời của Shop"
            >
              🏢 Shop trả lời
            </button>
          </div>}

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {role === 'customer' ? (
              <span className="role-hint-pill">
                💡 Đang ở vai Khách: Hãy hỏi để xem AI đề xuất
              </span>
            ) : (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleAskGemini}
                disabled={isThinkingAi || !conversation.isUnreplied}
                style={{ fontSize: 11.5, padding: '4px 10px', gap: 6, borderRadius: 8 }}
                title="Tạo câu trả lời từ dữ liệu FAQ & sản phẩm đã lưu"
              >
                {isThinkingAi ? '⏳ Đang phân tích...' : '✨ Tạo câu trả lời AI'}
              </button>
            )}
          </div>
        </div>

        {/* Gợi ý câu hỏi nhanh khi ở chế độ Khách */}
        {role === 'customer' && (
          <div className="customer-quick-chips">
            <span className="chips-label">Hỏi nhanh:</span>
            {CUSTOMER_PROMPT_CHIPS.map((chip, idx) => (
              <button
                key={idx}
                type="button"
                className="cust-chip"
                onClick={() => handleQuickChipClick(chip.text)}
                disabled={isThinkingAi}
                title={`Thử hỏi: ${chip.desc}`}
              >
                {chip.icon} {chip.text}
              </button>
            ))}
          </div>
        )}

        </div>
        {role !== 'customer' && conversation.messenger && !isZalo && labelRules && onSaveStaffLabels && (
          <LabelBar tags={conversation.tags} rules={labelRules} onChange={onSaveStaffLabels} disabled={isSending} />
        )}
        {role !== 'customer' && conversation.messenger && failedImages.length > 0 && (
          <div className="photo-failed" role="alert">
            <strong>Ảnh chưa gửi</strong>
            {failedImages.map((item) => (
              <div className="photo-failed-item" key={item.imageId}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/product-images/${encodeURIComponent(item.imageId)}`} alt="Ảnh sản phẩm chưa gửi" />
                <span>{item.status === 'unknown' ? 'Chưa rõ ảnh đã đến khách chưa (có thể đã gửi). Kiểm tra Messenger trước khi gửi lại.' : 'Gửi lỗi.'}</span>
                <button type="button" className="btn btn-outline btn-sm" disabled={isSending} onClick={() => void onResendImage?.(item.imageId)}>Gửi lại ảnh</button>
              </div>
            ))}
          </div>
        )}
        {role !== 'customer' && conversation.messenger && onRemoveImage && <PhotoTray items={images} onRemove={onRemoveImage} disabled={isSending} />}
        {/* Khung nhập tin nhắn */}
        <div className={`compose-row ${role === 'customer' ? 'mode-customer' : ''}`}>
          {role !== 'customer' && conversation.messenger && !isZalo && onAddFiles && (
            <>
              <button type="button" className="compose-attach" title="Đính kèm ảnh từ máy" aria-label="Đính kèm ảnh từ máy"
                disabled={isThinkingAi || isSending} onClick={() => fileRef.current?.click()}>📎</button>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden
                onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ''; if (files.length) onAddFiles(files); }} />
            </>
          )}
          <input
            ref={inputRef}
            type="text"
            value={draftText}
            onChange={(e) => onDraftChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              role === 'customer'
                ? `Nhập câu hỏi với vai ${conversation.name} (ví dụ: 'Trời mưa không?', 'Còn size L không?')...`
                : 'Nhập tin nhắn phản hồi của Shop...'
            }
            aria-label="Nhập tin nhắn"
            disabled={isThinkingAi || isSending}
            maxLength={conversation.messenger ? 2000 : undefined}
          />
          <button
            type="button"
            className={`compose-send ${role === 'customer' ? 'send-as-customer' : ''}`}
            onClick={handleSend}
            disabled={(!draftText.trim() && !(images.length && role !== 'customer')) || isThinkingAi || isSending}
            title={role === 'customer' ? 'Gửi với vai Khách hàng' : 'Gửi với vai Shop'}
            aria-label="Gửi tin nhắn"
          >
            {role === 'customer' ? (
              <span style={{ fontSize: 12, fontWeight: 700 }}>Hỏi</span>
            ) : (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M22 2 11 13"></path>
                <path d="M22 2 15 22l-4-9-9-4 20-7z"></path>
              </svg>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
