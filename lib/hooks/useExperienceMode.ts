'use client';

import { useSyncExternalStore } from 'react';
import { DEFAULT_EXPERIENCE_MODE, experienceModeSnapshot, saveExperienceMode, subscribeExperienceMode, type ExperienceMode } from '@/lib/services/experienceMode';

/** Chế độ cơ bản / nâng cao. Server và lúc hydrate luôn là cơ bản, đọc lựa chọn đã lưu sau khi mount. */
export function useExperienceMode() {
  const mode = useSyncExternalStore(subscribeExperienceMode, experienceModeSnapshot, () => DEFAULT_EXPERIENCE_MODE);
  return { mode, advanced: mode === 'advanced', setMode: (next: ExperienceMode) => saveExperienceMode(next) };
}
