import type { Category, TicketStatus } from './types.js';

export const MINDCARE_CATEGORIES: Category[] = [
  {
    id: 'cat-self',
    slug: 'hieu-ve-ban-than',
    name: 'Hiểu về bản thân',
    description: 'Khám phá giá trị cá nhân, điểm mạnh và sự tự tin ở lứa tuổi học trò.',
    order: 1
  },
  {
    id: 'cat-study',
    slug: 'ap-luc-hoc-tap',
    name: 'Áp lực học tập và thi cử',
    description: 'Quản lý kỳ vọng, sắp xếp thời gian và giữ vững tinh thần trước kỳ thi.',
    order: 2
  },
  {
    id: 'cat-friendship',
    slug: 'tinh-ban-va-moi-quan-he',
    name: 'Tình bạn và các mối quan hệ',
    description: 'Giao tiếp lành mạnh, giải quyết xung đột và thiết lập ranh giới cá nhân.',
    order: 3
  },
  {
    id: 'cat-family',
    slug: 'gia-dinh-va-thau-hieu',
    name: 'Gia đình và sự thấu hiểu',
    description: 'Cầu nối lắng nghe giữa học sinh và cha mẹ khi có khác biệt thế hệ.',
    order: 4
  },
  {
    id: 'cat-adolescence',
    slug: 'tuoi-moi-lon-va-cam-xuc',
    name: 'Tuổi mới lớn và cảm xúc',
    description: 'Hiểu những biến đổi tâm sinh lý, gọi tên và điều hòa cảm xúc mỗi ngày.',
    order: 5
  },
  {
    id: 'cat-mental-health',
    slug: 'suc-khoe-tinh-than',
    name: 'Sức khỏe tinh thần',
    description: 'Chăm sóc giấc ngủ, giảm căng thẳng kéo dài và thói quen phục hồi năng lượng.',
    order: 6
  },
  {
    id: 'cat-life-skills',
    slug: 'ky-nang-song',
    name: 'Kỹ năng sống',
    description: 'Kỹ năng từ chối, quản lý thời gian, an toàn trên mạng và thích nghi thay đổi.',
    order: 7
  },
  {
    id: 'cat-help',
    slug: 'khi-nao-can-giup-do',
    name: 'Khi nào cần tìm kiếm sự giúp đỡ?',
    description: 'Nhận biết sớm dấu hiệu quá tải và cách kết nối với người đáng tin cậy.',
    order: 8
  }
];

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  pending: 'Chờ tiếp nhận',
  assigned: 'Đã phân công',
  in_progress: 'Đang xử lý',
  waiting_student: 'Chờ phản hồi từ học sinh',
  resolved: 'Đã xử lý',
  closed: 'Đã kết thúc',
  cancelled: 'Đã hủy'
};

export const SUPPORT_TOPICS = [
  'Áp lực học tập & thi cử',
  'Cảm xúc lo âu / căng thẳng kéo dài',
  'Mối quan hệ bạn bè / lớp học',
  'Gia đình & giao tiếp với người thân',
  'Định hướng bản thân & thích nghi',
  'Vấn đề cần chuyên viên hỗ trợ chuyên sâu'
];

export const PSYCHOLOGY_PORTAL_FULL_NAME =
  'Chuyên trang Tâm lý học đường - Trường THPT Võ Thị Sáu (Bà Rịa - Vũng Tàu)';

export const PSYCHOLOGY_PORTAL_SHORT_NAME =
  'Tâm lý học đường · THPT Võ Thị Sáu';

export const DEFAULT_CONSENT_VERSION = '2026.1';

export const ALLOWED_ATTACHMENT_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/webm',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav'
] as const;

export const MIN_PENDING_EMAIL_THRESHOLD = 5;
export const MAX_PENDING_EMAIL_THRESHOLD = 7;
export const MAX_RANDOM_SPECIALISTS_PER_REMINDER = 2;
