import React, { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  MessageSquare,
  FileText,
  UserCheck,
  LogOut,
  Menu,
  X,
  ExternalLink
} from 'lucide-react';
import { PSYCHOLOGY_PORTAL_FULL_NAME } from '@shared/constants';
import { useAuth } from '../auth/AuthContext';
import { PortalNotificationsBell } from './PortalNotificationsBell';
import { SpecialistCallListener } from './SpecialistCallListener';
import { OpsPwaControls } from './OpsPwaControls';
import { SpecialistGuard } from './RoleGuard';

const SPECIALIST_NAV = [
  { to: '/chuyen-vien', label: 'Bảng điều phối', icon: LayoutDashboard, end: true },
  { to: '/chuyen-vien/sessions', label: 'Phiên tư vấn 1-1', icon: MessageSquare },
  { to: '/chuyen-vien/tickets', label: 'Phiếu hỗ trợ', icon: FileText },
  { to: '/chuyen-vien/profile', label: 'Trạng thái & Hồ sơ', icon: UserCheck }
];

export function SpecialistShell({ children }: { children: React.ReactNode }) {
  const { session, logoutMindCare } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      <OpsPwaControls portal="specialist" showControls={false} />
      <SpecialistGuard>
        <div className="min-h-screen bg-[#f1f5f9] font-sans lg:grid lg:grid-cols-[260px_1fr]">
        {/* Mobile Header */}
        <header className="yts-admin-sidebar flex items-center justify-between gap-2 px-4 py-3.5 lg:hidden">
          <div className="min-w-0">
            <p className="font-display text-base font-extrabold text-white">TÂM LÝ HỌC ĐƯỜNG</p>
            <p className="truncate text-[11px] font-medium text-slate-300 uppercase">
              Cổng Chuyên viên · THPT Võ Thị Sáu
            </p>
          </div>
          <div className="flex items-center gap-2">
            <PortalNotificationsBell role="SPECIALIST" tone="dark" />
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={mobileOpen ? 'Đóng menu chuyên viên' : 'Mở menu chuyên viên'}
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-white/20 p-2 text-white"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </header>

        {/* Sidebar */}
        <aside
          className={`yts-admin-sidebar flex-col justify-between p-5 lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-y-auto ${
            mobileOpen ? 'flex' : 'hidden'
          }`}
        >
          <div>
            <div className="mb-6 hidden text-center lg:block">
              <h2 className="font-display text-xl font-extrabold tracking-wide text-white">
                Y TẾ SỐ
              </h2>
              <p className="mt-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Tổ Tư vấn Tâm lý · THPT Võ Thị Sáu
              </p>
            </div>

            <div className="mb-6 rounded-xl border border-white/10 bg-white/5 p-3.5 text-center">
              <p className="text-xs font-semibold text-sky-300">Chuyên viên Tâm lý</p>
              <p className="mt-1 font-display text-sm font-bold text-white">
                {session?.displayName}
              </p>
              {session?.emailMasked && (
                <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                  {session.emailMasked}
                </p>
              )}
            </div>

            <nav aria-label="Điều hướng chuyên viên" className="space-y-2">
              {SPECIALIST_NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `yts-admin-tab-btn ${isActive ? 'active' : ''}`
                  }
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              ))}

              <div className="pt-4">
                <p className="mb-2 px-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                  Liên kết nhanh
                </p>
                <Link to="/articles" className="yts-admin-tab-btn">
                  <ExternalLink className="h-4 w-4 shrink-0" />
                  <span>Thư viện tâm lý</span>
                </Link>
              </div>
            </nav>
          </div>

          <div className="mt-8 space-y-3 border-t border-white/10 pt-4">
            <OpsPwaControls portal="specialist" variant="sidebar" registerPwa={false} />
            <button
              type="button"
              onClick={() => void logoutMindCare()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/60 bg-rose-500/10 px-4 py-2.5 text-sm font-semibold text-rose-300 transition hover:bg-rose-500/20"
            >
              <LogOut className="h-4 w-4" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </aside>

        <main className="min-w-0 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto w-full max-w-[1440px]">
            <div className="mb-5 hidden items-center justify-between gap-4 border-b border-slate-200/80 pb-3 lg:flex">
              <p className="text-xs font-semibold text-slate-500">
                {PSYCHOLOGY_PORTAL_FULL_NAME} · Cổng Chuyên viên
              </p>
              <div className="flex items-center gap-2.5">
                <OpsPwaControls portal="specialist" registerPwa={false} />
                <PortalNotificationsBell role="SPECIALIST" />
              </div>
            </div>
            <SpecialistCallListener />
            {children}
          </div>
        </main>
      </div>
      </SpecialistGuard>
    </>
  );
}
