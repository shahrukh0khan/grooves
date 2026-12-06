import { context } from './graph';

/** ~21ms window @ 48kHz — steadier than 512, snappier than 2048. */
const ANALYSER_FFT = 1024;
/** Release per RAF (instant attack). Higher = smoother, lower = twitchier. */
const PEAK_DECAY = 0.82;
/** Display EMA — lower = smoother / less chatter. */
const DISPLAY_SMOOTH = 0.28;
const DISPLAY_ATTACK = 0.55;

let source = null;
let gainNode = null;
let analyser = null;
let timeData = null;
let peak = 0;
let display = 0;
let attachedStream = null;

const teardown = () => {
  try {
    analyser?.disconnect();
  } catch {
    /* noop */
  }
  try {
    gainNode?.disconnect();
  } catch {
    /* noop */
  }
  try {
    source?.disconnect();
  } catch {
    /* noop */
  }
  source = null;
  gainNode = null;
  analyser = null;
  timeData = null;
  attachedStream = null;
  peak = 0;
  display = 0;
};

/**
 * Tap the live mic for a post-trim level meter (no audible monitor).
 * @param {MediaStream} stream
 * @param {number} [gainLinear=1]
 */
export const attachInputMonitor = (stream, gainLinear = 1) => {
  if (!stream || typeof context.createAnalyser !== 'function') {
    detachInputMonitor();
    return;
  }
  if (attachedStream === stream && analyser && gainNode) {
    setInputMonitorGain(gainLinear);
    return;
  }
  teardown();
  try {
    source = context.createMediaStreamSource(stream);
    gainNode = context.createGain();
    gainNode.gain.value = Math.max(0, Number.isFinite(gainLinear) ? gainLinear : 1);
    analyser = context.createAnalyser();
    analyser.fftSize = ANALYSER_FFT;
    analyser.smoothingTimeConstant = 0;
    timeData = new Float32Array(analyser.fftSize);
    source.connect(gainNode);
    gainNode.connect(analyser);
    attachedStream = stream;
    peak = 0;
    display = 0;
  } catch (err) {
    console.warn('input monitor attach failed:', err);
    teardown();
  }
};

export const setInputMonitorGain = (gainLinear) => {
  if (!gainNode) return;
  gainNode.gain.value = Math.max(0, Number.isFinite(gainLinear) ? gainLinear : 1);
};

export const detachInputMonitor = () => {
  teardown();
};

/**
 * Smoothed peak (0…1+) — safe to call each RAF.
 * Values above 1 mean post-trim clip risk.
 */
export const getInputLevel = () => {
  if (!analyser || !timeData) {
    peak *= PEAK_DECAY;
    display *= PEAK_DECAY;
    if (peak < 0.001) peak = 0;
    if (display < 0.001) display = 0;
    return display;
  }
  analyser.getFloatTimeDomainData(timeData);
  let max = 0;
  for (let i = 0; i < timeData.length; i++) {
    const v = Math.abs(timeData[i]);
    if (v > max) max = v;
  }
  peak = Math.max(max, peak * PEAK_DECAY);
  if (peak < 0.001) peak = 0;
  // Follow peaks a bit faster than release, but still eased.
  display =
    peak > display
      ? display + (peak - display) * DISPLAY_ATTACK
      : display + (peak - display) * DISPLAY_SMOOTH;
  if (display < 0.001) display = 0;
  return display;
};
