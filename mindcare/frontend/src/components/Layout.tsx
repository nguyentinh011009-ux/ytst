import React, { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, X, LogOut, ArrowLeft, Shield, AlertTriangle } from 'lucide-react';
import { useAuth, type PreviewPersona } from '../auth/AuthContext';
import { resolveYtsRootPath } from '../config/runtime';

const ROLE_LABELS: Record<string, string> = {
  STUDENT: 'Học sinh',
  SPECIALIST: 'Chuyên viên',
  ADMIN: 'Quản trị viên'
};

export function Layout({ children }: { children: React.ReactNode }) {
  const { session, health, apiReachable, logoutMindCare, loginAsPreviewPersona, redirectToYtsLogin } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const ytsIndexHref = `${resolveYtsRootPath()}index.html`;

  const navItems =
    session?.role === 'ADMIN'
      ? [
          { to: '/admin', label: 'Tổng quan', end: true },
          { to: '/admin/specialists', label: 'Chuyên viên' },
          { to: '/admin/tickets', label: 'Phiếu hỗ trợ' },
          { to: '/admin/articles', label: 'Bài viết' },
          { to: '/admin/settings', label: 'Cấu hình' }
        ]
      : session?.role === 'SPECIALIST'
        ? [
            { to: '/specialist', label: 'Bảng điều phối', end: true },
            { to: '/specialist/sessions', label: 'Phiên 1-1' },
            { to: '/specialist/tickets', label: 'Phiếu hỗ trợ' },
            { to: '/specialist/profile', label: 'Trạng thái' },
            { to: '/articles', label: 'Thư viện' }
          ]
        : [
            { to: '/', label: 'Trang chủ', end: true },
            { to: '/articles', label: 'Bài viết' },
            { to: '/chat', label: 'Trò chuyện AI' },
            { to: '/counseling', label: 'Tư vấn 1-1' },
            { to: '/tickets', label: 'Phiếu hỗ trợ' }
          ];

  const primaryAction =
    session?.role === 'ADMIN'
      ? { to: '/admin/logs', label: 'Nhật ký' }
      : session?.role === 'SPECIALIST'
        ? { to: '/specialist/tickets', label: 'Tiếp nhận phiếu' }
        : { to: '/privacy', label: 'Quyền riêng tư' };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
          {/* Zone 1: Wordmark */}
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-slate-900"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-700 font-display text-sm font-bold text-white">
              MC
            </span>
            <span className="font-display text-base font-semibold tracking-tight whitespace-nowrap">
              YTS MindCare
            </span>
          </Link>

          {/* Zone 2: Single-line navigation links */}
          <nav
            aria-label="Điều hướng chính MindCare"
            className="hidden items-center gap-1 md:flex"
          >
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    isActive
                      ? 'bg-sky-50 text-sky-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* Zone 3: Single primary action / user menu */}
          <div className="hidden shrink-0 items-center gap-2.5 md:flex">
            {session ? (
              <>
                <Link
                  to={primaryAction.to}
                  className="shrink-0 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  {primaryAction.label}
                </Link>
                <button
                  type="button"
                  onClick={() => void logoutMindCare()}
                  title={`Đăng xuất (${session.displayName})`}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Thoát</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={redirectToYtsLogin}
                className="shrink-0 whitespace-nowrap rounded-lg bg-sky-700 px-3.5 py-1.5 text-sm font-medium text-white transition hover:bg-sky-800"
              >
                Đăng nhập YTS
              </button>
            )}
          </div>

          {/* Mobile toggle */}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Đóng menu' : 'Mở menu'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
            <nav className="flex flex-col gap-1">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `rounded-lg px-3 py-2 text-sm font-medium ${
                      isActive ? 'bg-sky-50 text-sky-800' : 'text-slate-700 hover:bg-slate-50'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <Link
                to={primaryAction.to}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {primaryAction.label}
              </Link>
              {session ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void logoutMindCare();
                  }}
                  className="mt-1 flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-rose-700 hover:bg-rose-50"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Đăng xuất ({session.displayName})</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={redirectToYtsLogin}
                  className="mt-1 rounded-lg bg-sky-700 px-3 py-2 text-sm font-medium text-white"
                >
                  Đăng nhập Y tế số
                </button>
              )}
            </nav>
          </div>
        )}
      </header>

      {/* Honest runtime mode & active role context strip */}
      {(session || health?.allowPreviewAuth) && (
        <div className="border-b border-slate-200 bg-slate-100/70">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-2">
              <Shield className="h-3.5 w-3.5 text-teal-700" />
              {session ? (
                <span>
                  Đang truy cập: <strong className="font-medium text-slate-900">{session.displayName}</strong> · Vai trò {ROLE_LABELS[session.role] || session.role}
                  {session.mode === 'preview' ? ' · Chế độ xem trước nội bộ' : ''}
                </span>
              ) : (
                <span>Chế độ xem trước nội bộ (chưa kết nối Firebase Admin)</span>
              )}
            </div>

            {health?.allowPreviewAuth && (
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="preview-persona-switcher"
                  className="whitespace-nowrap text-slate-500"
                >
                  Đổi vai trò:
                </label>
                <select
                  id="preview-persona-switcher"
                  value=""
                  onChange={(e) => {
                    const val = e.target.value as PreviewPersona | '';
                    if (val) {
                      void loginAsPreviewPersona(val);
                    }
                  }}
                  className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs text-slate-800"
                >
                  <option value="">Chọn nhanh...</option>
                  <option value="student_consented">Học sinh (Đã đồng ý)</option>
                  <option value="student_fresh">Học sinh mới (Chưa đồng ý)</option>
                  <option value="specialist_1">Chuyên viên 1 (Cô Minh Anh)</option>
                  <option value="specialist_2">Chuyên viên 2 (Thầy Hoàng Nam)</option>
                  <option value="admin">Quản trị viên (Admin)</option>
                </select>
              </div>
            )}
          </div>
        </div>
      )}

      {!apiReachable && (
        <div className="border-b border-amber-200 bg-amber-50">
          <div className="mx-auto flex max-w-6xl items-start gap-2.5 px-4 py-2.5 text-xs leading-relaxed text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <strong className="font-semibold">Chế độ giao diện tĩnh (chưa kết nối máy chủ API MindCare): </strong>
              Máy chủ lưu trữ hiện tại chỉ phục vụ tệp tĩnh nên chưa thể tải dữ liệu trực tiếp, trò chuyện AI, gửi phiếu hay tư vấn 1-1. Để kích hoạt đầy đủ, hãy triển khai backend Node.js / Netlify Functions và cấu hình <code className="rounded bg-amber-100 px-1 font-mono">VITE_API_ORIGIN</code> khi build.
            </div>
          </div>
        </div>
      )}

      <main className="flex-1">{children}</main>

      <footer className="mt-12 border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium text-slate-700">
              YTS MindCare · Phòng Y tế & Tổ Tư vấn Tâm lý Trường THPT Võ Thị Sáu - BRVT
            </p>
            <p className="mt-1">
              Nội dung trên cổng chỉ nhằm hỗ trợ tâm lý học đường và giáo dục sức khỏe, không thay thế chẩn đoán y khoa hay cấp cứu khẩn cấp (111 / 115).
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-4">
            <Link to="/privacy" className="text-slate-600 underline underline-offset-4 hover:text-slate-900">
              Quyền riêng tư & xóa dữ liệu
            </Link>
            <a
              href={ytsIndexHref}
              className="inline-flex items-center gap-1 text-slate-600 underline underline-offset-4 hover:text-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Quay lại Y tế số</span>
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
