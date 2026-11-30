import { useEffect, useState } from 'react';
import { Image as ImageIcon, Film } from 'lucide-react';
import { mindCareApi } from '../services/api';
import type { SessionAttachmentMeta } from '@shared/types';

interface AttachmentViewerProps {
  meta: SessionAttachmentMeta;
  isPurged?: boolean;
}

export function AttachmentViewer({ meta, isPurged = false }: AttachmentViewerProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isPurged) return;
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
  }, [meta.id, isPurged]);

  const sizeKb = Math.max(1, Math.round(meta.sizeBytes / 1024));

  if (isPurged) {
    return (
      <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
        Tệp tạm thời đã được xóa sau khi kết thúc hỗ trợ.
      </div>
    );
  }

  return (
    <div className="mt-2 max-w-sm rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
      <div className="mb-2 flex items-center gap-2 text-xs text-slate-600">
        {meta.mediaKind === 'video' ? (
          <Film className="h-3.5 w-3.5 shrink-0 text-sky-700" />
        ) : (
          <ImageIcon className="h-3.5 w-3.5 shrink-0 text-sky-700" />
        )}
        <span className="truncate font-medium text-slate-800">{meta.fileName}</span>
        <span className="ml-auto shrink-0 font-mono text-slate-500 tabular-nums">
          {sizeKb} KB
        </span>
      </div>

      {loading && <div className="h-36 animate-pulse rounded bg-slate-200" />}

      {error && <p className="text-xs text-rose-700">{error}</p>}

      {objectUrl && meta.mediaKind === 'image' && (
        <img
          src={objectUrl}
          alt={meta.fileName}
          className="max-h-64 w-full rounded object-contain bg-white"
        />
      )}

      {objectUrl && meta.mediaKind === 'video' && (
        <video
          src={objectUrl}
          controls
          className="max-h-64 w-full rounded bg-black"
        />
      )}
    </div>
  );
}
