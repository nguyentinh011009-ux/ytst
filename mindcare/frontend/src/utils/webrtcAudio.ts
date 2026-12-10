import type { VoiceCallIceCandidate } from '@shared/types';

export const DEFAULT_STUN_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' }
];

export function hasTurnIceServer(servers: readonly RTCIceServer[]): boolean {
  return servers.some((srv) => {
    const urls = Array.isArray(srv.urls) ? srv.urls : [srv.urls];
    return urls.some((u) => typeof u === 'string' && /^turns?:/i.test(u.trim()));
  });
}

export function buildRtcConfiguration(customServers?: readonly RTCIceServer[]): RTCConfiguration {
  const merged: RTCIceServer[] = [];
  const seen = new Set<string>();

  const pushServer = (srv: RTCIceServer) => {
    if (!srv || !srv.urls) return;
    const urlsList = (Array.isArray(srv.urls) ? srv.urls : [srv.urls])
      .map((u) => (typeof u === 'string' ? u.trim() : ''))
      .filter(Boolean);
    if (urlsList.length === 0) return;

    const dedupKey = `${urlsList.join(',')}|${srv.username || ''}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);

    merged.push({
      ...srv,
      urls: urlsList.length === 1 ? urlsList[0] : urlsList
    });
  };

  if (customServers && customServers.length > 0) {
    customServers.forEach(pushServer);
  }
  DEFAULT_STUN_ICE_SERVERS.forEach(pushServer);

  return {
    iceServers: merged,
    iceCandidatePoolSize: 4,
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require'
  };
}

export interface RawIceCandidateInput {
  candidate?: string | null;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
}

export function buildSanitizedIceCandidate(
  input: RawIceCandidateInput | null | undefined,
  from: 'student' | 'specialist',
  createdAt?: string
): VoiceCallIceCandidate | null {
  const rawCandidate = typeof input?.candidate === 'string' ? input.candidate.trim() : '';
  if (!rawCandidate) return null;

  return {
    candidate: rawCandidate,
    sdpMid: input?.sdpMid ?? null,
    sdpMLineIndex:
      typeof input?.sdpMLineIndex === 'number' && Number.isFinite(input.sdpMLineIndex)
        ? input.sdpMLineIndex
        : null,
    from,
    createdAt: createdAt || new Date().toISOString()
  };
}

export function candidateDedupeKey(c: RawIceCandidateInput): string {
  return `${(c.candidate || '').trim()}|${c.sdpMid ?? ''}|${
    typeof c.sdpMLineIndex === 'number' ? c.sdpMLineIndex : ''
  }`;
}

export interface IceCandidateQueue {
  isRemoteReady: () => boolean;
  enqueue: (
    incoming: VoiceCallIceCandidate | readonly VoiceCallIceCandidate[] | null | undefined
  ) => VoiceCallIceCandidate[];
  markRemoteReady: () => VoiceCallIceCandidate[];
  reset: () => void;
  pendingCount: () => number;
}

export function createIceCandidateQueue(): IceCandidateQueue {
  let remoteReady = false;
  const seen = new Set<string>();
  let pending: VoiceCallIceCandidate[] = [];

  return {
    isRemoteReady: () => remoteReady,
    enqueue: (incoming) => {
      if (!incoming) return [];
      const list = Array.isArray(incoming) ? incoming : [incoming];
      const readyToApply: VoiceCallIceCandidate[] = [];

      for (const item of list) {
        const sanitized = buildSanitizedIceCandidate(item, item.from, item.createdAt);
        if (!sanitized) continue;
        const key = candidateDedupeKey(sanitized);
        if (seen.has(key)) continue;
        seen.add(key);

        if (remoteReady) {
          readyToApply.push(sanitized);
        } else {
          pending.push(sanitized);
        }
      }

      return readyToApply;
    },
    markRemoteReady: () => {
      remoteReady = true;
      if (pending.length === 0) return [];
      const flushed = pending;
      pending = [];
      return flushed;
    },
    reset: () => {
      remoteReady = false;
      seen.clear();
      pending = [];
    },
    pendingCount: () => pending.length
  };
}

export interface MinimalMediaStreamLike {
  getTracks?: () => readonly unknown[];
  addTrack?: (track: unknown) => void;
}

export function resolveRemoteAudioStream<TTrack = MediaStreamTrack>(
  existingStream: MediaStream | null,
  event: { track?: TTrack | null; streams?: readonly MediaStream[] | null },
  createStream: () => MediaStream = () => new MediaStream()
): MediaStream | null {
  const streamFromEvent = event.streams && event.streams.length > 0 ? event.streams[0] : null;
  if (streamFromEvent) {
    if (
      event.track &&
      typeof streamFromEvent.getTracks === 'function' &&
      !streamFromEvent.getTracks().includes(event.track as unknown as MediaStreamTrack) &&
      typeof streamFromEvent.addTrack === 'function'
    ) {
      streamFromEvent.addTrack(event.track as unknown as MediaStreamTrack);
    }
    return streamFromEvent;
  }

  if (!event.track) return existingStream;

  const targetStream = existingStream || createStream();
  if (
    typeof targetStream.getTracks === 'function' &&
    !targetStream.getTracks().includes(event.track as unknown as MediaStreamTrack) &&
    typeof targetStream.addTrack === 'function'
  ) {
    targetStream.addTrack(event.track as unknown as MediaStreamTrack);
  }
  return targetStream;
}

export type RtcAudioHealthStatus =
  | 'connecting'
  | 'audio_ready'
  | 'autoplay_blocked'
  | 'nat_blocked'
  | 'on_hold';

export interface RtcAudioHealthSummary {
  status: RtcAudioHealthStatus;
  label: string;
  hint?: string;
  showPlayAudioButton: boolean;
  showReconnectIceButton: boolean;
}

export function mapRtcConnectionHealth(input: {
  phase: 'ringing' | 'connected' | 'other';
  iceState: string;
  connState?: string;
  hasRemoteAudio: boolean;
  audioBlocked: boolean;
  remoteHold?: boolean;
  hasTurn: boolean;
  iceSlow?: boolean;
}): RtcAudioHealthSummary {
  if (input.phase !== 'connected') {
    return {
      status: 'connecting',
      label: 'Đang thiết lập kênh âm thanh...',
      showPlayAudioButton: false,
      showReconnectIceButton: false
    };
  }

  if (input.remoteHold) {
    return {
      status: 'on_hold',
      label: 'Cuộc gọi đang tạm giữ máy',
      showPlayAudioButton: false,
      showReconnectIceButton: false
    };
  }

  const iceConnected = input.iceState === 'connected' || input.iceState === 'completed';
  const iceFailed =
    input.iceState === 'failed' ||
    input.iceState === 'disconnected' ||
    input.connState === 'failed' ||
    Boolean(input.iceSlow && !iceConnected);

  if (iceFailed) {
    return {
      status: 'nat_blocked',
      label: input.iceSlow && input.iceState === 'checking'
        ? 'Kết nối âm thanh qua mạng hiện tại quá chậm hoặc bị chặn NAT'
        : 'Đường truyền mạng đang chặn âm thanh P2P',
      hint: input.hasTurn
        ? 'Kết nối mạng vừa gián đoạn. Hãy bấm Kết nối lại âm thanh hoặc kiểm tra Wi-Fi/4G.'
        : 'Hai thiết bị đang ở hai mạng khác nhau có tường lửa/4G symmetric NAT. Hãy thử bấm Kết nối lại âm thanh hoặc cấu hình TURN relay miễn phí.',
      showPlayAudioButton: input.audioBlocked,
      showReconnectIceButton: true
    };
  }

  if (input.audioBlocked) {
    return {
      status: 'autoplay_blocked',
      label: 'Trình duyệt đang chặn tự phát loa',
      hint: 'Hãy bấm nút "Bật loa nghe" bên dưới để mở âm thanh cuộc gọi.',
      showPlayAudioButton: true,
      showReconnectIceButton: false
    };
  }

  if (iceConnected && input.hasRemoteAudio) {
    return {
      status: 'audio_ready',
      label: 'Âm thanh hai chiều đã thông',
      showPlayAudioButton: false,
      showReconnectIceButton: false
    };
  }

  return {
    status: 'connecting',
    label: iceConnected
      ? 'Đã kết nối mạng, đang đồng bộ luồng âm thanh...'
      : 'Đang kết nối đường truyền âm thanh (ICE)...',
    showPlayAudioButton: false,
    showReconnectIceButton: false
  };
}

export async function acquireMicrophoneStream(): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Thiết bị hoặc trình duyệt hiện tại không hỗ trợ truy cập micro.');
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    });
  } catch (err) {
    // Some older browsers or virtual audio devices reject audio constraint objects
    if (err instanceof DOMException && err.name === 'OverconstrainedError') {
      return navigator.mediaDevices.getUserMedia({ audio: true });
    }
    if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
      throw new Error(
        'Trình duyệt chưa được cấp quyền Micro. Vui lòng cho phép quyền Micro trong thanh địa chỉ rồi gọi lại.'
      );
    }
    if (err instanceof DOMException && err.name === 'NotFoundError') {
      throw new Error('Không tìm thấy thiết bị Micro trên máy để thực hiện cuộc gọi.');
    }
    throw err;
  }
}

export async function tryPlayRemoteAudio(audioEl: HTMLAudioElement | null): Promise<boolean> {
  if (!audioEl) return false;
  audioEl.muted = false;
  audioEl.volume = 1;
  audioEl.setAttribute('playsinline', '');
  try {
    await audioEl.play();
    return true;
  } catch {
    return false;
  }
}
