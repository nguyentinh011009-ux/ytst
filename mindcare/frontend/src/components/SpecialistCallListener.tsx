import { useCallback, useEffect, useRef, useState } from 'react';
import { PhoneCall, PhoneIncoming, PhoneOff, Mic, MicOff } from 'lucide-react';
import { mindCareApi } from '../services/api';
import { canSpecialistReceiveVoiceCall } from '../utils/mindcareHelpers';
import type { Specialist, VoiceCallRecord } from '@shared/types';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function SpecialistCallListener() {
  const [specialist, setSpecialist] = useState<Specialist | null>(null);
  const [incomingCalls, setIncomingCalls] = useState<VoiceCallRecord[]>([]);
  const [activeCall, setActiveCall] = useState<VoiceCallRecord | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeCallUnsubRef = useRef<(() => void) | null>(null);
  const addedCandidatesRef = useRef<Set<string>>(new Set());

  const teardownRtc = useCallback(() => {
    if (activeCallUnsubRef.current) {
      activeCallUnsubRef.current();
      activeCallUnsubRef.current = null;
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
  }, []);

  const refreshSpecialistProfile = useCallback(async () => {
    try {
      const overview = await mindCareApi.getSpecialistOverview();
      setSpecialist(overview.specialist);
    } catch {
      // Ignore transient poll issues
    }
  }, []);

  useEffect(() => {
    void refreshSpecialistProfile();
    const timer = window.setInterval(() => {
      void refreshSpecialistProfile();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [refreshSpecialistProfile]);

  const isEligible = canSpecialistReceiveVoiceCall(specialist);

  useEffect(() => {
    if (!isEligible || activeCall) {
      setIncomingCalls([]);
      return;
    }
    const unsubscribe = mindCareApi.subscribeIncomingVoiceCalls((calls) => {
      setIncomingCalls(calls);
    });
    return () => unsubscribe();
  }, [isEligible, activeCall]);

  useEffect(() => {
    return () => {
      teardownRtc();
    };
  }, [teardownRtc]);

  useEffect(() => {
    if (!activeCall || activeCall.status !== 'connected') {
      setElapsedSeconds(0);
      return;
    }
    const startMs = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeCall]);

  const handleAcceptCall = async (call: VoiceCallRecord) => {
    if (connecting) return;
    setError(null);
    setConnecting(true);

    try {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof RTCPeerConnection === 'undefined'
      ) {
        throw new Error('Trình duyệt không hỗ trợ nghe gọi thoại WebRTC.');
      }
      if (!call.offerSdp) {
        throw new Error('Cuộc gọi đang khởi tạo tín hiệu âm thanh, vui lòng thử lại sau 1 giây.');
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
            .appendVoiceCallIceCandidate(call.id, 'specialist', {
              candidate: event.candidate.candidate,
              sdpMid: event.candidate.sdpMid,
              sdpMLineIndex: event.candidate.sdpMLineIndex,
              from: 'specialist',
              createdAt: new Date().toISOString()
            })
            .catch(() => {});
        }
      };

      await pc.setRemoteDescription({ type: 'offer', sdp: call.offerSdp });

      if (call.studentCandidates) {
        for (const c of call.studentCandidates) {
          const key = `${c.candidate}|${c.sdpMid ?? ''}|${c.sdpMLineIndex ?? ''}`;
          if (addedCandidatesRef.current.has(key)) continue;
          addedCandidatesRef.current.add(key);
          try {
            await pc.addIceCandidate({
              candidate: c.candidate,
              sdpMid: c.sdpMid ?? undefined,
              sdpMLineIndex: c.sdpMLineIndex ?? undefined
            });
          } catch {
            // Ignore invalid candidate
          }
        }
      }

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      const { call: acceptedCall } = await mindCareApi.acceptVoiceCall(call.id, answer.sdp || '');
      setActiveCall(acceptedCall);
      setIncomingCalls([]);
      setMuted(false);

      activeCallUnsubRef.current = mindCareApi.subscribeVoiceCall(call.id, async (nextCall) => {
        if (!nextCall) return;
        setActiveCall(nextCall);

        if (nextCall.studentCandidates && pcRef.current) {
          for (const c of nextCall.studentCandidates) {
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
              // Ignore candidate race
            }
          }
        }

        if (
          nextCall.status === 'ended' ||
          nextCall.status === 'cancelled' ||
          nextCall.status === 'declined' ||
          nextCall.status === 'missed'
        ) {
          teardownRtc();
          setActiveCall(null);
        }
      });
    } catch (err) {
      teardownRtc();
      setError(err instanceof Error ? err.message : 'Không thể kết nối cuộc gọi thoại.');
    } finally {
      setConnecting(false);
    }
  };

  const handleDeclineCall = async (callId: string) => {
    setError(null);
    await mindCareApi.declineVoiceCall(callId).catch(() => {});
    setIncomingCalls((prev) => prev.filter((c) => c.id !== callId));
  };

  const handleToggleMute = () => {
    if (!streamRef.current) return;
    const nextMuted = !muted;
    streamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setMuted(nextMuted);
  };

  const handleHangup = async () => {
    const callId = activeCall?.id;
    teardownRtc();
    setActiveCall(null);
    if (callId) {
      await mindCareApi.endVoiceCall(callId, 'ended', 'specialist').catch(() => {});
    }
  };

  const ringingCall = !activeCall ? incomingCalls[0] : null;

  return (
    <>
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {ringingCall && (
        <div
          role="alert"
          className="mc-animate-in mb-5 flex flex-col justify-between gap-4 rounded-2xl border-2 border-[#0062ff] bg-blue-50/95 p-4 shadow-md sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 animate-pulse items-center justify-center rounded-xl bg-[#0062ff] text-white">
              <PhoneIncoming className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold tracking-wider text-[#0062ff] uppercase">
                Cuộc gọi thoại đến ({ringingCall.callCode})
              </p>
              <h3 className="mt-0.5 font-display text-base font-bold text-slate-900">
                {ringingCall.identityMode === 'public' && ringingCall.studentPublicLabel
                  ? ringingCall.studentPublicLabel
                  : 'Học sinh ẩn danh'}{' '}
                đang chờ xác nhận kết nối
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">Chủ đề: {ringingCall.topic}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={connecting}
              onClick={() => void handleDeclineCall(ringingCall.id)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
            >
              <PhoneOff className="h-4 w-4" />
              <span>Từ chối</span>
            </button>
            <button
              type="button"
              disabled={connecting}
              onClick={() => void handleAcceptCall(ringingCall)}
              className="yts-btn-success inline-flex min-h-[44px] items-center gap-1.5 px-5 py-2 text-xs font-bold shadow-sm disabled:opacity-50"
            >
              <PhoneCall className="h-4 w-4" />
              <span>{connecting ? 'Đang kết nối...' : 'Xác nhận kết nối'}</span>
            </button>
          </div>
        </div>
      )}

      {activeCall && activeCall.status === 'connected' && (
        <div className="mc-animate-in mb-5 flex flex-col justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 shadow-sm sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <PhoneCall className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-emerald-900">
                Đang gọi thoại ({activeCall.callCode}) ·{' '}
                <span className="font-mono tabular-nums">{formatDuration(elapsedSeconds)}</span>
              </p>
              <p className="text-xs text-emerald-800">
                {activeCall.identityMode === 'public' && activeCall.studentPublicLabel
                  ? activeCall.studentPublicLabel
                  : 'Học sinh ẩn danh'}{' '}
                · {activeCall.topic}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleMute}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                muted
                  ? 'border-amber-300 bg-amber-100 text-amber-900'
                  : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              <span>{muted ? 'Bật mic' : 'Tắt mic'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleHangup()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
            >
              <PhoneOff className="h-4 w-4" />
              <span>Kết thúc cuộc gọi</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
