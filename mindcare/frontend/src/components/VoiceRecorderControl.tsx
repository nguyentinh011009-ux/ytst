import { useEffect, useRef, useState } from 'react';
import { Mic, Send, Square, X } from 'lucide-react';

interface VoiceRecorderControlProps {
  disabled?: boolean;
  busy?: boolean;
  onSendAudio: (file: File, durationSeconds: number) => Promise<void>;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4'
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || '';
}

function getExtensionFromMime(mime: string): string {
  const clean = mime.split(';')[0].trim().toLowerCase();
  if (clean === 'audio/ogg') return 'ogg';
  if (clean === 'audio/mp4') return 'm4a';
  if (clean === 'audio/mpeg') return 'mp3';
  if (clean === 'audio/wav') return 'wav';
  return 'webm';
}

export function VoiceRecorderControl({
  disabled = false,
  busy = false,
  onSendAudio
}: VoiceRecorderControlProps) {
  const [recording, setRecording] = useState(false);
  const [sending, setSending] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const actionOnStopRef = useRef<'send' | 'cancel'>('cancel');

  const cleanupMedia = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
  };

  useEffect(() => {
    return () => {
      actionOnStopRef.current = 'cancel';
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore stop errors on unmount
        }
      }
      cleanupMedia();
    };
  }, []);

  const handleStart = async () => {
    if (disabled || busy || sending || recording) return;
    setError(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError('Trình duyệt hiện tại không hỗ trợ ghi âm thoại.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      actionOnStopRef.current = 'send';

      const preferredMime = pickSupportedAudioMime();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const finalAction = actionOnStopRef.current;
        const rawMime = recorder.mimeType || preferredMime || 'audio/webm';
        const cleanMime = rawMime.split(';')[0].trim() || 'audio/webm';
        const chunks = [...chunksRef.current];
        const durationSeconds = Math.max(
          1,
          Math.round((Date.now() - startedAtRef.current) / 1000)
        );
        cleanupMedia();
        setRecording(false);
        setSeconds(0);

        if (finalAction !== 'send' || chunks.length === 0) {
          return;
        }

        const blob = new Blob(chunks, { type: cleanMime });
        if (blob.size === 0) {
          setError('Đoạn ghi âm rỗng, vui lòng thử lại.');
          return;
        }
        const ext = getExtensionFromMime(cleanMime);
        const file = new File([blob], `ghi_am_thoai_${Date.now()}.${ext}`, {
          type: cleanMime
        });

        setSending(true);
        void onSendAudio(file, durationSeconds)
          .catch((err) => {
            setError(err instanceof Error ? err.message : 'Không thể gửi đoạn âm thanh thoại.');
          })
          .finally(() => {
            setSending(false);
          });
      };

      startedAtRef.current = Date.now();
      setSeconds(0);
      setRecording(true);
      recorderRef.current = recorder;
      recorder.start(250);

      timerRef.current = window.setInterval(() => {
        const elapsed = Math.max(0, Math.floor((Date.now() - startedAtRef.current) / 1000));
        setSeconds(elapsed);
        if (elapsed >= 180) {
          actionOnStopRef.current = 'send';
          if (recorderRef.current && recorderRef.current.state !== 'inactive') {
            recorderRef.current.stop();
          }
        }
      }, 400);
    } catch {
      cleanupMedia();
      setRecording(false);
      setError('Không thể truy cập micro. Vui lòng cấp quyền micro cho trình duyệt.');
    }
  };

  const handleStopAndSend = () => {
    actionOnStopRef.current = 'send';
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const handleCancel = () => {
    actionOnStopRef.current = 'cancel';
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else {
      cleanupMedia();
      setRecording(false);
      setSeconds(0);
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      {!recording ? (
        <button
          type="button"
          disabled={disabled || busy || sending}
          onClick={() => void handleStart()}
          aria-label="Ghi âm đoạn thoại"
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-[#0062ff]/50 hover:bg-blue-50/50 hover:text-[#0062ff] disabled:opacity-50"
        >
          <Mic className="h-4 w-4 text-[#0062ff]" />
          <span>{sending ? 'Đang gửi thoại...' : 'Ghi âm'}</span>
        </button>
      ) : (
        <div className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-900">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-600" />
            <span className="font-mono tabular-nums">{formatDuration(seconds)}</span>
          </span>
          <button
            type="button"
            onClick={handleCancel}
            aria-label="Hủy ghi âm"
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <X className="h-3.5 w-3.5" />
            <span>Hủy</span>
          </button>
          <button
            type="button"
            onClick={handleStopAndSend}
            aria-label="Dừng và gửi đoạn ghi âm"
            className="yts-btn-primary inline-flex min-h-[34px] items-center gap-1 px-3 py-1 text-xs"
          >
            {sending ? <Square className="h-3 w-3" /> : <Send className="h-3.5 w-3.5" />}
            <span>Gửi thoại</span>
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="text-[11px] font-medium text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}
