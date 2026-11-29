'use client';

import Link from 'next/link';
import { useId, type ReactNode } from 'react';
import { useExperienceMode } from '@/lib/hooks/useExperienceMode';
import type { ExperienceMode } from '@/lib/services/experienceMode';
import styles from './experience-mode.module.css';

const OPTIONS: { mode: ExperienceMode; label: string; hint: string; who: string }[] = [
  { mode: 'basic', label: 'Cơ bản', hint: 'Màn hình gọn: bật/tắt AI, điền vài ô là chạy. Mọi quy tắc dùng mặc định của Tendly.', who: 'Hợp với shop mới, ít thời gian cấu hình.' },
  { mode: 'advanced', label: 'Nâng cao', hint: 'Đầy đủ tùy chỉnh: quy tắc từng AI và từng kênh, bộ lọc, chính sách livestream, chi tiết brief.', who: 'Hợp với shop muốn tinh chỉnh sâu hoặc có người lo vận hành.' },
];
/** Nơi duy nhất đổi chế độ: thẻ trong Cài đặt > Tài khoản. */
export const MODE_SETTINGS_HREF = '/cai-dat?tab=account#che-do-su-dung';

/** Thẻ chọn chế độ trong Cài đặt: bấm thẳng vào ô của chế độ muốn dùng. */
export function ModeSwitch() {
  const { mode, setMode } = useExperienceMode();
  const id = useId();
  return <section id="che-do-su-dung" className={`card ${styles.card}`} aria-labelledby={id}>
    <div className={styles.cardHead}><h2 id={id}>Chế độ sử dụng</h2><p>Mỗi chế độ là một giao diện riêng. Đổi lúc nào cũng được, dữ liệu đã nhập không mất.</p></div>
    <div className={styles.options} role="radiogroup" aria-labelledby={id}>{OPTIONS.map(option => <button key={option.mode} type="button" role="radio"
      aria-checked={mode === option.mode} className={styles.option} onClick={() => setMode(option.mode)}>
      <span className={styles.optionHead}><span className={styles.radio} aria-hidden="true" /><strong>{option.label}</strong>{option.mode === 'advanced' && <span className={styles.pro}>Pro</span>}{mode === option.mode && <span className={styles.current}>Đang dùng</span>}</span>
      <span className={styles.optionText}>{option.hint}</span>
      <span className={styles.who}>{option.who}</span>
    </button>)}</div>
  </section>;
}

/** Dòng gợi ý ở chế độ cơ bản: cho biết đang ẩn gì và dẫn tới Cài đặt để đổi chế độ. */
export function AdvancedHint({ children }: { children: ReactNode }) {
  const { advanced } = useExperienceMode();
  if (advanced) return null;
  return <p className={styles.hint}><span>{children}</span><Link className={styles.link} href={MODE_SETTINGS_HREF}>Bật Nâng cao trong Cài đặt</Link></p>;
}

/** Chỉ hiển thị nội dung ở chế độ nâng cao. */
export function AdvancedOnly({ children }: { children: ReactNode }) {
  const { advanced } = useExperienceMode();
  return advanced ? <>{children}</> : null;
}
