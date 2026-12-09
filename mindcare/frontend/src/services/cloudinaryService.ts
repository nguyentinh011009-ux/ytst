import { getMindCareApiBase } from '../config/runtime';
import { getActiveBearerToken } from './api';
import { classifyMediaFile, type CloudinaryDestroyTarget } from '../utils/mindcareHelpers';
import type { SessionAttachmentMeta } from '@shared/types';

export const YTS_CLOUDINARY_CONFIG = {
  cloudName: 'uq7hr3wp',
  uploadPreset: 'yte_thptvothisau'
};

interface CloudinaryUploadRawResponse {
  public_id?: string;
  secure_url?: string;
  resource_type?: 'image' | 'video' | 'raw';
  delete_token?: string;
  bytes?: number;
  duration?: number;
  error?: { message?: string };
}

export async function uploadMediaToCloudinary(params: {
  file: Blob | File;
  scopeType: 'session' | 'ticket';
  scopeId: string;
  fileName?: string;
  durationSeconds?: number;
}): Promise<SessionAttachmentMeta> {
  const rawName =
    params.fileName ||
    (params.file instanceof File ? params.file.name : `clip_${Date.now()}.webm`);
  const classified = classifyMediaFile(params.file.type || '', rawName);
  if (!classified.ok) {
    throw new Error(classified.error);
  }
  if (params.file.size === 0) {
    throw new Error('Tệp tải lên bị rỗng.');
  }
  if (params.file.size > classified.maxBytes) {
    const maxMb = Math.round(classified.maxBytes / (1024 * 1024));
    throw new Error(`Dung lượng tệp vượt quá giới hạn tối đa ${maxMb}MB.`);
  }

  const formData = new FormData();
  formData.append('file', params.file, rawName);
  formData.append('upload_preset', YTS_CLOUDINARY_CONFIG.uploadPreset);
  formData.append('folder', `yts_mindcare/${params.scopeType}/${params.scopeId}`);

  const endpoint = `https://api.cloudinary.com/v1_1/${YTS_CLOUDINARY_CONFIG.cloudName}/${classified.resourceType}/upload`;
  const res = await fetch(endpoint, {
    method: 'POST',
    body: formData
  });

  const data = (await res.json().catch(() => null)) as CloudinaryUploadRawResponse | null;
  if (!res.ok || !data?.public_id || !data?.secure_url) {
    throw new Error(
      data?.error?.message || 'Không thể tải tệp lên Cloudinary. Vui lòng thử lại.'
    );
  }

  return {
    id: `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    scopeType: params.scopeType,
    scopeId: params.scopeId,
    fileName: rawName.replace(/[^\w.\-() ]+/g, '_').slice(0, 90),
    mimeType: params.file.type || (classified.mediaKind === 'image' ? 'image/jpeg' : 'video/webm'),
    sizeBytes: data.bytes || params.file.size,
    mediaKind: classified.mediaKind,
    durationSeconds:
      params.durationSeconds ??
      (typeof data.duration === 'number' ? Math.round(data.duration) : undefined),
    publicId: data.public_id,
    secureUrl: data.secure_url,
    resourceType: data.resource_type || classified.resourceType,
    deleteToken: data.delete_token,
    createdAt: new Date().toISOString()
  };
}

async function deleteByCloudinaryToken(deleteToken: string): Promise<boolean> {
  try {
    const form = new FormData();
    form.append('token', deleteToken);
    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${YTS_CLOUDINARY_CONFIG.cloudName}/delete_by_token`,
      {
        method: 'POST',
        body: form
      }
    );
    if (!res.ok) return false;
    const json = (await res.json().catch(() => null)) as { result?: string } | null;
    return json?.result === 'ok';
  } catch {
    return false;
  }
}

export async function destroyCloudinaryAssets(
  targets: CloudinaryDestroyTarget[]
): Promise<{
  attempted: number;
  deleted: number;
  failedPublicIds: string[];
  missingServerCredentials: boolean;
}> {
  if (targets.length === 0) {
    return { attempted: 0, deleted: 0, failedPublicIds: [], missingServerCredentials: false };
  }

  let deleted = 0;
  const remaining: CloudinaryDestroyTarget[] = [];

  for (const target of targets) {
    if (target.deleteToken) {
      const ok = await deleteByCloudinaryToken(target.deleteToken);
      if (ok) {
        deleted += 1;
        continue;
      }
    }
    remaining.push(target);
  }

  if (remaining.length === 0) {
    return {
      attempted: targets.length,
      deleted,
      failedPublicIds: [],
      missingServerCredentials: false
    };
  }

  try {
    const token = await getActiveBearerToken();
    const res = await fetch(`${getMindCareApiBase()}/counseling/cloudinary/destroy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({
        assets: remaining.map((r) => ({
          publicId: r.publicId,
          resourceType: r.resourceType
        }))
      })
    });
    const isJson = res.headers.get('content-type')?.includes('application/json');
    const data = isJson
      ? ((await res.json()) as {
          deletedPublicIds?: string[];
          failedPublicIds?: string[];
          missingServerCredentials?: boolean;
        })
      : null;

    if (res.ok && data) {
      const serverDeleted = data.deletedPublicIds?.length || 0;
      const serverFailed = data.failedPublicIds || [];
      return {
        attempted: targets.length,
        deleted: deleted + serverDeleted,
        failedPublicIds: serverFailed,
        missingServerCredentials: Boolean(data.missingServerCredentials)
      };
    }
  } catch {
    // Fall through to failed tracking
  }

  return {
    attempted: targets.length,
    deleted,
    failedPublicIds: remaining.map((r) => r.publicId),
    missingServerCredentials: false
  };
}
