import { useEffect, useState } from 'react';
import { Image as ImageIcon, Film, Mic, X } from 'lucide-react';
import { mindCareApi } from '../services/api';
import type { SessionAttachmentMeta } from '@shared/types';

interface AttachmentViewerProps {
  meta: SessionAttachmentMeta;
  isPurged?: boolean;
}

function formatAudioDuration(seconds?: number): string | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function AttachmentViewer({ meta, isPurged = false }: AttachmentViewerProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(meta.secureUrl || null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    if (isPurged) {
      setObjectUrl(null);
      return;
    }
    if (meta.secureUrl) {
      setObjectUrl(meta.secureUrl);
      setLoading(false);
      setError(null);
      return;
    }

    let active = true;
    let createdUrl: string | null = null;
    setLoading(true);
    setError(null);

    mindCareApi
      .fetchAttachmentObjectUrl(meta.id)
      .then(({ url }) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setObjectUrl(url);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Không thể tải tệp tạm thời.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [meta.id, meta.secureUrl, isPurged]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);

  const sizeKb = Math.max(1, Math.round(meta.sizeBytes / 1024));
  const durationLabel = formatAudioDuration(meta.durationSeconds);

  if (isPurged) {
    return (
      <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
        Tệp tạm thời đã được xóa sạch khỏi Cloudinary và máy chủ sau khi kết thúc hỗ trợ.
      </div>
    );
  }

  return (
    <>
      <div className="mt-2 max-w-sm rounded-xl border border-slate-200 bg-white/95 p-2.5 text-slate-800 shadow-xs">
        <div className="mb-2 flex items-center gap-2 text-xs text-slate-600">
          {meta.mediaKind === 'audio' ? (
            <Mic className="h-3.5 w-3.5 shrink-0 text-[#0062ff]" />
          ) : meta.mediaKind === 'video' ? (
            <Film className="h-3.5 w-3.5 shrink-0 text-[#0062ff]" />
          ) : (
            <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[#0062ff]" />
          )}
          <span className="truncate font-medium text-slate-800">
            {meta.mediaKind === 'audio' ? 'Đoạn âm thanh thoại' : meta.fileName}
          </span>
          <span className="ml-auto shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
            {durationLabel ? `${durationLabel} · ` : ''}
            {sizeKb} KB
          </span>
        </div>

        {loading && <div className="h-32 animate-pulse rounded-lg bg-slate-200" />}

        {error && <p className="text-xs text-rose-700">{error}</p>}

        {objectUrl && meta.mediaKind === 'image' && (
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            aria-label={`Phóng to ảnh ${meta.fileName}`}
            className="block w-full overflow-hidden rounded-lg bg-slate-100 focus:outline-none"
          >
            <img
              src={objectUrl}
              alt={meta.fileName}
              loading="lazy"
              className="max-h-64 w-full cursor-zoom-in rounded-lg object-contain transition hover:opacity-95"
            />
          </button>
        )}

        {objectUrl && meta.mediaKind === 'video' && (
          <video
            src={objectUrl}
            controls
            playsInline
            preload="metadata"
            className="max-h-64 w-full rounded-lg bg-black"
          />
        )}

        {objectUrl && meta.mediaKind === 'audio' && (
          <audio
            src={objectUrl}
            controls
            preload="metadata"
            className="h-10 w-full"
          />
        )}
      </div>

      {lightboxOpen && objectUrl && meta.mediaKind === 'image' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xem ảnh phóng to"
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label="Đóng ảnh phóng to"
            className="absolute top-4 right-4 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={objectUrl}
            alt={meta.fileName}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-[92vw] rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </>
  );
}
