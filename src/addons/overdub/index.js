/**
 * Overdub add-on: AI band layers from Stable Audio 3 (backend: shahrukh0khan/overdub).
 * Plugs into Grooves only through the hooks in src/app/addons.js. Switched off, it
 * renders nothing but its header button, so Grooves looks as upstream.
 */
import { a, button, div, i, span } from 'iblokz-snabbdom-helpers';
import {
  dock,
  initialBand,
  setPopoutRenderer,
  start,
  stop,
  toggleEnabled,
  toggleMax,
  togglePane,
} from './service';
import overdubWindow, { slotRegen } from './window';
import { isLoopsWorkspace } from '../../app/state/ui';

const band = (state) => ({ ...initialBand(), ...state.ui?.band });

// the popped-out window shows the same window, full height
setPopoutRenderer((state) => div('.overdub-side.popout', [overdubWindow(state)]));

const headerButton = (state) => {
  const b = band(state);
  const title = b.enabled
    ? 'Overdub AI band: on (click to turn off)'
    : b.online === false
      ? 'Overdub AI band: off. Backend not reachable on :8000'
      : 'Overdub AI band: off (click to turn on)';
  return a(
    '.overdub-toggle.control',
    {
      class: { active: b.enabled },
      props: { title, 'aria-label': title, 'aria-pressed': String(b.enabled) },
      on: {
        click: (ev) => {
          ev.preventDefault();
          toggleEnabled();
        },
      },
    },
    [i('.fa.fa-magic'), span('.overdub-toggle-label', ' Overdub')],
  );
};

const tab = (state) => state.ui?.sidePane?.tab;

/** Overdub is showing in the side pane's Chat tab right now. */
const shownInPane = (state) => {
  const b = band(state);
  return b.enabled && b.view === 'docked' && isLoopsWorkspace(state) && tab(state) === 'chat';
};

const paneButton = (state) => {
  const b = band(state);
  if (!b.enabled) return null;
  const open = b.paneOpen && shownInPane(state);
  const title = open ? 'Hide the Overdub band pane' : 'Show the Overdub band pane (side pane, Chat tab)';
  return a(
    '.overdub-pane-toggle.control',
    {
      class: { active: open },
      props: { title, 'aria-label': title, 'aria-pressed': String(open) },
      on: {
        click: (ev) => {
          ev.preventDefault();
          togglePane(open);
        },
      },
    },
    [i('.fa.fa-comments'), span('.overdub-toggle-label', ' Band')],
  );
};

/** In the Chat tab while maximised or popped out: say where it went, with a way back. */
const elsewhere = (text, label, onClick) =>
  div('.overdub-pane-note', [
    span(text),
    button('.overdub-pane-back', { props: { type: 'button' }, on: { click: onClick } }, label),
  ]);

export default {
  name: 'overdub',
  start,
  stop,
  header: (state) => [headerButton(state), paneButton(state)],
  /** Docked: the whole window in Grooves' side pane, Chat tab (loops screen only). */
  chatPane: (state) => {
    const b = band(state);
    if (!b.enabled || !isLoopsWorkspace(state)) return null; // Grooves' own placeholder
    if (b.view === 'max') return elsewhere('Overdub is maximised.', 'Restore', toggleMax);
    if (b.view === 'popout') return elsewhere('Overdub is in its own window.', 'Back into Grooves', dock);
    return div('.overdub-side.in-pane', [overdubWindow(state)]);
  },
  /** Hold the side pane open (any tab) until the Band button closes it. */
  paneOpen: (state) => {
    const b = band(state);
    return b.enabled && b.paneOpen && b.view === 'docked' && isLoopsWorkspace(state);
  },
  /** Maximised: covers the workspace. */
  side: (state) =>
    band(state).enabled && band(state).view === 'max' && isLoopsWorkspace(state)
      ? div('.overdub-side.max', [overdubWindow(state)])
      : null,
  /** ↻ under each AI slot. */
  slotExtra: (state, index) => (band(state).enabled ? slotRegen(state, index) : null),
};
