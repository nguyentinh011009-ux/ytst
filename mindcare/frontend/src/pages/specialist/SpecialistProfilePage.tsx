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
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="font-display text-2xl font-semibold text-slate-900">
        Hồ sơ & trạng thái trực tuyến
      </h1>

      {specialist && (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
          <dl className="grid gap-4 sm:grid-cols-2 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Họ và tên</dt>
              <dd className="mt-0.5 font-medium text-slate-900">{specialist.fullName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Email công việc</dt>
              <dd className="mt-0.5 font-mono text-slate-800">{specialist.workEmail}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Chức danh</dt>
              <dd className="mt-0.5 text-slate-800">{specialist.title}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Lĩnh vực chuyên môn</dt>
              <dd className="mt-0.5 text-slate-800">{specialist.specialty}</dd>
            </div>
          </dl>

          <div className="mt-6 border-t border-slate-100 pt-5">
            <p className="text-sm font-medium text-slate-900">Trạng thái tiếp nhận phiên 1-1</p>
            <div className="mt-3 flex flex-wrap gap-2">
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
                  className={`rounded-lg border px-4 py-2 text-xs font-medium transition ${
                    specialist.availability === item.val
                      ? 'border-sky-700 bg-sky-700 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {notice && <p className="mt-3 text-xs text-teal-800">{notice}</p>}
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
