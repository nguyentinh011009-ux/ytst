import { useEffect, useState } from 'react';
import { RoleGuard } from '../../components/RoleGuard';
import { mindCareApi } from '../../services/api';
import type { Specialist, SpecialistAvailability } from '@shared/types';

function SpecialistProfileInner() {
  const [specialist, setSpecialist] = useState<Specialist | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    mindCareApi
      .getSpecialistOverview()
      .then((res) => setSpecialist(res.specialist))
      .catch(() => {});
  }, []);

  const handleAvailability = async (availability: SpecialistAvailability) => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await mindCareApi.setSpecialistAvailability(availability);
      setSpecialist(res.specialist);
      setNotice('Đã cập nhật trạng thái sẵn sàng của bạn.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-bold tracking-wider text-[#0062ff] uppercase">
          Cấu hình cá nhân
        </p>
        <h1 className="mt-1 font-display text-2xl font-extrabold text-[#1e293b] sm:text-3xl">
          Hồ sơ &amp; trạng thái trực tuyến
        </h1>
      </div>

      {specialist && (
        <div className="yts-form-card mt-6 p-6 sm:p-8">
          <dl className="grid gap-5 sm:grid-cols-2 text-sm">
            <div>
              <dt className="text-xs font-bold text-slate-500 uppercase">Họ và tên</dt>
              <dd className="mt-1 font-display text-base font-bold text-slate-900">
                {specialist.fullName}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-bold text-slate-500 uppercase">Email công việc</dt>
              <dd className="mt-1 font-mono text-slate-800">{specialist.workEmail}</dd>
            </div>
            <div>
              <dt className="text-xs font-bold text-slate-500 uppercase">Chức danh</dt>
              <dd className="mt-1 text-slate-800">{specialist.title}</dd>
            </div>
            <div>
              <dt className="text-xs font-bold text-slate-500 uppercase">Lĩnh vực chuyên môn</dt>
              <dd className="mt-1 text-slate-800">{specialist.specialty}</dd>
            </div>
          </dl>

          <div className="mt-6 border-t border-slate-100 pt-6">
            <p className="font-display text-sm font-bold text-slate-900">
              Trạng thái tiếp nhận phiên 1-1
            </p>
            <div className="mt-3 flex flex-wrap gap-2.5">
              {(
                [
                  { val: 'online', label: 'Trực tuyến (nhận phiên ngay)' },
                  { val: 'busy', label: 'Đang bận (tạm chưa nhận thêm)' },
                  { val: 'offline', label: 'Ngoại tuyến' }
                ] as const
              ).map((item) => (
                <button
                  key={item.val}
                  type="button"
                  disabled={saving}
                  onClick={() => void handleAvailability(item.val)}
                  className={`rounded-xl border px-4 py-2.5 text-xs font-bold transition ${
                    specialist.availability === item.val
                      ? 'yts-btn-primary border-transparent'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {notice && <p className="mt-3 text-xs font-medium text-teal-800">{notice}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

export function SpecialistProfilePage() {
  return (
    <RoleGuard allowedRoles={['SPECIALIST']}>
      <SpecialistProfileInner />
    </RoleGuard>
  );
}
