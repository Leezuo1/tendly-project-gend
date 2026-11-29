'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Switch } from '@/components/ui/Switch';
import { useToast } from '@/components/shared/ToastProvider';
import { useAppSecurity } from '@/lib/hooks/useAppSecurity';
import { dashboardRequest } from '@/lib/services/postsClient';
import { currentAiKnowledge } from '@/lib/services/aiChat';
import { readPageAiProfile, savePageAiProfile, type PageAiProfile } from '@/lib/services/aiSettingsClient';
import { AI_ROLES, AI_SOURCES, defaultAiConfiguration, type AiProfile, type AiRoleId } from '@/lib/services/aiConfiguration';
import type { AiKnowledge } from '@/lib/types/ai';
import type { CarePageProfile, CustomerCareSettings } from '@/lib/types/customerCare';
import styles from './ai-config-basic.module.css';

type ChatState = CustomerCareSettings & { currentPageProfile: CarePageProfile };
type Choice = { key: string; label: string; options: { label: string; value: string }[] };
type Check = { key: string; label: string };
const CARDS: { id: AiRoleId; name: string; does: string; href: string; open: string; choices?: Choice[]; checks?: Check[] }[] = [
  { id: 'chat', name: 'AI Chat', does: 'Trả lời tin nhắn khách trên Fanpage theo sản phẩm và FAQ của shop. Ca khó tự chuyển cho bạn.', href: '/hop-thoai', open: 'Mở Hộp thoại', choices: [
    { key: 'address', label: 'Cách xưng hô', options: [{ label: 'Shop – bạn', value: 'shop – bạn' }, { label: 'Mình – bạn', value: 'mình – bạn' }, { label: 'Em – anh/chị', value: 'em – anh/chị' }] },
    { key: 'tone', label: 'Giọng điệu', options: [{ label: 'Thân thiện', value: 'Thân thiện, ngắn gọn, dễ hiểu' }, { label: 'Lịch sự', value: 'Lịch sự, chuyên nghiệp, rõ ràng' }, { label: 'Vui vẻ', value: 'Vui vẻ, năng động, gần gũi' }] },
  ] },
  { id: 'content', name: 'AI Soạn nội dung', does: 'Viết bài đăng theo giọng của shop. Bài luôn chờ bạn duyệt rồi mới đăng.', href: '/marketing?tab=composer', open: 'Mở soạn bài', choices: [
    { key: 'tone', label: 'Giọng văn', options: [{ label: 'Gần gũi', value: 'Gần gũi, rõ ràng, đúng giọng thương hiệu' }, { label: 'Chuyên nghiệp', value: 'Chuyên nghiệp, súc tích, đáng tin cậy' }, { label: 'Trẻ trung', value: 'Trẻ trung, hài hước, bắt trend' }] },
    { key: 'cta', label: 'Cuối bài kêu gọi', options: [{ label: 'Nhắn tin tư vấn', value: 'Nhắn tin để shop tư vấn sản phẩm phù hợp' }, { label: 'Đặt hàng ngay', value: 'Bấm link hoặc nhắn tin để đặt hàng ngay' }, { label: 'Ghé cửa hàng', value: 'Ghé cửa hàng để xem và thử sản phẩm' }] },
  ] },
  { id: 'review', name: 'AI Kiểm tra nội dung', does: 'Soát giá, thông tin sản phẩm và từ ngữ trong bài trước khi bạn duyệt.', href: '/marketing?tab=approvals', open: 'Mở duyệt bài', checks: [
    { key: 'productFacts', label: 'Thông tin sản phẩm' }, { key: 'prices', label: 'Giá và ưu đãi' }, { key: 'brandVoice', label: 'Giọng thương hiệu' },
  ] },
  { id: 'livestream', name: 'AI Livestream', does: 'Gom câu hỏi khi live, gợi ý trả lời và lên đơn nháp cho bạn xác nhận.', href: '/livestream', open: 'Mở Livestream', choices: [
    { key: 'tone', label: 'Giọng điệu khi live', options: [{ label: 'Năng động', value: 'Năng động, ngắn gọn, dễ nghe' }, { label: 'Thân thiện', value: 'Thân thiện, nhẹ nhàng, dễ gần' }, { label: 'Chuyên nghiệp', value: 'Chuyên nghiệp, rõ ràng, đúng trọng tâm' }] },
  ] },
];
const message = (cause: unknown, fallback: string) => cause instanceof Error && cause.message ? cause.message : fallback;

/** Cấu hình AI cho chế độ cơ bản: màn hình riêng, bật/tắt từng AI và vài tùy chỉnh nhanh bằng lựa chọn có sẵn. */
export function AiConfigBasic() {
  const { session } = useAppSecurity();
  const owner = session.userId || session.username;
  const toast = useToast();
  const [page, setPage] = useState<PageAiProfile | null>(null);
  const [chat, setChat] = useState<ChatState | null>(null);
  const [knowledge, setKnowledge] = useState<AiKnowledge | null>(null);
  const [loadError, setLoadError] = useState<{ page?: string; chat?: string }>({});
  const [busy, setBusy] = useState<AiRoleId | null>(null);
  const [cardError, setCardError] = useState<{ id: AiRoleId; text: string } | null>(null);
  const [open, setOpen] = useState<AiRoleId[]>([]);

  const load = useCallback(async () => {
    const [profile, care] = await Promise.allSettled([
      readPageAiProfile(session.pageId, owner),
      dashboardRequest('/api/customer-care').then(response => response.json() as Promise<ChatState>),
    ]);
    if (profile.status === 'fulfilled') setPage(profile.value);
    if (care.status === 'fulfilled') { setChat(care.value); setKnowledge(care.value.knowledge ?? currentAiKnowledge()); }
    setLoadError({
      page: profile.status === 'rejected' ? message(profile.reason, 'Chưa đọc được cấu hình AI của Page.') : undefined,
      chat: care.status === 'rejected' ? message(care.reason, 'Chưa đọc được trạng thái AI Chat.') : undefined,
    });
  }, [owner, session.pageId]);
  useEffect(() => { if (owner) { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); } }, [load, owner]);

  async function run(id: AiRoleId, task: () => Promise<void>) {
    setBusy(id); setCardError(null);
    try { await task(); }
    catch (cause) { setCardError({ id, text: message(cause, 'Chưa lưu được. Vui lòng thử lại.') }); }
    finally { setBusy(null); }
  }
  const chatProfile = (): AiProfile => chat?.profile ?? page?.configuration.profiles.chat ?? defaultAiConfiguration().profiles.chat;
  // Lưu cấu hình AI Chat (kèm tri thức hiện có) lên máy chủ; dùng cho cả bật và tùy chỉnh nhanh.
  async function applyChat(profile: AiProfile, assigned: boolean, enabled: boolean) {
    if (!chat || !knowledge) return;
    await dashboardRequest('/api/customer-care', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile, knowledge, pageAssigned: assigned, pageEnabled: enabled, confirmed: true, updatedAt: chat.updatedAt, pageProfile: chat.currentPageProfile }) });
    await load();
  }
  const empty = !!knowledge && !knowledge.products.length && !knowledge.faqs.length;
  const toggle = (id: AiRoleId, on: boolean) => run(id, async () => {
    if (id === 'chat') {
      if (on && empty) throw new Error('Shop chưa có sản phẩm hay FAQ nào nên AI chưa có gì để trả lời khách. Thêm ở Cài đặt > Nguồn sản phẩm rồi bật lại.');
      if (on) await applyChat({ ...chatProfile(), enabled: true }, true, true);
      else { await dashboardRequest('/api/messenger/ai', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ autoReply: false, updatedAt: chat?.updatedAt }) }); await load(); }
    } else await saveRole(id, { enabled: on });
    toast(`${on ? 'Đã bật' : 'Đã tắt'} ${CARDS.find(card => card.id === id)!.name}.`);
  });
  async function saveRole(id: AiRoleId, patch: Partial<AiProfile>) {
    if (!page) return;
    const configuration = { ...page.configuration, profiles: { ...page.configuration.profiles, [id]: { ...page.configuration.profiles[id], ...patch } } };
    setPage(await savePageAiProfile(page, configuration));
  }
  const setRule = (id: AiRoleId, key: string, value: string) => run(id, async () => {
    if (id === 'chat') { const profile = chatProfile(); await applyChat({ ...profile, rules: { ...profile.rules, [key]: value } }, chat?.pageAssigned ?? false, chat?.pageEnabled ?? false); }
    else await saveRole(id, { rules: { ...page!.configuration.profiles[id].rules, [key]: value } });
    toast('Đã lưu tùy chỉnh.');
  });

  const failed = (id: AiRoleId) => id === 'chat' ? loadError.chat : loadError.page;
  const ready = (id: AiRoleId) => id === 'chat' ? !!chat : !!page;
  const isOn = (id: AiRoleId) => id === 'chat' ? !!chat?.autoReply : !!page?.configuration.profiles[id].enabled;
  const rules = (id: AiRoleId) => id === 'chat' ? chatProfile().rules : page?.configuration.profiles[id].rules ?? {};
  const status = (id: AiRoleId) => failed(id) ? 'Chưa tải được' : !ready(id) ? 'Đang tải…'
    : id === 'chat' ? chat!.autoReply ? 'Đang trả lời khách' : 'Đang tắt'
    : isOn(id) ? 'Đang bật' : id === 'content' ? 'Dùng mặc định của Tendly' : 'Đang tắt';
  const onCount = CARDS.filter(card => ready(card.id) && isOn(card.id)).length;
  const errors = [...new Set([loadError.page, loadError.chat].filter(Boolean))];

  return <div className={styles.root}>
    <div className="page-head"><div><h1>Trợ lý AI</h1><p>Bật AI nào bạn cần. Bấm vào từng dòng để xem chi tiết và chỉnh nhanh cách AI làm việc.</p></div></div>
    {errors.length > 0 && <div className={styles.error} role="alert"><p>{errors.join(' ')}</p><button type="button" className="btn btn-outline btn-sm" onClick={() => void load()}>Tải lại</button></div>}
    <p className={styles.count}>{onCount}/{CARDS.length} AI đang bật</p>
    <ul className={styles.list}>{CARDS.map(card => {
      const role = AI_ROLES.find(item => item.id === card.id)!;
      const current = rules(card.id);
      const locked = !ready(card.id) || busy !== null;
      const expanded = open.includes(card.id);
      const panelId = `ai-basic-${card.id}`;
      return <li key={card.id} className={styles.row} data-open={expanded}>
        <div className={styles.head}>
          <button type="button" className={styles.toggle} aria-expanded={expanded} aria-controls={panelId} onClick={() => setOpen(list => expanded ? list.filter(id => id !== card.id) : [...list, card.id])}>
            <svg className={styles.chevron} viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
            <span className={styles.name}><strong>{card.name}</strong><span>{card.does}</span></span>
          </button>
          <span className={styles.status} data-on={isOn(card.id)} data-failed={!!failed(card.id) || undefined}>{busy === card.id ? 'Đang lưu…' : status(card.id)}</span>
          <Switch checked={isOn(card.id)} disabled={locked} label={`Bật ${card.name}`} onChange={on => void toggle(card.id, on)} />
        </div>
        {cardError?.id === card.id && <p className={styles.cardError} role="alert">{cardError.text}{card.id === 'chat' && empty && <> <Link href="/cai-dat?tab=products">Thêm sản phẩm</Link></>}</p>}
        {expanded && <div id={panelId} className={styles.detail}>
          {card.id === 'chat' && chat && <dl className={styles.facts}>
            <div><dt>Fanpage</dt><dd>{chat.currentPageProfile?.name || 'Fanpage Facebook'}</dd></div>
            <div><dt>Trả lời dựa trên</dt><dd>{knowledge?.products.length ?? 0} sản phẩm, {knowledge?.faqs.length ?? 0} FAQ</dd></div>
            <div><dt>Áp dụng lần cuối</dt><dd>{chat.approvedAt ? new Date(chat.approvedAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : 'Chưa bật lần nào'}</dd></div>
          </dl>}
          <dl className={styles.facts}><div><dt>Dùng dữ liệu</dt><dd>{role.sources.map(source => AI_SOURCES[source]).join(', ')}</dd></div></dl>
          {ready(card.id) && card.choices?.map(choice => { const custom = !choice.options.some(option => option.value === current[choice.key]); return <div key={choice.key} className={styles.choice} role="radiogroup" aria-label={choice.label}>
            <span>{choice.label}</span>
            <div className={styles.options}>{choice.options.map(option => <button key={option.value} type="button" role="radio" aria-checked={current[choice.key] === option.value} disabled={locked} onClick={() => current[choice.key] !== option.value && void setRule(card.id, choice.key, option.value)}>{option.label}</button>)}
              {custom && <span className={styles.custom} title={current[choice.key]}>Tùy chỉnh riêng</span>}</div>
          </div>; })}
          {ready(card.id) && card.checks && <div className={styles.choice}><span>AI soát giúp bạn</span><div className={styles.options}>{card.checks.map(check => <label key={check.key} className={styles.check}><input type="checkbox" checked={current[check.key] === 'yes'} disabled={locked} onChange={event => void setRule(card.id, check.key, event.target.checked ? 'yes' : 'no')} />{check.label}</label>)}</div></div>}
          {failed(card.id) && <p className={styles.muted}>{failed(card.id)}</p>}
          <Link className={styles.open} href={card.href}>{card.open} →</Link>
        </div>}
      </li>;
    })}</ul>
  </div>;
}
