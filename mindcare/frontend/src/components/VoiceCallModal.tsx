import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PhoneCall,
  PhoneOff,
  Mic,
  MicOff,
  MessageSquareHeart,
  FileText,
  X,
  Loader2,
  ShieldCheck,
  Radio,
  Clock,
  PauseCircle
} from 'lucide-react';
import { mindCareApi, ApiError } from '../services/api';
import { resolveVoiceCallStartRouting } from '../utils/mindcareHelpers';
import {
  computeVoiceCallQueueInfo,
  evaluateCallTimeoutAndRotation,
  VOICE_CALL_RING_ROTATE_SECONDS,
  VOICE_CALL_TOTAL_TIMEOUT_SECONDS
} from '../utils/voiceCallDispatch';
import { SUPPORT_TOPICS } from '@shared/constants';
import type { IdentityMode, TicketPriority, VoiceCallRecord } from '@shared/types';

interface VoiceCallModalProps {
  open: boolean;
  defaultTopic?: string;
  defaultIdentityMode?: IdentityMode;
  defaultPriority?: TicketPriority;
  isEmergency?: boolean;
  studentPublicLabel?: string;
  onClose: () => void;
}

type CallUiPhase =
  | 'setup'
  | 'checking'
  | 'offline'
  | 'ringing'
  | 'connected'
  | 'declined'
  | 'missed'
  | 'ended'
  | 'error';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

function formatTimer(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function VoiceCallModal({
  open,
  defaultTopic,
  defaultIdentityMode = 'anonymous',
  defaultPriority = 'priority',
  isEmergency = false,
  studentPublicLabel = 'Học sinh công khai',
  onClose
}: VoiceCallModalProps) {
  const [phase, setPhase] = useState<CallUiPhase>('checking');
  const [onlineCount, setOnlineCount] = useState<number>(0);
  const [totalActiveCount, setTotalActiveCount] = useState<number>(0);
  const [topic, setTopic] = useState(defaultTopic || SUPPORT_TOPICS[0]);
  const [identityMode, setIdentityMode] = useState<IdentityMode>(defaultIdentityMode);
  const [priority, setPriority] = useState<TicketPriority>(
    isEmergency ? 'urgent' : defaultPriority
  );
  const [callRecord, setCallRecord] = useState<VoiceCallRecord | null>(null);
  const [activeCalls, setActiveCalls] = useState<VoiceCallRecord[]>([]);
  const [muted, setMuted] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [remainingOfferSeconds, setRemainingOfferSeconds] = useState(
    VOICE_CALL_RING_ROTATE_SECONDS
  );
  const [remainingTotalSeconds, setRemainingTotalSeconds] = useState(
    VOICE_CALL_TOTAL_TIMEOUT_SECONDS
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);
  const activeCallsUnsubRef = useRef<(() => void) | null>(null);
  const addedCandidatesRef = useRef<Set<string>>(new Set());
  const remoteDescAppliedRef = useRef(false);
  const activeCallIdRef = useRef<string | null>(null);
  const callRecordRef = useRef<VoiceCallRecord | null>(null);
  const rotatingOfferKeyRef = useRef<string | null>(null);
  const expiringRef = useRef(false);

  callRecordRef.current = callRecord;

  const teardownRtc = () => {
    if (unsubRef.current) {
      unsubRef.current();
      unsubRef.current = null;
    }
    if (activeCallsUnsubRef.current) {
      activeCallsUnsubRef.current();
      activeCallsUnsubRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // Ignore close error
      }
      pcRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    addedCandidatesRef.current.clear();
    remoteDescAppliedRef.current = false;
  };

  useEffect(() => {
    if (!open) {
      teardownRtc();
      activeCallIdRef.current = null;
      rotatingOfferKeyRef.current = null;
      expiringRef.current = false;
      setCallRecord(null);
      setActiveCalls([]);
      setElapsedSeconds(0);
      setMuted(false);
      setErrorMsg(null);
      return;
    }

    setTopic(defaultTopic || SUPPORT_TOPICS[0]);
    setIdentityMode(defaultIdentityMode);
    setPriority(isEmergency ? 'urgent' : defaultPriority);
    setPhase('checking');
    setErrorMsg(null);
    rotatingOfferKeyRef.current = null;
    expiringRef.current = false;

    let active = true;
    mindCareApi
      .getAvailability()
      .then((res) => {
        if (!active) return;
        const online = res.onlineCount || 0;
        const total = res.totalActiveCount ?? online;
        setOnlineCount(online);
        setTotalActiveCount(total);
        const routing = resolveVoiceCallStartRouting(online, total);
        setPhase(routing.allowed ? 'setup' : 'offline');
      })
      .catch(() => {
        if (!active) return;
        setOnlineCount(0);
        setTotalActiveCount(0);
        setPhase('offline');
      });

    return () => {
      active = false;
    };
  }, [open, defaultTopic, defaultIdentityMode, defaultPriority, isEmergency]);

  useEffect(() => {
    if (phase !== 'ringing') return;
    const unsubscribeAll = mindCareApi.subscribeActiveVoiceCalls((calls) => {
      setActiveCalls(calls);
    });
    activeCallsUnsubRef.current = unsubscribeAll;
    return () => {
      unsubscribeAll();
      if (activeCallsUnsubRef.current === unsubscribeAll) {
        activeCallsUnsubRef.current = null;
      }
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'ringing' && phase !== 'connected') return;
    const startMs = Date.now();
    setElapsedSeconds(0);

    const interval = window.setInterval(() => {
      const nowMs = Date.now();
      const currentCall = callRecordRef.current;
      if (phase === 'connected' && currentCall?.answeredAt) {
        const ansMs = Date.parse(currentCall.answeredAt);
        if (Number.isFinite(ansMs)) {
          setElapsedSeconds(Math.max(0, Math.floor((nowMs - ansMs) / 1000)));
        } else {
          setElapsedSeconds(Math.max(0, Math.floor((nowMs - startMs) / 1000)));
        }
        return;
      }

      if (phase === 'ringing' && currentCall) {
        const timing = evaluateCallTimeoutAndRotation(currentCall, nowMs);
        setElapsedSeconds(timing.elapsedTotalSeconds);
        setRemainingOfferSeconds(timing.remainingOfferSeconds);
        setRemainingTotalSeconds(timing.remainingTotalSeconds);

        if (
          timing.action === 'expire_missed' &&
          activeCallIdRef.current &&
          !expiringRef.current
        ) {
          expiringRef.current = true;
          const callId = activeCallIdRef.current;
          void mindCareApi.endVoiceCall(callId, 'missed', 'student').catch(() => {});
          teardownRtc();
          activeCallIdRef.current = null;
          setPhase('missed');
          return;
        }

        if (timing.action === 'rotate_specialist' && activeCallIdRef.current) {
          const offerKey = `${currentCall.targetSpecialistId || 'none'}:${
            currentCall.currentOfferStartedAt || currentCall.createdAt
          }`;
          if (rotatingOfferKeyRef.current !== offerKey) {
            rotatingOfferKeyRef.current = offerKey;
            void mindCareApi.rotateVoiceCallTarget(activeCallIdRef.current).catch(() => {});
          }
        }
      } else {
        setElapsedSeconds(Math.max(0, Math.floor((nowMs - startMs) / 1000)));
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [phase]);

  const queueInfo = useMemo(() => {
    if (!callRecord) return null;
    return computeVoiceCallQueueInfo(callRecord, activeCalls, onlineCount);
  }, [callRecord, activeCalls, onlineCount]);

  const handleStartCall = async () => {
    setErrorMsg(null);
    setPhase('checking');
    rotatingOfferKeyRef.current = null;
    expiringRef.current = false;

    try {
      const { call } = await mindCareApi.createVoiceCall({
        topic,
        identityMode,
        priority: isEmergency ? 'urgent' : priority,
        isEmergency
      });
      activeCallIdRef.current = call.id;
      setCallRecord(call);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof RTCPeerConnection === 'undefined'
      ) {
        await mindCareApi.endVoiceCall(call.id, 'cancelled', 'student').catch(() => {});
        activeCallIdRef.current = null;
        setErrorMsg('Thiết bị hoặc trình duyệt hiện tại không hỗ trợ gọi thoại WebRTC.');
        setPhase('error');
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.ontrack = (event) => {
        if (remoteAudioRef.current && event.streams[0]) {
          remoteAudioRef.current.srcObject = event.streams[0];
          void remoteAudioRef.current.play().catch(() => {});
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void mindCareApi
            .appendVoiceCallIceCandidate(call.id, 'student', {
              candidate: event.candidate.candidate,
              sdpMid: event.candidate.sdpMid,
              sdpMLineIndex: event.candidate.sdpMLineIndex,
              from: 'student',
              createdAt: new Date().toISOString()
            })
            .catch(() => {});
        }
      };

      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);
      if (offer.sdp) {
        await mindCareApi.setVoiceCallOffer(call.id, offer.sdp);
      }

      setPhase('ringing');

      unsubRef.current = mindCareApi.subscribeVoiceCall(call.id, async (nextCall) => {
        if (!nextCall) return;
        setCallRecord(nextCall);

        if (nextCall.answerSdp && !remoteDescAppliedRef.current && pcRef.current) {
          try {
            await pcRef.current.setRemoteDescription({
              type: 'answer',
              sdp: nextCall.answerSdp
            });
            remoteDescAppliedRef.current = true;
          } catch {
            // Ignore SDP race errors
          }
        }

        if (nextCall.specialistCandidates && pcRef.current && remoteDescAppliedRef.current) {
          for (const c of nextCall.specialistCandidates) {
            const key = `${c.candidate}|${c.sdpMid ?? ''}|${c.sdpMLineIndex ?? ''}`;
            if (addedCandidatesRef.current.has(key)) continue;
            addedCandidatesRef.current.add(key);
            try {
              await pcRef.current.addIceCandidate({
                candidate: c.candidate,
                sdpMid: c.sdpMid ?? undefined,
                sdpMLineIndex: c.sdpMLineIndex ?? undefined
              });
            } catch {
              // Ignore invalid candidate
            }
          }
        }

        if (nextCall.status === 'connected') {
          setPhase('connected');
        } else if (nextCall.status === 'declined') {
          teardownRtc();
          activeCallIdRef.current = null;
          setPhase('declined');
        } else if (nextCall.status === 'missed') {
          teardownRtc();
          activeCallIdRef.current = null;
          setPhase('missed');
        } else if (nextCall.status === 'ended' || nextCall.status === 'cancelled') {
          teardownRtc();
          activeCallIdRef.current = null;
          setPhase('ended');
        }
      });
    } catch (err) {
      teardownRtc();
      if (activeCallIdRef.current) {
        void mindCareApi.endVoiceCall(activeCallIdRef.current, 'cancelled', 'student').catch(() => {});
        activeCallIdRef.current = null;
      }
      if (err instanceof ApiError && err.code === 'NO_SPECIALIST_ONLINE') {
        setPhase('offline');
        return;
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'Không thể thiết lập cuộc gọi thoại lúc này.'
      );
      setPhase('error');
    }
  };

  const handleToggleMute = () => {
    if (!streamRef.current) return;
    const nextMuted = !muted;
    streamRef.current.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setMuted(nextMuted);
  };

  const handleHangup = async () => {
    const callId = activeCallIdRef.current;
    const finalStatus = phase === 'ringing' ? 'cancelled' : 'ended';
    teardownRtc();
    activeCallIdRef.current = null;
    if (callId) {
      await mindCareApi.endVoiceCall(callId, finalStatus, 'student').catch(() => {});
    }
    onClose();
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gọi thoại với chuyên viên tâm lý"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
    >
      <div className="yts-form-card mc-animate-in w-full max-w-md overflow-hidden bg-white p-6 shadow-2xl">
        <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#0062ff]">
              <PhoneCall className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Gọi thoại Chuyên viên
              </h2>
              <p className="text-xs text-slate-500">
                Kết nối âm thanh trực tiếp 1-1 qua WebRTC
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleHangup()}
            aria-label="Đóng cửa sổ gọi thoại"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {phase === 'checking' && (
          <div className="py-10 text-center">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-[#0062ff]" />
            <p className="mt-3 text-sm font-medium text-slate-700">
              Đang kiểm tra chuyên viên &amp; hàng đợi kết nối...
            </p>
          </div>
        )}

        {(phase === 'offline' || phase === 'declined' || phase === 'missed') && (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-sm text-amber-950">
              <p className="font-display font-bold">
                {phase === 'declined'
                  ? 'Chuyên viên hiện đang bận và chưa thể nhận cuộc gọi lúc này.'
                  : phase === 'missed'
                    ? 'Chưa có chuyên viên tiếp nhận sau 180 giây (3 phút xoay vòng kết nối).'
                    : 'Hiện chưa có chuyên viên khả dụng trong hệ thống để nhận cuộc gọi.'}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-amber-900">
                Bạn có thể trò chuyện ngay với Trợ lý AI hoặc tạo Phiếu hỗ trợ để chuyên viên phản hồi sớm nhất và gửi thông báo tới hộp thư của bạn.
              </p>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <Link
                to="/support/chat"
                onClick={onClose}
                className="yts-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 px-4 py-2.5 text-sm"
              >
                <MessageSquareHeart className="h-4 w-4" />
                <span>Chat với AI</span>
              </Link>
              <Link
                to="/tickets?newTicket=1"
                onClick={onClose}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50"
              >
                <FileText className="h-4 w-4 text-[#0062ff]" />
                <span>Tạo phiếu hỗ trợ</span>
              </Link>
            </div>
          </div>
        )}

        {phase === 'setup' && (
          <div className="mt-4 space-y-4">
            {onlineCount > 0 ? (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
                <Radio className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Hiện có {onlineCount} chuyên viên đang Online sẵn sàng nhận cuộc gọi.</span>
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-950">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Chuyên viên hiện không Online ({totalActiveCount} chuyên viên khả dụng): hệ thống sẽ tự động đổ chuông tới ứng dụng chuyên viên ngẫu nhiên, chuyển máy mỗi 60 giây trong tối đa 180 giây.
                </span>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="vc-topic" className="block text-xs font-bold text-slate-700 uppercase">
                  Chủ đề cuộc gọi
                </label>
                <select
                  id="vc-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {SUPPORT_TOPICS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="vc-priority"
                  className="block text-xs font-bold text-slate-700 uppercase"
                >
                  Mức độ cần hỗ trợ
                </label>
                <select
                  id="vc-priority"
                  value={isEmergency ? 'urgent' : priority}
                  disabled={isEmergency}
                  onChange={(e) => setPriority(e.target.value as TicketPriority)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-rose-50"
                >
                  <option value="normal">Bình thường</option>
                  <option value="priority">Ưu tiên</option>
                  <option value="urgent">Khẩn cấp</option>
                </select>
              </div>
            </div>

            <div>
              <span className="block text-xs font-bold text-slate-700 uppercase">
                Chế độ danh tính khi gọi
              </span>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIdentityMode('anonymous')}
                  className={`min-h-[44px] rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                    identityMode === 'anonymous'
                      ? 'border-[#0062ff] bg-blue-50 text-[#0062ff]'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  <span className="block font-bold">Ẩn danh</span>
                  <span className="text-[11px] font-normal text-slate-500">Che họ tên &amp; lớp</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIdentityMode('public')}
                  className={`min-h-[44px] rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                    identityMode === 'public'
                      ? 'border-[#0062ff] bg-blue-50 text-[#0062ff]'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  <span className="block font-bold">Công khai</span>
                  <span className="line-clamp-1 text-[11px] font-normal text-slate-500">
                    {studentPublicLabel}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>Cuộc gọi thoại không ghi âm lưu trữ trên máy chủ.</span>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleStartCall()}
                className="yts-btn-primary inline-flex min-h-[44px] items-center gap-2 px-5 py-2 text-sm"
              >
                <PhoneCall className="h-4 w-4" />
                <span>Bắt đầu gọi thoại</span>
              </button>
            </div>
          </div>
        )}

        {(phase === 'ringing' || phase === 'connected') && (
          <div className="mt-5 space-y-5 text-center">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-blue-50 text-[#0062ff] ring-8 ring-blue-100/70">
              <PhoneCall className={`h-8 w-8 ${phase === 'ringing' ? 'animate-pulse' : ''}`} />
            </div>

            <div>
              <p className="font-mono text-xs font-semibold text-slate-500">
                {callRecord?.callCode} · {callRecord?.topic || topic}
              </p>
              <h3 className="mt-1 font-display text-lg font-bold text-slate-900">
                {phase === 'ringing'
                  ? callRecord?.targetSpecialistName
                    ? `Đang đổ chuông tới ${callRecord.targetSpecialistName}...`
                    : 'Đang đổ chuông · Điều phối tới chuyên viên...'
                  : `Đang kết nối với ${callRecord?.specialistName || 'Chuyên viên'}`}
              </h3>
              <p className="mt-1 font-mono text-sm font-bold text-[#0062ff] tabular-nums">
                {formatTimer(elapsedSeconds)}
              </p>
            </div>

            {phase === 'ringing' && queueInfo && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-3 text-left text-xs text-slate-700">
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                  <span>
                    Số thứ tự hàng đợi:{' '}
                    <span className="font-mono font-bold text-[#0062ff] tabular-nums">
                      #{queueInfo.queuePosition}
                    </span>{' '}
                    / {queueInfo.totalRingingCount}
                  </span>
                  <span>
                    Chờ ước tính:{' '}
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      ~{queueInfo.estimatedWaitMinutes} phút
                    </span>
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
                  Tự động chuyển chuyên viên sau {remainingOfferSeconds}s · Hết hạn chờ sau{' '}
                  {remainingTotalSeconds}s
                </p>
              </div>
            )}

            {phase === 'connected' && callRecord?.isOnHold && (
              <div className="flex items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                <PauseCircle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>Chuyên viên đang giữ máy tạm thời — vui lòng giữ đường dây.</span>
              </div>
            )}

            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Bật micro' : 'Tắt tiếng micro'}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
                  muted
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                <span>{muted ? 'Đang tắt mic' : 'Tắt mic'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleHangup()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-rose-700"
              >
                <PhoneOff className="h-4 w-4" />
                <span>Kết thúc</span>
              </button>
            </div>
          </div>
        )}

        {phase === 'ended' && (
          <div className="mt-5 space-y-4 text-center">
            <p className="font-display text-base font-bold text-slate-900">
              Cuộc gọi thoại đã kết thúc
            </p>
            <p className="text-xs text-slate-600">
              Nếu bạn cần trao đổi thêm bằng văn bản hoặc tệp đính kèm, hãy tạo phiếu hoặc chat tiếp nhé.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="yts-btn-primary min-h-[44px] w-full px-5 py-2.5 text-sm"
            >
              Đóng cửa sổ
            </button>
          </div>
        )}

        {phase === 'error' && (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              {errorMsg || 'Đã xảy ra lỗi khi kết nối cuộc gọi.'}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
              >
                Đóng
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

