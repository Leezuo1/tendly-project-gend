'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useMockOnboarding } from '@/lib/hooks/useMockOnboarding';
import { useAppSecurity } from '@/lib/hooks/useAppSecurity';
import { dashboardRequest } from '@/lib/services/postsClient';
import { currentAiKnowledge } from '@/lib/services/aiChat';
import { productApi } from '@/lib/services/api';
import { marketingWorkspaceClient } from '@/lib/services/marketingWorkspaceClient';
import { catalogKeywords, defaultSourcingCriteria, sourcingItems } from '@/lib/services/sourcingCriteria';
import { industries } from '@/lib/data/workspace';
import { scopedTiktokQueries } from '@/lib/services/sourcingSearch';
import { createSeed } from '@/lib/data/admin';
import { upcomingOccasions } from '@/lib/services/sourcingOccasions';
import type { ContentFormat, MarketReport, NewsImpact, SourcingAnalysis, SourcingCriteria, SourcingDecision, SourcingItem, SourcingPoint, SourcingRequest, SourcingRun, SupplierTier, TikTokReport, TrendStatus } from '@/lib/types/sourcing';
import { IconBolt, IconCart, IconDashboard } from '@/components/ui/Icons';
import styles from './sourcing.module.css';
import { useExperienceMode } from '@/lib/hooks/useExperienceMode';
import { MODE_SETTINGS_HREF } from '@/components/shared/ExperienceMode';

type Workspace = { requests: SourcingRequest[]; decisions: SourcingDecision[] };
type Kind = SourcingCriteria['kind'];
/** idea: đề xuất trong báo cáo gửi sang AI Marketing; server dựng brief từ báo cáo đã lưu. Ý tưởng chỉ dựa vào lịch dịp lễ thì không có bài nguồn (item = null). */
type IdeaTransfer = { section: 'product' | 'content'; index: number; title: string; lines: string[] };
type TransferState = { item: SourcingItem | null; runId: string; kind: 'product' | 'marketing'; name?: string; idea?: IdeaTransfer };
type OnTransfer = (item: SourcingItem | null, kind: 'product' | 'marketing', name?: string, idea?: IdeaTransfer) => void;
type Notice = { message: string; href?: string; label?: string } | null;
const api = async (body?: object): Promise<Workspace & { id?: string; run?: SourcingRun; analysis?: SourcingAnalysis }> =>
  (await dashboardRequest('/api/sourcing/requests', body ? { method: 'POST', body: JSON.stringify(body) } : undefined)).json();
const number = new Intl.NumberFormat('vi-VN');
const when = (at: number | string) => new Date(at).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
const RUN_BADGE: Record<string, { label: string; tone: string }> = {
  draft: { label: 'Chưa chạy', tone: 'muted' }, starting: { label: 'Đang chạy', tone: 'amber' }, running: { label: 'Đang chạy', tone: 'amber' },
  succeeded: { label: 'Thành công', tone: 'green' }, empty: { label: 'Không có kết quả', tone: 'muted' }, failed: { label: 'Thất bại', tone: 'red' }, unknown: { label: 'Chưa rõ', tone: 'red' },
};
const MODES = [
  { kind: 'market', label: 'Thị trường & đối thủ', hint: 'Tin tức, dịp bán hàng, đối thủ đang làm gì', icon: IconDashboard },
  { kind: 'tiktok', label: 'Xu hướng hot', hint: 'Sản phẩm đang được săn trên TikTok', icon: IconBolt },
  { kind: 'suppliers', label: 'Tìm xưởng sỉ', hint: 'So sánh xưởng theo giá sỉ, MOQ, độ tin cậy', icon: IconCart },
] as const;
const WINDOWS: [NonNullable<SourcingCriteria['window']>, string][] = [['w1', '7 ngày qua'], ['m1', '1 tháng qua'], ['m3', '3 tháng qua']];
const windowLabel = (criteria: SourcingCriteria) => WINDOWS.find(([value]) => value === (criteria.window ?? 'm1'))?.[1] ?? '1 tháng qua';
const requestTitle = (criteria: SourcingCriteria, industry: string) => criteria.kind === 'market' ? `Thị trường ${criteria.product || criteria.industry || industry}`
  : criteria.product || (criteria.kind === 'tiktok' ? `Xu hướng ngành ${criteria.industry || industry}` : 'Nhà cung cấp');
const UNIT: Record<Kind, string> = { tiktok: 'video TikTok', suppliers: 'trang web', market: 'bài viết và trang tin' };
const REGIONS = [['Việt Nam', 'Toàn quốc'], ['Hà Nội', 'Hà Nội'], ['TP. Hồ Chí Minh', 'TP. Hồ Chí Minh'], ['Đà Nẵng', 'Đà Nẵng']];
const resultCount = (run: SourcingRun | null | undefined) => run?.result?.posts?.length ?? run?.result?.candidates?.length ?? 0;

export function SmartSourcing() {
  const { ready, workspace } = useMockOnboarding();
  const { session } = useAppSecurity();
  return <div className={styles.root}>
    <header className="page-head"><div><h1>Smart Sourcing</h1><p>Săn xu hướng, tìm xưởng sỉ, kèm phân tích của AI.</p></div></header>
    {!ready ? <p role="status">Đang đọc thông tin shop…</p> : !workspace ? <section className="card"><h2>Bắt đầu từ ngành hàng của shop</h2><Link href="/cai-dat">Thiết lập thông tin shop</Link></section>
      : <SourcingFlow key={`${session.userId || session.username}:${workspace.industry}`} industry={workspace.industry} shopName={workspace.name} />}
  </div>;
}

function SourcingFlow({ industry, shopName }: { industry: string; shopName: string }) {
  // Cơ bản: ẩn bộ lọc nâng cao; tiêu chí đã lưu từ lần trước vẫn được gửi đi.
  const { advanced } = useExperienceMode();
  const [view, setView] = useState<Workspace>({ requests: [], decisions: [] });
  const [selectedId, setSelectedId] = useState('');
  const [criteria, setCriteria] = useState<SourcingCriteria>(() => defaultSourcingCriteria(industry));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  const requested = useRef(new Set<string>());
  const [transfer, setTransfer] = useState<TransferState | null>(null);
  const inFlight = useRef(false);
  const kind = criteria.kind;
  const isSupplier = kind === 'suppliers', isMarket = kind === 'market';
  const runLabel = isSupplier ? 'Phân tích' : isMarket ? 'Cập nhật' : 'Khám phá';
  // Lịch tính theo ngày lúc mở trang; đủ để gợi ý dịp trong 90 ngày tới.
  const [calendar] = useState(() => upcomingOccasions(new Date(), 90).slice(0, 8));
  const selected = view.requests.find(request => request.id === selectedId);
  const run = selected?.run;
  const mine = view.requests.filter(request => request.criteria.kind === kind);
  const latest = mine[0];
  const load = useCallback(async () => { const next = await api(); setView(next); return next; }, []);
  useEffect(() => {
    let active = true;
    api().then(next => {
      if (!active) return;
      setView(next);
      // Chỉ nạp lại lượt gần nhất của ngành hiện tại; lượt của ngành cũ giữ trong lịch sử, không đem từ khóa/sản phẩm cũ sang form mới.
      const first = next.requests.find(request => request.criteria.industry === industry);
      if (first) { setSelectedId(first.id); setCriteria(first.criteria); }
    }).catch(e => { if (active) setError((e as Error).message); });
    return () => { active = false; };
  }, [industry]);
  useEffect(() => {
    if (!run || !['running', 'starting'].includes(run.status)) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        if (!document.hidden) {
          const next: SourcingRun = await (await dashboardRequest(`/api/sourcing/runs/${run.id}`, { signal: controller.signal })).json();
          if (controller.signal.aborted) return;
          setView(old => ({ ...old, requests: old.requests.map(request => request.runId === next.id ? { ...request, run: next } : request) }));
          setError('');
          if (!['running', 'starting'].includes(next.status)) return;
        }
      } catch (e) { if (controller.signal.aborted) return; setError(`${(e as Error).message} Lượt quét vẫn được lưu; tải lại để kiểm tra.`); }
      timer = setTimeout(poll, 4000);
    };
    timer = setTimeout(poll, 1000);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [run]);
  const work = async (fn: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError(''); setNotice(null);
    try { await fn(); } catch (e) { setError((e as Error).message); }
    finally { inFlight.current = false; setBusy(false); }
  };
  // Một nút bấm: chuẩn bị rồi thu thập luôn. Trần phí và thời gian chờ vẫn do máy chủ đặt trong kế hoạch của lượt tìm.
  const search = () => work(async () => {
    let sent = criteria, fromShop: string[] = [];
    // Không nhập gì thì tìm theo loại sản phẩm trong danh mục của shop; chưa có danh mục (hoặc lỗi đọc) thì server dùng từ khóa gợi ý của ngành.
    if (criteria.kind === 'tiktok' && !criteria.product.trim() && !criteria.keywords.length) {
      const samples = new Map(createSeed().products.map(product => [product.id, JSON.stringify(product)]));
      const fromCatalog = catalogKeywords(await productApi.list().catch(() => []), industries, samples);
      if (fromCatalog.length) { sent = { ...criteria, keywords: fromCatalog }; fromShop = fromCatalog; }
    }
    const prepared = await api({ action: 'prepare', criteria: sent, ...(selected && !selected.runId ? { id: selected.id, revision: selected.revision } : {}) });
    const request = prepared.requests.find(item => item.id === prepared.id)!;
    setView(prepared); setSelectedId(request.id); setCriteria(request.criteria); setHistoryOpen(false);
    // Sản phẩm trong danh mục không gắn ngành; nói rõ nguồn từ khóa để shop vừa đổi ngành kịp nhập ngách khác.
    if (fromShop.length) setNotice({ message: `Đang tìm theo loại sản phẩm trong danh mục của shop: ${fromShop.join(', ')}. Nếu chưa đúng ngành hiện tại, nhập ngách khác rồi quét lại.` });
    try { await api({ action: 'run', id: request.id, revision: request.revision, confirmed: true }); }
    finally { await load(); }
  });
  const change = <K extends keyof SourcingCriteria>(key: K, value: SourcingCriteria[K]) => { setCriteria(old => ({ ...old, [key]: value })); };
  const items = run ? sourcingItems(run) : [];
  const analyze = useCallback(async (runId: string) => {
    setAnalysisError('');
    try {
      const { analysis } = await api({ action: 'analyze', runId });
      setView(old => ({ ...old, requests: old.requests.map(request => request.run?.id === runId ? { ...request, run: { ...request.run, analysis } } : request) }));
    } catch (e) { setAnalysisError((e as Error).message); }
  }, []);
  // Thu thập xong thì AI phân tích dữ liệu thô ngay; báo cáo hiện thẳng trên trang.
  useEffect(() => {
    if (!run || !['succeeded', 'empty'].includes(run.status) || run.analysis || requested.current.has(run.id)) return;
    requested.current.add(run.id);
    const timer = setTimeout(() => void analyze(run.id), 0);
    return () => clearTimeout(timer);
  }, [run, analyze]);
  const switchKind = (next: Kind) => {
    if (next === kind) return;
    setTransfer(null); setNotice(null); setError(''); setHistoryOpen(false);
    const last = view.requests.find(request => request.criteria.kind === next && request.criteria.industry === industry);
    if (last) { setSelectedId(last.id); setCriteria(last.criteria); } else { setSelectedId(''); setCriteria({ ...defaultSourcingCriteria(industry), kind: next }); }
  };
  // Lượt của ngành cũ vẫn mở xem được, nhưng không đem từ khóa, sản phẩm, đối tượng khách hay yêu cầu cũ vào ngành hiện tại.
  const openRequest = (request: SourcingRequest) => { setSelectedId(request.id); setCriteria(request.criteria.industry === industry ? request.criteria : { ...defaultSourcingCriteria(industry), kind: request.criteria.kind }); setTransfer(null); setHistoryOpen(false); };
  const regionOptions = REGIONS.some(([value]) => value === criteria.region) ? REGIONS : [...REGIONS, [criteria.region, criteria.region]];
  const phase = !run ? 0 : ['starting', 'running'].includes(run.status) ? 0 : ['succeeded', 'empty'].includes(run.status) && !run.analysis && !analysisError ? 1 : 2;
  const progress = selected?.runId && phase < 2 ? <ol className={styles.progress} aria-label="Tiến trình"><li data-state={phase === 0 ? 'current' : 'done'}>{isSupplier ? 'Tìm và đọc trang web nhà cung cấp' : isMarket ? 'Tìm tin tức, bài viết về thị trường và đối thủ' : 'Thu thập video TikTok mới nhất'}</li><li data-state={phase === 1 ? 'current' : 'todo'}>{isMarket ? 'AI chọn tin quan trọng và lên ý tưởng bài' : 'AI đọc dữ liệu và viết phân tích'}</li><li data-state="todo">Báo cáo sẵn sàng</li></ol> : null;
  const title = selected ? requestTitle(selected.criteria, industry) : '';
  const occasions = criteria.occasions ?? [];
  const toggleOccasion = (name: string) => change('occasions', occasions.includes(name) ? occasions.filter(item => item !== name) : [...occasions, name].slice(-2));
  const suggestions = kind === 'tiktok' ? scopedTiktokQueries(industry, []) : [];
  const status = run ? RUN_BADGE[run.status] ?? RUN_BADGE.draft : null;
  return <>
    <div className={styles.modes} role="tablist" aria-label="Bạn muốn làm gì?">{MODES.map(mode => <button key={mode.kind} type="button" role="tab" id={`tab-${mode.kind}`} aria-selected={kind === mode.kind} aria-controls="sourcing-panel" disabled={busy} onClick={() => switchKind(mode.kind)} className={styles.mode}>
      <span className={styles.modeIcon}><mode.icon width={20} height={20} aria-hidden="true" /></span>
      <span className={styles.modeText}><strong>{mode.label}</strong><small>{mode.hint}</small></span>
    </button>)}</div>
    <div id="sourcing-panel" role="tabpanel" aria-labelledby={`tab-${kind}`} className={styles.panel}>
      <form className={styles.search} onSubmit={e => { e.preventDefault(); void search(); }}>
        <fieldset disabled={busy} className={styles.hero}>
          <label className={styles.heroField}><span>{isSupplier ? 'Bạn cần nhập sản phẩm gì?' : isMarket ? 'Muốn theo dõi chủ đề nào?' : 'Muốn săn xu hướng ngách nào?'}</span>
            <input required={isSupplier} maxLength={120} value={criteria.product} onChange={e => change('product', e.target.value)} placeholder={isSupplier ? 'Ví dụ: áo thun cotton' : isMarket ? `Để trống = theo dõi cả ngành ${industry}` : `Để trống = theo danh mục shop, ví dụ: ${suggestions[0] || 'áo thun cotton'}`} /></label>
          <button className="btn btn-primary" type="submit">{busy ? 'Đang xử lý…' : runLabel}</button>
        </fieldset>
        {suggestions.length > 0 && <div className={styles.suggest}><span>Gợi ý nhanh:</span><ul>{suggestions.map(query => <li key={query}><button type="button" aria-pressed={criteria.product === query} disabled={busy} onClick={() => change('product', criteria.product === query ? '' : query)}>{query}</button></li>)}</ul></div>}
        {(isMarket || isSupplier) && <fieldset disabled={busy} className={styles.filters} onKeyDown={noEnterSubmit}>
          {isMarket ? <>
            <label className={styles.field}>Khoảng thời gian<select value={criteria.window ?? 'm1'} onChange={e => change('window', e.target.value as SourcingCriteria['window'])}>{WINDOWS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <div className={`${styles.field} ${styles.grow}`}><TagInput label="Đối thủ (tối đa 3)" max={3} value={criteria.competitors ?? []} onChange={list => change('competitors', list)} placeholder="Tên, website hoặc fanpage" clean={text => text.replace(/[\u0000-\u001f"]/g, '').trim().slice(0, 200)} /></div>
            <div role="group" aria-labelledby="occasion-label" className={`${styles.field} ${styles.full}`}><span id="occasion-label">Dịp bán hàng sắp tới (chọn tối đa 2)</span>
              <ul className={styles.chips}>{calendar.map(item => <li key={item.name}><button type="button" aria-pressed={occasions.includes(item.name)} onClick={() => toggleOccasion(item.name)}>{item.name}<small>{item.daysLeft === 0 ? 'hôm nay' : `còn ${item.daysLeft} ngày`}</small></button></li>)}</ul></div>
          </> : <>
            <label className={styles.field}>Khu vực ưu tiên<select value={criteria.region} onChange={e => change('region', e.target.value)}>{regionOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            {(['minPrice', 'maxPrice'] as const).map((key, i) => <label key={key} className={styles.field}>{['Giá nhập từ (đ)', 'Đến (đ)'][i]}<input type="number" min="0" max="1000000000" inputMode="numeric" placeholder={i ? 'Không giới hạn' : '0'} value={criteria[key] ?? ''} onChange={e => change(key, e.target.value === '' ? null : Number(e.target.value))} /></label>)}
          </>}
        </fieldset>}
        {advanced ? <details className={styles.more}><summary>Bộ lọc nâng cao</summary><fieldset disabled={busy} className={styles.moreFields} onKeyDown={noEnterSubmit}>
          {isMarket && <TagInput label="Từ khóa theo dõi thêm" hint="Tối đa 3, ví dụ giá nguyên liệu, chính sách." max={3} value={criteria.keywords} onChange={keywords => change('keywords', keywords)} placeholder="Ví dụ: giá hoa Đà Lạt" clean={text => text.replace(/[^\p{L}\p{N} .(),&+%\/-]/gu, '').slice(0, 120)} />}
          {kind === 'tiktok' && <TagInput label="Từ khóa riêng" hint="Tối đa 3. Để trống = theo danh mục sản phẩm của shop." max={3} value={criteria.keywords} onChange={keywords => change('keywords', keywords)} placeholder={suggestions[1] || 'tên sản phẩm, kiểu dáng'} clean={text => text.replace(/[^\p{L}\p{N} .(),&+%\/-]/gu, '').slice(0, 120)} />}
          {isSupplier && <><label className={styles.field}>Lượng dự kiến nhập<input type="number" min="0" max="1000000000" inputMode="numeric" value={criteria.quantity ?? ''} onChange={e => change('quantity', e.target.value === '' ? null : Number(e.target.value))} /></label>
            <label className={styles.field}>MOQ tối đa<input type="number" min="0" max="1000000000" inputMode="numeric" value={criteria.maxMoq ?? ''} onChange={e => change('maxMoq', e.target.value === '' ? null : Number(e.target.value))} /></label>
            <label className={styles.field}>Đơn vị hàng<input maxLength={60} value={criteria.unit} onChange={e => change('unit', e.target.value)} /></label>
            {(['quality', 'leadTime'] as const).map((key, i) => <label key={key} className={styles.field}>{['Chứng từ cần có', 'Thời gian cung ứng mong muốn'][i]}<input maxLength={key === 'leadTime' ? 100 : 500} value={criteria[key]} onChange={e => change(key, e.target.value)} /></label>)}</>}
          <label className={styles.field}>Nhóm khách / phong cách<input maxLength={500} value={criteria.audience} onChange={e => change('audience', e.target.value)} placeholder="Ví dụ: nữ văn phòng 25–35 tuổi" /></label>
          <TagInput label="Điều cần có" value={splitList(criteria.required)} onChange={list => change('required', list.join(', '))} placeholder="Ví dụ: cotton" clean={text => text.replace(/,/g, '').slice(0, 100)} />
          <TagInput label="Điều cần loại bỏ" value={splitList(criteria.excluded)} onChange={list => change('excluded', list.join(', '))} placeholder="Ví dụ: hàng order nước ngoài" clean={text => text.replace(/,/g, '').slice(0, 100)} />
        </fieldset></details> : null}
        <footer className={styles.searchFoot}>
          <span><strong>{shopName}</strong> · {industry}{!advanced && <> · <Link href={MODE_SETTINGS_HREF} className={styles.link}>Thêm bộ lọc (Nâng cao)</Link></>}</span>
          <span>{latest ? <>Quét gần nhất {when(latest.updatedAt)}{resultCount(latest.run) > 0 && ` · ${resultCount(latest.run)} ${UNIT[kind]}`}</> : 'Chưa quét lần nào'}
            {mine.length > 1 && <> · <button type="button" className={styles.link} aria-expanded={historyOpen} aria-controls="sourcing-history" onClick={() => setHistoryOpen(open => !open)}>{historyOpen ? 'Ẩn lịch sử' : `Lịch sử (${mine.length})`}</button></>}</span>
        </footer>
        {historyOpen && <ul id="sourcing-history" className={styles.history}>{mine.map(request => { const badge = RUN_BADGE[request.run?.status ?? 'draft'] ?? RUN_BADGE.draft; return <li key={request.id}><button type="button" aria-current={request.id === selectedId ? 'true' : undefined} disabled={busy} onClick={() => openRequest(request)}>
          <span className={styles.historyTitle}>{requestTitle(request.criteria, industry)}</span>
          <span className={styles.muted}>{when(request.updatedAt)}</span><span className={styles.badge} data-tone={badge.tone}>{badge.label}</span></button></li>; })}</ul>}
      </form>
      {error && <p role="alert" className={styles.error}>{error} <button className="btn btn-outline btn-sm" onClick={() => work(async () => { await load(); })}>Tải lại</button></p>}
      <p aria-live="polite" className={styles.notice}>{notice && <>{notice.message}{notice.href && <> <Link href={notice.href}>{notice.label}</Link></>}</>}</p>
      <section className={styles.results} aria-label="Kết quả">
        {!selected ? <ol className={styles.steps} aria-label="Cách dùng">
          <li><strong>{isSupplier ? 'Nhập tên sản phẩm' : isMarket ? 'Nhập chủ đề hoặc để trống' : 'Chọn ngách hoặc để trống'}</strong><p>{isSupplier ? 'Càng cụ thể càng dễ ra đúng xưởng, ví dụ “áo thun cotton 2 chiều”.' : isMarket ? 'Để trống thì AI theo dõi cả ngành; chọn thêm dịp sắp tới và đối thủ nếu muốn.' : 'Để trống thì AI tìm theo danh mục sản phẩm của shop.'}</p></li>
          <li><strong>Bấm {runLabel}</strong><p>AI {isSupplier ? 'đọc trang web các xưởng' : isMarket ? 'đọc tin tức và bài viết mới' : 'xem video TikTok 7 ngày gần nhất'}, mất khoảng 1–3 phút.</p></li>
          <li><strong>Đọc báo cáo, làm tiếp</strong><p>{isSupplier ? 'So sánh MOQ, giá sỉ, độ tin cậy; sao chép tin nhắn mẫu để liên hệ.' : 'Nhập sản phẩm vào danh mục hoặc gửi ý tưởng sang AI Marketing.'}</p></li>
        </ol> : <article className={styles.resultCard}>
          <header className={styles.resultHead}><div><h2>{title}</h2><p className={styles.muted}>{selected.criteria.kind === 'tiktok' ? 'TikTok Việt Nam · 7 ngày gần nhất' : selected.criteria.kind === 'market' ? `Google · ${windowLabel(selected.criteria)}` : `Google · ${selected.criteria.region}`}{resultCount(run) > 0 && ` · ${resultCount(run)} ${UNIT[selected.criteria.kind]}`} · {when(selected.updatedAt)}</p></div>
            {status && <span className={styles.badge} data-tone={status.tone}>{status.label}</span>}</header>
          {!selected.runId ? <p className={styles.warning}>Lượt này chưa được quét. Bấm {runLabel} để bắt đầu.</p>
            : progress ? <div role="status" className={styles.working}>{progress}<p className={styles.muted}>{run?.status === 'starting' || !run ? 'Đang kết nối nguồn dữ liệu…' : phase === 0 ? 'Đang thu thập dữ liệu…' : `AI đang đọc ${items.length} kết quả…`} Thường mất 1–3 phút. Bạn có thể rời trang; kết quả vẫn được lưu.</p></div>
            : run && ['failed', 'unknown'].includes(run.status) ? <div className={styles.error}><strong>{run.status === 'failed' ? 'Quét không thành công' : 'Chưa rõ kết quả lượt quét'}</strong><p>{run.error || 'Không nhận được kết quả từ nhà cung cấp dữ liệu.'}</p><p>{run.status === 'unknown' ? 'Đừng quét lại ngay để tránh tính phí trùng; hãy liên hệ quản trị để kiểm tra lượt này.' : 'Thử quét lại.'}</p></div>
            : run?.analysis ? <Report key={run.id} analysis={run.analysis} items={items} kind={run.kind} product={selected.criteria.product} onTransfer={(item, transferKind, name, idea) => { setError(''); setTransfer({ item, kind: transferKind, runId: run.id, name, idea }); }} />
            : analysisError ? <div className={styles.error}><p>{analysisError}</p><div className={styles.actions}><button className="btn btn-primary btn-sm" onClick={() => run && void analyze(run.id)}>Phân tích lại</button></div></div> : null}
        </article>}
      </section>
    </div>
    {transfer && <Transfer key={`${transfer.runId}:${transfer.item?.key}:${transfer.kind}:${transfer.idea?.section}:${transfer.idea?.index}`} {...transfer} industry={industry} busy={busy} error={error} work={work} onClose={() => setTransfer(null)} onDone={setNotice} />}
  </>;
}

// Chỉ ô tìm chính được gửi form bằng Enter; Enter ở ô khác không được kích hoạt lượt quét (có tính phí).
const noEnterSubmit = (event: React.KeyboardEvent) => { if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'INPUT') event.preventDefault(); };
const splitList = (text: string) => text.split(',').map(item => item.trim()).filter(Boolean);

/** Gõ rồi Enter (hoặc dấu phẩy) để thành thẻ, có nút × để xóa. Không tách theo dấu cách vì từ khóa tiếng Việt thường gồm nhiều chữ ("áo thun"). */
function TagInput({ label, hint, value, onChange, placeholder, max = 10, clean }: { label: string; hint?: string; value: string[]; onChange: (value: string[]) => void; placeholder?: string; max?: number; clean: (text: string) => string }) {
  const id = useId();
  const [draft, setDraft] = useState('');
  const full = value.length >= max;
  const add = (raw: string) => { const fresh = [...new Set(raw.split(/[,;]/).map(part => clean(part).trim()).filter(text => text.length >= 2 && !value.includes(text)))].slice(0, max - value.length); if (fresh.length) onChange([...value, ...fresh]); setDraft(''); };
  return <div role="group" aria-labelledby={id} className={styles.field}>
    <span id={id}>{label}</span>
    <div className={styles.tagBox}>
      {value.map(tag => <span key={tag} className={styles.tag}>{tag}<button type="button" aria-label={`Xóa ${tag}`} onClick={() => onChange(value.filter(item => item !== tag))}>×</button></span>)}
      <input aria-labelledby={id} value={draft} disabled={full} placeholder={full ? `Đã đủ ${max} thẻ` : value.length ? '' : placeholder} onChange={e => /[,;]/.test(e.target.value) && e.target.value.length > 1 ? add(e.target.value) : setDraft(e.target.value)} onBlur={() => draft.trim() && add(draft)}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ',' || e.key === ';') { e.preventDefault(); if (draft.trim()) add(draft); }
          else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1));
        }} />
    </div>
    <small>{hint ? `${hint} ` : ''}Nhấn Enter để thêm.</small>
  </div>;
}

const METRIC_LABEL: Record<string, string> = { views: 'Lượt xem', likes: 'Thích', comments: 'Bình luận', shares: 'Chia sẻ' };
const metricsText = (metrics: SourcingItem['metrics']) => metrics ? Object.entries(metrics).filter(([, value]) => value !== null).map(([key, value]) => `${number.format(value!)} ${METRIC_LABEL[key].toLocaleLowerCase('vi')}`).join(' · ') : '';
const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
// Một lần chụp 7 ngày chưa chứng minh xu hướng tăng: chữ lớn theo thiết kế, nhãn phụ nói là "tín hiệu" và có ghi chú đi kèm.
const TREND: Record<TrendStatus, { label: string; tone: string }> = { early: { label: 'Mới chớm', tone: 'green' }, peaking: { label: 'Bùng nổ', tone: 'amber' }, saturated: { label: 'Bão hòa', tone: 'muted' }, entertainment: { label: 'Chủ yếu giải trí', tone: 'muted' }, unclear: { label: 'Chưa đủ dữ liệu', tone: 'muted' } };
// shortcut: ngưỡng 7 và 4 trên thang 10 là tự đặt, chỉnh khi có dữ liệu thật để hiệu chỉnh.
const buyTone = (score: number | null) => score === null ? null : score >= 7 ? { label: 'Sức mua mạnh', tone: 'green' } : score >= 4 ? { label: 'Sức mua vừa', tone: 'amber' } : { label: 'Sức mua yếu', tone: 'muted' };
const Caveats = ({ list }: { list: string[] }) => list.length ? <details className={`${styles.fold} ${styles.caution}`}><summary>Lưu ý khi dùng báo cáo ({list.length})</summary><ul className={styles.caveats}>{list.map((caveat, i) => <li key={i}>{caveat}</li>)}</ul></details> : null;
const TIER_LABEL: Record<SupplierTier, string> = { factory: 'Xưởng sản xuất', wholesale: 'Tổng kho sỉ', distributor: 'Đại lý phân phối', unknown: 'Chưa rõ mô hình' };
const reportSources = (report: TikTokReport) => [report.trend.sources, report.buyingIntent.sources, ...[report.whyNow, report.specs, report.audience, report.price, report.drivers, report.hesitations, report.hooks, report.formats, report.keywords].flat().map(point => point.sources)].flat();
const bullets = (list: SourcingPoint[]) => list.length ? <ul className={styles.bullets}>{list.map((point, i) => <li key={i}>{point.text}</li>)}</ul> : <p className={styles.muted}>Chưa đủ dữ liệu từ các bài đã quét.</p>;

type Section = { key: string; label: string; count?: number; body: ReactNode };
/** Báo cáo dài chia thành vài tab con: tóm tắt và thước đo luôn hiện, chi tiết xem từng phần. */
function Sections({ sections, label }: { sections: Section[]; label: string }) {
  const visible = sections.filter(section => section.body);
  const [active, setActive] = useState(visible[0]?.key ?? '');
  const id = useId();
  const current = visible.find(section => section.key === active) ?? visible[0];
  if (!current) return null;
  const move = (event: React.KeyboardEvent, index: number) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = visible[(index + step + visible.length) % visible.length];
    setActive(next.key); document.getElementById(`${id}-${next.key}`)?.focus();
  };
  return <div className={styles.sections}>
    <div role="tablist" aria-label={label} className={styles.subtabs}>{visible.map((section, i) => <button key={section.key} id={`${id}-${section.key}`} type="button" role="tab" aria-selected={section.key === current.key} aria-controls={`${id}-panel`} tabIndex={section.key === current.key ? 0 : -1} onKeyDown={event => move(event, i)} onClick={() => setActive(section.key)}>
      {section.label}{section.count !== undefined && <span className={styles.count}>{section.count}</span>}</button>)}</div>
    <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${current.key}`} className={styles.sectionBody}>{current.body}</div>
  </div>;
}

/** Báo cáo của AI trình bày ngay trên trang; bài nguồn nằm ở tab Nguồn để đối chiếu. */
function Report({ analysis, items, kind, product, onTransfer }: { analysis: SourcingAnalysis; items: SourcingItem[]; kind: SourcingRun['kind']; product: string; onTransfer: OnTransfer }) {
  const { report, suppliers, market } = analysis;
  const [copied, setCopied] = useState('');
  if (market) return <MarketView analysis={analysis} market={market} items={items} onTransfer={onTransfer} />;
  const copy = (id: string, text: string) => void navigator.clipboard.writeText(text).then(() => { setCopied(id); setTimeout(() => setCopied(''), 2000); }, () => {});
  const keys = report ? [...reportSources(report), ...analysis.productIdeas.flatMap(idea => idea.sources)] : suppliers ? [...suppliers.suppliers.map(card => card.source), ...[...suppliers.tierMix, ...suppliers.regions].flatMap(point => point.sources)]
    : [...analysis.findings, ...analysis.productIdeas].flatMap(entry => entry.sources);
  const cited = [...new Set(keys)].map(key => items.find(item => item.key === key)).filter((item): item is SourcingItem => !!item);
  const ranked = suppliers ? [...suppliers.suppliers].sort((a, b) => (b.matchScore ?? 0) - (a.matchScore ?? 0)) : [];
  const top = ranked[0];
  const views = items.reduce((sum, item) => sum + (item.metrics?.views ?? 0), 0);
  const ideas = analysis.productIdeas.length > 0 && <ul className={styles.ideas}>{analysis.productIdeas.map((idea, i) => { const item = items.find(entry => entry.key === idea.sources[0]); return <li key={i}><strong>{idea.name}</strong><p>{idea.reason}</p>{item && <span className={styles.actions}><button type="button" className="btn btn-primary btn-sm" onClick={() => onTransfer(item, 'product', idea.name)}>Nhập sản phẩm</button><button type="button" className="btn btn-outline btn-sm" onClick={() => onTransfer(item, 'marketing', idea.name, { section: 'product', index: i, title: `Ý tưởng: ${idea.name}`, lines: [idea.reason] })}>Gửi sang AI Marketing</button></span>}</li>; })}</ul>;
  const sources = kind === 'tiktok' && (!cited.length ? <p className={styles.muted}>Không có kết quả nào đủ liên quan để làm căn cứ.</p> : <ul className={styles.sources}>{cited.map(item => <li key={item.key}>
    <div className={styles.sourceHead}><a href={item.url} target="_blank" rel="noopener noreferrer">{item.title || 'Bài nguồn'}</a><span className={styles.muted}>{metricsText(item.metrics) || 'TikTok'}{!!item.comments?.length && ` · AI đã đọc ${item.comments.length} bình luận`}</span></div>
    <p className={styles.sourceText}>{report?.sourceNotes[item.key] || `${item.text.slice(0, 200)}${item.text.length > 200 ? '…' : ''}`}</p>
    <span className={styles.actions}><button type="button" className="btn btn-outline btn-sm" onClick={() => onTransfer(item, 'product')}>Nhập sản phẩm</button><button type="button" className={styles.link} onClick={() => onTransfer(item, 'marketing')}>Tạo brief Marketing</button></span>
  </li>)}</ul>);
  return <div className={styles.report}>
    <div className={styles.lead}><span>AI tóm tắt</span><p>{analysis.summary}</p></div>
    {report ? <>
      <section className={styles.metrics} aria-label="Thước đo thị trường">
        <div className={styles.metric}><span>Nhiệt độ thị trường</span><strong>{TREND[report.trend.status].label}</strong><em className={styles.badge} data-tone={TREND[report.trend.status].tone}>{report.trend.status === 'peaking' ? 'Tín hiệu mạnh' : report.trend.status === 'early' ? 'Tín hiệu sớm' : 'Chỉ để tham khảo'}</em><p>{report.trend.reason || 'Tín hiệu từ lần quét 7 ngày gần nhất.'} 1 lần quét, chưa phải xu hướng theo thời gian.</p></div>
        <div className={styles.metric}><span>Sức mua thực tế</span><strong>{report.buyingIntent.score === null ? 'Chưa đủ dữ liệu' : `${report.buyingIntent.score} / 10`}</strong>{buyTone(report.buyingIntent.score) && <em className={styles.badge} data-tone={buyTone(report.buyingIntent.score)!.tone}>{buyTone(report.buyingIntent.score)!.label}</em>}<p>{report.buyingIntent.score === null ? 'Chưa có bình luận làm căn cứ.' : `Dựa trên ${number.format(report.commentCount)} bình luận.`} {report.buyingIntent.reason}</p></div>
        <div className={styles.metric}><span>Quy mô dữ liệu</span><strong>{items.length} video</strong><p>{views > 0 ? `${number.format(views)} lượt xem · ` : ''}AI dùng {analysis.relevantCount} video làm căn cứ.</p></div>
      </section>
      <Sections label="Phần của báo cáo" sections={[
        { key: 'sell', label: 'Nên bán gì', count: analysis.productIdeas.length, body: <div className={styles.stack}>
          {ideas || <p className={styles.muted}>AI chưa đề xuất được sản phẩm cụ thể từ lượt quét này.</p>}
          {report.whyNow.length > 0 && <div className={styles.panelBox}><h4>Vì sao đang được quan tâm</h4>{bullets(report.whyNow)}</div>}
        </div> },
        { key: 'buyers', label: 'Khách hàng', body: <div className={styles.stack}>
          <div className={styles.triple}><div><h4>Đặc điểm ăn tiền</h4>{bullets(report.specs)}</div><div><h4>Khách mục tiêu</h4>{bullets(report.audience)}</div><div><h4>Mức giá tâm lý</h4>{bullets(report.price)}</div></div>
          {report.commentCount === 0 && <p className={styles.warning}>Lượt này chưa thu được bình luận nào, nên phần khách thích và khách lo chưa có căn cứ.</p>}
          <div className={styles.versus}><div data-tone="green"><h4>Khách thích</h4>{bullets(report.drivers)}</div><div data-tone="amber"><h4>Khách lo ngại</h4>{bullets(report.hesitations)}</div></div>
        </div> },
        { key: 'content', label: 'Làm nội dung', body: <div className={styles.stack}>
          <p className={styles.muted}>Suy từ caption và bình luận; AI chưa xem hình ảnh hay lời thoại trong video.</p>
          <div className={styles.formula}><div><h4>Cách mở đầu video hút khách (3 giây đầu)</h4>{bullets(report.hooks)}</div><div><h4>Góc quay và bối cảnh</h4>{bullets(report.formats)}</div>
            <div><h4>Từ khóa và hashtag đang có trong dữ liệu</h4>{report.keywords.length + report.hashtags.length ? <p className={styles.kw}>{[...report.keywords.map(point => point.text), ...report.hashtags].map(word => <span key={word}>{word}</span>)}</p> : <p className={styles.muted}>Chưa đủ dữ liệu từ các bài đã quét.</p>}</div></div>
        </div> },
        { key: 'sources', label: 'Nguồn', count: cited.length, body: sources },
      ]} />
    </> : suppliers ? <>
      <section className={styles.metrics} aria-label="Toàn cảnh nguồn cung">
        <div className={styles.metric}><span>Nhà cung cấp phù hợp</span><strong>{suppliers.suppliers.length}</strong><p>Trong {suppliers.collected} trang tìm được.{suppliers.filterNote && ` ${suppliers.filterNote}`}</p></div>
        <div className={styles.metric}><span>Trang đọc được nội dung</span><strong>{suppliers.pagesRead} / {suppliers.collected}</strong><p>Trang còn lại chỉ có mô tả ngắn từ Google.</p></div>
        <div className={styles.metric}><span>Khớp nhu cầu nhất</span><strong>{top ? `${top.matchScore ?? '–'} / 10` : 'Chưa có'}</strong><p>{top ? top.name : 'Chưa có nhà cung cấp đủ căn cứ.'}</p></div>
      </section>
      <Sections label="Phần của báo cáo" sections={[
        { key: 'list', label: 'Nhà cung cấp', count: ranked.length, body: !ranked.length ? <p className={styles.muted}>Không có trang nào đủ căn cứ là nhà cung cấp phù hợp. Thử tên sản phẩm cụ thể hơn.</p> : <ul className={styles.suppliers}>{ranked.map(card => {
          const item = items.find(entry => entry.key === card.source); const phone = card.phones[0];
          const fact = (label: string, value: string) => <div><dt>{label}</dt><dd data-empty={!value || undefined}>{value || 'Chưa công khai'}</dd></div>;
          return <li key={card.source} className={styles.supplier}>
            <div className={styles.supplierHead}><div><strong>{card.name}</strong><span className={styles.muted}>{TIER_LABEL[card.tier]}{item && ` · ${host(item.url)}`}</span></div>
              <span className={styles.score} data-tone={(card.matchScore ?? 0) >= 7 ? 'green' : (card.matchScore ?? 0) >= 4 ? 'amber' : 'muted'}><span><b>{card.matchScore ?? '–'}</b>/10</span><small>khớp nhu cầu</small></span></div>
            <dl className={styles.facts}>{fact('MOQ', card.moq)}{fact('Giá sỉ', card.price)}{fact('Khu vực', card.address)}{fact('Liên hệ', card.phones.join(' · '))}</dl>
            {card.strengths && <p className={styles.strengths}>{card.strengths}</p>}
            {card.greenFlags.length + card.redFlags.length > 0 && <ul className={styles.flags}>{card.greenFlags.slice(0, 2).map((flag, i) => <li key={`g${i}`} className={styles.badge} data-tone="green">✓ {flag}</li>)}{card.redFlags.map((flag, i) => <li key={`r${i}`} className={styles.badge} data-tone="amber">! {flag}</li>)}</ul>}
            <div className={styles.actions}>
              {item && <button type="button" className="btn btn-primary btn-sm" onClick={() => onTransfer(item, 'product', product || undefined)}>Nhập sản phẩm</button>}
              {phone && <button type="button" className="btn btn-outline btn-sm" onClick={() => copy(card.source, phone)}>{copied === card.source ? 'Đã sao chép' : 'Sao chép Zalo / SĐT'}</button>}
              {item && <a className="btn btn-outline btn-sm" href={item.url} target="_blank" rel="noopener noreferrer">Mở website</a>}
            </div>
          </li>; })}</ul> },
        { key: 'contact', label: 'Liên hệ xưởng', body: ranked.length > 0 && <div className={styles.stack}>
          {suppliers.message && <div className={styles.message}><h4>Tin nhắn mở lời</h4><p>{suppliers.message}</p><button type="button" className="btn btn-outline btn-sm" onClick={() => copy('message', suppliers.message)}>{copied === 'message' ? 'Đã sao chép' : 'Sao chép mẫu tin nhắn'}</button></div>}
          {ranked.filter(card => card.questions.length > 0).map(card => <div key={card.source} className={styles.panelBox}><h4>Nên hỏi {card.name}</h4><ol className={styles.bullets}>{card.questions.map((question, i) => <li key={i}>{question}</li>)}</ol></div>)}
        </div> },
        { key: 'overview', label: 'Toàn cảnh nguồn cung', body: (suppliers.tierMix.length > 0 || suppliers.regions.length > 0) && <div className={styles.versus}><div><h4>Loại hình nguồn hàng</h4>{bullets(suppliers.tierMix)}</div><div><h4>Khu vực tập trung</h4>{bullets(suppliers.regions)}</div></div> },
      ]} />
    </> : <>
      {analysis.findings.length > 0 && <section className={styles.panelBox}><h4>Nhận định từ dữ liệu</h4><ul className={styles.bullets}>{analysis.findings.map((finding, i) => <li key={i}><strong>{finding.title}</strong><p>{finding.detail}</p></li>)}</ul></section>}
      {ideas}
    </>}
    <Caveats list={analysis.caveats} />
    <p className={styles.footnote}>AI phân tích lúc {when(analysis.createdAt)}. AI có thể sai, hãy kiểm tra lại trước khi nhập hàng hoặc đăng bài.</p>
  </div>;
}

const IMPACT: Record<NewsImpact, { label: string; tone: string }> = { opportunity: { label: 'Cơ hội', tone: 'green' }, risk: { label: 'Rủi ro', tone: 'red' }, neutral: { label: 'Cần biết', tone: 'muted' } };
const FORMAT: Record<ContentFormat, string> = { post: 'Bài đăng Facebook', video: 'Video ngắn', infographic: 'Infographic', blog: 'Bài blog' };
const dayText = (date: string, daysLeft: number) => `${date.split('-').reverse().join('/')}${daysLeft > 0 ? ` · còn ${daysLeft} ngày` : daysLeft === 0 ? ' · hôm nay' : ''}`;

/** Báo cáo theo dõi thị trường: "shop nên làm gì" trước, rồi tin tức, dịp, đối thủ, nguồn. */
function MarketView({ analysis, market, items, onTransfer }: { analysis: SourcingAnalysis; market: MarketReport; items: SourcingItem[]; onTransfer: OnTransfer }) {
  const find = (sources: string[]) => sources.map(key => items.find(item => item.key === key)).filter((item): item is SourcingItem => !!item);
  const links = (sources: string[]) => { const found = find(sources); return found.length > 0 && <span className={styles.srcLinks}>Nguồn: {found.slice(0, 3).map((item, i) => <a key={item.key} href={item.url} target="_blank" rel="noopener noreferrer">{i > 0 && ', '}{host(item.url)}</a>)}</span>; };
  const risks = market.news.filter(news => news.impact === 'risk').length, chances = market.news.filter(news => news.impact === 'opportunity').length;
  const cited = find([...new Set([...market.news, ...market.competitors, ...market.trends, ...market.contentIdeas, ...market.occasions].flatMap(entry => entry.sources))]);
  return <div className={styles.report}>
    <div className={styles.lead}><span>AI tóm tắt</span><p>{analysis.summary}</p></div>
    <section className={styles.metrics} aria-label="Tóm tắt">
      <div className={styles.metric}><span>Tín hiệu tin tức</span><strong>{market.news.length} tin</strong><p className={styles.signals}><em className={styles.badge} data-tone="green">{chances} cơ hội</em><em className={styles.badge} data-tone="red">{risks} rủi ro</em></p></div>
      <div className={styles.metric}><span>Dịp gần nhất</span><strong>{market.occasions[0]?.name ?? 'Chưa có'}</strong><p>{market.occasions[0] ? dayText(market.occasions[0].date, market.occasions[0].daysLeft) : 'Không có dịp trong 60 ngày tới.'}</p></div>
      <div className={styles.metric}><span>Ý tưởng nội dung</span><strong>{market.contentIdeas.length}</strong><p>Gửi sang AI Marketing thành brief nháp.</p></div>
    </section>
    <Sections label="Phần của báo cáo" sections={[
      { key: 'ideas', label: 'Nên làm ngay', count: market.contentIdeas.length, body: market.contentIdeas.length ? <ul className={styles.ideas}>{market.contentIdeas.map((idea, i) => { const source = find(idea.sources)[0] ?? null; return <li key={i}>
        <span className={styles.ideaMeta}><em className={styles.badge} data-tone="green">{FORMAT[idea.format]}</em>{idea.occasion && <em className={styles.badge} data-tone="amber">{idea.occasion}</em>}</span>
        <strong>{idea.title}</strong><p>{idea.angle}</p>
        {idea.hook && <p className={styles.hook}>“{idea.hook}”</p>}
        {idea.audience && <p>Khách nhắm tới: {idea.audience}</p>}
        {idea.keywords.length > 0 && <p className={styles.kw}>{idea.keywords.map(keyword => <span key={keyword}>{keyword}</span>)}</p>}
        <span className={styles.actions}><button type="button" className="btn btn-primary btn-sm" onClick={() => onTransfer(source, 'marketing', undefined, { section: 'content', index: i, title: `${FORMAT[idea.format]}: ${idea.title}`, lines: [idea.angle, idea.hook && `Mở đầu: ${idea.hook}`, idea.keywords.length ? `Từ khóa: ${idea.keywords.join(', ')}` : '', idea.occasion && `Dịp: ${idea.occasion}`].filter(Boolean) })}>Gửi sang AI Marketing</button>{links(idea.sources)}</span>
      </li>; })}</ul> : <p className={styles.muted}>Chưa đủ dữ liệu để đề xuất nội dung. Thử chọn dịp sắp tới hoặc mở rộng khoảng thời gian.</p> },
      { key: 'news', label: 'Tin tức', count: market.news.length, body: market.news.length ? <ul className={styles.feed}>{market.news.map((news, i) => <li key={i}>
        <span className={styles.badge} data-tone={IMPACT[news.impact].tone}>{IMPACT[news.impact].label}</span>
        <div><strong>{news.title}</strong><p>{news.detail}</p>{news.action && <p className={styles.todo}><b>Shop nên:</b> {news.action}</p>}{links(news.sources)}</div>
      </li>)}</ul> : <p className={styles.muted}>Không có tin nào đủ liên quan trong khoảng thời gian đã chọn.</p> },
      { key: 'occasions', label: 'Dịp bán hàng', count: market.occasions.length, body: market.occasions.length > 0 && <ul className={styles.feed}>{market.occasions.map(occasion => <li key={occasion.name}><span className={styles.badge} data-tone="amber">{dayText(occasion.date, occasion.daysLeft)}</span><div><strong>{occasion.name}</strong><p>{occasion.angle}</p>{links(occasion.sources)}</div></li>)}</ul> },
      { key: 'rivals', label: 'Đối thủ', count: market.competitors.length, body: <div className={styles.stack}>
        {market.competitorsTracked.length > 0 && <p className={styles.muted}>Đang theo dõi: {market.competitorsTracked.join(' · ')}</p>}
        {market.competitors.length ? <ul className={styles.feed}>{market.competitors.map((rival, i) => <li key={i} className={styles.rival}><div><strong>{rival.name}</strong><p>{rival.activity}</p>{rival.takeaway && <p className={styles.todo}><b>Học được:</b> {rival.takeaway}</p>}{links(rival.sources)}</div></li>)}</ul> : <p className={styles.muted}>{market.competitorsTracked.length ? 'Chưa thấy hoạt động mới của đối thủ. Fanpage ít được Google cập nhật, thử thêm link website.' : 'Thêm đối thủ ở ô Đối thủ phía trên để theo dõi.'}</p>}
      </div> },
      { key: 'trends', label: 'Xu hướng & từ khóa', body: (market.trends.length > 0 || market.keywords.length > 0) && <div className={styles.versus}><div><h4>Xu hướng</h4>{bullets(market.trends)}</div><div><h4>Từ khóa nên dùng khi viết bài</h4>{market.keywords.length ? <p className={styles.kw}>{market.keywords.map(keyword => <span key={keyword}>{keyword}</span>)}</p> : <p className={styles.muted}>Chưa đủ dữ liệu.</p>}</div></div> },
      { key: 'sources', label: 'Nguồn', count: cited.length, body: cited.length > 0 && <ul className={styles.sources}>{cited.map(item => <li key={item.key}><div className={styles.sourceHead}><a href={item.url} target="_blank" rel="noopener noreferrer">{item.title || host(item.url)}</a><span className={styles.muted}>{host(item.url)}</span></div>{item.text && <p className={styles.sourceText}>{item.text.slice(0, 240)}</p>}</li>)}</ul> },
    ]} />
    <Caveats list={analysis.caveats} />
    <p className={styles.footnote}>AI phân tích lúc {when(analysis.createdAt)}. AI có thể sai, hãy mở nguồn để kiểm tra trước khi đăng bài hoặc ra quyết định.</p>
  </div>;
}

/** Ngăn kéo bên phải: điền sẵn từ báo cáo, lưu xong vẫn ở lại trang kết quả. */
function Transfer({ item, runId, kind, name: suggested, idea, industry, busy, error, work, onClose, onDone }: TransferState & { industry: string; busy: boolean; error: string; work: (fn: () => Promise<void>) => Promise<void>; onClose: () => void; onDone: (notice: Notice) => void }) {
  const first = useRef<HTMLInputElement>(null), panel = useRef<HTMLElement>(null);
  const [sku, setSku] = useState('');
  const [name, setName] = useState((suggested || item?.title || '').slice(0, 500));
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState(''); // do shop tự viết: văn bản cào về không đi thẳng vào danh mục mà AI Chat đọc
  const [done, setDone] = useState<Notice>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    (first.current ?? panel.current)?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); close.current(); return; }
      if (event.key !== 'Tab') return;
      const controls = Array.from(panel.current?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled)') ?? []);
      const firstControl = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === firstControl) { event.preventDefault(); last?.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); firstControl?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); if (previous?.isConnected) previous.focus(); };
  }, []);
  return <div className={styles.backdrop} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <aside ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={kind === 'product' ? 'Nhập sản phẩm mới' : 'Gửi sang AI Marketing'} className={styles.drawer}>
      <header className={styles.drawerHead}><h2>{kind === 'product' ? 'Nhập sản phẩm mới' : 'Gửi sang AI Marketing'}</h2><button type="button" className="btn btn-text btn-sm" onClick={onClose}>Đóng</button></header>
      <p className={styles.muted}>Nguồn: {item ? <a href={item.url} target="_blank" rel="noopener noreferrer">{item.title || host(item.url)}</a> : 'lịch dịp bán hàng của Tendly'}</p>
      {done ? <div className={styles.drawerDone} role="status"><p>{done.message}</p><div className={styles.actions}>{done.href && <Link className="btn btn-outline btn-sm" href={done.href}>{done.label}</Link>}<button type="button" className="btn btn-primary btn-sm" onClick={onClose}>Đóng</button></div></div> : <form onSubmit={e => { e.preventDefault(); void work(async () => {
        if (kind === 'marketing' && idea) {
          const view = await marketingWorkspaceClient.read();
          await marketingWorkspaceClient.act(view.revision, 'sourcingIdea', { runId, idea: { section: idea.section, index: idea.index }, confirmed: true, knowledge: currentAiKnowledge() });
          const result = { message: 'Đã tạo brief nháp trong Marketing, có sẵn thông điệp, đối tượng và từ khóa. Chọn sản phẩm rồi duyệt để AI viết bài.', href: '/marketing?tab=campaigns', label: 'Mở Marketing' }; setDone(result); onDone(result);
          return;
        }
        if (!item) throw new Error('Không có bài nguồn để nhập.');
        const query = new URLSearchParams({ run: runId, item: item.key });
        const { item: source }: { item: SourcingItem } = await (await dashboardRequest(`/api/sourcing/requests?${query}`)).json();
        if (kind === 'product') {
          await productApi.importSourced({ sku, name, price: Number(price), qty: 0, stockKnown: false, material: '', emoji: '📦', category: industry, sizes: [], colors: [], sourceName: source.source, sourceUrl: source.url, sourceUpdatedAt: source.collectedAt, description: description.trim() });
          const result = { message: 'Đã thêm sản phẩm mới. Nhập tồn kho và kiểm tra thông tin trong FAQ và sản phẩm.', href: '/cai-dat?tab=products', label: 'Mở danh mục' }; setDone(result); onDone(result);
        } else {
          const view = await marketingWorkspaceClient.read();
          await marketingWorkspaceClient.act(view.revision, 'sourcingIdea', { runId, itemKey: item.key, confirmed: true, knowledge: currentAiKnowledge() });
          const result = { message: 'Đã tạo brief nháp trong Marketing.', href: '/marketing?tab=campaigns', label: 'Mở Marketing' }; setDone(result); onDone(result);
        }
      }); }}>
        <fieldset className={styles.drawerFields} disabled={busy}>
          {error && <p role="alert" className={styles.error}>{error}</p>}
          {kind === 'product' ? <><label className={styles.field}>Mã SKU mới<input ref={first} required maxLength={100} value={sku} onChange={e => setSku(e.target.value)} /></label>
            <label className={styles.field}>Tên sản phẩm<input required maxLength={500} value={name} onChange={e => setName(e.target.value)} /></label>
            <label className={styles.field}>Giá bán dự kiến (đ)<input type="number" min="0" max="1000000000" required value={price} onChange={e => setPrice(e.target.value)} /></label>
            <label className={styles.field}>Mô tả sản phẩm (tự viết, có thể để trống)<textarea rows={3} maxLength={2000} value={description} onChange={e => setDescription(e.target.value)} /><small>AI Chat sẽ đọc phần này.</small></label>
            <p className={styles.muted}>Ngành hàng: {industry} · Tồn kho chưa xác nhận, lượng ban đầu 0 · Giá nhập, size, màu chưa có nguồn.</p></>
            : idea ? <div className={styles.briefPreview}><strong>{idea.title}</strong>{idea.lines.map((line, i) => <p key={i}>{line}</p>)}<p className={styles.muted}>Brief nháp được điền sẵn từ báo cáo. Sản phẩm đang bán và ưu đãi chưa chọn; shop hoàn thiện rồi duyệt.</p></div>
            : <p>Tên brief: Ý tưởng: {item?.title}<br /><span className={styles.muted}>Sản phẩm đang bán và ưu đãi chưa chọn. Brief ở trạng thái nháp, chờ shop hoàn thiện và duyệt.</span></p>}
          <div className={styles.actions}><button type="submit" className="btn btn-primary">{kind === 'product' ? 'Lưu vào danh mục sản phẩm' : 'Tạo brief nháp'}</button><button type="button" className="btn btn-outline" onClick={onClose}>Hủy</button></div>
        </fieldset>
      </form>}
    </aside>
  </div>;
}
