/**
 * Overdub integration — AI band layers from Stable Audio 3 (backend: shahrukh0khan/overdub).
 *
 * Flow: a recorded loop slot ("your part") is sent to the Overdub backend with the
 * session tempo/metre; generated instrument layers come back as WAVs and are placed
 * into free loop slots, so they play, mix, and export (DAWproject) like any loop.
 * The dev server proxies /api and /files to the backend (.proxyrc.json).
 */
import { dispatch } from 'iblokz-state';
import { SIDE_PANE_CHAT, setSidePaneTab } from '../../app/state/side-pane';
import { context, samples } from '../../app/services/audio';
import {
  assignLoopSample,
  getLoopSlot,
  getLoopsTrack,
  loopBufferKey,
  patchLoopSlot,
  slotClear,
  slotHasContent,
  slotTogglePlayRec,
  addLoopSlot,
  loopsSlotCount,
  LOOPS_SLOT_MAX,
} from '../../app/state/loops';
import { loopPlaybackDuration, slotSourceBpm } from '../../app/util/loop-tempo';
import { beatsPerBar } from '../../app/util/transport-clock';
import * as popout from './popout';
import { isLoopsWorkspace, setActiveWorkspace, WORKSPACE_LOOPS } from '../../app/state/ui';

const API = '';
/** Layers we've placed in a slot at least once — if one later vanishes from the slots, the user cleared it. */
const placed = new Set();
/** layerId → the AudioBuffer we put in its slot. Grooves' own slotClear keeps extra slot
 * fields (our overdubId tag), so ownership is "the slot still holds exactly our buffer". */
const placedBuffers = new Map();
const isOurs = (slot) =>
  !!slot?.overdubId &&
  slotHasContent(slot) &&
  samples.get(slot.bufferKeys[0]) === placedBuffers.get(slot.overdubId);
const clearSlot = (i) => (st) =>
  patchLoopSlot(slotClear(i)(st), i, {
    overdubId: null,
    overdubVersion: null,
    kit: null,
    sample: null,
  });
let state$Ref = null;
const getState = () => state$Ref?.getValue();

export const initialBand = () => ({
  busy: false,
  status: 'Record or load a loop, then add instruments.',
  key: null,
  chords: [],
  sourceSlot: null,
  online: null,
  chat: [],
  auto: false,
  autoWaiting: false, // armed: starts as soon as a slot gets a recording
  autoLog: [],
  genres: [],
  style: '',
  keySource: 'auto', // auto = detected from your take, user = chosen, off = no key
  tweakAmount: 0.55, // keep ↔ change slider for slot tweaks (TWEAK_MIN..TWEAK_MAX)
  view: 'docked', // docked column | max (fills the workspace) | popout (own window)
  enabled: false, // the header switch; see start() for the first-load default
  // what the backend can do: polish needs a Stability key, the bandleader a Claude key
  caps: { polish: false, chat: false },
  /** Docked = in Grooves' side pane, Chat tab; this holds the pane open there. */
  paneOpen: false,
});

/** The header switch is remembered per browser: 'on' | 'off' | null (never set). */
const ENABLED_KEY = 'overdub.enabled';
const savedEnabled = () => {
  try {
    return localStorage.getItem(ENABLED_KEY);
  } catch {
    return null;
  }
};
const saveEnabled = (on) => {
  try {
    localStorage.setItem(ENABLED_KEY, on ? 'on' : 'off');
  } catch {
    /* private mode: the switch still works for this visit */
  }
};

const patchBand = (patch) =>
  dispatch((s) => ({ ...s, ui: { ...s.ui, band: { ...initialBand(), ...s.ui?.band, ...patch } } }));

const band = () => ({ ...initialBand(), ...getState()?.ui?.band });

// ---------- audio helpers ----------

/** Mix every layer (record + overdubs) of a slot into one buffer. */
const renderSlot = async (slot) => {
  const buffers = (slot.bufferKeys ?? []).map((k) => samples.get(k)).filter(Boolean);
  if (!buffers.length) throw new Error('that slot has no audio');
  const length = Math.max(...buffers.map((b) => b.length));
  const ctx = new OfflineAudioContext(2, length, buffers[0].sampleRate);
  buffers.forEach((b) => {
    let src = ctx.createBufferSource();
    src.buffer = b;
    src.connect(ctx.destination);
    src.start(0);
  });
  return ctx.startRendering();
};

const encodeWav = (buffer) => {
  const ch = Math.min(2, buffer.numberOfChannels);
  const n = buffer.length;
  const view = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o, s) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  view.setUint32(4, 36 + n * ch * 2, true);
  str(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, ch, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * ch * 2, true);
  view.setUint16(32, ch * 2, true);
  view.setUint16(34, 16, true);
  str(36, 'data');
  view.setUint32(40, n * ch * 2, true);
  const data = Array.from({ length: ch }, (_, c) => buffer.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++) {
      const v = Math.max(-1, Math.min(1, data[c][i]));
      view.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      o += 2;
    }
  }
  return new Blob([view], { type: 'audio/wav' });
};

// ---------- API ----------

const call = async (path, opts = {}) => {
  const res = await fetch(API + path, opts);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const d = body.detail ?? body.error;
    const msg = Array.isArray(d)
      ? d.map((e) => `${(e.loc ?? []).slice(-1)[0] ?? ''} ${e.msg}`).join('; ')
      : d;
    if (!msg && [502, 503, 504].includes(res.status)) {
      // the dev proxy answers for a backend that isn't running
      throw new Error("The Overdub backend isn't running on :8000. Start it, then try again.");
    }
    throw new Error(msg || `backend ${res.status}`);
  }
  return body;
};
const post = (path, body) =>
  call(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const dbToVolume = (db) => Math.max(0, Math.min(1, 0.85 * 10 ** ((db ?? 0) / 20)));

const findSlotFor = (s, layerId) => {
  for (let i = 0; i < loopsSlotCount(s); i++) {
    const slot = getLoopSlot(s, i);
    if (slot?.overdubId === layerId && isOurs(slot)) return i;
  }
  return null;
};

const freeSlot = (s) => {
  for (let i = 0; i < loopsSlotCount(s); i++) {
    const slot = getLoopSlot(s, i);
    if (!slotHasContent(slot) && slot?.process === 'empty') return i;
  }
  // all full: grow the strip with Grooves' own add (up to LOOPS_SLOT_MAX)
  const n = loopsSlotCount(s);
  if (n >= LOOPS_SLOT_MAX) return null;
  dispatch(addLoopSlot);
  return loopsSlotCount(getState()) > n ? n : null;
};

/** Bring the loop slots in line with the backend session: new / changed / removed layers, levels. */
const syncLayers = async (st) => {
  patchBand({
    key: st.key,
    keySource: st.key_source ?? 'auto',
    chords: st.chords ?? [],
    bars: st.bars,
    style: st.style ?? '',
  });
  const ai = (st.layers ?? []).filter((l) => l.source === 'ai');
  const ids = new Set(ai.map((l) => l.id));

  // removed on the backend → clear their slots
  const s0 = getState();
  for (let i = 0; i < loopsSlotCount(s0); i++) {
    const sl = getLoopSlot(s0, i);
    if (isOurs(sl) && !ids.has(sl.overdubId)) {
      // your own loop is never cleared by the band: the slot keeps its audio, unmanaged
      if (sl.overdubImported)
        dispatch((st) => patchLoopSlot(st, i, { overdubId: null, overdubImported: false }));
      else dispatch(clearSlot(i));
    }
  }

  for (const layer of ai) {
    const s = getState();
    let idx = findSlotFor(s, layer.id);
    const slot = idx != null ? getLoopSlot(s, idx) : null;
    if (idx == null && placed.has(layer.id)) {
      // cleared in Grooves (stop double-click) → remove it from the band too
      placed.delete(layer.id);
      placedBuffers.delete(layer.id);
      await call(`/api/layers/${layer.id}`, { method: 'DELETE' }).catch(() => {});
      continue;
    }
    if (!slot || slot.overdubVersion !== layer.version) {
      if (idx == null) idx = freeSlot(s);
      if (idx == null) {
        patchBand({ status: `No free loop slot for ${layer.name} — clear one and try again.` });
        continue;
      }
      const res = await fetch(`${API}/files/${layer.id}.wav?v=${layer.version}`);
      if (!res.ok) throw new Error(`couldn't download ${layer.name} (${res.status})`);
      const buffer = await context.decodeAudioData(await res.arrayBuffer());
      const target = idx;
      dispatch((cur) => {
        const key = loopBufferKey(target, 0);
        samples.set(key, buffer);
        const next = assignLoopSample(target, {
          bufferKey: key,
          sourceBpm: st.bpm,
          duration: loopPlaybackDuration(buffer.duration, st.bpm, cur.transport),
          kit: null, // not a library kit: keeps Grooves' library browser on its own path
          sample: `${layer.name} · ${layer.tier}${layer.version > 1 ? ` v${layer.version}` : ''}`,
        })(cur);
        placed.add(layer.id);
        placedBuffers.set(layer.id, buffer);
        let out = patchLoopSlot(next, target, {
          overdubId: layer.id,
          overdubVersion: layer.version,
          overdubImported: !!layer.imported,
        });
        // join in on the beat if the loops are running (empty slots assign as idle)
        if (
          getLoopsTrack(out)?.transport?.playing &&
          getLoopSlot(out, target)?.process === 'idle'
        ) {
          out = slotTogglePlayRec(target)(out);
        }
        return out;
      });
    }
    // levels from the bandleader / backend
    dispatch((cur) => {
      const i = findSlotFor(cur, layer.id);
      if (i == null) return cur;
      const sl = getLoopSlot(cur, i);
      // your own loop keeps your fader until a level is asked for
      if (layer.imported && !layer.gain_db && !layer.muted && !sl.params?.muted) return cur;
      const params = { ...sl.params, volume: dbToVolume(layer.gain_db), muted: !!layer.muted };
      if (params.volume === sl.params?.volume && params.muted === sl.params?.muted) return cur;
      return patchLoopSlot(cur, i, { params });
    });
  }
};

const run = async (label, fn) => {
  if (band().busy) return;
  const t0 = performance.now();
  patchBand({ busy: true, status: `${label}… (the loops keep playing)` });
  try {
    const st = await fn();
    if (st) await syncLayers(st);
    patchBand({ busy: false, status: `Done in ${((performance.now() - t0) / 1000).toFixed(1)}s` });
    return st;
  } catch (err) {
    console.warn('overdub:', err);
    patchBand({ busy: false, status: `⚠ ${err.message}` });
    return null;
  }
};

/** Which of the musician's slots was recorded (or overdubbed) most recently. */
let latestSlot = null;
let slotSigs = null; // slot index -> signature of its recorded audio
const slotSig = (slot) => slot.bufferKeys.join('|') + '#' + slot.layers;

const trackLatest = (s) => {
  const sigs = new Map();
  for (let i = 0; i < loopsSlotCount(s); i++) {
    const slot = getLoopSlot(s, i);
    if (slotHasContent(slot) && !isOurs(slot)) sigs.set(i, slotSig(slot));
  }
  let newTake = false;
  if (slotSigs) {
    for (const [i, sig] of sigs) {
      if (slotSigs.get(i) !== sig) {
        latestSlot = i; // new or changed take
        newTake = true;
      }
    }
  }
  slotSigs = sigs;
  const b = s.ui?.band;
  // armed auto: start as soon as any slot has a loop (recorded, loaded, or a first AI layer)
  if (b?.auto && b?.autoWaiting && !autoTimer && (newTake || anyLoop(s))) scheduleAuto(0);
};

/** Some slot holds a loop: yours or an AI layer. */
const anyLoop = (s) => {
  for (let i = 0; i < loopsSlotCount(s); i++) if (slotHasContent(getLoopSlot(s, i))) return true;
  return false;
};

/** Pick the loop to play along with: the latest recorded slot, else the first recorded one. */
const sourceSlotIndex = (s) => {
  const ok = (i) => slotHasContent(getLoopSlot(s, i)) && !isOurs(getLoopSlot(s, i));
  if (latestSlot != null && ok(latestSlot)) return latestSlot;
  for (let i = 0; i < loopsSlotCount(s); i++) if (ok(i)) return i;
  return null;
};

const sendSource = async () => {
  const s = getState();
  const idx = sourceSlotIndex(s);
  if (idx == null) {
    // nothing recorded: layers start from text; a fresh backend session takes Grooves' tempo
    const cur = await call('/api/session');
    const bpm = Math.round(s.transport?.bpm ?? 120);
    if (!(cur.layers ?? []).length && cur.bpm !== bpm) await post('/api/session', { bpm });
    return null;
  }
  const slot = getLoopSlot(s, idx);
  const b = band();
  if (b.sourceSlot === idx && b.sentKey === slot.bufferKeys.join('|') + slot.layers) {
    // skip re-sending only if the backend still has it (it may have restarted)
    const cur = await call('/api/session');
    if ((cur.layers ?? []).some((l) => l.source === 'you')) return null;
  }
  const audio = await renderSlot(slot);
  const form = new FormData();
  form.append('file', encodeWav(audio), 'you.wav');
  form.append('bpm', String(slotSourceBpm(slot)));
  form.append('beats_per_bar', String(beatsPerBar(s.transport)));
  const st = await call('/api/input', { method: 'POST', body: form });
  patchBand({ sourceSlot: idx, sentKey: slot.bufferKeys.join('|') + slot.layers });
  return st;
};

// ---------- actions (called from the band panel) ----------

export const addInstrument = (instrument, description, tier = 'small') =>
  run(`adding ${instrument}`, async () => {
    const sent = await sendSource();
    if (sent) await syncLayers(sent);
    return post('/api/layers', { instrument, description: description || '', tier });
  });

/** The one prompt box: the backend plans it (Claude, else code), checks it against the
 * words, and runs it. A selected AI slot is sent along so "more plucked" means that slot. */
export const sendPrompt = (text, slotIndex) => {
  if (band().busy) return null;
  patchBand({ chat: [...band().chat, { role: 'user', text }] });
  const said = band().chat.length;
  return run('working on it', async () => {
    const sent = await sendSource();
    if (sent) await syncLayers(sent);
    const wasOurs = slotIndex != null && isOurs(getLoopSlot(getState(), slotIndex));
    const selected = slotIndex != null ? await ensureLayer(slotIndex) : null;
    const res = await post('/api/prompt', {
      text,
      selected,
      tweak_amount: band().tweakAmount ?? TWEAK_DEFAULT,
    });
    // imported just for this prompt but left untouched ("add drums" with your loop selected):
    // let it go again, so the band doesn't hold a second copy of your loop
    const mine = !wasOurs && res.session?.layers?.find((l) => l.id === selected);
    if (mine && mine.version === 1 && !mine.gain_db && !mine.muted)
      res.session = await call(`/api/layers/${selected}`, { method: 'DELETE' });
    const reply = res.actions?.length
      ? res.actions.join(' · ')
      : res.checks?.find((c) => !c.includes('→')) ||
        'Nothing to do: try naming an instrument or a slot.';
    const acts = [
      `read by ${res.by === 'claude' ? 'Claude' : 'code'} in ${res.plan_seconds}s · ${res.plan?.intent}`,
      ...(res.checks ?? [])
        .filter((c) => c.includes('→') || c.startsWith('added missing'))
        .map((c) => `checked: ${c}`),
    ];
    patchBand({ chat: [...band().chat, { role: 'bot', text: reply, acts }] });
    return res.session;
  }).then((st) => {
    // failed: answer in the chat too, not only in the status line
    if (st == null && band().chat.length === said)
      patchBand({ chat: [...band().chat, { role: 'bot', text: band().status }] });
    return st;
  });
};

export const askBandleader = (message) => {
  if (band().busy) return null;
  patchBand({ chat: [...band().chat, { role: 'user', text: message }] });
  return run('the bandleader is thinking', async () => {
    const sent = await sendSource();
    if (sent) await syncLayers(sent);
    const res = await post('/api/chat', { message });
    patchBand({
      chat: [...band().chat, { role: 'bot', text: res.reply, acts: res.actions ?? [] }],
    });
    return call('/api/session');
  });
};

const layerIdForSlot = (slotIndex) => {
  const slot = getLoopSlot(getState(), slotIndex);
  return isOurs(slot) ? slot.overdubId : null;
};

/** A slot's name for the backend: its library sample, else "slot N". */
export const slotLabel = (slot, idx) =>
  (slot?.sample && String(slot.sample).split('/').pop()) || `slot ${idx + 1}`;

/** The backend layer behind a slot. AI slots have one; any other slot with audio (your
 * recording, a library loop) is imported once and stays in place, so edits land back in
 * the same slot. The backend keeps the original, so it can always be restored. */
const ensureLayer = async (idx) => {
  const s = getState();
  const slot = getLoopSlot(s, idx);
  if (isOurs(slot)) return slot.overdubId;
  if (!slotHasContent(slot)) return null;
  const audio = await renderSlot(slot);
  const form = new FormData();
  form.append('file', encodeWav(audio), 'slot.wav');
  form.append('name', slotLabel(slot, idx));
  form.append('bpm', String(slotSourceBpm(slot)));
  form.append('beats_per_bar', String(beatsPerBar(s.transport)));
  const { layer } = await call('/api/layers/import', { method: 'POST', body: form });
  const cur = getLoopSlot(getState(), idx);
  placed.add(layer.id);
  placedBuffers.set(layer.id, samples.get(cur.bufferKeys[0]));
  dispatch((st) =>
    patchLoopSlot(st, idx, {
      overdubId: layer.id,
      overdubVersion: layer.version,
      overdubImported: true,
    }),
  );
  return layer.id;
};

/** Run a slot action on any slot with audio (importing it first if it isn't an AI slot). */
const onSlot = (slotIndex, label, fn) =>
  run(label, async () => {
    const id = await ensureLayer(slotIndex);
    return id ? fn(id) : null;
  });

/** An imported slot back to the loop it was before any edit. */
export const restoreSlot = (slotIndex) => {
  const id = layerIdForSlot(slotIndex);
  if (id) run('restoring the original', () => post(`/api/layers/${id}/restore`, {}));
};

export const regenerateSlot = (slotIndex, tier = 'small') =>
  onSlot(slotIndex, 'new take', (id) => post(`/api/layers/${id}/regenerate`, { tier }));

/** Polish = the large model re-renders this layer's own take. At 0.4 it kept the notes
 * (0.99) and only changed the sound in the 6 Dec test; a fresh large take would write a
 * new part. It doesn't fix wrong notes: tweak or ↻ first, polish last. */
export const POLISH_STRENGTH = 0.4;

export const polishSlot = (slotIndex) =>
  onSlot(slotIndex, 'polishing on the large model', (id) =>
    post(`/api/layers/${id}/regenerate`, { tier: 'large', variation: POLISH_STRENGTH }),
  );

/** Keep ↔ change range for slot tweaks. Listening tests (6 Dec): <= 0.45 barely changes,
 * 0.5-0.55 keeps the notes and changes the playing, 0.6+ is often a new part. */
export const TWEAK_MIN = 0.45;
export const TWEAK_MAX = 0.65;
export const TWEAK_DEFAULT = 0.55;

export const setTweakAmount = (amount) =>
  patchBand({ tweakAmount: Math.max(TWEAK_MIN, Math.min(TWEAK_MAX, Number(amount))) });

/** Tweak: the slot's own take + only these words as the prompt (no instrument word, which
 * held the take back in testing). The words steer this take only; the layer keeps its
 * description so a later fresh take is still the same instrument. */
export const tweakSlot = (slotIndex, words) => {
  const text = (words ?? '').trim().slice(0, 300);
  if (!text) return;
  const amount = band().tweakAmount ?? TWEAK_DEFAULT;
  onSlot(slotIndex, `tweaking: ${text}`, (id) =>
    post(`/api/layers/${id}/regenerate`, {
      description: text,
      variation: amount,
      tier: 'small',
      tweak: true,
    }),
  );
};

export const varySlot = (slotIndex) =>
  onSlot(slotIndex, 'making a variation', (id) =>
    post(`/api/layers/${id}/regenerate`, { variation: 0.3, tier: 'small' }),
  );

export const punchSlot = (slotIndex, bar) =>
  onSlot(slotIndex, `redoing bar ${bar}`, (id) =>
    post(`/api/layers/${id}/punch`, { bar_from: bar, tier: 'small' }),
  );

export const removeSlotLayer = (slotIndex) => {
  const id = layerIdForSlot(slotIndex);
  if (getLoopSlot(getState(), slotIndex)?.overdubImported) return restoreSlot(slotIndex); // never delete your loop
  if (id) run('removing', () => call(`/api/layers/${id}`, { method: 'DELETE' }));
};

export const isOverdubSlot = isOurs;

const keyStatus = (st) =>
  st.key_source === 'auto'
    ? `Key: auto (${st.key ?? 'nothing detected yet'}).`
    : st.key
      ? `Key: ${st.key}. New layers use it.`
      : 'No key. New layers leave it out.';

/** Key for new layers: "auto" (detect from your take), "" (no key), or e.g. "A minor".
 * Shown at once; if the backend refuses, the dropdown goes back to what it was. */
export const setKey = (key) => {
  const prev = { key: band().key, keySource: band().keySource };
  const keySource = key === 'auto' ? 'auto' : key ? 'user' : 'off';
  patchBand({ keySource, key: key === 'auto' ? prev.key : key || null });
  post('/api/session', { key })
    .then((st) => patchBand({ key: st.key, keySource: st.key_source, status: keyStatus(st) }))
    .catch((err) => patchBand({ ...prev, status: `⚠ ${err.message}` }));
};

/** Genre for new layers: picks the genre's preset sounds and adds "Genre: …" to prompts. */
export const setGenre = (style) => {
  const prev = band().style;
  patchBand({ style });
  post('/api/session', { style })
    .then((st) =>
      patchBand({
        style: st.style ?? '',
        status: style ? `Genre: ${style}. New layers use it.` : 'No genre.',
      }),
    )
    .catch((err) => patchBand({ style: prev, status: `⚠ ${err.message}` }));
};

// ---------- auto band ----------
// Adds an instrument, lets the loop play AUTO_LOOPS times, adds the next... until the user
// stops it or the band is full. Manual adds in between count: the picker sees every layer.

const AUTO_LOOPS = 2;
const AUTO_MAX_LAYERS = 5;
let autoTimer = null;
/** Bumped on every start/stop: a step from an earlier run sees a different number and exits,
 * so stopping and restarting while a layer generates never leaves two timer chains running. */
let autoRun = 0;

/** The one place a step is scheduled: any pending step is cancelled first. */
const scheduleAuto = (ms) => {
  clearTimeout(autoTimer);
  autoTimer = setTimeout(autoStep, ms);
};

const stopAuto = (status) => {
  autoRun += 1;
  clearTimeout(autoTimer);
  autoTimer = null;
  patchBand({ auto: false, autoWaiting: false, ...(status ? { status } : {}) });
};

const AUTO_ARMED =
  'Auto mode: record or load a loop, or type a first layer, and the band starts building.';

const autoStep = async () => {
  autoTimer = null;
  if (!band().auto) return;
  const myRun = autoRun;
  if (!anyLoop(getState())) {
    patchBand({ autoWaiting: true, status: AUTO_ARMED }); // no loop (yet, or cleared): wait for one
    return;
  }
  if (band().autoWaiting) patchBand({ autoWaiting: false });
  if (band().busy) {
    scheduleAuto(1000); // a manual action is running: try again shortly
    return;
  }
  let pick = null;
  const st = await run('auto: picking the next instrument', async () => {
    const sent = await sendSource();
    if (sent) await syncLayers(sent);
    pick = await post('/api/auto/next', { max_layers: AUTO_MAX_LAYERS });
    return pick.session;
  });
  if (myRun !== autoRun || !band().auto) return; // stopped (or restarted) while generating
  if (!st || !pick) return stopAuto(); // run() already shows the error
  if (pick.done)
    return stopAuto(
      `Auto: band complete (${pick.reason}). Remove a layer and press auto to continue.`,
    );
  const line = `${pick.added}: ${pick.reason}`;
  patchBand({ status: `Auto added ${line}`, autoLog: [...band().autoLog, line].slice(-5) });
  scheduleAuto(AUTO_LOOPS * (st.loop_seconds || 4) * 1000);
};

export const toggleAuto = () => {
  if (band().auto) return stopAuto('Auto off.');
  autoRun += 1;
  clearTimeout(autoTimer);
  autoTimer = null;
  patchBand({ auto: true, autoWaiting: false, autoLog: [] });
  autoStep(); // starts now if a loop exists, otherwise arms and waits
};

// ---------- service lifecycle ----------

let onStop = () => {};
export const stop = () => onStop();

/** Ask the backend what it can do. Resolves to true when it answered. */
const connect = () =>
  call('/api/session')
    .then((st) => {
      if (band().online === false) patchBand({ status: 'Overdub backend connected.' });
      patchBand({
        online: true,
        presets: st.presets ?? [],
        tiers: st.tiers,
        genres: st.genres ?? [],
        style: st.style ?? '',
        key: st.key,
        keySource: st.key_source ?? 'auto',
        caps: {
          polish: !!st.tiers?.large?.ok,
          // backends from before chat.ok existed always had the bandleader
          chat: st.chat ? !!st.chat.ok : true,
        },
      });
      return true;
    })
    .catch(() => {
      if (band().online !== false)
        patchBand({ online: false, status: 'Overdub backend not reachable on :8000' });
      return false;
    });

// ---------- window: docked / maximised / popped out ----------

/** The popped-out window renders with this (set by the add-on entry, avoids an import cycle). */
let popoutRender = null;
export const setPopoutRenderer = (fn) => {
  popoutRender = fn;
};

/** Show the docked window: open Grooves' side pane on its Chat tab. */
const showInPane = (patch = {}) => {
  patchBand({ ...patch, view: 'docked', paneOpen: true });
  // the window lives on the Loops screen: go there first (from Sequencer, Mixer, Settings)
  if (!isLoopsWorkspace(getState())) dispatch(setActiveWorkspace(WORKSPACE_LOOPS));
  dispatch(setSidePaneTab(SIDE_PANE_CHAT));
};

/** Phones in portrait: the docked pane would shrink the whole Loops screen, so open maximised. */
const narrow = () => typeof window !== 'undefined' && window.innerWidth < 600;

/** Open Overdub the way that fits the screen. */
const openOverdub = (patch = {}) => {
  showInPane(patch);
  if (narrow()) patchBand({ view: 'max' });
};

/** Header button: open or close Overdub (back from max / pop-out too). */
export const togglePane = (shownNow) => {
  if (band().view === 'popout') return dock();
  if (band().view === 'max')
    return narrow() ? patchBand({ paneOpen: false, view: 'docked' }) : showInPane();
  if (!shownNow) return openOverdub();
  patchBand({ paneOpen: false });
};

export const toggleMax = () => (band().view === 'max' ? showInPane() : patchBand({ view: 'max' }));

/** Own window, always on top in Chrome. Must be called from a click. */
export const popOut = async () => {
  if (!state$Ref || !popoutRender) return;
  const ok = await popout.open({
    state$: state$Ref,
    render: popoutRender,
    title: 'Overdub · band',
    onClose: () => showInPane(), // closing the window docks it again
  });
  patchBand(
    ok
      ? { view: 'popout' }
      : { status: 'The browser blocked the pop-out: allow pop-ups for this page.' },
  );
};

export const dock = () => {
  popout.close();
  showInPane();
};

/** Header switch. Off: no window, no ↻, auto band stops; AI layers stay in their slots as loops. */
export const toggleEnabled = () => {
  const on = !band().enabled;
  saveEnabled(on);
  if (!on) {
    stopAuto();
    if (popout.isOpen()) popout.close();
  }
  if (on) openOverdub({ enabled: true });
  else patchBand({ enabled: false, view: 'docked', paneOpen: false });
  if (on && !band().online) connect(); // backend may have come up since
};

export const start = ({ state$ }) => {
  state$Ref = state$;
  const sub = state$.subscribe((st) => {
    try {
      trackLatest(st);
    } catch {
      /* slot shape not ready */
    }
  });
  if (band().view === 'popout' && !popout.isOpen()) patchBand({ view: 'docked' }); // after a hot reload
  const saved = savedEnabled();
  if (saved) patchBand({ enabled: saved === 'on' });
  connect().then((ok) => {
    if (!saved) patchBand({ enabled: ok }); // first visit: on when the backend answers
  });
  // backend down (not started yet, or restarted): keep trying, so the prompt box unlocks by itself
  const retry = setInterval(() => {
    if (band().enabled && band().online === false) connect();
  }, 3000);
  onStop = () => {
    clearInterval(retry);
    popout.close();
    clearTimeout(autoTimer);
    autoTimer = null;
    sub.unsubscribe();
    latestSlot = null;
    slotSigs = null;
    state$Ref = null;
  };
};

export default { start, stop };
