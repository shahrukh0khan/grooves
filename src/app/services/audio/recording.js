import { context } from './graph';

const RECORDER_BITRATE = 256000;
const PCM_BUFFER_SIZE = 4096;

const RECORDER_MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
];

/** Browser defaults for calls — bad for loop/music capture. */
const PROCESSED_AUDIO = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

/** Music-friendly: disable call DSP when the UA honors the flags. */
const RAW_AUDIO = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
};

export const listInputDevices = () =>
  navigator.mediaDevices
    ?.enumerateDevices()
    .then((devices) => devices.filter((d) => d.kind === 'audioinput')) ?? Promise.resolve([]);

/** @param {'mono'|'stereo'} [channels] */
const channelCountFor = (channels) => (channels === 'mono' ? 1 : 2);

const audioConstraints = (
  deviceId = 'default',
  { processMic = false, channels = 'stereo' } = {},
) => {
  const processing = processMic ? PROCESSED_AUDIO : RAW_AUDIO;
  const channelCount = channelCountFor(channels);
  const audio = {
    ...processing,
    channelCount: { ideal: channelCount },
  };
  if (deviceId && deviceId !== 'default') {
    audio.deviceId = { exact: deviceId };
  }
  return { audio };
};

/**
 * Open mic stream.
 * @param {string} [deviceId='default']
 * @param {{ processMic?: boolean, channels?: 'mono'|'stereo' }} [opts]
 */
export const createInputStream = (
  deviceId = 'default',
  { processMic = false, channels = 'stereo' } = {},
) => {
  if (!navigator.mediaDevices?.getUserMedia) {
    const where = typeof location !== 'undefined' ? location.origin : 'this origin';
    return Promise.reject(
      new Error(
        `Microphone needs a secure context (https:// or http://localhost). Current: ${where}`,
      ),
    );
  }
  return navigator.mediaDevices.getUserMedia(
    audioConstraints(deviceId, { processMic, channels }),
  );
};

const pickRecorderMimeType = () => {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return undefined;
  return RECORDER_MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type));
};

const createMediaRecorder = (stream) => {
  const mimeType = pickRecorderMimeType();
  const attempts = [];
  if (mimeType) {
    attempts.push({ mimeType, audioBitsPerSecond: RECORDER_BITRATE });
    attempts.push({ mimeType });
  }
  attempts.push({ audioBitsPerSecond: RECORDER_BITRATE });
  attempts.push({});

  for (const options of attempts) {
    try {
      return new MediaRecorder(stream, options);
    } catch {
      // try next
    }
  }
  return new MediaRecorder(stream);
};

const flattenChunks = (chunks) => {
  let len = 0;
  for (let i = 0; i < chunks.length; i++) len += chunks[i].length;
  const out = new Float32Array(len);
  let o = 0;
  for (let i = 0; i < chunks.length; i++) {
    out.set(chunks[i], o);
    o += chunks[i].length;
  }
  return out;
};

/**
 * PCM capture — no MediaRecorder encode/decode round-trip (main post-stop lag).
 * ScriptProcessor is deprecated but widely available; AudioWorklet can replace later.
 */
const createPcmRecorder = (stream, { gain = 1, channels = 'stereo' } = {}) => {
  if (typeof context.createScriptProcessor !== 'function') {
    throw new Error('ScriptProcessor unavailable');
  }

  const channelCount = channelCountFor(channels);
  const source = context.createMediaStreamSource(stream);
  const gainNode = context.createGain();
  gainNode.gain.value = Math.max(0, Number.isFinite(gain) ? gain : 1);
  const sink = context.createGain();
  sink.gain.value = 0;
  const proc = context.createScriptProcessor(PCM_BUFFER_SIZE, channelCount, channelCount);
  const chunks = Array.from({ length: channelCount }, () => []);
  let recording = false;
  let settled = false;
  let started = false;

  let resolveStopped;
  const stopped = new Promise((resolve) => {
    resolveStopped = resolve;
  });

  const teardown = () => {
    try {
      proc.disconnect();
    } catch {
      /* noop */
    }
    try {
      gainNode.disconnect();
    } catch {
      /* noop */
    }
    try {
      source.disconnect();
    } catch {
      /* noop */
    }
    try {
      sink.disconnect();
    } catch {
      /* noop */
    }
    proc.onaudioprocess = null;
  };

  const settle = (buffer) => {
    if (settled) return;
    settled = true;
    recording = false;
    teardown();
    resolveStopped(buffer);
  };

  proc.onaudioprocess = (ev) => {
    if (!recording || settled) return;
    const input = ev.inputBuffer;
    const n = Math.min(channelCount, input.numberOfChannels);
    for (let ch = 0; ch < n; ch++) {
      chunks[ch].push(new Float32Array(input.getChannelData(ch)));
    }
    // Keep mono explicit when the input only delivers one channel.
    for (let ch = n; ch < channelCount; ch++) {
      chunks[ch].push(new Float32Array(input.getChannelData(0)));
    }
  };

  source.connect(gainNode);
  gainNode.connect(proc);
  proc.connect(sink);
  sink.connect(context.destination);

  return {
    kind: 'pcm',
    start: (whenMs = 0) => {
      if (settled || started) return;
      const arm = () => {
        if (settled || started) return;
        started = true;
        recording = true;
      };
      if (whenMs > 0) setTimeout(arm, whenMs);
      else arm();
    },
    stop: () => {
      if (settled) return;
      recording = false;
      if (!started) {
        settle(context.createBuffer(channelCount, 1, context.sampleRate));
        return;
      }
      const length = chunks[0].reduce((n, c) => n + c.length, 0);
      if (length <= 0) {
        settle(context.createBuffer(channelCount, 1, context.sampleRate));
        return;
      }
      const buffer = context.createBuffer(channelCount, length, context.sampleRate);
      for (let ch = 0; ch < channelCount; ch++) {
        buffer.getChannelData(ch).set(flattenChunks(chunks[ch]));
      }
      settle(buffer);
    },
    get state() {
      if (settled) return 'inactive';
      return recording ? 'recording' : started ? 'paused' : 'inactive';
    },
    stopped,
    stream,
  };
};

/**
 * MediaRecorder fallback (encode → later decodeAudioData).
 * @param {MediaStream} stream
 * @param {{ gain?: number, channels?: 'mono'|'stereo' }} [opts]
 */
const createEncodedRecorder = (stream, { gain = 1, channels = 'stereo' } = {}) => {
  let recordStream = stream;
  let teardown = () => {};
  const channelCount = channelCountFor(channels);

  // Force gain graph (even at unity) when mono so we don't upmix to stereo on the destination.
  const needGraph = (Number.isFinite(gain) && gain !== 1) || channels === 'mono';

  if (needGraph) {
    const source = context.createMediaStreamSource(stream);
    const gainNode = context.createGain();
    gainNode.gain.value = Math.max(0, Number.isFinite(gain) ? gain : 1);
    const dest = context.createMediaStreamDestination();
    dest.channelCount = channelCount;
    dest.channelCountMode = 'explicit';
    source.connect(gainNode);
    gainNode.connect(dest);
    recordStream = dest.stream;
    teardown = () => {
      try {
        source.disconnect();
      } catch {
        /* noop */
      }
      try {
        gainNode.disconnect();
      } catch {
        /* noop */
      }
    };
  }

  const recorder = createMediaRecorder(recordStream);
  const chunks = [];
  let settled = false;
  const blobType = recorder.mimeType || 'audio/webm';

  recorder.addEventListener('dataavailable', (e) => {
    if (e.data?.size) chunks.push(e.data);
  });

  let resolveStopped;
  const stopped = new Promise((resolve) => {
    resolveStopped = resolve;
  });

  const settle = (blob) => {
    if (settled) return;
    settled = true;
    teardown();
    resolveStopped(blob);
  };

  recorder.addEventListener('stop', () => {
    const blob =
      chunks.length === 1
        ? chunks[0]
        : new Blob(chunks, { type: chunks[0]?.type ?? blobType });
    settle(blob);
  });

  return {
    kind: 'encoded',
    start: (whenMs = 0) => {
      if (settled || recorder.state !== 'inactive') return;
      if (whenMs > 0) {
        setTimeout(() => {
          if (!settled && recorder.state === 'inactive') recorder.start();
        }, whenMs);
      } else {
        recorder.start();
      }
    },
    stop: () => {
      if (recorder.state !== 'inactive') {
        recorder.stop();
        return;
      }
      settle(new Blob([], { type: blobType }));
    },
    get state() {
      return recorder.state;
    },
    stopped,
    stream: recordStream,
  };
};

/**
 * Prefer PCM (no encode/decode lag after stop); fall back to MediaRecorder.
 * `stopped` resolves to `AudioBuffer` (PCM) or `Blob` (encoded).
 */
export const createRecorder = (stream, opts = {}) => {
  try {
    return createPcmRecorder(stream, opts);
  } catch (err) {
    console.warn('PCM recorder unavailable, using MediaRecorder:', err?.message || err);
    return createEncodedRecorder(stream, opts);
  }
};

/** Decode a MediaRecorder blob, or pass through an AudioBuffer from PCM capture. */
export const decodeCapture = (capture) => {
  if (capture instanceof AudioBuffer) return Promise.resolve(capture);
  if (!capture || (capture.size != null && capture.size === 0)) {
    return Promise.reject(new Error('empty capture'));
  }
  return capture.arrayBuffer().then((buf) => context.decodeAudioData(buf));
};

/** @deprecated Use decodeCapture — kept for older call sites. */
export const decodeBlob = decodeCapture;
