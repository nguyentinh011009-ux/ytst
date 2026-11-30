import type { Specialist } from '../../../shared/types.js';
import {
  SEED_ADMIN_SETTINGS,
  SEED_ARTICLES,
  SEED_CATEGORIES,
  SEED_CONSENT_VERSION
} from '../../../shared/seedDefaults.js';

export { SEED_ADMIN_SETTINGS, SEED_ARTICLES, SEED_CATEGORIES, SEED_CONSENT_VERSION };

// Synthetic non-real specialist profile strictly for preview mode when Firebase is not configured
export const PREVIEW_SEED_SPECIALISTS: Specialist[] = [
  {
    id: 'spec_preview_1',
    uid: 'preview-spec-1',
    fullName: 'Cô Nguyễn Thị Minh An (Mẫu)',
    workEmail: 'specialist.demo1@vts-mindcare.local',
    title: 'Chuyên viên Tâm lý học đường',
    specialty: 'Áp lực học tập & Điều hòa cảm xúc',
    role: 'SPECIALIST',
    status: 'active',
    availability: 'online',
    canHandleTickets: true,
    createdAt: '2026-11-01T00:00:00.000Z',
    createdBy: 'system',
    updatedAt: '2026-11-01T00:00:00.000Z'
  },
  {
    id: 'spec_preview_2',
    uid: 'preview-spec-2',
    fullName: 'Thầy Trần Hoàng Nam (Mẫu)',
    workEmail: 'specialist.demo2@vts-mindcare.local',
    title: 'Cán bộ Tham vấn học đường',
    specialty: 'Kỹ năng sống & Quan hệ bạn bè',
    role: 'SPECIALIST',
    status: 'active',
    availability: 'offline',
    canHandleTickets: true,
    createdAt: '2026-11-01T00:00:00.000Z',
    createdBy: 'system',
    updatedAt: '2026-11-01T00:00:00.000Z'
  }
];
