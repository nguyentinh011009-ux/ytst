import React from 'react';
import { ShieldAlert, LogIn } from 'lucide-react';
import { useAuth, type PreviewPersona } from '../auth/AuthContext';
import type { UserRole } from '@shared/types';

interface RoleGuardProps {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}

const PERSONA_OPTIONS: Array<{
  persona: PreviewPersona;
  label: string;
  desc: string;
  role: UserRole;
}> = [
  {
    persona: 'student_consented',
    label: 'Học sinh (Đã đồng ý điều khoản)',
    desc: 'Truy cập đầy đủ chat AI, phiên 1-1 và phiếu hỗ trợ',
    role: 'STUDENT'
  },
  {
    persona: 'student_fresh',
    label: 'Học sinh mới (Chưa đồng ý)',
    desc: 'Kiểm tra màn hình Consent Gate bắt buộc trước khi dùng AI/phiếu',
    role: 'STUDENT'
  },
  {
    persona: 'specialist_1',
    label: 'Chuyên viên Tâm lý (Cô Minh Anh)',
    desc: 'Nhận phiên trực tuyến, xử lý phiếu hỗ trợ & đổi trạng thái sẵn sàng',
    role: 'SPECIALIST'
  },
  {
    persona: 'specialist_2',
    label: 'Chuyên viên Tâm lý (Thầy Hoàng Nam)',
    desc: 'Nhận chuyển tiếp phiên/phiếu từ đồng nghiệp',
    role: 'SPECIALIST'
  },
  {
    persona: 'admin',
    label: 'Quản trị viên (Admin)',
    desc: 'Quản lý bài viết, chuyên viên, ngưỡng nhắc email & nhật ký metadata',
    role: 'ADMIN'
  }
];

export function RoleGuard({ allowedRoles, children }: RoleGuardProps) {
  const {
    loading,
    health,
    session,
    authError,
    loginAsPreviewPersona,
    redirectToYtsLogin
  } = useAuth();

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="space-y-4">
          <div className="h-8 w-64 animate-pulse rounded-lg bg-slate-200" />
          <div className="h-40 animate-pulse rounded-xl bg-slate-100" />
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
              <LogIn className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-semibold text-slate-900">
                Đăng nhập để truy cập khu vực này
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                YTS MindCare sử dụng tài khoản học sinh hoặc nhân sự đã đăng nhập từ cổng Y tế số THPT Võ Thị Sáu. Bạn không cần tạo tài khoản mới.
              </p>
            </div>
          </div>

          {authError && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
              {authError}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={redirectToYtsLogin}
              className="rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-sky-800"
            >
              Đi tới trang đăng nhập Y tế số
            </button>
          </div>

          {health?.allowPreviewAuth && (
            <div className="mt-8 border-t border-slate-200 pt-6">
              <p className="font-display text-sm font-semibold text-slate-900">
                Chế độ chạy thử nghiệm nội bộ (Preview Mode — chưa gắn Firebase Admin)
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Chọn một vai trò mẫu bên dưới để kiểm thử luồng Học sinh, Chuyên viên hoặc Quản trị viên. Chế độ này tự động tắt khi cấu hình FIREBASE_SERVICE_ACCOUNT.
              </p>
              <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                {PERSONA_OPTIONS.map((item) => (
                  <button
                    key={item.persona}
                    type="button"
                    onClick={() => void loginAsPreviewPersona(item.persona)}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-left transition hover:border-sky-300 hover:bg-sky-50/60"
                  >
                    <div className="font-display text-sm font-semibold text-slate-900">
                      {item.label}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-600">{item.desc}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!allowedRoles.includes(session.role)) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <div className="rounded-xl border border-amber-200 bg-white p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-semibold text-slate-900">
                Không có quyền truy cập khu vực này
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Tài khoản hiện tại có vai trò <strong className="font-medium text-slate-900">{session.role}</strong> nên không thể mở chức năng dành cho {allowedRoles.join(' / ')}.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
