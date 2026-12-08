import crypto from 'node:crypto';
import type { MindCareDataStore } from '../storage/dataStore.js';
import type { Specialist, SpecialistStatus } from '../../../shared/types.js';
import { getFirebaseAuth } from '../config/firebaseAdmin.js';
import { getEnv } from '../config/env.js';
import { defaultServerEmailTransport } from './emailReminderService.js';

export async function createSpecialistAccount(params: {
  store: MindCareDataStore;
  actorId: string;
  fullName: string;
  workEmail: string;
  title: string;
  specialty: string;
}): Promise<{
  specialist: Specialist;
  inviteMethod: 'password_reset_email' | 'password_reset_link_manual' | 'preview_mode';
  inviteNotice: string;
  setupLink?: string;
}> {
  const email = params.workEmail.trim().toLowerCase();
  const existing = await params.store.getSpecialistByEmail(email);
  if (existing) {
    throw new Error('Email công việc này đã tồn tại trong danh sách chuyên viên.');
  }

  const nowIso = new Date().toISOString();
  const id = `spec_${crypto.randomUUID().slice(0, 12)}`;
  const auth = getFirebaseAuth();

  let uid = `preview_${id}`;
  let setupLink: string | undefined;
  let inviteMethod: 'password_reset_email' | 'password_reset_link_manual' | 'preview_mode' =
    'preview_mode';
  let inviteNotice =
    'Tài khoản chuyên viên được tạo trong chế độ Preview (chưa kết nối Firebase Admin Auth).';

  if (auth) {
    // Admin NEVER sets or views specialist password.
    // Firebase Auth creates passwordless user and generates one-time password setup link.
    let userRecord;
    try {
      userRecord = await auth.getUserByEmail(email);
    } catch {
      userRecord = await auth.createUser({
        email,
        displayName: params.fullName.trim(),
        disabled: false
      });
    }
    uid = userRecord.uid;

    const existingClaims = userRecord.customClaims || {};
    await auth.setCustomUserClaims(uid, {
      ...existingClaims,
      mcRole: 'SPECIALIST',
      mcSpecialistId: id
    });

    setupLink = await auth.generatePasswordResetLink(email, {
      url: `${getEnv().appUrl}/specialist`
    });

    const mailResult = await defaultServerEmailTransport({
      toEmails: [email],
      subject: '[Tâm lý học đường · THPT Võ Thị Sáu] Mời kích hoạt tài khoản Chuyên viên tư vấn',
      text: `Xin chào ${params.fullName},\n\nTài khoản chuyên viên Chuyên trang Tâm lý học đường - Trường THPT Võ Thị Sáu (Bà Rịa - Vũng Tàu) của bạn đã được tạo. Vui lòng thiết lập mật khẩu cá nhân tại liên kết sau:\n${setupLink}\n\nQuản trị viên không biết và không lưu mật khẩu của bạn.`,
      html: `<p>Xin chào <strong>${params.fullName}</strong>,</p><p>Tài khoản chuyên viên Chuyên trang Tâm lý học đường - Trường THPT Võ Thị Sáu (Bà Rịa - Vũng Tàu) của bạn đã được tạo. Vui lòng nhấn vào liên kết sau để tự thiết lập mật khẩu cá nhân:</p><p><a href="${setupLink}">Thiết lập mật khẩu Chuyên viên Tâm lý</a></p><p>Quản trị viên không biết và không lưu mật khẩu của bạn.</p>`
    });

    if (mailResult.ok) {
      inviteMethod = 'password_reset_email';
      inviteNotice = 'Đã tạo tài khoản Firebase Auth và gửi email mời thiết lập mật khẩu.';
      setupLink = undefined;
    } else {
      inviteMethod = 'password_reset_link_manual';
      inviteNotice =
        'Đã tạo tài khoản Firebase Auth và sinh liên kết kích hoạt (chưa cấu hình gửi email tự động nên hiển thị liên kết 1 lần cho quản trị viên chuyển tới chuyên viên).';
    }
  }

  const specialist: Specialist = {
    id,
    uid,
    fullName: params.fullName.trim(),
    workEmail: email,
    title: params.title.trim() || 'Chuyên viên Tâm lý học đường',
    specialty: params.specialty.trim() || 'Tư vấn học đường',
    role: 'SPECIALIST',
    status: 'active',
    availability: 'offline',
    canHandleTickets: true,
    createdAt: nowIso,
    createdBy: params.actorId,
    updatedAt: nowIso
  };

  await params.store.saveSpecialist(specialist);
  await params.store.addAuditLog({
    id: `log_${crypto.randomUUID()}`,
    actorRole: 'ADMIN',
    actorId: params.actorId,
    action: 'SPECIALIST_CREATED',
    targetType: 'mc_specialists',
    targetId: specialist.id,
    summary: `Tạo tài khoản chuyên viên ${specialist.fullName} (${specialist.workEmail}).`,
    createdAt: nowIso
  });

  return { specialist, inviteMethod, inviteNotice, setupLink };
}

export async function updateSpecialistAccountStatus(params: {
  store: MindCareDataStore;
  actorId: string;
  specialistId: string;
  status: SpecialistStatus;
  canHandleTickets?: boolean;
}): Promise<Specialist> {
  const specialist = await params.store.getSpecialistById(params.specialistId);
  if (!specialist) {
    throw new Error('Không tìm thấy hồ sơ chuyên viên.');
  }

  const nowIso = new Date().toISOString();
  const shouldDisable = params.status === 'locked' || params.status === 'disabled';

  const auth = getFirebaseAuth();
  if (auth && !specialist.uid.startsWith('preview_')) {
    await auth.updateUser(specialist.uid, { disabled: shouldDisable });
    if (shouldDisable) {
      // Immediately revoke active refresh tokens when specialist is locked/disabled
      await auth.revokeRefreshTokens(specialist.uid);
    }
  }

  specialist.status = params.status;
  if (shouldDisable) {
    specialist.availability = 'offline';
  }
  if (typeof params.canHandleTickets === 'boolean') {
    specialist.canHandleTickets = params.canHandleTickets;
  }
  specialist.updatedAt = nowIso;

  await params.store.saveSpecialist(specialist);
  await params.store.addAuditLog({
    id: `log_${crypto.randomUUID()}`,
    actorRole: 'ADMIN',
    actorId: params.actorId,
    action: shouldDisable ? 'SPECIALIST_LOCKED_OR_DISABLED' : 'SPECIALIST_ACTIVATED',
    targetType: 'mc_specialists',
    targetId: specialist.id,
    summary: `Cập nhật trạng thái chuyên viên ${specialist.fullName} thành ${params.status}${shouldDisable ? ' và thu hồi phiên đăng nhập' : ''}.`,
    createdAt: nowIso
  });

  return specialist;
}
