import { AlertTriangle, PhoneCall, Clock } from 'lucide-react';
import type { AdminSettings } from '@shared/types';

interface EmergencySafetyCardProps {
  contacts?: AdminSettings['emergencyContacts'];
  operatingHoursNotice?: string;
  onChooseWaitSpecialist?: () => void;
  onChooseCreateTicket?: () => void;
  onChooseEndChat?: () => void;
  showEscalationActions?: boolean;
  busy?: boolean;
}

const DEFAULT_CONTACTS: AdminSettings['emergencyContacts'] = [
  {
    name: 'Tổng đài Quốc gia Bảo vệ Trẻ em',
    phone: '111',
    description: 'Hỗ trợ khẩn cấp miễn phí 24/7 cho trẻ em và vị thành niên',
    hours: '24/7'
  },
  {
    name: 'Cấp cứu Y tế',
    phone: '115',
    description: 'Hỗ trợ y tế khẩn cấp khi có nguy cơ tổn thương thể chất',
    hours: '24/7'
  },
  {
    name: 'Phòng Y tế & Tổ Tư vấn Tâm lý THPT Võ Thị Sáu',
    phone: 'Liên hệ trực tiếp tại Phòng Y tế trường',
    description: 'Hỗ trợ trực tiếp trong giờ học',
    hours: 'Thứ 2 - Thứ 7, 07:00 - 17:00'
  }
];

export function EmergencySafetyCard({
  contacts = DEFAULT_CONTACTS,
  operatingHoursNotice,
  onChooseWaitSpecialist,
  onChooseCreateTicket,
  onChooseEndChat,
  showEscalationActions = false,
  busy = false
}: EmergencySafetyCardProps) {
  return (
    <section
      aria-label="Hỗ trợ an toàn khẩn cấp"
      className="rounded-xl border border-rose-200 bg-rose-50/70 p-5 text-slate-900"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-base font-semibold text-rose-950">
            Ưu tiên an toàn của bạn ngay lúc này
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-rose-900">
            AI không thể xử lý tình huống khẩn cấp hoặc thay thế cấp cứu y tế. Nếu bạn đang có nguy cơ tự làm hại bản thân hoặc gặp nguy hiểm tức thì, hãy gọi ngay các số hỗ trợ bên dưới hoặc báo cho người lớn đáng tin cậy gần bạn.
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {contacts.map((contact) => {
          const isNumericPhone = /^[0-9+\s()-]{3,20}$/.test(contact.phone.trim());
          return (
            <div
              key={`${contact.name}-${contact.phone}`}
              className="rounded-lg border border-rose-200/90 bg-white p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-semibold text-slate-900">
                  {contact.name}
                </span>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {contact.hours}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">{contact.description}</p>
              <div className="mt-2.5 flex items-center gap-2">
                <PhoneCall className="h-4 w-4 text-rose-700" />
                {isNumericPhone ? (
                  <a
                    href={`tel:${contact.phone.replace(/\s+/g, '')}`}
                    className="font-mono text-sm font-semibold text-rose-700 underline underline-offset-4 hover:text-rose-800"
                  >
                    Gọi {contact.phone}
                  </a>
                ) : (
                  <span className="text-sm font-medium text-rose-800">{contact.phone}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {operatingHoursNotice && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>{operatingHoursNotice}</span>
        </div>
      )}

      {showEscalationActions && (
        <div className="mt-4 flex flex-wrap gap-2.5 border-t border-rose-200/80 pt-4">
          {onChooseWaitSpecialist && (
            <button
              type="button"
              disabled={busy}
              onClick={onChooseWaitSpecialist}
              className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-800 disabled:opacity-50"
            >
              Chờ chuyên viên tiếp nhận ngay
            </button>
          )}
          {onChooseCreateTicket && (
            <button
              type="button"
              disabled={busy}
              onClick={onChooseCreateTicket}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Tạo phiếu hỗ trợ ưu tiên
            </button>
          )}
          {onChooseEndChat && (
            <button
              type="button"
              disabled={busy}
              onClick={onChooseEndChat}
              className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-rose-100/70 disabled:opacity-50"
            >
              Kết thúc phiên chat AI
            </button>
          )}
        </div>
      )}
    </section>
  );
}
