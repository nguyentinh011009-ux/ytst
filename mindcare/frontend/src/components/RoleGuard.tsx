import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  KeyRound,
  LogIn,
  Mail,
  Shield,
  ShieldAlert,
  Stethoscope
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { resolveYtsRootPath } from '../config/runtime';
import type { UserRole } from '@shared/types';

export const YTS_SCHOOL_LOGO_URL =
  'https://res.cloudinary.com/dsnlbzjby/image/upload/q_auto/f_auto/v1775563762/Gemini_Generated_Image_1l7lw31l7lw31l7l_owwg7q.png';

function LoadingSkeleton() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12">
      <div className="space-y-4">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-slate-200" />
        <div className="h-44 animate-pulse rounded-2xl bg-slate-100" />
      </div>
    </div>
  );
}

/**
 * Guard dành riêng cho luồng Học sinh (/mindcare/*).
 * Tuyệt đối không hiển thị nút đổi vai trò hoặc đường dẫn Admin/Chuyên viên.
 */
export function StudentGuard({ children }: { children: React.ReactNode }) {
  const {
    loading,
    session,
    authError,
    authErrorCode,
    firebaseUserEmail,
    setActivePortal,
    loginWithGoogle,
    logoutMindCare,
    redirectToYtsLogin
  } = useAuth();

  useEffect(() => {
    setActivePortal('student');
  }, [setActivePortal]);

  if (loading) {
    return <LoadingSkeleton />;
  }

  if (!session || session.role !== 'STUDENT') {
    const isUnlinkedStudent = Boolean(firebaseUserEmail) && authErrorCode === 'STUDENT_NOT_LINKED';

    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <div className="yts-form-card p-6 sm:p-8">
          <div className="flex items-start gap-4">
            <img
              src={YTS_SCHOOL_LOGO_URL}
              alt="Logo Trường THPT Võ Thị Sáu"
              className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 object-cover"
            />
            <div>
              <p className="text-xs font-bold tracking-wider text-[#0062ff] uppercase">
                Hệ thống Y tế số · Cổng Học sinh
              </p>
              <h1 className="mt-1 font-display text-xl font-bold text-slate-900">
                Đăng nhập tài khoản học sinh để tiếp tục
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                Chuyên trang Tâm lý học đường - Trường THPT Võ Thị Sáu (Bà Rịa - Vũng Tàu) sử dụng chung tài khoản Google đã liên kết hồ sơ học sinh tại Phòng Y tế nhà trường.
              </p>
            </div>
          </div>

          {authError && (
            <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
              <p className="font-medium">{authError}</p>
              {isUnlinkedStudent && (
                <p className="mt-1 text-xs text-rose-800">
                  Nếu đây là lần đầu bạn đăng nhập Y tế số bằng email này, hãy xác minh Mã học sinh / OTP để liên kết hồ sơ.
                </p>
              )}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void loginWithGoogle('student')}
              className="yts-btn-primary inline-flex items-center gap-2.5 px-5 py-2.5 text-sm"
            >
              <LogIn className="h-4 w-4" />
              <span>Đăng nhập bằng Google</span>
            </button>

            <button
              type="button"
              onClick={redirectToYtsLogin}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <span>{isUnlinkedStudent ? 'Liên kết hồ sơ tại Login YTS' : 'Xác minh hồ sơ học sinh YTS'}</span>
            </button>

            {firebaseUserEmail && (
              <button
                type="button"
                onClick={() => void logoutMindCare()}
                className="rounded-xl px-3 py-2 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                Đổi tài khoản ({firebaseUserEmail})
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

/**
 * Guard tách biệt hoàn toàn cho Chuyên viên Tâm lý (/mindcare/chuyen-vien/*).
 */
export function SpecialistGuard({ children }: { children: React.ReactNode }) {
  const {
    loading,
    session,
    authError,
    firebaseUserEmail,
    setActivePortal,
    loginWithGoogle,
    loginWithEmailPassword,
    sendPasswordReset,
    logoutMindCare
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setActivePortal('specialist');
  }, [setActivePortal]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-900 p-4">
        <div className="h-72 w-full max-w-md animate-pulse rounded-2xl bg-slate-800" />
      </div>
    );
  }

  if (!session || session.role !== 'SPECIALIST') {
    const handleEmailSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!email.trim() || !password) return;
      setSubmitting(true);
      setResetNotice(null);
      setResetError(null);
      try {
        await loginWithEmailPassword(email, password, 'specialist');
      } finally {
        setSubmitting(false);
      }
    };

    const handleResetPassword = async () => {
      setResetNotice(null);
      setResetError(null);
      if (!email.trim()) {
        setResetError('Vui lòng nhập email công việc vào ô Email phía trên trước khi đặt lại mật khẩu.');
        return;
      }
      try {
        await sendPasswordReset(email);
        setResetNotice(`Đã gửi liên kết đặt lại mật khẩu tới ${email.trim()}.`);
      } catch (err) {
        setResetError(err instanceof Error ? err.message : 'Không thể gửi email đặt lại mật khẩu.');
      }
    };

    return (
      <div
        className="flex min-h-screen items-center justify-center p-4"
        style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0f3a4a 100%)' }}
      >
        <div className="yts-form-card w-full max-w-md p-7 sm:p-8">
          <div className="text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-50 text-[#0062ff]">
              <Stethoscope className="h-7 w-7" />
            </div>
            <h1 className="mt-3 font-display text-xl font-bold text-slate-900">
              Cổng Chuyên viên Tâm lý
            </h1>
            <p className="mt-1 text-xs font-medium tracking-wide text-slate-500 uppercase">
              Tâm lý học đường · THPT Võ Thị Sáu (BRVT)
            </p>
          </div>

          {authError && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div>
                <p>{authError}</p>
                {firebaseUserEmail && (
                  <button
                    type="button"
                    onClick={() => void logoutMindCare()}
                    className="mt-1 font-semibold underline"
                  >
                    Đăng xuất tài khoản hiện tại ({firebaseUserEmail})
                  </button>
                )}
              </div>
            </div>
          )}

          {resetNotice && (
            <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900">
              {resetNotice}
            </div>
          )}
          {resetError && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              {resetError}
            </div>
          )}

          <form onSubmit={handleEmailSubmit} className="mt-5 space-y-3.5">
            <div>
              <label htmlFor="spec-login-email" className="block text-xs font-bold text-slate-700 uppercase">
                Email công việc chuyên viên
              </label>
              <div className="relative mt-1">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="spec-login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="chuyenvien@vts.edu.vn"
                  className="w-full rounded-xl border-2 border-slate-200 bg-slate-50 py-2.5 pr-3 pl-10 text-sm focus:border-[#0062ff] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="spec-login-pass" className="block text-xs font-bold text-slate-700 uppercase">
                Mật khẩu
              </label>
              <div className="relative mt-1">
                <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="spec-login-pass"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu..."
                  className="w-full rounded-xl border-2 border-slate-200 bg-slate-50 py-2.5 pr-3 pl-10 text-sm focus:border-[#0062ff] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="yts-btn-primary flex h-11 w-full items-center justify-center gap-2 text-sm disabled:opacity-50"
            >
              <LogIn className="h-4 w-4" />
              <span>{submitting ? 'Đang xác thực...' : 'Đăng nhập Chuyên viên'}</span>
            </button>
          </form>

          <div className="my-4 flex items-center">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="px-3 text-xs font-medium text-slate-400">HOẶC</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <button
            type="button"
            onClick={() => void loginWithGoogle('specialist')}
            className="flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 shadow-xs transition hover:bg-slate-50"
          >
            <img
              src="https://upload.wikimedia.org/wikipedia/commons/c/c1/Google_%22G%22_logo.svg"
              alt="Google"
              className="h-4 w-4"
            />
            <span>Tiếp tục với Google</span>
          </button>

          <div className="mt-5 flex items-center justify-between text-xs text-slate-500">
            <button
              type="button"
              onClick={() => void handleResetPassword()}
              className="font-medium text-[#0062ff] hover:underline"
            >
              Quên / Đặt lại mật khẩu
            </button>
            <Link to="/" className="inline-flex items-center gap-1 hover:text-slate-800">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Chuyên trang Tâm lý</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

/**
 * Guard tách biệt hoàn toàn cho Quản trị viên (/mindcare/admin/*).
 * Thiết kế đồng bộ 1:1 với #login-overlay của /admin/admin.html và kiểm tra ALLOWED_ADMIN_EMAILS (/assets/auth-check.js).
 */
export function AdminGuard({ children }: { children: React.ReactNode }) {
  const {
    loading,
    session,
    authError,
    firebaseUserEmail,
    setActivePortal,
    loginWithGoogle,
    loginWithEmailPassword,
    logoutMindCare
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const ytsIndexHref = `${resolveYtsRootPath()}index.html`;
  const ytsAdminHref = `${resolveYtsRootPath()}admin/admin.html`;

  useEffect(() => {
    setActivePortal('admin');
  }, [setActivePortal]);

  if (loading) {
    return (
      <div
        className="flex min-h-screen items-center justify-center p-4"
        style={{ background: 'linear-gradient(135deg, #1e293b 0%, #334155 100%)' }}
      >
        <div className="h-72 w-full max-w-md animate-pulse rounded-2xl bg-slate-700/60" />
      </div>
    );
  }

  if (!session || session.role !== 'ADMIN') {
    const handleEmailLogin = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!email.trim() || !password) return;
      setSubmitting(true);
      try {
        await loginWithEmailPassword(email, password, 'admin');
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <div
        className="flex min-h-screen items-center justify-center p-4"
        style={{ background: 'linear-gradient(135deg, #1e293b 0%, #334155 100%)' }}
      >
        <div
          className="yts-form-card w-full max-w-[400px] p-8 text-center"
          style={{ boxShadow: '0 20px 40px rgba(0, 0, 0, 0.4)' }}
        >
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-[#0062ff]">
            <Shield className="h-7 w-7" />
          </div>
          <h1 className="font-display text-2xl font-bold text-[#1e293b]">Xác thực Admin</h1>
          <p className="mt-1 mb-5 text-sm text-[#64748b]">
            Chuyên trang Tâm lý học đường · THPT Võ Thị Sáu (BRVT)
          </p>

          {authError && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-left text-xs text-rose-900">
              <p>{authError}</p>
              {firebaseUserEmail && (
                <button
                  type="button"
                  onClick={() => void logoutMindCare()}
                  className="mt-1 font-semibold underline"
                >
                  Đăng xuất ({firebaseUserEmail})
                </button>
              )}
            </div>
          )}

          <form onSubmit={handleEmailLogin} className="space-y-3.5 text-left">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email quản trị viên..."
              className="w-full rounded-[10px] border-2 border-[#e2e8f0] px-4 py-3 text-sm focus:border-[#0062ff] focus:outline-none"
            />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mật khẩu..."
              className="w-full rounded-[10px] border-2 border-[#e2e8f0] px-4 py-3 text-sm focus:border-[#0062ff] focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting}
              className="yts-btn-primary flex h-[45px] w-full items-center justify-center gap-2 text-sm disabled:opacity-50"
            >
              <LogIn className="h-4 w-4" />
              <span>{submitting ? 'Đang xác thực...' : 'Đăng nhập'}</span>
            </button>
          </form>

          <div className="my-5 flex items-center">
            <div className="h-px flex-1 bg-[#e2e8f0]" />
            <span className="px-3 text-xs font-medium text-[#64748b]">HOẶC</span>
            <div className="h-px flex-1 bg-[#e2e8f0]" />
          </div>

          <button
            type="button"
            onClick={() => void loginWithGoogle('admin')}
            className="flex h-[45px] w-full items-center justify-center gap-2 rounded-[10px] border border-[#cbd5e1] bg-white text-sm font-semibold text-[#333] shadow-xs transition hover:bg-slate-50"
          >
            <img
              src="https://upload.wikimedia.org/wikipedia/commons/c/c1/Google_%22G%22_logo.svg"
              alt="Google"
              className="h-5 w-5"
            />
            <span>Tiếp tục với Google</span>
          </button>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748b]">
            <a href={ytsIndexHref} className="inline-flex items-center gap-1 hover:text-slate-900">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Trở về Y tế số</span>
            </a>
            <a href={ytsAdminHref} className="font-medium text-[#0062ff] hover:underline">
              Mở Admin Y tế số
            </a>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

/**
 * Compatibility RoleGuard wrapper delegating strictly to separated portal guards.
 */
export function RoleGuard({
  allowedRoles,
  children
}: {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}) {
  if (allowedRoles.length === 1 && allowedRoles[0] === 'ADMIN') {
    return <AdminGuard>{children}</AdminGuard>;
  }
  if (allowedRoles.length === 1 && allowedRoles[0] === 'SPECIALIST') {
    return <SpecialistGuard>{children}</SpecialistGuard>;
  }
  return <StudentGuard>{children}</StudentGuard>;
}
