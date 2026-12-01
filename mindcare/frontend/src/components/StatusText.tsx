import { CheckCircle2, Clock, CircleDot, AlertTriangle, Lock, XCircle } from 'lucide-react';
import { TICKET_STATUS_LABELS } from '@shared/constants';
import type { SessionStatus, TicketPriority, TicketStatus } from '@shared/types';

export function TicketStatusText({ status }: { status: TicketStatus }) {
  const label = TICKET_STATUS_LABELS[status] || status;

  if (status === 'pending') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800">
        <Clock className="h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  if (status === 'assigned' || status === 'in_progress') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-800">
        <CircleDot className="h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  if (status === 'waiting_student') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-800">
        <CircleDot className="h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  if (status === 'cancelled') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
        <XCircle className="h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800">
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
}

const SESSION_LABELS: Record<SessionStatus, string> = {
  waiting_specialist: 'Đang chờ chuyên viên tiếp nhận',
  active: 'Đang trao đổi 1-1',
  converted_to_ticket: 'Đã lưu thành phiếu hỗ trợ',
  ended: 'Đã kết thúc',
  purged: 'Đã xóa nội dung phiên',
  cancelled: 'Đã hủy'
};

export function SessionStatusText({ status }: { status: SessionStatus }) {
  if (status === 'waiting_specialist') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800">
        <Clock className="h-3.5 w-3.5 shrink-0" />
        <span>{SESSION_LABELS[status]}</span>
      </span>
    );
  }
  if (status === 'active') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-800">
        <CircleDot className="h-3.5 w-3.5 shrink-0" />
        <span>{SESSION_LABELS[status]}</span>
      </span>
    );
  }
  if (status === 'converted_to_ticket') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0062ff]">
        <CircleDot className="h-3.5 w-3.5 shrink-0" />
        <span>{SESSION_LABELS[status]}</span>
      </span>
    );
  }
  if (status === 'purged' || status === 'ended') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
        <Lock className="h-3.5 w-3.5 shrink-0" />
        <span>{SESSION_LABELS[status]}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
      <XCircle className="h-3.5 w-3.5 shrink-0" />
      <span>{SESSION_LABELS[status]}</span>
    </span>
  );
}

export function PriorityText({ priority }: { priority: TicketPriority }) {
  if (priority === 'urgent') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        <span>Khẩn cấp</span>
      </span>
    );
  }
  if (priority === 'priority') {
    return <span className="text-xs font-medium text-amber-800">Ưu tiên</span>;
  }
  return <span className="text-xs text-slate-500">Thông thường</span>;
}
