import React, { useCallback, useEffect, useState } from 'react';
import { UserPlus, Lock, Unlock, Ban } from 'lucide-react';
import { RoleGuard } from '../../components/RoleGuard';
import { mindCareApi } from '../../services/api';
import type { Specialist, SpecialistStatus } from '@shared/types';

function AdminSpecialistsInner() {
  const [specialists, setSpecialists] = useState<Specialist[]>([]);
  const [loading, setLoading] = useState(true);
  const [fullName, setFullName] = useState('');
  const [workEmail, setWorkEmail] = useState('');
  const [title, setTitle] = useState('Chuyên viên Tâm lý học đường');
  const [specialty, setSpecialty] = useState('Tư vấn tâm lý học đường');
  const [submitting, setSubmitting] = useState(false);
  const [setupLink, setSetupLink] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    try {
      const res = await mindCareApi.listAdminSpecialists();
      setSpecialists(res.specialists);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách chuyên viên.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    setSetupLink(null);
    try {
      const res = await mindCareApi.createSpecialist({
        fullName,
        workEmail,
        title,
        specialty
      });
      setFullName('');
      setWorkEmail('');
      setSetupLink(res.setupLink || null);
      setNotice(res.inviteNotice);
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo chuyên viên.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (id: string, status: SpecialistStatus) => {
    setError(null);
    setNotice(null);
    try {
      await mindCareApi.updateSpecialistStatus(id, {
        status,
        canHandleTickets: status === 'active'
      });
      setNotice(
        status === 'locked'
          ? 'Đã khóa tài khoản chuyên viên và thu hồi phiên đăng nhập ngay lập tức.'
          : status === 'active'
            ? 'Đã kích hoạt lại tài khoản chuyên viên.'
            : 'Đã vô hiệu hóa tài khoản chuyên viên.'
      );
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái.');
    }
  };

  return (
    <div>
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-bold tracking-wider text-[#0062ff] uppercase">
          Nhân sự chuyên môn
        </p>
        <h1 className="mt-1 font-display text-2xl font-extrabold text-[#1e293b] sm:text-3xl">
          Quản lý tài khoản chuyên viên tâm lý
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Tạo mới chuyên viên theo cơ chế mời đặt mật khẩu an toàn, khóa khẩn cấp và thu hồi token ngay lập tức.
        </p>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-4 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm text-teal-900">
          <p>{notice}</p>
          {setupLink && (
            <p className="mt-1.5 break-all font-mono text-xs text-slate-800">
              Liên kết mời thiết lập (1 lần): {setupLink}
            </p>
          )}
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleCreate}
          className="yts-form-card p-5 lg:col-span-5"
        >
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
            <UserPlus className="h-4 w-4 text-[#0062ff]" />
            <span>Thêm chuyên viên mới</span>
          </h2>
          <div className="mt-4 space-y-3">
            <div>
              <label htmlFor="spec-name" className="block text-xs font-medium text-slate-700">
                Họ và tên chuyên viên
              </label>
              <input
                id="spec-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="VD: ThS. Lê Thu Hà"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="spec-email" className="block text-xs font-medium text-slate-700">
                Email công việc (đăng nhập cổng Chuyên viên)
              </label>
              <input
                id="spec-email"
                type="email"
                required
                value={workEmail}
                onChange={(e) => setWorkEmail(e.target.value)}
                placeholder="chuyenvien@thptvothisau.edu.vn"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="spec-title" className="block text-xs font-medium text-slate-700">
                Chức danh
              </label>
              <input
                id="spec-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="spec-specialty" className="block text-xs font-medium text-slate-700">
                Lĩnh vực chuyên môn
              </label>
              <input
                id="spec-specialty"
                type="text"
                required
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="yts-btn-primary w-full px-4 py-2.5 text-sm disabled:opacity-50"
            >
              {submitting ? 'Đang lưu...' : 'Lưu & Cấp quyền chuyên viên'}
            </button>
          </div>
        </form>

        <div className="space-y-3 lg:col-span-7">
          {loading ? (
            <div className="h-44 animate-pulse rounded-xl bg-slate-200/70" />
          ) : (
            specialists.map((spec) => (
              <div
                key={spec.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className={`font-medium ${
                        spec.status === 'active'
                          ? 'text-teal-800'
                          : spec.status === 'locked'
                            ? 'text-amber-800'
                            : 'text-rose-700'
                      }`}
                    >
                      {spec.status === 'active'
                        ? 'Đang hoạt động'
                        : spec.status === 'locked'
                          ? 'Đang bị khóa'
                          : 'Vô hiệu hóa'}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-500">Sẵn sàng: {spec.availability}</span>
                  </div>
                  <p className="mt-1 font-display text-base font-semibold text-slate-900">
                    {spec.fullName}
                  </p>
                  <p className="font-mono text-xs text-slate-600">{spec.workEmail}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {spec.title} · {spec.specialty}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {spec.status !== 'active' && (
                    <button
                      type="button"
                      onClick={() => void handleStatusChange(spec.id, 'active')}
                      className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-100"
                    >
                      <Unlock className="h-3.5 w-3.5" />
                      <span>Mở khóa</span>
                    </button>
                  )}
                  {spec.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => void handleStatusChange(spec.id, 'locked')}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span>Khóa khẩn cấp</span>
                    </button>
                  )}
                  {spec.status !== 'disabled' && (
                    <button
                      type="button"
                      onClick={() => void handleStatusChange(spec.id, 'disabled')}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      <span>Vô hiệu</span>
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function AdminSpecialistsPage() {
  return (
    <RoleGuard allowedRoles={['ADMIN']}>
      <AdminSpecialistsInner />
    </RoleGuard>
  );
}
