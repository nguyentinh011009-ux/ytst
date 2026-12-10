import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  Radio,
  ShieldCheck
} from 'lucide-react';
import { mindCareApi } from '../services/api';
import {
  isVoiceCallTargetedToSpecialist
} from '../utils/voiceCallDispatch';
import {
  showOpsSystemNotification,
  startIncomingCallRingtone,
  stopIncomingCallRingtone,
  unlockOpsAudio
} from '../utils/notificationSound';
import { SpecialistCallWorkspace } from './SpecialistCallWorkspace';
import type { Specialist, SpecialistAvailability, VoiceCallRecord } from '@shared/types';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

export function SpecialistCallListener() {
  const [specialist, setSpecialist] = useState<Specialist | null>(null);
  const [colleagues, setColleagues] = useState<
    Array<{ id: string; fullName: string; title: string; availability: SpecialistAvailability }>
  >([]);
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
  const notifiedCallKeyRef = useRef<string | null>(null);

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
      setColleagues(overview.colleagues || []);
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

  const isActiveSpecialist = Boolean(specialist && specialist.status === 'active');

  useEffect(() => {
    if (!isActiveSpecialist || activeCall) {
      setIncomingCalls([]);
      return;
    }
    const unsubscribe = mindCareApi.subscribeIncomingVoiceCalls((calls) => {
      setIncomingCalls(calls);
    });
    return () => unsubscribe();
  }, [isActiveSpecialist, activeCall]);

  useEffect(() => {
    return () => {
      stopIncomingCallRingtone();
      teardownRtc();
    };
  }, [teardownRtc]);

  const targetedCalls = useMemo(() => {
    if (!specialist) return [];
    return incomingCalls.filter((call) => isVoiceCallTargetedToSpecialist(call, specialist));
  }, [incomingCalls, specialist]);

  const ringingCall = !activeCall ? targetedCalls[0] ?? null : null;

  // Manage looping incoming ringtone + browser OS notification when a targeted call rings
  useEffect(() => {
    if (!ringingCall || activeCall) {
      stopIncomingCallRingtone();
      return;
    }

    const isUrgent = Boolean(ringingCall.isEmergency || ringingCall.priority === 'urgent');
    startIncomingCallRingtone(isUrgent);

    const notifyKey = `${ringingCall.id}:${ringingCall.currentOfferStartedAt || ''}`;
    if (notifiedCallKeyRef.current !== notifyKey) {
      notifiedCallKeyRef.current = notifyKey;
      const callerDisplay =
        ringingCall.identityMode === 'public' && ringingCall.studentPublicLabel
          ? ringingCall.studentPublicLabel
          : isUrgent && ringingCall.studentProfile?.fullName
            ? `${ringingCall.studentProfile.fullName}`
            : 'Học sinh ẩn danh';
      void showOpsSystemNotification({
        portal: 'specialist',
        title: isUrgent
          ? `KHẨN CẤP · Cuộc gọi ${ringingCall.callCode}`
          : `Cuộc gọi thoại đến (${ringingCall.callCode})`,
        body: `${callerDisplay} · Chủ đề: ${ringingCall.topic}`,
        url: '/mindcare/?portal=chuyen-vien',
        tag: `mc-call-${ringingCall.id}`,
        requireInteraction: true
      });
    }

    return () => {
      stopIncomingCallRingtone();
    };
  }, [ringingCall, activeCall]);

  useEffect(() => {
    if (!activeCall || activeCall.status !== 'connected') {
      setElapsedSeconds(0);
      return;
    }
    const startMs = Date.parse(activeCall.answeredAt || activeCall.createdAt) || Date.now();
    setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeCall]);

  const handleAcceptCall = async (call: VoiceCallRecord) => {
    if (connecting) return;
    unlockOpsAudio();
    stopIncomingCallRingtone();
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
    stopIncomingCallRingtone();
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

  const handleToggleHold = async (nextHold: boolean) => {
    if (!activeCall) return;
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = nextHold ? false : !muted;
      });
    }
    await mindCareApi.setVoiceCallHold(activeCall.id, nextHold);
    setActiveCall((prev) => (prev ? { ...prev, isOnHold: nextHold } : null));
  };

  const handleTransferCall = async (targetSpecialistId: string) => {
    if (!activeCall) return;
    await mindCareApi.transferVoiceCall(activeCall.id, targetSpecialistId);
    teardownRtc();
    setActiveCall(null);
  };

  const handleHangup = async () => {
    const callId = activeCall?.id;
    teardownRtc();
    setActiveCall(null);
    if (callId) {
      await mindCareApi.endVoiceCall(callId, 'ended', 'specialist').catch(() => {});
    }
  };

  const isUrgentRinging = Boolean(
    ringingCall && (ringingCall.isEmergency || ringingCall.priority === 'urgent')
  );

  return (
    <>
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {/* Centered Incoming Call Popup Dialog for Targeted Specialist */}
      {ringingCall && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="Cuộc gọi thoại đến cho chuyên viên"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-xs"
        >
          <div
            className={`yts-form-card mc-animate-in w-full max-w-md overflow-hidden border-2 bg-white p-6 shadow-2xl ${
              isUrgentRinging ? 'border-rose-500' : 'border-[#0062ff]'
            }`}
          >
            <div className="text-center">
              <div
                className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full text-white ring-8 ${
                  isUrgentRinging
                    ? 'animate-bounce bg-rose-600 ring-rose-100'
                    : 'animate-pulse bg-[#0062ff] ring-blue-100'
                }`}
              >
                <PhoneIncoming className="h-7 w-7" />
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <span className="font-mono text-xs font-bold text-slate-600 tabular-nums">
                  {ringingCall.callCode}
                </span>
                {isUrgentRinging ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white uppercase">
                    <AlertTriangle className="h-3 w-3" />
                    <span>Cuộc gọi khẩn cấp</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-[#0062ff] uppercase">
                    <Radio className="h-3 w-3" />
                    <span>Cuộc gọi đến</span>
                  </span>
                )}
              </div>

              <h2 className="mt-2 font-display text-xl font-extrabold text-slate-900">
                {ringingCall.identityMode === 'public' && ringingCall.studentPublicLabel
                  ? ringingCall.studentPublicLabel
                  : isUrgentRinging && ringingCall.studentProfile?.fullName
                    ? `${ringingCall.studentProfile.fullName}${
                        ringingCall.studentProfile.className
                          ? ` (${ringingCall.studentProfile.className})`
                          : ''
                      }`
                    : 'Học sinh ẩn danh'}
              </h2>
              <p className="mt-1 text-sm font-medium text-slate-700">
                Chủ đề: {ringingCall.topic}
              </p>

              {(ringingCall.identityMode === 'public' || isUrgentRinging) && (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-700">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  <span>
                    {isUrgentRinging
                      ? 'Mở khóa toàn bộ hồ sơ học sinh YTS khi nhấc máy'
                      : 'Học sinh cho phép xem hồ sơ công khai khi nhấc máy'}
                  </span>
                </p>
              )}
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={connecting}
                onClick={() => void handleDeclineCall(ringingCall.id)}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
              >
                <PhoneOff className="h-4 w-4" />
                <span>Từ chối</span>
              </button>

              <button
                type="button"
                disabled={connecting}
                onClick={() => void handleAcceptCall(ringingCall)}
                className="yts-btn-success inline-flex min-h-[48px] items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold shadow-md disabled:opacity-50"
              >
                <PhoneCall className="h-4 w-4" />
                <span>{connecting ? 'Đang kết nối...' : 'Nhấc máy'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Call-Center Workspace When Connected */}
      {activeCall && activeCall.status === 'connected' && (
        <SpecialistCallWorkspace
          call={activeCall}
          elapsedSeconds={elapsedSeconds}
          muted={muted}
          colleagues={colleagues}
          onToggleMute={handleToggleMute}
          onToggleHold={handleToggleHold}
          onTransferCall={handleTransferCall}
          onHangup={handleHangup}
          onCallUpdated={(updated) => setActiveCall(updated)}
        />
      )}
    </>
  );
}

