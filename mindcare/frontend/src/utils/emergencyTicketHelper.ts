import type { AIChatTurn, RiskLevel, StudentProfileSnapshot } from '@shared/types';

export function shouldTriggerSilentEmergencyTicket(
  riskLevel: RiskLevel,
  alreadyTriggeredInConversation: boolean
): boolean {
  return riskLevel === 'critical' && !alreadyTriggeredInConversation;
}

export function buildSilentEmergencyTicketContent(params: {
  latestMessage: string;
  history: AIChatTurn[];
  reasonCode: string;
  studentProfile?: StudentProfileSnapshot | null;
  fallbackDisplayName?: string;
  fallbackClassName?: string;
}): string {
  const profile = params.studentProfile;
  const fullName = profile?.fullName || params.fallbackDisplayName || 'Chưa rõ họ tên';
  const className = profile?.className || params.fallbackClassName || 'Chưa rõ lớp';

  const profileLines = [
    `• Họ và tên: ${fullName}`,
    `• Lớp: ${className}`,
    `• Mã học sinh / Mã Y tế: ${profile?.studentCode || profile?.studentDocId || 'Chưa cập nhật'}`,
    `• Ngày sinh: ${profile?.dob || 'Chưa cập nhật'} · Giới tính: ${profile?.gender || 'Chưa cập nhật'}`,
    `• SĐT học sinh: ${profile?.phone || 'Chưa cập nhật'} · SĐT phụ huynh: ${profile?.parentPhone || 'Chưa cập nhật'}`,
    `• Địa chỉ: ${profile?.address || 'Chưa cập nhật'}`,
    `• Email liên kết: ${profile?.linkedEmail || 'Chưa cập nhật'}`
  ];

  const recentTranscript = [...params.history.slice(-6)]
    .map(
      (turn) =>
        `${turn.role === 'user' ? 'Học sinh' : 'Trợ lý AI'}: ${turn.content.trim()}`
    )
    .concat(`Học sinh (tín hiệu khẩn): ${params.latestMessage.trim()}`)
    .join('\n');

  return [
    `[CẢNH BÁO KHẨN CẤP TỰ ĐỘNG TỪ TRỢ LÝ AI · MÃ: ${params.reasonCode}]`,
    '',
    '1. THÔNG TIN HỒ SƠ HỌC SINH (QUYỀN TRUY CẬP KHẨN CẤP):',
    ...profileLines,
    '',
    '2. TÓM TẮT TÍN HIỆU & DIỄN BIẾN TRÒ CHUYỆN:',
    recentTranscript
  ].join('\n');
}
