import React, { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, X, LogOut, ArrowLeft, Home } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { resolveYtsRootPath } from '../config/runtime';
import { YTS_SCHOOL_LOGO_URL } from './RoleGuard';
import { PortalNotificationsBell } from './PortalNotificationsBell';
import { PSYCHOLOGY_PORTAL_FULL_NAME } from '@shared/constants';
import sanctuaryBackdropUrl from '../assets/psychology-bg.jpg';

const PORTAL_NAV_ITEMS = [
  { to: '/', label: 'Chuyên trang', end: true },
  { to: '/support', label: 'Trung tâm hỗ trợ' },
  { to: '/tickets', label: 'Phiếu hỗ trợ' },
  { to: '/articles', label: 'Thư viện tâm lý' }
];

function isSupportHubActive(pathname: string): boolean {
  return (
    pathname.startsWith('/support') ||
    pathname.startsWith('/chat') ||
    pathname.startsWith('/counseling') ||
    pathname.startsWith('/session/')
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const { session, logoutMindCare, loginWithGoogle } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const ytsIndexHref = `${resolveYtsRootPath()}index.html`;
  const isStudentSignedIn = session?.role === 'STUDENT';

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-[#f8fafc] text-[#1e293b]">
      {/* Subtle Sanctuary Backdrop Layer */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <img
          src={sanctuaryBackdropUrl}
          alt=""
          className="h-full w-full object-cover opacity-[0.16] saturate-90"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#f8fafc]/75 via-[#f8fafc]/78 to-white/92" />
      </div>

      {/* Synchronized YTS Glass Header */}
      <header className="yts-glass-header sticky top-0 z-40 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/" className="flex min-w-0 shrink items-center gap-2.5 sm:gap-3">
            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-white shadow-xs ring-1 ring-slate-200/70 sm:h-11 sm:w-11">
              <img
                src={YTS_SCHOOL_LOGO_URL}
                alt="Logo Trường THPT Võ Thị Sáu"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex min-w-0 flex-col leading-tight">
              <span className="hidden truncate text-[11px] font-bold tracking-wide text-[#64748b] uppercase lg:block">
                Trường THPT Võ Thị Sáu (Bà Rịa - Vũng Tàu)
              </span>
              <span className="yts-title-bottom truncate text-xs sm:text-sm lg:text-base">
                TÂM LÝ HỌC ĐƯỜNG
              </span>
            </div>
          </Link>

          <nav
            aria-label="Điều hướng Chuyên trang Tâm lý học đường"
            className="hidden items-center gap-1 md:flex"
          >
            <a
              href={ytsIndexHref}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[10px] px-3 py-2 text-sm font-semibold text-[#475569] transition hover:bg-[#f1f5f9] hover:text-[#0062ff]"
            >
              <Home className="h-3.5 w-3.5" />
              <span>Trang chủ</span>
            </a>

            {PORTAL_NAV_ITEMS.map((item) => {
              const forceSupportActive =
                item.to === '/support' && isSupportHubActive(location.pathname);

              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `shrink-0 whitespace-nowrap rounded-[10px] px-3 py-2 text-sm font-semibold transition ${
                      isActive || forceSupportActive
                        ? 'bg-[#eff6ff] text-[#0062ff]'
                        : 'text-[#475569] hover:bg-[#f1f5f9] hover:text-[#0062ff]'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              );
            })}
          </nav>

          <div className="hidden shrink-0 items-center gap-2.5 md:flex">
            {isStudentSignedIn ? (
              <>
                <PortalNotificationsBell role="STUDENT" />
                <Link
                  to="/privacy"
                  className="max-w-[140px] truncate whitespace-nowrap text-xs font-bold text-[#1e293b] transition hover:text-[#0062ff]"
                >
                  {session.displayName}
                </Link>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => void logoutMindCare()}
                  title="Đăng xuất tài khoản học sinh"
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] px-2.5 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Thoát</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void loginWithGoogle('student')}
                className="yts-btn-primary min-h-[40px] shrink-0 whitespace-nowrap px-4 py-2 text-sm"
              >
                Đăng nhập YTS
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2 md:hidden">
            {isStudentSignedIn && <PortalNotificationsBell role="STUDENT" />}
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Đóng menu' : 'Mở menu'}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
            <nav aria-label="Menu di động" className="flex flex-col gap-1">
              <a
                href={ytsIndexHref}
                className="flex min-h-[44px] items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Home className="h-4 w-4 text-slate-500" />
                <span>Trang chủ (Cổng Y tế số)</span>
              </a>

              {PORTAL_NAV_ITEMS.map((item) => {
                const forceSupportActive =
                  item.to === '/support' && isSupportHubActive(location.pathname);

                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `flex min-h-[44px] items-center rounded-xl px-3.5 py-2.5 text-sm font-semibold ${
                        isActive || forceSupportActive
                          ? 'bg-blue-50 text-[#0062ff]'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`
                    }
                  >
                    {item.label}
                  </NavLink>
                );
              })}

              <Link
                to="/privacy"
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[44px] items-center rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Quyền riêng tư &amp; xóa dữ liệu
              </Link>

              {isStudentSignedIn ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void logoutMindCare();
                  }}
                  className="mt-1 flex min-h-[44px] items-center gap-2 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Đăng xuất ({session.displayName})</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void loginWithGoogle('student');
                  }}
                  className="yts-btn-primary mt-1 min-h-[44px] px-4 py-2.5 text-sm"
                >
                  Đăng nhập Google YTS
                </button>
              )}
            </nav>
          </div>
        )}
      </header>

      <main className="relative z-10 flex-1">{children}</main>

      {/* Synchronized Dark YTS Footer */}
      <footer className="yts-footer relative z-10 mt-14 px-4 py-10 text-center">
        <div className="mx-auto max-w-6xl">
          <h3 className="font-display text-lg font-bold text-white">
            {PSYCHOLOGY_PORTAL_FULL_NAME}
          </h3>
          <p className="mx-auto mt-2 max-w-2xl text-xs leading-relaxed text-slate-300">
            Tầng trệt - Tòa B3, Trường THPT Võ Thị Sáu - Bà Rịa - Vũng Tàu, Ấp Hiệp Hòa, Xã Đất Đỏ, Thành phố Hồ Chí Minh.
          </p>
          <p className="mx-auto mt-1.5 max-w-2xl text-xs text-slate-400">
            Thông tin hỗ trợ tâm lý học đường không thay thế chẩn đoán y khoa hay cấp cứu khẩn cấp (111 / 115).
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-5 text-xs">
            <Link
              to="/privacy"
              className="font-medium text-sky-300 underline underline-offset-4 hover:text-white"
            >
              Quyền riêng tư &amp; Xóa dữ liệu
            </Link>
            <a
              href={ytsIndexHref}
              className="inline-flex items-center gap-1.5 font-medium text-sky-300 underline underline-offset-4 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Quay lại Y tế số VTS</span>
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
