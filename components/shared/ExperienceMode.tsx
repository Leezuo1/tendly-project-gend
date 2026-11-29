'use client';

import { useId, type ReactNode } from 'react';
import { useExperienceMode } from '@/lib/hooks/useExperienceMode';
import type { ExperienceMode } from '@/lib/services/experienceMode';
import styles from './experience-mode.module.css';

const OPTIONS: { mode: ExperienceMode; label: string; hint: string }[] = [
  { mode: 'basic', label: 'Cơ bản', hint: 'Chỉ những gì cần để dùng ngay, bấm vài cái là chạy.' },
  { mode: 'advanced', label: 'Nâng cao', hint: 'Mở toàn bộ tùy chỉnh: quy tắc AI, bộ lọc, chính sách, chi tiết chiến dịch.' },
];

/** Nút chuyển chế độ. compact: dùng ở sidebar; card: thẻ giải thích trong Cài đặt. */
export function ModeSwitch({ variant = 'compact' }: { variant?: 'compact' | 'card' }) {
  const { mode, setMode } = useExperienceMode();
  const id = useId();
  const group = <div className={styles.segment} role="radiogroup" aria-labelledby={id}>
    {OPTIONS.map(option => <button key={option.mode} type="button" role="radio" aria-checked={mode === option.mode} title={option.hint} onClick={() => setMode(option.mode)}>
      {option.label}{option.mode === 'advanced' && <span className={styles.pro}>Pro</span>}
    </button>)}
  </div>;
  if (variant === 'compact') return <div className={styles.compact}><span id={id} className={styles.caption}>Chế độ sử dụng</span>{group}</div>;
  return <section className={`card ${styles.card}`} aria-labelledby={id}>
    <div className={styles.cardHead}><div><h2 id={id}>Chế độ sử dụng</h2><p>Áp dụng cho cả shop trên trình duyệt này. Đổi lúc nào cũng được, dữ liệu đã nhập không mất.</p></div>{group}</div>
    <ul className={styles.compare}>{OPTIONS.map(option => <li key={option.mode} data-active={mode === option.mode}>
      <strong>{option.label}{option.mode === 'advanced' && <span className={styles.pro}>Pro</span>}</strong>
      <p>{option.hint}</p>
      <p className={styles.who}>{option.mode === 'basic' ? 'Dành cho shop mới, ít thời gian cấu hình.' : 'Dành cho shop muốn tinh chỉnh sâu hoặc có người phụ trách vận hành.'}</p>
    </li>)}</ul>
  </section>;
}

/** Dòng gợi ý ở chế độ cơ bản: cho biết đang ẩn gì và mở nhanh chế độ nâng cao. */
export function AdvancedHint({ children }: { children: ReactNode }) {
  const { advanced, setMode } = useExperienceMode();
  if (advanced) return null;
  return <p className={styles.hint}><span>{children}</span><button type="button" className={styles.link} onClick={() => setMode('advanced')}>Bật chế độ nâng cao</button></p>;
}

/** Chỉ hiển thị nội dung ở chế độ nâng cao. */
export function AdvancedOnly({ children }: { children: ReactNode }) {
  const { advanced } = useExperienceMode();
  return advanced ? <>{children}</> : null;
}
