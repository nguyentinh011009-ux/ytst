import { AlertTriangle, Phone, ShieldCheck, User, UserCheck } from 'lucide-react';
import type { IdentityMode, StudentProfileSnapshot } from '@shared/types';

interface StudentProfileCardProps {
  profile?: StudentProfileSnapshot | null;
  identityMode?: IdentityMode;
  isEmergency?: boolean;
  compact?: boolean;
}

export function StudentProfileCard({
  profile,
  identityMode = 'anonymous',
  isEmergency = false,
  compact = false
}: StudentProfileCardProps) {
  const canViewProfile = isEmergency || identityMode === 'public';

  if (!canViewProfile) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50/90 px-3.5 py-2.5 text-xs text-slate-600">
        <div className="flex items-center gap-2 font-semibold text-slate-700">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#0062ff]" />
          <span>Học sinh đang chọn chế độ Ẩn danh (thông tin cá nhân được bảo mật).</span>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div
        className={`rounded-xl border px-3.5 py-2.5 text-xs ${
          isEmergency
            ? 'border-rose-200 bg-rose-50 text-rose-900'
            : 'border-blue-200 bg-blue-50/70 text-slate-700'
        }`}
      >
        <p className="font-semibold">
          {isEmergency
            ? 'Tình huống khẩn cấp: Đã bật quyền mở khóa hồ sơ YTS (học sinh này chưa có hồ sơ chi tiết đồng bộ trong yt_students).'
            : 'Học sinh chọn chế độ Công khai (chưa có hồ sơ chi tiết đồng bộ trong yt_students).'}
        </p>
      </div>
    );
  }

  const bmiText = [
    profile.height ? `Cao ${profile.height}` : '',
    profile.weight ? `Nặng ${profile.weight}` : '',
    profile.bmi ? `BMI ${profile.bmi}` : ''
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      className={`rounded-2xl border p-4 text-xs ${
        isEmergency
          ? 'border-rose-300 bg-rose-50/85 text-rose-950'
          : 'border-blue-200 bg-blue-50/55 text-slate-800'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-2.5">
        <div className="flex items-center gap-2">
          {isEmergency ? (
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
          ) : (
            <UserCheck className="h-4 w-4 shrink-0 text-[#0062ff]" />
          )}
          <span className="font-display text-xs font-bold uppercase tracking-wide">
            {isEmergency
              ? 'Hồ sơ học sinh YTS (Mở khóa khẩn cấp)'
              : 'Hồ sơ học sinh YTS (Học sinh cho phép công khai)'}
          </span>
        </div>
        {(profile.studentCode || profile.studentDocId) && (
          <span className="rounded-md bg-white/80 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
            Mã HS: {profile.studentCode || profile.studentDocId}
          </span>
        )}
      </div>

      <div
        className={`mt-3 grid gap-x-4 gap-y-2 ${
          compact ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'
        }`}
      >
        <div className="flex items-start gap-1.5">
          <User className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-70" />
          <div>
            <span className="text-[11px] opacity-75">Họ và tên: </span>
            <span className="font-bold">{profile.fullName}</span>
          </div>
        </div>

        <div>
          <span className="text-[11px] opacity-75">Lớp: </span>
          <span className="font-bold">{profile.className || 'Chưa cập nhật'}</span>
        </div>

        <div>
          <span className="text-[11px] opacity-75">Ngày sinh / Giới tính: </span>
          <span className="font-semibold">
            {profile.dob || '—'} {profile.gender ? `· ${profile.gender}` : ''}
          </span>
        </div>

        <div className="flex items-start gap-1.5">
          <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-70" />
          <div>
            <span className="text-[11px] opacity-75">SĐT học sinh: </span>
            <span className="font-mono font-bold tabular-nums">
              {profile.phone || 'Chưa cập nhật'}
            </span>
          </div>
        </div>

        <div className="flex items-start gap-1.5">
          <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-70" />
          <div>
            <span className="text-[11px] opacity-75">SĐT phụ huynh: </span>
            <span className="font-mono font-bold tabular-nums">
              {profile.parentPhone || 'Chưa cập nhật'}
            </span>
          </div>
        </div>

        {profile.linkedEmail && (
          <div>
            <span className="text-[11px] opacity-75">Email YTS: </span>
            <span className="font-medium break-all">{profile.linkedEmail}</span>
          </div>
        )}

        {profile.address && (
          <div className="sm:col-span-2">
            <span className="text-[11px] opacity-75">Địa chỉ: </span>
            <span className="font-medium">{profile.address}</span>
          </div>
        )}

        {bmiText && (
          <div>
            <span className="text-[11px] opacity-75">Thể chất: </span>
            <span className="font-medium">{bmiText}</span>
          </div>
        )}
      </div>
    </div>
  );
}
