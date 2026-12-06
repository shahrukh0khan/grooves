import { Subject } from 'rxjs';
import {
  context,
  create as createAudio,
  update as updateAudio,
  vcf as createVcf,
} from 'iblokz-audio';
import { resolveEdgeGain } from '../../util/routing';
import { getRowParams } from '../../state/drums';
import { getSlotParams } from '../../state/loops';

export { context };

export const sampleTriggered$ = new Subject();

const scheduled = [];
const nodeRegistry = new Map();
const edgeGains = new Map();
let wired = false;

const removeScheduled = (entry) => {
  const i = scheduled.indexOf(entry);
  if (i !== -1) scheduled.splice(i, 1);
};

const createDelayBus = ({ time = 0.375, feedback = 0.35 } = {}) => {
  const input = context.createGain();
  const output = context.createGain();
  const delay = context.createDelay(Math.max(time * 2, 1));
  const feedbackGain = context.createGain();
  delay.delayTime.value = time;
  feedbackGain.gain.value = feedback;
  input.connect(delay);
  delay.connect(output);
  delay.connect(feedbackGain);
  feedbackGain.connect(delay);
  return { input, output, delay, feedbackGain };
};

const ensureNode = (def, mixer) => {
  if (nodeRegistry.has(def.id)) return nodeRegistry.get(def.id);

  let entry;
  switch (def.kind) {
    case 'row-in':
    case 'track-in': {
      const gain = context.createGain();
      gain.gain.value = 1;
      entry = { def, input: gain, output: gain };
      break;
    }
    case 'insert': {
      const filter = createVcf({ type: 'lowpass', cutoff: 1, resonance: 0 });
      entry = { def, iblokz: filter, input: filter.through, output: filter.through };
      break;
    }
    case 'fader': {
      const gain = context.createGain();
      gain.gain.value = 0.85;
      entry = { def, input: gain, output: gain, row: def.row };
      break;
    }
    case 'part-fader': {
      const gain = context.createGain();
      gain.gain.value = 1;
      entry = { def, input: gain, output: gain };
      break;
    }
    case 'bus': {
      if (def.bus === 'reverb') {
        const buses = mixer?.buses?.reverb ?? {};
        const reverb = createAudio('reverb', {
          seconds: buses.seconds ?? 3,
          decay: buses.decay ?? 2,
          dry: 0,
          wet: 1,
        });
        entry = { def, iblokz: reverb, input: reverb.input, output: reverb.output };
      } else {
        const buses = mixer?.buses?.delay ?? {};
        const delay = createDelayBus(buses);
        entry = { def, ...delay };
      }
      break;
    }
    case 'master': {
      const gain = context.createGain();
      gain.gain.value = 1;
      entry = { def, input: gain, output: gain };
      break;
    }
    case 'destination':
      entry = { def, input: context.destination, output: null };
      break;
    default:
      entry = { def, input: null, output: null };
  }

  nodeRegistry.set(def.id, entry);
  return entry;
};

export const ensureNodes = (routing, mixer) => {
  routing.nodes.forEach((def) => ensureNode(def, mixer));
};

const getEdgeGain = (edgeId) => {
  if (!edgeGains.has(edgeId)) {
    edgeGains.set(edgeId, context.createGain());
  }
  return edgeGains.get(edgeId);
};

const wireEdges = (routing) => {
  routing.edges.forEach((edge) => {
    if (edge.enabled === false) return;
    const from = nodeRegistry.get(edge.from);
    const to = nodeRegistry.get(edge.to);
    if (!from?.output || !to?.input) return;
    const gain = getEdgeGain(edge.id);
    try {
      from.output.connect(gain);
      gain.connect(to.input);
    } catch (_) {
      /* already connected */
    }
  });
  wired = true;
};

const updateEdgeGains = (routing, rowParams, drumsChannel, loopSlots) => {
  routing.edges.forEach((edge) => {
    const gain = getEdgeGain(edge.id);
    const enabled = edge.enabled !== false;
    gain.gain.value = enabled ? resolveEdgeGain(edge, rowParams, drumsChannel, loopSlots) : 0;
  });
};

const syncMasterVolume = (mixer) => {
  const master = nodeRegistry.get('master');
  if (master?.output) master.output.gain.value = mixer?.master?.volume ?? 1;
};

const syncBusParams = (mixer) => {
  const rev = nodeRegistry.get('bus-reverb');
  if (rev?.iblokz) {
    const b = mixer?.buses?.reverb ?? {};
    updateAudio(rev.iblokz, {
      seconds: b.seconds ?? 3,
      decay: b.decay ?? 2,
      dry: 0,
      wet: 1,
    });
  }
  const dly = nodeRegistry.get('bus-delay');
  if (dly?.delay) {
    const b = mixer?.buses?.delay ?? {};
    dly.delay.delayTime.value = b.time ?? 0.375;
    dly.feedbackGain.gain.value = b.feedback ?? 0.35;
  }
};

export const syncRowMixer = (rowParams, rows) => {
  for (let row = 0; row < rows; row++) {
    const params = getRowParams(rowParams, row);
    const fader =
      nodeRegistry.get(`row-${row}-fader`) ?? nodeRegistry.get(`track-${row}-fader`);
    if (fader?.output) {
      fader.output.gain.value = params.muted ? 0 : params.volume;
    }
    const vcfNode =
      nodeRegistry.get(`row-${row}-vcf`) ?? nodeRegistry.get(`track-${row}-vcf`);
    if (vcfNode?.iblokz) {
      updateAudio(vcfNode.iblokz, {
        type: 'lowpass',
        cutoff: params.vcf.cutoff,
        resonance: params.vcf.resonance,
      });
    }
  }
};

export const syncLoopSlotMixer = (slots) => {
  if (!slots?.length) return;
  for (let slot = 0; slot < slots.length; slot++) {
    const params = getSlotParams(slots[slot]);
    const fader = nodeRegistry.get(`loop-${slot}-fader`);
    if (fader?.output) {
      fader.output.gain.value = params.muted ? 0 : params.volume;
    }
    const vcfNode = nodeRegistry.get(`loop-${slot}-vcf`);
    if (vcfNode?.iblokz) {
      updateAudio(vcfNode.iblokz, {
        type: 'lowpass',
        cutoff: params.vcf.cutoff,
        resonance: params.vcf.resonance,
      });
    }
  }
};

export const applyRouting = (
  routing,
  rowParams,
  mixer,
  drumsChannel,
  { reconnect: _reconnect = false, loopsTrack = null } = {},
) => {
  ensureNodes(routing, mixer);
  // Always (re)wire — connect() is idempotent via try/catch, and row-count
  // growth adds edges that must attach even when the graph was already wired.
  wireEdges(routing);
  const loopSlots = loopsTrack?.loop?.slots;
  updateEdgeGains(routing, rowParams, drumsChannel, loopSlots);
  const rowCount = routing.nodes.filter(
    (n) => n.kind === 'fader' && (n.row != null || n.track != null),
  ).length;
  syncRowMixer(rowParams, rowCount);
  syncLoopSlotMixer(loopSlots);
  syncMasterVolume(mixer);
  syncBusParams(mixer);
};

export const getRowInput = (row) => {
  const node =
    nodeRegistry.get(`row-${row}-in`) ?? nodeRegistry.get(`track-${row}-in`);
  return node?.output ?? null;
};

export const getLoopSlotInput = (slotIndex) => {
  const node = nodeRegistry.get(`loop-${slotIndex}-in`);
  return node?.output ?? null;
};

export const getPartLoopsInput = () => {
  const node = nodeRegistry.get('part-loops');
  return node?.input ?? null;
};

export const syncPartLoopsMixer = (mixer) => {
  const part = nodeRegistry.get('part-loops');
  if (!part?.output) return;
  const vol = mixer?.muted ? 0 : (mixer?.volume ?? 1);
  part.output.gain.value = vol;
};

/** Instant part-drums bus gain (1 = unity; channel volume still applies on the edge). */
export const setPartDrumsGain = (gain) => {
  const part = nodeRegistry.get('part-drums');
  if (!part?.output) return;
  const g = part.output.gain;
  g.cancelScheduledValues(context.currentTime);
  g.setValueAtTime(gain, context.currentTime);
};

/** Fade part-drums in (loop-style mid-cycle join). */
export const fadePartDrumsIn = (fromTime, untilTime, toGain = 1) => {
  const part = nodeRegistry.get('part-drums');
  if (!part?.output) return;
  const g = part.output.gain;
  g.cancelScheduledValues(fromTime);
  g.setValueAtTime(0, fromTime);
  if (untilTime > fromTime + 0.001) {
    g.linearRampToValueAtTime(toGain, untilTime);
  } else {
    g.setValueAtTime(toGain, fromTime);
  }
};

export const resume = () => (context.state === 'suspended' ? context.resume() : Promise.resolve());

/**
 * Run `fn` immediately if the context is running; otherwise resume then run.
 * Avoids `resume().then(fn)` microtask delay on every MIDI/UI hit.
 */
export const whenRunning = (fn) => {
  if (context.state === 'suspended' || context.state === 'interrupted') {
    return context.resume().then(fn);
  }
  fn();
  return Promise.resolve();
};

export const play = (buffer, when = context.currentTime, row = 0, meta = {}) => {
  const input = getRowInput(row);
  if (!input) return;

  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(input);

  const entry = { source, when };
  scheduled.push(entry);
  source.onended = () => removeScheduled(entry);

  source.start(when);
  sampleTriggered$.next({
    when,
    duration: buffer.duration,
    row,
    ...meta,
  });
};

export const cancelScheduledAfter = (cutoff) => {
  for (let i = scheduled.length - 1; i >= 0; i--) {
    const { source, when } = scheduled[i];
    if (when >= cutoff) {
      try {
        source.stop(0);
      } catch (_) {
        /* already stopped */
      }
      scheduled.splice(i, 1);
    }
  }
};

export const cancelAllScheduled = () => {
  for (let i = scheduled.length - 1; i >= 0; i--) {
    try {
      scheduled[i].source.stop(0);
    } catch (_) {
      /* already stopped */
    }
  }
  scheduled.length = 0;
};

/** Total output latency (s): baseLatency + outputLatency — for UI sync with heard audio. */
export const getOutputLatency = (ctx = context) =>
  (ctx.baseLatency ?? 0) + (ctx.outputLatency ?? 0);

/**
 * Monitor latency from the AudioContext (baseLatency + outputLatency).
 * Performers sync to what they hear; capture is late vs the transport grid by this amount.
 * Use as a timing offset — not silence detection.
 */
export const getRecordLatencyCompensation = (ctx = context) => getOutputLatency(ctx);

export { rowGain } from '../../state/drums';
