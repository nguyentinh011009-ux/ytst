import type { Specialist, TicketPriority, VoiceCallRecord } from '@shared/types';

export const VOICE_CALL_RING_ROTATE_SECONDS = 60;
export const VOICE_CALL_TOTAL_TIMEOUT_SECONDS = 180;
const AVG_CALL_MINUTES = 4;

const PRIORITY_WEIGHT: Record<TicketPriority, number> = {
  urgent: 3,
  priority: 2,
  normal: 1
};

export interface VoiceCallQueueInfo {
  queuePosition: number;
  aheadCount: number;
  totalRingingCount: number;
  connectedCount: number;
  estimatedWaitMinutes: number;
}

export interface VoiceCallTimingEvaluation {
  action: 'none' | 'rotate_specialist' | 'expire_missed';
  elapsedTotalSeconds: number;
  elapsedOfferSeconds: number;
  remainingOfferSeconds: number;
  remainingTotalSeconds: number;
}

export function pickRandomSpecialistTarget(
  specialists: Specialist[],
  attemptedIds: string[] = [],
  randomFn: () => number = Math.random
): Specialist | null {
  const active = specialists.filter((s) => s.status === 'active');
  if (active.length === 0) return null;

  const triedSet = new Set(attemptedIds);
  const untriedOnline = active.filter(
    (s) => s.availability === 'online' && !triedSet.has(s.id)
  );
  if (untriedOnline.length > 0) {
    const idx = Math.min(untriedOnline.length - 1, Math.floor(randomFn() * untriedOnline.length));
    return untriedOnline[idx];
  }

  const untriedAny = active.filter((s) => !triedSet.has(s.id));
  if (untriedAny.length > 0) {
    const idx = Math.min(untriedAny.length - 1, Math.floor(randomFn() * untriedAny.length));
    return untriedAny[idx];
  }

  // Everyone has been tried within 180s -> pick someone other than the immediate previous target
  const lastId = attemptedIds[attemptedIds.length - 1];
  const fallbackPool = active.length > 1 && lastId ? active.filter((s) => s.id !== lastId) : active;
  const idx = Math.min(fallbackPool.length - 1, Math.floor(randomFn() * fallbackPool.length));
  return fallbackPool[idx];
}

export function computeVoiceCallQueueInfo(
  targetCall: Pick<VoiceCallRecord, 'id' | 'createdAt' | 'priority' | 'status'>,
  allCalls: Array<Pick<VoiceCallRecord, 'id' | 'createdAt' | 'priority' | 'status'>>,
  onlineSpecialistsCount: number
): VoiceCallQueueInfo {
  const ringing = allCalls
    .filter((c) => c.status === 'ringing')
    .sort((a, b) => {
      const pa = PRIORITY_WEIGHT[a.priority || 'priority'] || 2;
      const pb = PRIORITY_WEIGHT[b.priority || 'priority'] || 2;
      if (pa !== pb) return pb - pa;
      return a.createdAt.localeCompare(b.createdAt);
    });

  const connectedCount = allCalls.filter((c) => c.status === 'connected').length;
  const idx = ringing.findIndex((c) => c.id === targetCall.id);
  const queuePosition = idx >= 0 ? idx + 1 : 1;
  const aheadCount = Math.max(0, queuePosition - 1);

  const effectiveAgents = Math.max(1, onlineSpecialistsCount);
  let estimatedWaitMinutes = 1;
  if (aheadCount > 0 || onlineSpecialistsCount === 0 || connectedCount >= effectiveAgents) {
    const slotsNeeded = aheadCount + (onlineSpecialistsCount === 0 ? 1 : connectedCount >= effectiveAgents ? 1 : 0);
    estimatedWaitMinutes = Math.max(
      1,
      Math.ceil((slotsNeeded * AVG_CALL_MINUTES) / effectiveAgents)
    );
  }

  return {
    queuePosition,
    aheadCount,
    totalRingingCount: Math.max(1, ringing.length),
    connectedCount,
    estimatedWaitMinutes
  };
}

export function evaluateCallTimeoutAndRotation(
  call: Pick<VoiceCallRecord, 'status' | 'createdAt' | 'currentOfferStartedAt' | 'targetSpecialistId'>,
  nowMs: number = Date.now()
): VoiceCallTimingEvaluation {
  if (call.status !== 'ringing') {
    return {
      action: 'none',
      elapsedTotalSeconds: 0,
      elapsedOfferSeconds: 0,
      remainingOfferSeconds: 0,
      remainingTotalSeconds: 0
    };
  }

  const createdMs = Date.parse(call.createdAt);
  const offerMs = Date.parse(call.currentOfferStartedAt || call.createdAt);

  const elapsedTotalSeconds = Number.isFinite(createdMs)
    ? Math.max(0, Math.floor((nowMs - createdMs) / 1000))
    : 0;
  const elapsedOfferSeconds = Number.isFinite(offerMs)
    ? Math.max(0, Math.floor((nowMs - offerMs) / 1000))
    : elapsedTotalSeconds;

  const remainingTotalSeconds = Math.max(0, VOICE_CALL_TOTAL_TIMEOUT_SECONDS - elapsedTotalSeconds);
  const remainingOfferSeconds = Math.max(0, VOICE_CALL_RING_ROTATE_SECONDS - elapsedOfferSeconds);

  if (elapsedTotalSeconds >= VOICE_CALL_TOTAL_TIMEOUT_SECONDS) {
    return {
      action: 'expire_missed',
      elapsedTotalSeconds,
      elapsedOfferSeconds,
      remainingOfferSeconds: 0,
      remainingTotalSeconds: 0
    };
  }

  if (call.targetSpecialistId && elapsedOfferSeconds >= VOICE_CALL_RING_ROTATE_SECONDS) {
    return {
      action: 'rotate_specialist',
      elapsedTotalSeconds,
      elapsedOfferSeconds,
      remainingOfferSeconds: 0,
      remainingTotalSeconds
    };
  }

  return {
    action: 'none',
    elapsedTotalSeconds,
    elapsedOfferSeconds,
    remainingOfferSeconds,
    remainingTotalSeconds
  };
}

export function isVoiceCallTargetedToSpecialist(
  call: Pick<VoiceCallRecord, 'status' | 'targetSpecialistId'>,
  specialist: Pick<Specialist, 'id' | 'status' | 'availability'> | null | undefined
): boolean {
  if (!specialist || specialist.status !== 'active') return false;
  if (call.status !== 'ringing') return false;
  if (call.targetSpecialistId) {
    return call.targetSpecialistId === specialist.id;
  }
  return specialist.availability === 'online';
}
