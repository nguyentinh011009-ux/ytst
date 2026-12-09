import crypto from 'node:crypto';
import { getEnv } from '../config/env.js';

export interface CloudinaryDestroyTarget {
  publicId: string;
  resourceType: 'image' | 'video' | 'raw';
}

export async function destroyCloudinaryAssetsServer(
  targets: CloudinaryDestroyTarget[]
): Promise<{
  deletedPublicIds: string[];
  failedPublicIds: string[];
  missingServerCredentials: boolean;
}> {
  if (!targets.length) {
    return { deletedPublicIds: [], failedPublicIds: [], missingServerCredentials: false };
  }

  const env = getEnv();
  if (!env.cloudinaryApiKey || !env.cloudinaryApiSecret) {
    return {
      deletedPublicIds: [],
      failedPublicIds: targets.map((t) => t.publicId),
      missingServerCredentials: true
    };
  }

  const cloudName = env.cloudinaryCloudName || 'uq7hr3wp';
  const deletedPublicIds: string[] = [];
  const failedPublicIds: string[] = [];

  for (const target of targets) {
    const publicId = String(target.publicId || '').trim();
    if (!publicId) continue;
    const resourceType =
      target.resourceType === 'video' || target.resourceType === 'raw'
        ? target.resourceType
        : 'image';

    const timestamp = Math.floor(Date.now() / 1000);
    const sigPayload = `invalidate=true&public_id=${publicId}&timestamp=${timestamp}${env.cloudinaryApiSecret}`;
    const signature = crypto.createHash('sha1').update(sigPayload).digest('hex');

    const body = new URLSearchParams({
      public_id: publicId,
      timestamp: String(timestamp),
      api_key: env.cloudinaryApiKey,
      invalidate: 'true',
      signature
    });

    try {
      const resp = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/destroy`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString()
        }
      );
      if (!resp.ok) {
        failedPublicIds.push(publicId);
        continue;
      }
      const data = (await resp.json().catch(() => null)) as { result?: string } | null;
      if (data?.result === 'ok' || data?.result === 'not found') {
        deletedPublicIds.push(publicId);
      } else {
        failedPublicIds.push(publicId);
      }
    } catch {
      failedPublicIds.push(publicId);
    }
  }

  return {
    deletedPublicIds,
    failedPublicIds,
    missingServerCredentials: false
  };
}
