import { getEnv, type MindCareEnv } from '../config/env.js';

export interface PublicIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export const FALLBACK_STUN_SERVERS: PublicIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' }
];

let cachedMeteredResult: { expiresAtMs: number; servers: PublicIceServer[] } | null = null;

function sanitizeIceServerEntry(raw: unknown): PublicIceServer | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawUrls = obj.urls;
  let urls: string | string[] | null = null;
  if (typeof rawUrls === 'string' && rawUrls.trim()) {
    urls = rawUrls.trim();
  } else if (Array.isArray(rawUrls)) {
    const cleaned = rawUrls
      .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
      .map((u) => u.trim());
    if (cleaned.length > 0) urls = cleaned.length === 1 ? cleaned[0] : cleaned;
  }
  if (!urls) return null;

  const entry: PublicIceServer = { urls };
  if (typeof obj.username === 'string' && obj.username.trim()) {
    entry.username = obj.username.trim();
  }
  if (typeof obj.credential === 'string' && obj.credential.trim()) {
    entry.credential = obj.credential.trim();
  }
  return entry;
}

export function parseStaticIceServersFromEnv(
  env: Pick<MindCareEnv, 'rtcIceServersJson' | 'turnUrls' | 'turnUsername' | 'turnCredential'>
): PublicIceServer[] {
  const servers: PublicIceServer[] = [];

  if (env.rtcIceServersJson) {
    try {
      const parsed = JSON.parse(env.rtcIceServersJson);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const entry = sanitizeIceServerEntry(item);
          if (entry) servers.push(entry);
        }
      }
    } catch {
      // Ignore malformed JSON in RTC_ICE_SERVERS_JSON
    }
  }

  if (env.turnUrls) {
    const urls = env.turnUrls
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const url of urls) {
      const entry: PublicIceServer = { urls: url };
      if (env.turnUsername) entry.username = env.turnUsername;
      if (env.turnCredential) entry.credential = env.turnCredential;
      servers.push(entry);
    }
  }

  return servers;
}

export function hasTurnConfigured(servers: readonly PublicIceServer[]): boolean {
  return servers.some((srv) => {
    const urls = Array.isArray(srv.urls) ? srv.urls : [srv.urls];
    return urls.some((u) => /^turns?:/i.test(u.trim()));
  });
}

export async function resolveRtcIceServers(
  customEnv?: MindCareEnv,
  fetchFn: typeof fetch = fetch
): Promise<{ iceServers: PublicIceServer[]; hasTurn: boolean }> {
  const env = customEnv || getEnv();
  const collected: PublicIceServer[] = [...parseStaticIceServersFromEnv(env)];

  if (env.meteredTurnDomain && env.meteredTurnApiKey) {
    const now = Date.now();
    if (cachedMeteredResult && cachedMeteredResult.expiresAtMs > now) {
      collected.push(...cachedMeteredResult.servers);
    } else {
      const domain = env.meteredTurnDomain.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
      const endpoint = `https://${domain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(
        env.meteredTurnApiKey
      )}`;
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3500);
        const res = await fetchFn(endpoint, { signal: controller.signal }).finally(() =>
          clearTimeout(timeout)
        );
        if (res.ok) {
          const payload = await res.json();
          if (Array.isArray(payload)) {
            const valid = payload
              .map(sanitizeIceServerEntry)
              .filter((item): item is PublicIceServer => item !== null);
            if (valid.length > 0) {
              cachedMeteredResult = {
                expiresAtMs: now + 5 * 60_000,
                servers: valid
              };
              collected.push(...valid);
            }
          }
        }
      } catch {
        // Fallback to STUN cleanly if Metered fetch fails
      }
    }
  }

  // Deduplicate and always append fallback public STUN pool
  const deduped: PublicIceServer[] = [];
  const seen = new Set<string>();
  for (const srv of [...collected, ...FALLBACK_STUN_SERVERS]) {
    const urls = Array.isArray(srv.urls) ? srv.urls.join(',') : srv.urls;
    const key = `${urls}|${srv.username || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(srv);
  }

  return {
    iceServers: deduped,
    hasTurn: hasTurnConfigured(deduped)
  };
}

export function resetIceCacheForTest(): void {
  cachedMeteredResult = null;
}
