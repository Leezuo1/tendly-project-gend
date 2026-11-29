'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Switch } from '@/components/ui/Switch';
import { useToast } from '@/components/shared/ToastProvider';
import { AdvancedHint } from '@/components/shared/ExperienceMode';
import { useAppSecurity } from '@/lib/hooks/useAppSecurity';
import { dashboardRequest } from '@/lib/services/postsClient';
import { currentAiKnowledge } from '@/lib/services/aiChat';
import { readPageAiProfile, savePageAiProfile, type PageAiProfile } from '@/lib/services/aiSettingsClient';
import { defaultAiConfiguration, type AiRoleId } from '@/lib/services/aiConfiguration';
import type { AiKnowledge } from '@/lib/types/ai';
import type { CarePageProfile, CustomerCareSettings } from '@/lib/types/customerCare';
import styles from './ai-config-basic.module.css';

type ChatState = CustomerCareSettings & { currentPageProfile: CarePageProfile };
const CARDS: { id: AiRoleId; name: string; does: string; href: string; open: string }[] = [
  { id: 'chat', name: 'AI Chat', does: 'Trả lời tin nhắn khách trên Fanpage theo sản phẩm và FAQ của shop. Ca khó tự chuyển cho bạn.', href: '/hop-thoai', open: 'Mở Hộp thoại' },
  { id: 'content', name: 'AI Soạn nội dung', does: 'Viết bài đăng theo giọng của shop. Bài luôn chờ bạn duyệt rồi mới đăng.', href: '/marketing?tab=composer', open: 'Mở soạn bài' },
  { id: 'review', name: 'AI Kiểm tra nội dung', does: 'Soát giá, thông tin sản phẩm và từ ngữ trong bài trước khi bạn duyệt.', href: '/marketing?tab=approvals', open: 'Mở duyệt bài' },
  { id: 'livestream', name: 'AI Livestream', does: 'Gom câu hỏi khi live, gợi ý trả lời và lên đơn nháp cho bạn xác nhận.', href: '/livestream', open: 'Mở Livestream' },
];

/** Cấu hình AI cho chế độ cơ bản: một màn hình riêng, chỉ bật/tắt từng AI, mọi quy tắc dùng mặc định của Tendly. */
export function AiConfigBasic() {
  const { session } = useAppSecurity();
  const owner = session.userId || session.username;
  const toast = useToast();
  const [page, setPage] = useState<PageAiProfile | null>(null);
  const [chat, setChat] = useState<ChatState | null>(null);
  const [knowledge, setKnowledge] = useState<AiKnowledge | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<AiRoleId | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    const [profile, care] = await Promise.allSettled([
      readPageAiProfile(session.pageId, owner),
      dashboardRequest('/api/customer-care').then(response => response.json() as Promise<ChatState>),
    ]);
    if (profile.status === 'fulfilled') setPage(profile.value);
    if (care.status === 'fulfilled') { setChat(care.value); setKnowledge(care.value.knowledge ?? currentAiKnowledge()); }
    if (profile.status === 'rejected' || care.status === 'rejected') setError('Chưa tải được trạng thái AI. Kiểm tra kết nối rồi thử lại.');
  }, [owner, session.pageId]);
  useEffect(() => { if (owner) { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); } }, [load, owner]);

  async function run(id: AiRoleId, task: () => Promise<void>) {
    setBusy(id); setError('');
    try { await task(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Chưa đổi được trạng thái AI. Vui lòng thử lại.'); }
    finally { setBusy(null); }
  }
  // Bật AI Chat ở chế độ cơ bản = gán cho Fanpage, cho phép và xác nhận tri thức hiện có, với quy tắc mặc định.
  const enableChat = () => run('chat', async () => {
    if (!chat || !knowledge) return;
    const profile = { ...(chat.profile ?? page?.configuration.profiles.chat ?? defaultAiConfiguration().profiles.chat), enabled: true };
    await dashboardRequest('/api/customer-care', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile, knowledge, pageAssigned: true, pageEnabled: true, confirmed: true, updatedAt: chat.updatedAt, pageProfile: chat.currentPageProfile }) });
    setConfirming(false); await load(); toast('Đã bật AI Chat cho Fanpage.');
  });
  const disableChat = () => run('chat', async () => {
    await dashboardRequest('/api/messenger/ai', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ autoReply: false, updatedAt: chat?.updatedAt }) });
    await load(); toast('Đã tắt AI Chat. Tin nhắn mới chờ bạn trả lời.');
  });
  const toggleRole = (id: AiRoleId, enabled: boolean) => run(id, async () => {
    if (!page) return;
    const configuration = { ...page.configuration, profiles: { ...page.configuration.profiles, [id]: { ...page.configuration.profiles[id], enabled } } };
    setPage(await savePageAiProfile(page, configuration));
    toast(`${enabled ? 'Đã bật' : 'Đã tắt'} ${CARDS.find(card => card.id === id)!.name}.`);
  });

  const empty = !!knowledge && !knowledge.products.length && !knowledge.faqs.length;
  const isOn = (id: AiRoleId) => id === 'chat' ? !!chat?.autoReply : !!page?.configuration.profiles[id].enabled;
  const ready = (id: AiRoleId) => id === 'chat' ? !!chat : !!page;
  const status = (id: AiRoleId) => !ready(id) ? 'Đang tải…'
    : id === 'chat' ? chat!.autoReply ? 'Đang trả lời khách' : 'Đang tắt'
    : isOn(id) ? 'Đang bật' : id === 'content' ? 'Dùng mặc định của Tendly' : 'Đang tắt';

  return <div className={styles.root}>
    <div className="page-head"><div><h1>Trợ lý AI</h1><p>Bật AI nào bạn cần, Tendly lo phần cài đặt chi tiết. Đổi ý lúc nào cũng được.</p></div></div>
    {error && <p className={styles.error} role="alert">{error} <button type="button" className="btn btn-outline btn-sm" onClick={() => void load()}>Tải lại</button></p>}
    <ul className={styles.grid}>{CARDS.map(card => <li key={card.id} className={styles.card} data-on={isOn(card.id)}>
      <div className={styles.top}>
        <div><h2>{card.name}</h2><p className={styles.status}><span className={styles.dot} aria-hidden="true" />{status(card.id)}</p></div>
        <Switch checked={isOn(card.id) || (card.id === 'chat' && confirming)} disabled={!ready(card.id) || busy !== null} label={`Bật ${card.name}`}
          onChange={enabled => card.id === 'chat' ? enabled ? setConfirming(true) : confirming ? setConfirming(false) : void disableChat() : void toggleRole(card.id, enabled)} />
      </div>
      <p className={styles.does}>{card.does}</p>
      {card.id === 'chat' && confirming && <div className={styles.confirm} role="group" aria-label="Xác nhận bật AI Chat">
        {empty ? <p>Shop chưa có sản phẩm hay FAQ nào, AI sẽ không có gì để trả lời khách. Thêm trước rồi bật lại nhé.</p>
          : <p>AI sẽ tự trả lời khách trên <strong>{chat?.currentPageProfile.name || 'Fanpage'}</strong> dựa trên {knowledge?.products.length ?? 0} sản phẩm và {knowledge?.faqs.length ?? 0} FAQ của shop.</p>}
        <div className={styles.actions}>
          {empty ? <Link className="btn btn-primary btn-sm" href="/cai-dat?tab=products">Thêm sản phẩm</Link>
            : <button type="button" className="btn btn-primary btn-sm" disabled={busy !== null} onClick={() => void enableChat()}>{busy === 'chat' ? 'Đang bật…' : 'Bật AI Chat'}</button>}
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setConfirming(false)}>Để sau</button>
        </div>
      </div>}
      <Link className={styles.open} href={card.href}>{card.open} →</Link>
    </li>)}</ul>
    <AdvancedHint>Muốn chỉnh giọng điệu, quy tắc riêng từng AI hay hồ sơ từng kênh?</AdvancedHint>
  </div>;
}
