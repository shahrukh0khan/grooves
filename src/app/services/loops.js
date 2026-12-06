import { distinctUntilChanged, map, pairwise } from 'rxjs';
import { dispatch } from 'iblokz-state';
import {
  context,
  resume,
  ensureNodes,
  applyRouting,
  getLoopSlotInput,
  syncPartLoopsMixer,
  getRecordLatencyCompensation,
  scheduleBeatClicks,
  stopBarClicks,
  createInputStream,
  createRecorder,
  decodeCapture,
  listInputDevices,
  attachInputMonitor,
  detachInputMonitor,
  setInputMonitorGain,
  samples,
} from './audio';
import {
  quantizeTargetSeconds,
  trimPadBuffer,
  wrapPreCyclePickup,
} from '../util/loop-quantize';
import { barSeconds } from '../util/transport-clock';
import { slotPlaySchedule } from '../util/loop-record-schedule';
import { slotPlaybackTiming } from '../util/loop-playback-timing';
import { routingMatchingTracks } from '../util/routing';
import {
  anySlotHasContent,
  getLoopsTrack,
  getLoopSlot,
  loopBufferKey,
  LOOPS_SLOT_COUNT,
  LOOPS_SLOT_MAX,
  LOOPS_TRACK_ID,
  mapLoopSlots,
  patchLoopSlot,
  slotHasContent,
} from '../state/loops';
import { getDrumsTrack, rowParamsMap } from '../state/drums';
import {
  DEFAULT_LOOP_SOURCE_BPM,
  loopPlaybackDuration,
  loopPlaybackRate,
  slotPlaybackPatch,
  slotSourceBpm,
} from '../util/loop-tempo';
import { dbToLinear } from '../util/gain';
import { INPUT_GAIN_DB_DEFAULT } from '../state/settings';
import { setTransportStartTime } from '../state/transport';
import { WORKSPACE_LOOPS } from '../state/ui';

/** @type {Map<number, AudioBufferSourceNode[]>} */
const slotSources = new Map();
/** @type {Map<number, number>} */
const playStartTimers = new Map();
/** @type {Map<number, { recorder: ReturnType<typeof createRecorder>, timeoutId: number, autoStopId?: number }>} */
const activeRecords = new Map();
/** @type {Set<number>} */
const discardRecordings = new Set();
let inputStream = null;
let inputDeviceId = null;
let inputProcessMic = null;
let inputChannelsMode = null;
let state$Ref = null;

const slotProcess = (state, index) => getLoopSlot(state, index)?.process ?? 'empty';

const syncInputDevices = () =>
  listInputDevices()
    .then((devices) =>
      dispatch((s) => ({
        ...s,
        ui: {
          ...s.ui,
          loops: { ...s.ui.loops, inputDevices: devices },
        },
      })),
    )
    .catch(() => {});

const inputGainLinear = (state) =>
  dbToLinear(state?.settings?.recording?.inputGainDb ?? INPUT_GAIN_DB_DEFAULT);

const connectInput = async (
  deviceId = 'default',
  processMic = false,
  channels = 'stereo',
) => {
  try {
    await resume();
    if (
      inputStream &&
      inputDeviceId === deviceId &&
      inputProcessMic === processMic &&
      inputChannelsMode === channels
    ) {
      attachInputMonitor(inputStream, inputGainLinear(state$Ref?.getValue()));
      return inputStream;
    }
    inputStream?.getTracks().forEach((t) => t.stop());
    detachInputMonitor();
    inputStream = await createInputStream(deviceId, { processMic, channels });
    inputDeviceId = deviceId;
    inputProcessMic = processMic;
    inputChannelsMode = channels;
    attachInputMonitor(inputStream, inputGainLinear(state$Ref?.getValue()));
    await syncInputDevices();
    return inputStream;
  } catch (err) {
    console.warn('loop input failed:', err);
    detachInputMonitor();
    inputStream = null;
    inputDeviceId = null;
    inputProcessMic = null;
    inputChannelsMode = null;
    throw err;
  }
};

const startLayer = (
  buffer,
  slotIndex,
  when,
  sourceBpm,
  transport,
  { phase = 0, fadeUntil = null } = {},
) => {
  const input = getLoopSlotInput(slotIndex);
  if (!input) return null;
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.playbackRate.value = loopPlaybackRate(sourceBpm, transport);

  const offset = Math.min(
    Math.max(0, phase * buffer.duration),
    Math.max(0, buffer.duration - 0.001),
  );
  if (fadeUntil != null && fadeUntil > when + 0.001) {
    const fade = context.createGain();
    fade.gain.setValueAtTime(0, when);
    fade.gain.linearRampToValueAtTime(1, fadeUntil);
    source.connect(fade);
    fade.connect(input);
  } else {
    source.connect(input);
  }

  source.start(when, offset);
  const list = slotSources.get(slotIndex) ?? [];
  list.push(source);
  slotSources.set(slotIndex, list);
  return source;
};

const clearPlayStartTimer = (slotIndex) => {
  const id = playStartTimers.get(slotIndex);
  if (id != null) clearTimeout(id);
  playStartTimers.delete(slotIndex);
};

const stopSlotSources = (slotIndex) => {
  clearPlayStartTimer(slotIndex);
  const sources = slotSources.get(slotIndex) ?? [];
  for (const src of sources) {
    try {
      src.stop();
    } catch (_) {
      /* already stopped */
    }
  }
  slotSources.set(slotIndex, []);
};

const startSlotPlayback = (state, slotIndex, atTime = context.currentTime) => {
  const slot = getLoopSlot(state, slotIndex);
  if (!slot || !slotHasContent(slot)) return;

  stopSlotSources(slotIndex);

  const { fadeUntil, phase, when } = slotPlaybackTiming(slot, atTime);
  const transport = state.transport;

  slot.bufferKeys.forEach((key, layerIndex) => {
    const buffer = samples.get(key);
    if (buffer) {
      startLayer(buffer, slotIndex, when, slotSourceBpm(slot, layerIndex), transport, {
        phase,
        fadeUntil,
      });
    }
  });
};

const finishRecording = async (
  state,
  slotIndex,
  capture,
  fixedDuration = null,
  leadPadSeconds = 0,
  preRollSeconds = 0,
) => {
  const slotAtStart = getLoopSlot(state, slotIndex);
  try {
    // PCM capture → AudioBuffer (no decode). Encoded blob → decodeAudioData (slow path).
    const raw = await decodeCapture(capture);
    if (!raw?.length || !raw.sampleRate) {
      throw new Error('decoded recording is empty');
    }
    const transport = state.transport;
    const bar = barSeconds(transport);
    // Align to the transport grid using Web Audio's reported monitor latency only
    // (baseLatency + outputLatency). No silence chopping.
    const skipSeconds = getRecordLatencyCompensation();
    const preRoll = Math.max(0, Number(preRollSeconds) || 0);
    // Late punch-in pads the head; pre-roll capture replaces that path.
    const leadPad =
      fixedDuration != null || preRoll > 0 ? 0 : Math.max(0, leadPadSeconds);
    // Quantize from the musical take (after pre-roll), so multi-bar length stays correct.
    const measured =
      Math.max(0, (raw.duration || 0) - skipSeconds - preRoll) + leadPad;
    const targetSeconds =
      Number.isFinite(fixedDuration) && fixedDuration > 0
        ? fixedDuration
        : quantizeTargetSeconds(measured, bar);
    // Trim first, arm play ASAP — pickup wrap is cheaper in-place and deferred a frame.
    const trimmed = trimPadBuffer(
      context,
      raw,
      targetSeconds,
      leadPad,
      skipSeconds + preRoll,
    );
    const isOverdub =
      slotAtStart?.process === 'overdub' ||
      (Number.isFinite(fixedDuration) && fixedDuration > 0 && (slotAtStart?.bufferKeys?.length ?? 0) > 0);
    const layerIndex = isOverdub ? (slotAtStart?.bufferKeys?.length ?? 0) : 0;
    const key = loopBufferKey(slotIndex, layerIndex);
    samples.set(key, trimmed);
    const recordBpm = transport?.bpm ?? DEFAULT_LOOP_SOURCE_BPM;

    let skipPlaybackStart = false;
    dispatch((s) => {
      const current = getLoopSlot(s, slotIndex);
      // Only preserve a *newer* arm that started while this blob was decoding.
      // Same record/overdub still armed (auto-stop) must transition to play —
      // otherwise the ring stays blank/stuck and playback never re-arms cleanly.
      const wasArmed =
        slotAtStart?.process === 'record' || slotAtStart?.process === 'overdub';
      const currentArmed =
        current?.process === 'record' || current?.process === 'overdub';
      const newerArm =
        currentArmed &&
        (!wasArmed ||
          current.process !== slotAtStart.process ||
          current.startedAt !== slotAtStart.startedAt);
      const liveArm = newerArm ? current.process : null;
      skipPlaybackStart = liveArm != null;

      const keys = [...(current?.bufferKeys ?? [])];
      let sourceBpms = [...(current?.sourceBpms ?? [])];
      if (isOverdub) {
        if (!keys.includes(key)) {
          keys.push(key);
          sourceBpms.push(recordBpm);
        }
      } else {
        keys.length = 0;
        keys.push(key);
        sourceBpms = [recordBpm];
      }
      const primaryBuffer = samples.get(keys[0]);
      const duration = primaryBuffer
        ? loopPlaybackDuration(primaryBuffer.duration, slotSourceBpm({ sourceBpms }, 0), s.transport)
        : loopPlaybackDuration(trimmed.duration, recordBpm, s.transport);

      return patchLoopSlot(s, slotIndex, {
        bufferKeys: keys,
        sourceBpm: sourceBpms[0] ?? recordBpm,
        sourceBpms,
        duration,
        layers: keys.length,
        process: liveArm ?? 'play',
        startedAt: liveArm
          ? current.startedAt
          : (slotAtStart?.startedAt ?? context.currentTime),
        countInAt: liveArm ? current.countInAt : null,
        countInSilent: liveArm ? current.countInSilent : false,
        partialPlay: liveArm ? !!current.partialPlay : false,
        leadPadSeconds: 0,
      });
    });

    if (!skipPlaybackStart) {
      const next = state$Ref?.getValue();
      if (next) {
        // Use currentTime so phaseAt(startedAt, …) joins the live session cycle —
        // passing startedAt (in the past) forced phase 0 and started the buffer from the top.
        startSlotPlayback(next, slotIndex, context.currentTime);
      }
    }

    // Merge pre-roll pickup after play is audible (in-place; then restart if still playing).
    if (preRoll > 0) {
      requestAnimationFrame(() => {
        wrapPreCyclePickup(context, trimmed, raw, {
          skipSeconds,
          preRollSeconds: preRoll,
        });
        if (skipPlaybackStart) return;
        const s = state$Ref?.getValue();
        const slot = getLoopSlot(s, slotIndex);
        if (slot?.process === 'play' && slotHasContent(slot)) {
          startSlotPlayback(s, slotIndex, context.currentTime);
        }
      });
    }
  } catch (err) {
    console.warn('loop finishRecording failed:', err);
    dispatch((s) =>
      patchLoopSlot(s, slotIndex, {
        process: slotHasContent(getLoopSlot(s, slotIndex) ?? slotAtStart) ? 'idle' : 'empty',
        countInAt: null,
        countInSilent: false,
      }),
    );
  }
};

const cancelPendingRecord = (slotIndex, { discard = true } = {}) => {
  const pending = activeRecords.get(slotIndex);
  if (!pending) return;
  if (discard) discardRecordings.add(slotIndex);
  clearTimeout(pending.timeoutId);
  if (pending.autoStopId) clearTimeout(pending.autoStopId);
  try {
    pending.recorder.stop();
  } catch (_) {
    /* noop */
  }
  activeRecords.delete(slotIndex);
};

const beginRecording = async (state, slotIndex) => {
  const slot = getLoopSlot(state, slotIndex);
  if (!slot) return;

  const track = getLoopsTrack(state);
  const deviceId = track?.loop?.inputId ?? 'default';
  const processMic = !!track?.loop?.processMic;
  const channels = track?.loop?.inputChannels === 'mono' ? 'mono' : 'stereo';
  // startedAt is the musical cycle origin. If it's in the past (early punch-in),
  // start capturing now and pad the gap; if in the future, wait for that downbeat.
  const cycleOrigin = slot.startedAt;

  if (track?.loop?.clickEnabled && !slot.countInSilent && slot.countInAt != null) {
    const clickEnd =
      cycleOrigin != null && cycleOrigin > context.currentTime + 0.001
        ? cycleOrigin
        : context.currentTime;
    scheduleBeatClicks(state.transport, slot.countInAt, clickEnd);
  }

  try {
    // Prefer the already-open mic; don't await getUserMedia before arming the timer
    // (that delay was eating the visual count-in / missing the punch-in on a live grid).
    const stream =
      inputStream &&
      inputDeviceId === deviceId &&
      inputProcessMic === processMic &&
      inputChannelsMode === channels
        ? inputStream
        : await connectInput(deviceId, processMic, channels);
    if (!stream) throw new Error('no input stream');

    const live = getLoopSlot(state$Ref?.getValue() ?? state, slotIndex);
    if (!live || (live.process !== 'record' && live.process !== 'overdub')) return;

    const origin = live.startedAt ?? cycleOrigin;
    const gain = inputGainLinear(state$Ref?.getValue() ?? state);
    const recorder = createRecorder(stream, { gain, channels });
    const now = context.currentTime;
    const waitForOrigin = origin != null && origin > now + 0.001;
    const isOverdub = live.process === 'overdub';
    const overdubSeconds =
      isOverdub && Number.isFinite(live.duration) && live.duration > 0 ? live.duration : 0;
    let leadPadSeconds = 0;
    let preRollSeconds = 0;
    let autoStopId = 0;
    let timeoutId = 0;

    const scheduleOverdubStop = (fromTime) => {
      if (overdubSeconds <= 0) return 0;
      // Pre-roll: stop at origin + length. Late punch-in: length from actual start.
      const stopAt =
        waitForOrigin && origin != null
          ? origin + overdubSeconds
          : fromTime + overdubSeconds;
      return setTimeout(() => {
        const cur = activeRecords.get(slotIndex);
        if (cur?.recorder === recorder) cur.recorder.stop();
      }, Math.max(0, (stopAt - context.currentTime) * 1000));
    };

    if (waitForOrigin) {
      // Capture during pre/count-in so pickups before beat 1 can wrap onto
      // the end of the last cycle (takes may be multiple bars).
      try {
        recorder.start();
      } catch (err) {
        console.warn('MediaRecorder.start failed:', err);
        return;
      }
      preRollSeconds = origin - now;
      autoStopId = scheduleOverdubStop(now);
      activeRecords.set(slotIndex, { recorder, timeoutId: 0, autoStopId });
    } else {
      const startAt = origin != null ? Math.max(origin, now) : now;
      const delayMs = Math.max(0, (startAt - now) * 1000);
      timeoutId = setTimeout(() => {
        const active = activeRecords.get(slotIndex);
        if (!active || active.recorder !== recorder) return;
        const actualStart = context.currentTime;
        leadPadSeconds =
          origin != null && actualStart > origin + 0.001 ? actualStart - origin : 0;
        try {
          recorder.start();
        } catch (err) {
          console.warn('MediaRecorder.start failed:', err);
          return;
        }
        // Schedule stop only after start — same-delay autoStop was settling an empty blob.
        autoStopId = scheduleOverdubStop(actualStart);
        const cur = activeRecords.get(slotIndex);
        if (cur) cur.autoStopId = autoStopId;
      }, delayMs);

      activeRecords.set(slotIndex, { recorder, timeoutId, autoStopId: 0 });
    }

    recorder.stopped.then((capture) => {
      stopBarClicks();
      const pending = activeRecords.get(slotIndex);
      if (pending?.autoStopId) clearTimeout(pending.autoStopId);
      const discard = discardRecordings.has(slotIndex);
      discardRecordings.delete(slotIndex);
      activeRecords.delete(slotIndex);
      const emptyBlob = capture && !(capture instanceof AudioBuffer) && !capture.size;
      const emptyBuf = capture instanceof AudioBuffer && capture.length <= 1;
      if (discard || !capture || emptyBlob || emptyBuf) return;
      const fixed = overdubSeconds > 0 ? overdubSeconds : null;
      finishRecording(state, slotIndex, capture, fixed, leadPadSeconds, preRollSeconds).catch(
        console.warn,
      );
    });
  } catch (err) {
    console.warn('loop record failed:', err);
    stopBarClicks();
    dispatch((s) =>
      patchLoopSlot(s, slotIndex, { process: slotHasContent(slot) ? 'idle' : 'empty' }),
    );
  }
};

const beginPlay = (state, slotIndex) => {
  const slot = getLoopSlot(state, slotIndex);
  if (!slot || !slotHasContent(slot)) return;

  // Publish the loop timeline as the session clock when nothing else has.
  if (slot.startedAt != null && (state.transport?.startTime ?? 0) <= 0) {
    dispatch(setTransportStartTime(slot.startedAt));
  }

  const armPlayback = () => {
    resume().then(() => {
      const s = state$Ref?.getValue();
      const sl = getLoopSlot(s, slotIndex);
      if (sl?.process !== 'play' || !slotHasContent(sl)) return;
      startSlotPlayback(s, slotIndex, context.currentTime);
    });
  };

  const { when } = slotPlaybackTiming(slot, context.currentTime);
  const delayMs = Math.max(0, (when - context.currentTime) * 1000);
  if (delayMs > 1) {
    clearPlayStartTimer(slotIndex);
    playStartTimers.set(slotIndex, setTimeout(armPlayback, delayMs));
  } else {
    armPlayback();
  }
};

const handleProcessChange = (state, slotIndex, process) => {
  if (process === 'record' || process === 'overdub') {
    resume().then(() => beginRecording(state, slotIndex));
    return;
  }

  if (process === 'play') {
    if (activeRecords.has(slotIndex)) {
      const pending = activeRecords.get(slotIndex);
      clearTimeout(pending.timeoutId);
      if (pending.autoStopId) clearTimeout(pending.autoStopId);
      discardRecordings.delete(slotIndex);
      pending.recorder.stop();
      // Blob still decoding — finishRecording arms play + cycle when ready.
      // beginPlay here raced an empty/stale buffer and left the ring blank.
      return;
    }
    if (slotHasContent(getLoopSlot(state, slotIndex))) {
      beginPlay(state, slotIndex);
    }
    return;
  }

  cancelPendingRecord(slotIndex);
  stopSlotSources(slotIndex);
  stopBarClicks();
};

const syncLoopsToTrackTransport = (state) => {
  if (!anySlotHasContent(state)) return null;
  const loopsTrack = getLoopsTrack(state);
  const trackPlaying = !!loopsTrack?.transport?.playing;

  if (trackPlaying) {
    const needsStart = loopsTrack?.loop?.slots?.some(
      (slot) => slotHasContent(slot) && slot.process === 'idle',
    );
    if (!needsStart) return null;
    return mapLoopSlots(state, (slot, i) =>
      slotHasContent(slot) && slot.process === 'idle'
        ? { ...slot, process: 'play', ...slotPlaySchedule(state, i) }
        : slot,
    );
  }

  const needsStop = loopsTrack?.loop?.slots?.some((slot) =>
    ['play', 'record', 'overdub'].includes(slot.process),
  );
  if (!needsStop) return null;

  return mapLoopSlots(state, (slot) => {
    if (slot.process === 'empty') return slot;
    return {
      ...slot,
      process: slotHasContent(slot) ? 'idle' : 'empty',
      startedAt: null,
      countInAt: null,
      countInSilent: false,
      partialPlay: false,
      leadPadSeconds: 0,
    };
  });
};

const loopsTransportKey = (state) => {
  const tr = getLoopsTrack(state)?.transport ?? {};
  return `${tr.playing}:${tr.stopPending}`;
};

const clearLoopsTrackStopPending = () =>
  dispatch((s) => ({
    ...s,
    tracks: (s.tracks ?? []).map((t) =>
      t.id === LOOPS_TRACK_ID ? { ...t, transport: { ...t.transport, stopPending: false } } : t,
    ),
  }));

const stopAllSlots = () => {
  for (let i = 0; i < LOOPS_SLOT_MAX; i++) {
    cancelPendingRecord(i);
    stopSlotSources(i);
  }
  stopBarClicks();
};

let onStop = () => {};
export const stop = () => onStop();

export const start = ({ state$ }) => {
  const subs = [];
  state$Ref = state$;

  const initial = state$.getValue();
  const initialRouting = routingMatchingTracks(initial);
  ensureNodes(initialRouting, initial.mixer);
  applyRouting(
    initialRouting,
    rowParamsMap(initial),
    initial.mixer,
    getDrumsTrack(initial)?.channel,
    { reconnect: true, loopsTrack: getLoopsTrack(initial) },
  );

  const inputOpts = () => {
    const loop = getLoopsTrack(state$Ref?.getValue())?.loop;
    return {
      deviceId: loop?.inputId ?? 'default',
      processMic: !!loop?.processMic,
      channels: loop?.inputChannels === 'mono' ? 'mono' : 'stereo',
    };
  };
  const reconnectInput = () => {
    const { deviceId, processMic, channels } = inputOpts();
    return connectInput(deviceId, processMic, channels);
  };
  reconnectInput().catch(() => {});

  if (typeof navigator !== 'undefined' && navigator.mediaDevices) {
    navigator.mediaDevices.addEventListener('devicechange', syncInputDevices);
  }

  subs.push(
    state$
      .pipe(
        map((s) => s.ui?.activeWorkspace),
        distinctUntilChanged(),
      )
      .subscribe((workspace) => {
        if (workspace === WORKSPACE_LOOPS) {
          reconnectInput().catch(() => {});
        }
      }),
  );

  subs.push(
    state$
      .pipe(
        distinctUntilChanged((a, b) => {
          const la = getLoopsTrack(a)?.loop;
          const lb = getLoopsTrack(b)?.loop;
          return (
            la?.inputId === lb?.inputId &&
            !!la?.processMic === !!lb?.processMic &&
            (la?.inputChannels ?? 'stereo') === (lb?.inputChannels ?? 'stereo')
          );
        }),
      )
      .subscribe(() => {
        reconnectInput().catch(() => {});
      }),
  );

  subs.push(
    state$
      .pipe(
        map((s) => s.settings?.recording?.inputGainDb ?? INPUT_GAIN_DB_DEFAULT),
        distinctUntilChanged(),
      )
      .subscribe((gainDb) => {
        setInputMonitorGain(dbToLinear(gainDb));
      }),
  );

  subs.push(
    state$
      .pipe(distinctUntilChanged((a, b) => a.tracks === b.tracks && a.routing === b.routing))
      .subscribe((state) => {
        const loopsTrack = getLoopsTrack(state);
        syncPartLoopsMixer(loopsTrack?.channel);
        applyRouting(
          routingMatchingTracks(state),
          rowParamsMap(state),
          state.mixer,
          getDrumsTrack(state)?.channel,
          { loopsTrack },
        );
      }),
  );

  // Watch up to MAX so ghost “+” slots get process/hot-swap handlers without restart.
  for (let i = 0; i < LOOPS_SLOT_MAX; i++) {
    const slotIndex = i;
    subs.push(
      state$
        .pipe(
          map((s) => slotProcess(s, slotIndex)),
          pairwise(),
        )
        .subscribe(([prev, next]) => {
          if (prev === next) return;
          handleProcessChange(state$Ref.getValue(), slotIndex, next);
        }),
    );
    // Hot-swap library assign while already playing (process stays `play`).
    // bufferKeys[0] is stable per slot (`…/L0`), so watch kit/sample too —
    // samples.set() replaces the AudioBuffer behind the same key.
    subs.push(
      state$
        .pipe(
          map((s) => {
            const slot = getLoopSlot(s, slotIndex);
            if (!slot?.bufferKeys?.[0]) return null;
            return `${slot.bufferKeys[0]}|${slot.kit ?? ''}|${slot.sample ?? ''}`;
          }),
          distinctUntilChanged(),
          pairwise(),
        )
        .subscribe(([prevId, nextId]) => {
          if (!nextId || prevId === nextId) return;
          const s = state$Ref?.getValue();
          if (!s) return;
          const slot = getLoopSlot(s, slotIndex);
          if (slot?.process === 'play' && slotHasContent(slot)) {
            beginPlay(s, slotIndex);
          }
        }),
    );
  }

  const applyTrackTransportSync = () => {
    const next = syncLoopsToTrackTransport(state$Ref.getValue());
    if (next) dispatch(() => next);
  };

  subs.push(
    state$
      .pipe(map(loopsTransportKey), distinctUntilChanged(), pairwise())
      .subscribe(([prevKey, key]) => {
        if (!anySlotHasContent(state$Ref.getValue())) return;

        const loopsTr = getLoopsTrack(state$Ref.getValue())?.transport ?? {};

        if (loopsTr.stopPending) {
          stopAllSlots();
          clearLoopsTrackStopPending();
          applyTrackTransportSync();
          return;
        }

        const wasPlaying = prevKey.startsWith('true:');
        const isPlaying = key.startsWith('true:');
        if (wasPlaying && !isPlaying) {
          stopAllSlots();
          applyTrackTransportSync();
          return;
        }

        // Only when transport *becomes* playing — not on every state$ tick while playing
        // (that was re-arming slots after per-slot stop).
        if (!wasPlaying && isPlaying) applyTrackTransportSync();
      }),
  );

  subs.push(
    state$
      .pipe(distinctUntilChanged((a, b) => a.transport?.bpm === b.transport?.bpm))
      .subscribe((state) => {
        const loopsTrack = getLoopsTrack(state);
        const slots = loopsTrack?.loop?.slots ?? [];
        let changed = false;
        const nextSlots = slots.map((slot) => {
          if (!slotHasContent(slot)) return slot;
          const buffer = samples.get(slot.bufferKeys[0]);
          if (!buffer) return slot;
          const patch = slotPlaybackPatch(slot, state.transport, buffer);
          if (!patch) return slot;
          changed = true;
          return { ...slot, ...patch };
        });
        if (changed) {
          dispatch((s) => ({
            ...s,
            tracks: s.tracks.map((t) =>
              t.id === LOOPS_TRACK_ID ? { ...t, loop: { ...t.loop, slots: nextSlots } } : t,
            ),
          }));
        }
        const s = changed
          ? {
              ...state,
              tracks: state.tracks.map((t) =>
                t.id === LOOPS_TRACK_ID ? { ...t, loop: { ...t.loop, slots: nextSlots } } : t,
              ),
            }
          : state;
        const slotN = getLoopsTrack(s)?.loop?.slots?.length ?? LOOPS_SLOT_COUNT;
        for (let i = 0; i < slotN; i++) {
          const slot = getLoopSlot(s, i);
          if (slot?.process === 'play' && slotHasContent(slot)) {
            startSlotPlayback(s, i, context.currentTime);
          }
        }
      }),
  );

  onStop = () => {
    stopAllSlots();
    detachInputMonitor();
    inputStream?.getTracks().forEach((t) => t.stop());
    inputStream = null;
    inputDeviceId = null;
    inputProcessMic = null;
    inputChannelsMode = null;
    state$Ref = null;
    if (typeof navigator !== 'undefined' && navigator.mediaDevices) {
      navigator.mediaDevices.removeEventListener('devicechange', syncInputDevices);
    }
    subs.forEach((sub) => sub.unsubscribe());
  };
};

export default {
  start,
  stop,
};
