/**
 * Side-pane audition: one active preview at a time (URL or AudioBuffer).
 * Playing key lives in `ui.sidePane.previewKey` so play buttons can flip to stop.
 */

import { dispatch } from 'iblokz-state';
import { patch } from '../state';
import { context, resume } from '../services/audio';

let current = null;
/** Bumps on each start/stop so async resume() can't revive a stale preview. */
let generation = 0;

const setPreviewKey = (key) => {
  dispatch(patch(['ui', 'sidePane', 'previewKey'], key));
};

export const stopSidePanePreview = () => {
  generation += 1;
  if (!current) {
    setPreviewKey(null);
    return;
  }
  const { stop } = current;
  current = null;
  try {
    stop?.();
  } catch (_) {
    /* already stopped */
  }
  setPreviewKey(null);
};

/**
 * Toggle HTMLAudio preview (FreeSound). Same key again → stop.
 * @param {string} key
 * @param {string} url
 */
export const toggleUrlPreview = (key, url) => {
  if (!key || !url) return;
  if (current?.key === key) {
    stopSidePanePreview();
    return;
  }
  stopSidePanePreview();
  const el = document.createElement('audio');
  el.autoplay = true;
  el.src = url;
  const stop = () => {
    el.pause();
    el.removeAttribute('src');
    el.load();
  };
  el.onended = () => {
    if (current?.key === key) stopSidePanePreview();
  };
  current = { key, stop };
  setPreviewKey(key);
};

/**
 * Toggle Web Audio buffer preview (library / session). Same key again → stop.
 * @param {string} key
 * @param {AudioBuffer} buffer
 */
export const toggleBufferPreview = (key, buffer) => {
  if (!key || !buffer) return;
  if (current?.key === key) {
    stopSidePanePreview();
    return;
  }
  stopSidePanePreview();
  const myGen = generation;
  resume().then(() => {
    if (myGen !== generation) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    const stop = () => {
      try {
        source.stop(0);
      } catch (_) {
        /* already stopped */
      }
    };
    source.onended = () => {
      if (current?.key === key) stopSidePanePreview();
    };
    source.start(0);
    current = { key, stop };
    setPreviewKey(key);
  });
};

export const isPreviewPlaying = (state, key) =>
  !!key && state?.ui?.sidePane?.previewKey === key;
