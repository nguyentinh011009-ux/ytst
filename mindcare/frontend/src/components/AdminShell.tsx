import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  FileText,
  Settings,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  ArrowLeft,
  Shield
} from 'lucide-react';
import { PSYCHOLOGY_PORTAL_FULL_NAME } from '@shared/constants';
import { useAuth } from '../auth/AuthContext';
import { resolveYtsRootPath } from '../config/runtime';
import { PortalNotificationsBell } from './PortalNotificationsBell';
import { OpsPwaControls } from './OpsPwaControls';
import { AdminGuard } from './RoleGuard';

const ADMIN_NAV = [
  { to: '/admin', label: 'Bảng điều khiển', icon: LayoutDashboard, end: true },
  { to: '/admin/specialists', label: 'Chuyên viên tâm lý', icon: Users },
  { to: '/admin/tickets', label: 'Điều phối phiếu', icon: FileText },
  { to: '/admin/settings', label: 'Cấu hình, AI & Điều khoản', icon: Settings },
  { to: '/admin/logs', label: 'Nhật ký kiểm toán', icon: ShieldCheck }
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const { session, logoutMindCare } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const ytsRoot = resolveYtsRootPath();
  const ytsAdminHref = `${ytsRoot}admin/admin.html`;
  const ytsIndexHref = `${ytsRoot}index.html`;

  return (
    <>
      <OpsPwaControls portal="admin" showControls={false} />
      <AdminGuard>
        <div className="min-h-screen bg-[#f1f5f9] font-sans lg:grid lg:grid-cols-[260px_1fr]">
        {/* Mobile Top Bar */}
        <header className="yts-admin-sidebar flex items-center justify-between gap-2 px-4 py-3.5 lg:hidden">
          <div className="min-w-0">
            <p className="font-display text-base font-extrabold text-white">Y TẾ SỐ · ADMIN</p>
            <p className="truncate text-[11px] font-medium text-slate-300 uppercase">
              Quản trị Tâm lý học đường
            </p>
          </div>
          <div className="flex items-center gap-2">
            <PortalNotificationsBell role="ADMIN" tone="dark" />
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={mobileOpen ? 'Đóng menu admin' : 'Mở menu admin'}
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-white/20 p-2 text-white"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </header>

        {/* Sidebar synchronized with /admin/admin.html */}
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
              <span className="mt-1 block text-[11px] font-semibold tracking-wider text-[#94a3b8] uppercase">
                THPT VÕ THỊ SÁU - BÀ RỊA VŨNG TÀU
              </span>
            </div>

            <div className="mb-6 rounded-xl border border-white/10 bg-white/5 p-3.5 text-center">
              <Shield className="mx-auto mb-2 h-7 w-7 text-[#0062ff]" />
              <p className="font-display text-sm font-bold text-white">
                {session?.displayName || 'Quản trị viên'}
              </p>
              {session?.emailMasked && (
                <p className="mt-0.5 font-mono text-[11px] text-[#94a3b8]">
                  {session.emailMasked}
                </p>
              )}
            </div>

            <nav aria-label="Điều hướng quản trị Tâm lý học đường" className="space-y-2">
              <p className="px-2 text-[11px] font-bold tracking-wider text-[#94a3b8] uppercase">
                Tâm lý học đường
              </p>
              {ADMIN_NAV.map((item) => (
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

              <p className="pt-4 px-2 text-[11px] font-bold tracking-wider text-[#94a3b8] uppercase">
                Hệ thống Y tế số
              </p>
              <a href={ytsAdminHref} className="yts-admin-tab-btn">
                <ArrowLeft className="h-4 w-4 shrink-0" />
                <span>Admin Y tế số</span>
              </a>
              <a href={ytsIndexHref} className="yts-admin-tab-btn">
                <ArrowLeft className="h-4 w-4 shrink-0" />
                <span>Trang chủ Y tế số</span>
              </a>
            </nav>
          </div>

          <div className="mt-8 space-y-3 border-t border-white/10 pt-4">
            <OpsPwaControls portal="admin" variant="sidebar" registerPwa={false} />
            <button
              type="button"
              onClick={() => void logoutMindCare()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#ef4444] bg-rose-500/10 px-4 py-2.5 text-sm font-semibold text-[#ef4444] transition hover:bg-rose-500/20"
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
                {PSYCHOLOGY_PORTAL_FULL_NAME} · Cổng Quản trị
              </p>
              <div className="flex items-center gap-2.5">
                <OpsPwaControls portal="admin" registerPwa={false} />
                <PortalNotificationsBell role="ADMIN" />
              </div>
            </div>
            {children}
          </div>
        </main>
      </div>
      </AdminGuard>
    </>
  );
}
