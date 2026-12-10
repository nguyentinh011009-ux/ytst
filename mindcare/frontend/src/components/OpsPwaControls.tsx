import { useCallback, useEffect, useState } from 'react';
import { BellRing, Download, Share, Smartphone, Volume2, WifiOff, X } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { resolveMindCareBasePath } from '../config/runtime';
import {
  ensureOpsPushSubscription,
  type OpsPushClientStatus
} from '../services/webPushClient';
import { playInboxNotificationSound, unlockOpsAudio } from '../utils/notificationSound';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface OpsPwaControlsProps {
  portal: 'specialist' | 'admin';
  variant?: 'inline' | 'sidebar';
  showControls?: boolean;
  registerPwa?: boolean;
}

function isIosSafariBrowser(): boolean {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isStandalone = window.matchMedia?.('(display-mode: standalone)')?.matches;
  return isIos && !isStandalone;
}

export function OpsPwaControls({
  portal,
  variant = 'inline',
  showControls = true,
  registerPwa = true
}: OpsPwaControlsProps) {
  const { session } = useAuth();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [iosGuideVisible, setIosGuideVisible] = useState(false);
  const [iosGuideModalOpen, setIosGuideModalOpen] = useState(false);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });
  const [pushStatus, setPushStatus] = useState<OpsPushClientStatus>('checking');
  const [pushDetail, setPushDetail] = useState<string | undefined>(undefined);

  const syncWebPush = useCallback(async () => {
    if (!showControls || !session?.authenticated) return;
    const res = await ensureOpsPushSubscription({
      portal,
      specialistId: session.specialistId
    });
    setPushStatus(res.status);
    setPushDetail(res.detail);
  }, [showControls, session?.authenticated, session?.specialistId, portal]);

  // Register Ops-only webmanifest + Service Worker ONLY inside Specialist/Admin shells
  useEffect(() => {
    const base = resolveMindCareBasePath();
    const prefix = base === '/' ? '' : base;
    let manifestLink: HTMLLinkElement | null = null;
    let appleLink: HTMLLinkElement | null = null;

    if (registerPwa) {
      const manifestHref = `${prefix}/${portal === 'admin' ? 'admin.webmanifest' : 'specialist.webmanifest'}`;
      const appleIconHref = `${prefix}/ops-pwa/apple-touch-icon-180x180.png?v=3`;
      const swUrl = `${prefix}/mindcare-ops-sw.js`;

      manifestLink = document.createElement('link');
      manifestLink.rel = 'manifest';
      manifestLink.href = manifestHref;
      manifestLink.setAttribute('data-mc-ops-pwa', portal);
      document.head.appendChild(manifestLink);

      appleLink = document.createElement('link');
      appleLink.rel = 'apple-touch-icon';
      appleLink.setAttribute('sizes', '180x180');
      appleLink.href = appleIconHref;
      appleLink.setAttribute('data-mc-ops-pwa', portal);
      document.head.appendChild(appleLink);

      if ('serviceWorker' in navigator) {
        navigator.serviceWorker
          .register(swUrl, { scope: `${prefix || ''}/` })
          .then(() => {
            void syncWebPush();
          })
          .catch(() => {
            // Ignore SW registration issues in restricted environments
          });
      }
    }

    if (isIosSafariBrowser()) {
      setIosGuideVisible(true);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setIosGuideVisible(false);
    };
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    const unlockOnGesture = () => {
      unlockOpsAudio();
    };
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; urgent?: boolean } | null;
      if (!data?.type) return;
      if (data.type === 'MC_PUSH_RESUBSCRIBE') {
        void syncWebPush();
      } else if (data.type === 'MC_PUSH_RECEIVED' && showControls) {
        playInboxNotificationSound(Boolean(data.urgent));
      }
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('pointerdown', unlockOnGesture, { once: true });
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }

    return () => {
      manifestLink?.remove();
      appleLink?.remove();
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('pointerdown', unlockOnGesture);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, [portal, registerPwa, showControls, syncWebPush]);

  useEffect(() => {
    if (showControls && notifPermission === 'granted' && session?.authenticated) {
      void syncWebPush();
    }
  }, [showControls, notifPermission, session?.authenticated, syncWebPush]);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice.catch(() => ({ outcome: 'dismissed' as const }));
    if (choice.outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  };

  const handleEnableNotifAndAudio = async () => {
    unlockOpsAudio();
    playInboxNotificationSound(false);
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const perm = await Notification.requestPermission();
        setNotifPermission(perm);
        if (perm === 'granted') {
          await syncWebPush();
        }
      } catch {
        // Ignore blocked prompt
      }
    }
  };

  if (!showControls) {
    return null;
  }

  const isSidebar = variant === 'sidebar';
  const isPushSubscribed = pushStatus === 'subscribed';
  const statusLabel = isPushSubscribed
    ? 'Đẩy nền & chuông bật'
    : pushStatus === 'unconfigured'
      ? 'Âm báo sẵn sàng (chờ VAPID)'
      : 'Âm báo sẵn sàng';

  return (
    <>
      {isOffline && (
        <div
          role="status"
          className="mb-3 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950"
        >
          <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
          <span>Mất kết nối mạng — đang chạy chế độ ngoại tuyến tạm thời.</span>
        </div>
      )}

      <div className={`flex flex-wrap items-center gap-2 ${isSidebar ? 'w-full' : ''}`}>
        {notifPermission !== 'granted' ? (
          <button
            type="button"
            onClick={() => void handleEnableNotifAndAudio()}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
              isSidebar
                ? 'w-full justify-center border-sky-400/50 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                : 'border-blue-200 bg-blue-50 text-[#0062ff] hover:bg-blue-100'
            }`}
          >
            <BellRing className="h-3.5 w-3.5" />
            <span>Bật thông báo &amp; chuông</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              unlockOpsAudio();
              playInboxNotificationSound(false);
              if (!isPushSubscribed) {
                void syncWebPush();
              }
            }}
            title={
              pushDetail ||
              (isPushSubscribed
                ? 'Đã bật thông báo đẩy Web Push khi đóng app và âm thanh chuông'
                : 'Kiểm tra âm thanh thông báo và đồng bộ Web Push')
            }
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
              isSidebar
                ? 'w-full justify-center border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Volume2
              className={`h-3.5 w-3.5 ${isPushSubscribed ? 'text-emerald-500' : 'text-sky-500'}`}
            />
            <span>{statusLabel}</span>
          </button>
        )}

        {deferredPrompt && (
          <button
            type="button"
            onClick={() => void handleInstallClick()}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
              isSidebar
                ? 'w-full justify-center border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                : 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            <span>{portal === 'admin' ? 'Cài App Quản trị' : 'Cài App Chuyên viên'}</span>
          </button>
        )}

        {!deferredPrompt && iosGuideVisible && (
          <button
            type="button"
            onClick={() => setIosGuideModalOpen(true)}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
              isSidebar
                ? 'w-full justify-center border-white/20 bg-white/10 text-white hover:bg-white/15'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>Thêm vào MH chính</span>
          </button>
        )}
      </div>

      {iosGuideModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Hướng dẫn cài ứng dụng trên iOS"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
        >
          <div className="yts-form-card w-full max-w-sm bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-display text-base font-bold text-slate-900">
                Cài đặt ứng dụng trên iPhone / iPad
              </h3>
              <button
                type="button"
                onClick={() => setIosGuideModalOpen(false)}
                aria-label="Đóng hướng dẫn"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ol className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700">
              <li className="flex items-start gap-2">
                <span className="font-mono font-bold text-[#0062ff]">1.</span>
                <span>
                  Nhấn biểu tượng <Share className="inline h-3.5 w-3.5 text-[#0062ff]" />{' '}
                  <strong>Chia sẻ</strong> trên thanh trình duyệt Safari.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-mono font-bold text-[#0062ff]">2.</span>
                <span>
                  Cuộn xuống và chọn <strong>Thêm vào Màn hình chính (Add to Home Screen)</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-mono font-bold text-[#0062ff]">3.</span>
                <span>
                  Mở ứng dụng từ Màn hình chính để nhận thông báo và đổ chuông nhanh hơn.
                </span>
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setIosGuideModalOpen(false)}
              className="yts-btn-primary mt-4 min-h-[42px] w-full text-xs font-bold"
            >
              Đã hiểu
            </button>
          </div>
        </div>
      )}
    </>
  );
}
