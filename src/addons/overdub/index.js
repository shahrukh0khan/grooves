/**
 * Overdub add-on: AI band layers from Stable Audio 3 (backend: shahrukh0khan/overdub).
 * Plugs into Grooves only through the hooks in src/app/addons.js.
 */
import { div } from 'iblokz-snabbdom-helpers';
import { start, stop } from './service';
import overdubWindow, { slotRegen } from './window';

export default {
  name: 'overdub',
  start,
  stop,
  /** Docked column to the right of the workspace. */
  side: (state) => div('.overdub-side', [overdubWindow(state)]),
  /** ↻ under each AI slot. */
  slotExtra: (state, index) => slotRegen(state, index),
};
