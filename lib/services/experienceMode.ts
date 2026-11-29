/**
 * Chế độ sử dụng của chủ shop: "cơ bản" chỉ hiện những gì cần để dùng ngay, "nâng cao" mở toàn bộ tùy chỉnh
 * (quy tắc AI, bộ lọc, chính sách livestream, chi tiết brief…). Đây là tùy chọn hiển thị, không phải phân quyền:
 * dữ liệu đã lưu ở chế độ nâng cao vẫn được dùng khi chuyển về cơ bản.
 */
export type ExperienceMode = 'basic' | 'advanced';
export const DEFAULT_EXPERIENCE_MODE: ExperienceMode = 'basic';
const KEY = 'tendly.ui.experienceMode.v1';
const EVENT = 'tendly:experience-mode';

// Dự phòng khi trình duyệt chặn localStorage: lựa chọn vẫn có tác dụng trong phiên hiện tại.
let fallback: ExperienceMode = DEFAULT_EXPERIENCE_MODE;
export function readExperienceMode(): ExperienceMode {
  try { const saved = localStorage.getItem(KEY); return saved === 'advanced' || saved === 'basic' ? saved : fallback; }
  catch { return fallback; }
}
export function saveExperienceMode(mode: ExperienceMode) {
  fallback = mode;
  try { localStorage.setItem(KEY, mode); } catch { /* dùng giá trị dự phòng */ }
  window.dispatchEvent(new Event(EVENT));
}
export const experienceModeSnapshot = readExperienceMode;
export function subscribeExperienceMode(callback: () => void) {
  const onStorage = (event: StorageEvent) => { if (event.key === KEY) callback(); };
  window.addEventListener(EVENT, callback); window.addEventListener('storage', onStorage);
  return () => { window.removeEventListener(EVENT, callback); window.removeEventListener('storage', onStorage); };
}
