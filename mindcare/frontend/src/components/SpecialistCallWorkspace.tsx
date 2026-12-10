import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  FilePlus2,
  Mic,
  MicOff,
  PauseCircle,
  PhoneCall,
  PhoneOff,
  PlayCircle,
  Save,
  Volume2,
  Wifi
} from 'lucide-react';
import { mindCareApi } from '../services/api';
import { StudentProfileCard } from './StudentProfileCard';
import type { RtcAudioHealthSummary } from '../utils/webrtcAudio';
import type { SpecialistAvailability, VoiceCallRecord } from '@shared/types';

interface SpecialistCallWorkspaceProps {
  call: VoiceCallRecord;
  elapsedSeconds: number;
  muted: boolean;
  rtcHealth?: RtcAudioHealthSummary;
  onPlayRemoteAudio?: () => Promise<void>;
  colleagues: Array<{
    id: string;
    fullName: string;
    title: string;
    availability: SpecialistAvailability;
  }>;
  onToggleMute: () => void;
  onToggleHold: (nextHold: boolean) => Promise<void>;
  onTransferCall: (targetSpecialistId: string) => Promise<void>;
  onHangup: () => Promise<void>;
  onCallUpdated?: (call: VoiceCallRecord) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function SpecialistCallWorkspace({
  call,
  elapsedSeconds,
  muted,
  rtcHealth,
  onPlayRemoteAudio,
  colleagues,
  onToggleMute,
  onToggleHold,
  onTransferCall,
  onHangup,
  onCallUpdated
}: SpecialistCallWorkspaceProps) {
  const [notes, setNotes] = useState(call.callNotes || '');
  const [transferTarget, setTransferTarget] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (call.callNotes && !notes) {
      setNotes(call.callNotes);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call.id, call.callNotes]);

  const isEmergency = Boolean(call.isEmergency || call.priority === 'urgent');
  const isHold = Boolean(call.isOnHold);

  const handleSaveNotes = async () => {
    setBusyAction('notes');
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      await mindCareApi.saveVoiceCallNotes(call.id, notes);
      setFeedbackMsg('Đã lưu ghi chú hỗ trợ cuộc gọi.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu ghi chú.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConvertToTicket = async () => {
    setBusyAction('convert');
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      const res = await mindCareApi.convertVoiceCallToTicket(call.id, notes);
      onCallUpdated?.(res.call);
      setFeedbackMsg(`Đã lưu thành phiếu hỗ trợ ${res.ticket.ticketCode}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể tạo phiếu từ cuộc gọi.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleHoldClick = async () => {
    setBusyAction('hold');
    setErrorMsg(null);
    try {
      await onToggleHold(!isHold);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể chuyển trạng thái giữ máy.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTransferClick = async () => {
    if (!transferTarget) return;
    setBusyAction('transfer');
    setErrorMsg(null);
    try {
      await onTransferCall(transferTarget);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể chuyển cuộc gọi.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <section
      aria-label="Không gian làm việc cuộc gọi thoại"
      className={`mc-animate-in mb-6 overflow-hidden rounded-2xl border-2 bg-white shadow-lg ${
        isEmergency ? 'border-rose-400' : 'border-emerald-400'
      }`}
    >
      {/* Top Call Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 px-5 py-4 ${
          isEmergency ? 'bg-rose-50/90' : 'bg-emerald-50/85'
        }`}
      >
        <div className="flex items-center gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white ${
              isEmergency ? 'bg-rose-600' : 'bg-emerald-600'
            }`}
          >
            <PhoneCall className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-slate-700 tabular-nums">
                {call.callCode}
              </span>
              {isEmergency && (
                <span className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white uppercase">
                  <AlertTriangle className="h-3 w-3" />
                  <span>Khẩn cấp</span>
                </span>
              )}
              {isHold && (
                <span className="rounded-md bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white uppercase">
                  Đang giữ máy
                </span>
              )}
              <span className="font-mono text-sm font-extrabold text-[#0062ff] tabular-nums">
                {formatDuration(elapsedSeconds)}
              </span>
            </div>
            <h3 className="mt-0.5 font-display text-base font-bold text-slate-900">
              {call.identityMode === 'public' && call.studentPublicLabel
                ? call.studentPublicLabel
                : isEmergency && call.studentProfile?.fullName
                  ? `${call.studentProfile.fullName}${call.studentProfile.className ? ` (${call.studentProfile.className})` : ''}`
                  : 'Học sinh ẩn danh'}{' '}
              · {call.topic}
            </h3>
          </div>
        </div>

        {/* Call Center Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleMute}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
              muted
                ? 'border-amber-300 bg-amber-100 text-amber-900'
                : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
            }`}
          >
            {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            <span>{muted ? 'Bật mic' : 'Tắt mic'}</span>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleHoldClick()}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition disabled:opacity-50 ${
              isHold
                ? 'border-emerald-300 bg-emerald-600 text-white hover:bg-emerald-700'
                : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
            }`}
          >
            {isHold ? <PlayCircle className="h-4 w-4" /> : <PauseCircle className="h-4 w-4" />}
            <span>{isHold ? 'Tiếp tục cuộc gọi' : 'Giữ máy (Hold)'}</span>
          </button>

          <button
            type="button"
            onClick={() => void onHangup()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-rose-700"
          >
            <PhoneOff className="h-4 w-4" />
            <span>Kết thúc cuộc gọi</span>
          </button>
        </div>
      </div>

      <div className="space-y-4 p-5">
        {rtcHealth && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
              rtcHealth.status === 'audio_ready'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : rtcHealth.status === 'nat_blocked' || rtcHealth.status === 'autoplay_blocked'
                  ? 'border-amber-300 bg-amber-50 text-amber-950'
                  : 'border-blue-200 bg-blue-50/70 text-slate-800'
            }`}
          >
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 font-semibold">
                <Wifi className="h-4 w-4 shrink-0" />
                <span>{rtcHealth.label}</span>
              </div>
              {rtcHealth.hint && <p className="text-[11px] opacity-90">{rtcHealth.hint}</p>}
            </div>
            {rtcHealth.showPlayAudioButton && onPlayRemoteAudio && (
              <button
                type="button"
                onClick={() => void onPlayRemoteAudio()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0062ff] px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>Bật loa nghe</span>
              </button>
            )}
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800">
            {errorMsg}
          </div>
        )}
        {feedbackMsg && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-900">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-teal-600" />
              <span>{feedbackMsg}</span>
            </span>
            {call.convertedTicketId && (
              <Link
                to={`/chuyen-vien/tickets?ticketId=${encodeURIComponent(call.convertedTicketId)}`}
                className="font-bold text-[#0062ff] underline"
              >
                Mở phiếu hỗ trợ vừa lưu
              </Link>
            )}
          </div>
        )}

        {/* Student YTS Profile */}
        <StudentProfileCard
          profile={call.studentProfile}
          identityMode={call.identityMode}
          isEmergency={isEmergency}
        />

        {/* Transfer Row */}
        {colleagues.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs">
            <ArrowRightLeft className="h-4 w-4 text-slate-500" />
            <span className="font-semibold text-slate-700">Chuyển cuộc gọi sang đồng nghiệp:</span>
            <select
              value={transferTarget}
              onChange={(e) => setTransferTarget(e.target.value)}
              aria-label="Chọn chuyên viên để chuyển cuộc gọi"
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
            >
              <option value="">Chọn chuyên viên...</option>
              {colleagues.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.fullName} ({col.availability})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!transferTarget || busyAction !== null}
              onClick={() => void handleTransferClick()}
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
            >
              {busyAction === 'transfer' ? 'Đang chuyển...' : 'Chuyển máy'}
            </button>
          </div>
        )}

        {/* Call Notes + Save / Convert to Ticket */}
        <div className="space-y-2.5">
          <label
            htmlFor={`call-notes-${call.id}`}
            className="block text-xs font-bold text-slate-700 uppercase"
          >
            Ghi nhận hỗ trợ qua cuộc gọi &amp; hướng xử lý tiếp theo
          </label>
          <textarea
            id={`call-notes-${call.id}`}
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ghi tóm tắt nội dung tư vấn, tình trạng học sinh, hướng dẫn đã trao đổi hoặc việc cần theo dõi thêm..."
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm leading-relaxed focus:border-[#0062ff] focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleSaveNotes()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              <Save className="h-4 w-4 text-[#0062ff]" />
              <span>{busyAction === 'notes' ? 'Đang lưu...' : 'Lưu ghi chú cuộc gọi'}</span>
            </button>

            {call.convertedTicketId ? (
              <Link
                to={`/chuyen-vien/tickets?ticketId=${encodeURIComponent(call.convertedTicketId)}`}
                className="yts-btn-primary inline-flex min-h-[42px] items-center gap-1.5 px-4 py-2 text-xs font-bold"
              >
                <FilePlus2 className="h-4 w-4" />
                <span>Mở phiếu đã lưu</span>
              </Link>
            ) : (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleConvertToTicket()}
                className="yts-btn-primary inline-flex min-h-[42px] items-center gap-1.5 px-4 py-2 text-xs font-bold disabled:opacity-50"
              >
                <FilePlus2 className="h-4 w-4" />
                <span>
                  {busyAction === 'convert'
                    ? 'Đang tạo phiếu...'
                    : 'Lưu thành Phiếu để tiếp tục hỗ trợ'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
