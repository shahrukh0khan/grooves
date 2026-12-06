/**
 * Virtual browse tree for the Session side-pane tab — same folder/array
 * shape as the local library, mirrored loosely on grooves.zip:
 *
 *   session/
 *     tracks/
 *       {Drums}/   → row leaves
 *       {Loops}/   → slot leaves
 *     media/
 *       samples/{kit}/{file}
 *       loops/{slot-id}/L{n}.wav
 */

import { getDrumsTrack, rowSample } from '../state/drums';
import { getLoopsTrack, slotHasContent } from '../state/loops';
import { entriesAt, isFolder, isSample, navigate, nodeAt } from './library';

export const SESSION_ROOT = 'session';

const drumsTrackLabel = (track) => track?.name || 'Drums';
const loopsTrackLabel = (track) => track?.name || 'Loops';

const rowLeafLabel = (row, index) => {
  const sample = rowSample(row);
  const base = sample?.sample || row?.name || `row-${index}`;
  return `${index + 1} · ${base}`;
};

const slotLeafLabel = (slot, index) => {
  if (slot?.kit && slot?.sample) return `${index + 1} · ${slot.sample}`;
  if (slotHasContent(slot)) return `${index + 1} · ${slot.name || `slot-${index}`} (take)`;
  return `${index + 1} · ${slot?.name || `slot-${index}`} — empty`;
};

const parseIndexPrefix = (label) => {
  const m = /^(\d+) · /.exec(label);
  return m ? Number(m[1]) - 1 : -1;
};

/** Build a library-shaped tree from live session state. */
export const buildSessionTree = (state) => {
  const drums = getDrumsTrack(state);
  const loops = getLoopsTrack(state);
  const tracks = {};
  const mediaSamples = {};
  const mediaLoops = {};

  if (drums) {
    const rows = drums.rows ?? [];
    tracks[drumsTrackLabel(drums)] = rows.map((row, i) => rowLeafLabel(row, i));
    rows.forEach((row) => {
      const sample = rowSample(row);
      if (!sample) return;
      if (!mediaSamples[sample.kit]) mediaSamples[sample.kit] = [];
      if (!mediaSamples[sample.kit].includes(sample.sample)) {
        mediaSamples[sample.kit].push(sample.sample);
      }
    });
  }

  if (loops) {
    const slots = loops.loop?.slots ?? [];
    tracks[loopsTrackLabel(loops)] = slots.map((slot, i) => slotLeafLabel(slot, i));
    slots.forEach((slot, index) => {
      if (!slotHasContent(slot)) return;
      const id = slot.id || `slot-${index}`;
      const layers = Math.max(slot.bufferKeys?.length ?? 0, slot.layers ?? 1, 1);
      mediaLoops[id] = Array.from({ length: layers }, (_, n) => `L${n}.wav`);
    });
  }

  return {
    tracks,
    media: {
      samples: mediaSamples,
      loops: mediaLoops,
    },
  };
};

export const sessionEntriesAt = (state, path) => entriesAt(buildSessionTree(state), path);

export const sessionIsFolder = (state, path, name) => isFolder(buildSessionTree(state), path, name);

export const sessionIsLeaf = (state, path, name) => isSample(buildSessionTree(state), path, name);

export const sessionNavigate = (state, path, name) => navigate(buildSessionTree(state), path, name);

/**
 * Map a leaf click to a session target.
 * @returns {{ kind: 'drums-row' | 'loops-slot', index: number } | null}
 */
export const resolveSessionLeaf = (state, path, name) => {
  if (!sessionIsLeaf(state, path, name)) return null;
  const drums = getDrumsTrack(state);
  const loops = getLoopsTrack(state);

  // session / tracks / {Drums|Loops} / leaf
  if (path[1] === 'tracks' && path.length === 3) {
    const trackName = path[2];
    if (drums && trackName === drumsTrackLabel(drums)) {
      const index = parseIndexPrefix(name);
      if (index >= 0 && index < (drums.rows?.length ?? 0)) {
        return { kind: 'drums-row', index };
      }
    }
    if (loops && trackName === loopsTrackLabel(loops)) {
      const index = parseIndexPrefix(name);
      if (index >= 0 && index < (loops.loop?.slots?.length ?? 0)) {
        return { kind: 'loops-slot', index };
      }
    }
  }

  // session / media / samples / {kit} / {file} → first drum row using it
  if (path[1] === 'media' && path[2] === 'samples' && path.length === 4) {
    const kit = path[3];
    const rows = drums?.rows ?? [];
    const index = rows.findIndex((row) => {
      const sample = rowSample(row);
      return sample?.kit === kit && sample?.sample === name;
    });
    if (index >= 0) return { kind: 'drums-row', index };
  }

  // session / media / loops / {slot-id} / L{n}.wav → that slot
  if (path[1] === 'media' && path[2] === 'loops' && path.length === 4) {
    const slotId = path[3];
    const slots = loops?.loop?.slots ?? [];
    const index = slots.findIndex((slot, i) => (slot.id || `slot-${i}`) === slotId);
    if (index >= 0) return { kind: 'loops-slot', index };
  }

  return null;
};

export const sessionNodeAt = (state, path) => nodeAt(buildSessionTree(state), path);
