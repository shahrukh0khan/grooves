/**
 * Overdub add-on: AI band layers from Stable Audio 3 (backend: shahrukh0khan/overdub).
 * Plugs into Grooves only through the hooks in src/app/addons.js. Switched off, it
 * renders nothing but its header button, so Grooves looks as upstream.
 */
import { a, button, div, i, span } from 'iblokz-snabbdom-helpers';
import { addSlot, initialBand, setPopoutRenderer, start, stop, toggleEnabled } from './service';
import { LOOPS_SLOT_COUNT, visibleLoopSlotCount } from '../../app/state/loops';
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

export default {
  name: 'overdub',
  start,
  stop,
  header: headerButton,
  /** Docked column right of the workspace, or maximised over it. */
  side: (state) => {
    const b = band(state);
    if (!b.enabled || b.view === 'popout') return null; // popped out: Grooves gets its full width
    if (!isLoopsWorkspace(state)) return null; // docked or maximised only beside the loops
    return div('.overdub-side', { class: { max: b.view === 'max' } }, [overdubWindow(state)]);
  },
  /** + after the last slot (more slots for AI layers). */
  stripExtra: (state) => {
    if (!band(state).enabled || visibleLoopSlotCount(state) >= LOOPS_SLOT_COUNT) return null;
    return div('.overdub-add-slot', [
      button(
        '.overdub-add-slot-btn',
        {
          props: { type: 'button', title: 'Add a loop slot', 'aria-label': 'Add a loop slot' },
          on: { click: addSlot },
        },
        [i('.fa.fa-plus')],
      ),
    ]);
  },
  /** ↻ under each AI slot. */
  slotExtra: (state, index) => (band(state).enabled ? slotRegen(state, index) : null),
};
