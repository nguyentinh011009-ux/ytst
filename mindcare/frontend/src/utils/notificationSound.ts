// Synthesized crisp audio alerts and ringtone for Specialist & Admin portals ONLY

let sharedAudioCtx: AudioContext | null = null;
let ringtoneTimer: number | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function unlockOpsAudio(): void {
  getAudioContext();
}

function playTone(freq: number, startOffsetSec: number, durationSec: number, peakGain = 0.12) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + startOffsetSec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peakGain, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  } catch {
    // Browser autoplay policy may block until first user gesture
  }
}

export function playInboxNotificationSound(isUrgent = false): void {
  if (isUrgent) {
    playTone(987.77, 0, 0.14, 0.15); // B5
    playTone(1318.51, 0.14, 0.14, 0.15); // E6
    playTone(987.77, 0.3, 0.18, 0.15); // B5
    return;
  }
  playTone(880, 0, 0.12, 0.11); // A5
  playTone(1174.66, 0.11, 0.2, 0.11); // D6
}

function playSingleRingBurst(isUrgent = false) {
  const f1 = isUrgent ? 523.25 : 440;
  const f2 = isUrgent ? 659.25 : 554.37;
  // Double ring cadence
  playTone(f1, 0, 0.35, 0.16);
  playTone(f2, 0, 0.35, 0.12);
  playTone(f1, 0.45, 0.35, 0.16);
  playTone(f2, 0.45, 0.35, 0.12);
}

export function startIncomingCallRingtone(isUrgent = false): void {
  stopIncomingCallRingtone();
  if (typeof window === 'undefined') return;
  playSingleRingBurst(isUrgent);
  ringtoneTimer = window.setInterval(() => {
    playSingleRingBurst(isUrgent);
  }, 2600);
}

export function stopIncomingCallRingtone(): void {
  if (typeof window !== 'undefined' && ringtoneTimer !== null) {
    window.clearInterval(ringtoneTimer);
    ringtoneTimer = null;
  }
}

export async function showOpsSystemNotification(params: {
  portal: 'specialist' | 'admin';
  title: string;
  body: string;
  url: string;
  tag: string;
  requireInteraction?: boolean;
}): Promise<void> {
  // Explicitly restricted to Specialist & Admin ops portals ONLY
  if (params.portal !== 'specialist' && params.portal !== 'admin') return;
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(params.title, {
          body: params.body,
          icon: '/mindcare/ops-pwa/pwa-192x192.png?v=3',
          badge: '/mindcare/ops-pwa/pwa-192x192.png?v=3',
          tag: params.tag,
          requireInteraction: Boolean(params.requireInteraction),
          data: { url: params.url }
        });
        return;
      }
    }
    const noti = new Notification(params.title, {
      body: params.body,
      icon: '/mindcare/ops-pwa/pwa-192x192.png?v=3',
      tag: params.tag
    });
    noti.onclick = () => {
      window.focus();
      if (params.url) {
        window.location.assign(params.url);
      }
      noti.close();
    };
  } catch {
    // Non-blocking fallback
  }
}
