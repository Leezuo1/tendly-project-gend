'use client';

import React, { useId, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DashboardTab } from '@/lib/types/dashboard';
import { useFacebookPage } from '@/lib/hooks/useFacebookPage';
import { useUnrepliedCount } from '@/lib/hooks/useUnrepliedCount';
import { CustomerAvatar } from '@/components/features/inbox/CustomerAvatar';
import { useAppSecurity } from '@/lib/hooks/useAppSecurity';
import styles from './sidebar.module.css';
import { IconChevrons } from '@/components/ui/Icons';
import { ModeSwitch } from '@/components/shared/ExperienceMode';

export interface SidebarProps {
  currentPath?: 'tong-quan' | 'marketing' | 'livestream' | 'hop-thoai' | 'cau-hinh-ai' | 'cai-dat' | 'smart-sourcing' | 'quan-tri';
  activeTab?: DashboardTab;
  setActiveTab?: (tab: DashboardTab) => void;
  onToast: (msg: string) => void;
}

export function Sidebar({
  currentPath = 'tong-quan',
  activeTab,
  setActiveTab,
  onToast,
}: SidebarProps) {
  const { session, logout } = useAppSecurity();
  const [collapsed, setCollapsed] = useState(false);
  const navigationId = useId();
  const router = useRouter();
  const page = useFacebookPage();
  const unrepliedCount = useUnrepliedCount();
  const isTongQuan = currentPath === 'tong-quan';
  const isMarketing = currentPath === 'marketing';
  const isLivestream = currentPath === 'livestream';
  const isHopThoai = currentPath === 'hop-thoai';
  const isCauHinhAi = currentPath === 'cau-hinh-ai';
  const isCaiDat = currentPath === 'cai-dat';

  return (
    <aside className={`sidebar ${styles.sidebar}`} aria-label="Điều hướng Tendly" data-collapsed={collapsed}>
      <div className="brand">
        <Link href="/" title="Trang chủ Tendly">
          <img src="/tendly-logo.png" alt="Tendly" />
        </Link>
      </div>

      <div className="nav-group" id={navigationId} data-admin={session.role === 'admin'}>
        {/* Tổng quan */}
        {isTongQuan ? (
          <button
            type="button"
            data-nav="overview"
            className={`nav-item ${activeTab ? 'active' : ''}`}
            onClick={() => setActiveTab && setActiveTab('overview')}
          >
            <svg viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="7" height="9" rx="1.5"></rect>
              <rect x="14" y="3" width="7" height="5" rx="1.5"></rect>
              <rect x="14" y="12" width="7" height="9" rx="1.5"></rect>
              <rect x="3" y="16" width="7" height="5" rx="1.5"></rect>
            </svg>
            <span>Tổng quan</span>
          </button>
        ) : (
          <Link href="/tong-quan" className="nav-item" data-nav="overview">
            <svg viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="7" height="9" rx="1.5"></rect>
              <rect x="14" y="3" width="7" height="5" rx="1.5"></rect>
              <rect x="14" y="12" width="7" height="9" rx="1.5"></rect>
              <rect x="3" y="16" width="7" height="5" rx="1.5"></rect>
            </svg>
            <span>Tổng quan</span>
          </Link>
        )}

        {/* Hộp thoại */}
        <Link
          href="/hop-thoai"
          className={`nav-item ${isHopThoai ? 'active' : ''}`}
        >
          <svg viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
          </svg>
          <span>Hộp thoại</span>
          {unrepliedCount > 0 && <span className="nav-badge" aria-live="polite" aria-label={`${unrepliedCount} hội thoại chưa trả lời`}>{unrepliedCount}</span>}
        </Link>

        {/* Marketing */}
        <Link
          href="/marketing"
          className={`nav-item ${isMarketing ? 'active' : ''}`}
        >
          <svg viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 11v2a1 1 0 0 0 1 1h2l4 4V6L6 10H4a1 1 0 0 0-1 1z"></path>
            <path d="M15 8a4 4 0 0 1 0 8"></path>
            <path d="M18 5a8 8 0 0 1 0 14"></path>
          </svg>
          <span>Marketing</span>
        </Link>

        {/* Livestream */}
        <Link
          href="/livestream"
          className={`nav-item ${isLivestream ? 'active' : ''}`}
        >
          <svg viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="2"></circle>
            <path d="M16.24 7.76a6 6 0 0 1 0 8.49"></path>
            <path d="M7.76 16.24a6 6 0 0 1 0-8.49"></path>
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
            <path d="M4.93 19.07a10 10 0 0 1 0-14.14"></path>
          </svg>
          <span>Live<wbr />stream</span>
        </Link>

        <Link href="/smart-sourcing" className={`nav-item ${currentPath === 'smart-sourcing' ? 'active' : ''}`}
          aria-label="Smart Sourcing" aria-current={currentPath === 'smart-sourcing' ? 'page' : undefined} title="Smart Sourcing">
          <svg viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="10.5" cy="10.5" r="7.5" /><path d="m16 16 5 5M7 12l3-3 3 1 2-3" />
          </svg>
          <span>Smart Sourcing</span>
        </Link>

        {/* Cấu hình AI */}
        <Link
          href="/cau-hinh-ai"
          className={`nav-item ${isCauHinhAi ? 'active' : ''}`}
          aria-current={isCauHinhAi ? 'page' : undefined}
        >
          <svg viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3v3M12 18v3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M3 12h3M18 12h3M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"></path>
            <circle cx="12" cy="12" r="3.5"></circle>
          </svg>
          <span>Cấu hình AI</span>
        </Link>

        {session.role === 'admin' && <Link href="/quan-tri" className={`nav-item ${currentPath === 'quan-tri' ? 'active' : ''}`} aria-label="Quản trị bảo mật" title="Quản trị bảo mật"><svg viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 8 4v6c0 5-8 8-8 8s-8-3-8-8V7l8-4Z" /><path d="m8 12 3 3 5-6" /></svg><span>Quản trị bảo mật</span></Link>}
        {/* Cài đặt */}
        <Link
          href="/cai-dat"
          className={`nav-item ${isCaiDat ? 'active' : ''}`}
        >
          <svg viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3"></circle>
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
          </svg>
          <span>Cài đặt</span>
        </Link>
      </div>
      <button type="button" className={styles.toggle} aria-label={collapsed ? 'Hiện menu' : 'Ẩn menu'} title={collapsed ? 'Hiện menu' : 'Ẩn menu'} aria-expanded={!collapsed} aria-controls={navigationId} onClick={() => setCollapsed(value => !value)}><IconChevrons style={{ transform: `rotate(${collapsed ? 90 : -90}deg)` }} /></button>

      <ModeSwitch />
      <div className="sidebar-foot">
        <CustomerAvatar className="avatar-sm" name={page.name} url={page.avatarUrl}
          initials={page.name.split(/\s+/).filter(Boolean).slice(-2).map((part) => Array.from(part)[0]).join('').toUpperCase()} />
        <div className="who" style={{ minWidth: 0, flex: 1 }}>
          <div className="name" title={page.name} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{page.name}</div>
          <div className="role">{page.name ? 'Facebook Page' : ''}</div>
        </div>

        <Link
          href="/"
          className="logout-btn"
          title="Đăng xuất"
          onClick={async event => { event.preventDefault(); try { await logout(); router.replace('/dang-nhap'); } catch { onToast('Chưa đăng xuất được. Vui lòng thử lại.'); } }}
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
        </Link>
      </div>
    </aside>
  );
}
