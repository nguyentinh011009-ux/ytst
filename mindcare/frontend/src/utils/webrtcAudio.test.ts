import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRtcConfiguration,
  buildSanitizedIceCandidate,
  createIceCandidateQueue,
  hasTurnIceServer,
  mapRtcConnectionHealth,
  resolveRemoteAudioStream
} from './webrtcAudio';

test('buildSanitizedIceCandidate strips undefined and skips empty end-of-candidates strings', () => {
  assert.equal(buildSanitizedIceCandidate(null, 'student'), null);
  assert.equal(
    buildSanitizedIceCandidate({ candidate: '   ', sdpMid: '0', sdpMLineIndex: 0 }, 'student'),
    null
  );

  const valid = buildSanitizedIceCandidate(
    { candidate: 'candidate:1 1 UDP 2122252543 192.168.1.5 54321 typ host' },
    'specialist',
    '2026-01-01T00:00:00.000Z'
  );
  assert.deepEqual(valid, {
    candidate: 'candidate:1 1 UDP 2122252543 192.168.1.5 54321 typ host',
    sdpMid: null,
    sdpMLineIndex: null,
    from: 'specialist',
    createdAt: '2026-01-01T00:00:00.000Z'
  });
  assert.equal(
    Object.values(valid!).some((v) => v === undefined),
    false
  );
});

test('createIceCandidateQueue buffers candidates until remote description is applied and deduplicates', () => {
  const queue = createIceCandidateQueue();

  const c1 = buildSanitizedIceCandidate(
    { candidate: 'cand-A', sdpMid: '0', sdpMLineIndex: 0 },
    'student',
    '2026-01-01T00:00:01.000Z'
  )!;
  const c2 = buildSanitizedIceCandidate(
    { candidate: 'cand-B', sdpMid: '0', sdpMLineIndex: 0 },
    'student',
    '2026-01-01T00:00:02.000Z'
  )!;

  // Before remote ready: enqueue buffers and returns empty array
  assert.deepEqual(queue.enqueue([c1, c1, c2]), []);
  assert.equal(queue.pendingCount(), 2);
  assert.equal(queue.isRemoteReady(), false);

  // Marking ready flushes deduplicated buffered candidates in arrival order
  const flushed = queue.markRemoteReady();
  assert.equal(flushed.length, 2);
  assert.equal(flushed[0].candidate, 'cand-A');
  assert.equal(flushed[1].candidate, 'cand-B');
  assert.equal(queue.pendingCount(), 0);
  assert.equal(queue.isRemoteReady(), true);

  // After remote ready: duplicates ignored, new candidates returned immediately
  const c3 = buildSanitizedIceCandidate(
    { candidate: 'cand-C', sdpMid: '0', sdpMLineIndex: 0 },
    'student',
    '2026-01-01T00:00:03.000Z'
  )!;
  const immediate = queue.enqueue([c1, c3]);
  assert.equal(immediate.length, 1);
  assert.equal(immediate[0].candidate, 'cand-C');

  // Reset restores initial state for call transfer
  queue.reset();
  assert.equal(queue.isRemoteReady(), false);
  assert.equal(queue.enqueue(c1).length, 0);
  assert.equal(queue.markRemoteReady().length, 1);
});

test('resolveRemoteAudioStream handles both populated event.streams and empty event.streams', () => {
  const fakeTrack = { id: 'track-1', kind: 'audio' } as unknown as MediaStreamTrack;

  const makeMockStream = () => {
    const tracks: MediaStreamTrack[] = [];
    return {
      getTracks: () => tracks,
      addTrack: (t: MediaStreamTrack) => {
        tracks.push(t);
      }
    } as unknown as MediaStream;
  };

  // Case 1: event.streams is empty (common on Safari/transceiver setups)
  const fallbackStream = resolveRemoteAudioStream(
    null,
    { track: fakeTrack, streams: [] },
    makeMockStream
  );
  assert.ok(fallbackStream);
  assert.equal(fallbackStream.getTracks().length, 1);
  assert.equal(fallbackStream.getTracks()[0], fakeTrack);

  // Case 2: event.streams[0] already provided
  const providedStream = makeMockStream();
  providedStream.addTrack(fakeTrack);
  const resolved = resolveRemoteAudioStream(fallbackStream, {
    track: fakeTrack,
    streams: [providedStream]
  });
  assert.equal(resolved, providedStream);
});

test('buildRtcConfiguration merges TURN servers with resilient STUN pool without duplicates', () => {
  const custom: RTCIceServer[] = [
    { urls: 'turn:relay.example.org:3478', username: 'u', credential: 'p' },
    { urls: 'stun:stun.l.google.com:19302' }
  ];
  const cfg = buildRtcConfiguration(custom);
  assert.ok(cfg.iceServers && cfg.iceServers.length >= 5);
  assert.equal(hasTurnIceServer(cfg.iceServers), true);
  assert.equal(hasTurnIceServer([{ urls: 'stun:stun.cloudflare.com:3478' }]), false);

  const googleMatches = cfg.iceServers.filter((s) => s.urls === 'stun:stun.l.google.com:19302');
  assert.equal(googleMatches.length, 1);
});

test('mapRtcConnectionHealth highlights autoplay block, NAT failure, hold, and active audio accurately', () => {
  const autoplay = mapRtcConnectionHealth({
    phase: 'connected',
    iceState: 'connected',
    hasRemoteAudio: true,
    audioBlocked: true,
    hasTurn: false
  });
  assert.equal(autoplay.status, 'autoplay_blocked');
  assert.equal(autoplay.showPlayAudioButton, true);

  const natFail = mapRtcConnectionHealth({
    phase: 'connected',
    iceState: 'failed',
    hasRemoteAudio: false,
    audioBlocked: false,
    hasTurn: false
  });
  assert.equal(natFail.status, 'nat_blocked');
  assert.equal(natFail.showReconnectIceButton, true);

  const natSlow = mapRtcConnectionHealth({
    phase: 'connected',
    iceState: 'checking',
    hasRemoteAudio: false,
    audioBlocked: false,
    hasTurn: false,
    iceSlow: true
  });
  assert.equal(natSlow.status, 'nat_blocked');
  assert.equal(natSlow.showReconnectIceButton, true);

  const ready = mapRtcConnectionHealth({
    phase: 'connected',
    iceState: 'connected',
    hasRemoteAudio: true,
    audioBlocked: false,
    hasTurn: true
  });
  assert.equal(ready.status, 'audio_ready');
  assert.equal(ready.showPlayAudioButton, false);
});
