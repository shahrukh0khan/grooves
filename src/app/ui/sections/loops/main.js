import { main, div, header, button, h2, i, span, label, input } from 'iblokz-snabbdom-helpers';
import { dispatch } from 'iblokz-state';
import { slotPlayRecProgress } from '../../../util/loop-progress';
import { slotTempoPulseEnabled, slotTempoPulseTransform } from '../../../util/loop-pulse';
import { anyLoopSlotActive } from '../../../state/transport';
import {
  addLoopSlot,
  armDeleteLoopSlot,
  clearDeleteArmedSlot,
  deselectLoopSlot,
  getLoopSlot,
  getLoopsTrack,
  LOOPS_SLOT_MAX,
  loopsClearAll,
  loopsSlotCount,
  loopsStopAll,
  loopsTogglePlay,
  openLoopLibraryPanel,
  removeLoopSlot,
  selectLoopSlot,
  setLoopsInput,
  slotClear,
  slotHasContent,
  slotStop,
  slotTogglePlayRec,
  toggleLoopsClick,
  toggleLoopsInputChannels,
  toggleLoopsProcessMic,
} from '../../../state/loops';
import {
  INPUT_GAIN_DB_DEFAULT,
  INPUT_GAIN_DB_MAX,
  INPUT_GAIN_DB_MIN,
  setRecordingInputGainDb,
} from '../../../state/settings';
import dropdown, { caret } from '../../components/dropdown';
import inputLevel from '../../components/input-level';
import { addonSlotExtra } from '../../../addons';

const LONG_PRESS_MS = 450;

let slotClickTimer = null;
let holdTimer = null;
let holdSlot = null;
let holdFired = false;

const clearHoldTimer = () => {
  if (holdTimer) {
    clearTimeout(holdTimer);
    holdTimer = null;
  }
  holdSlot = null;
};

const startHold = (index) => {
  clearHoldTimer();
  holdFired = false;
  holdSlot = index;
  holdTimer = setTimeout(() => {
    holdTimer = null;
    if (holdSlot === index) {
      holdFired = true;
      dispatch(armDeleteLoopSlot(index));
    }
  }, LONG_PRESS_MS);
};

const endHold = () => {
  clearHoldTimer();
};

const clearSlotClickTimer = () => {
  if (slotClickTimer) {
    clearTimeout(slotClickTimer);
    slotClickTimer = null;
  }
};

const onSlotClick = (index, ev) => {
  if (holdFired) {
    holdFired = false;
    ev.preventDefault();
    ev.stopPropagation();
    return;
  }
  if (ev.detail > 1) return;
  clearSlotClickTimer();

  let deferDeselect = false;
  dispatch((s) => {
    let next = s;
    if (s.ui?.loops?.deleteArmedSlot != null && s.ui.loops.deleteArmedSlot !== index) {
      next = clearDeleteArmedSlot(next);
    }
    if (next.ui?.loops?.selectedSlot !== index) {
      return selectLoopSlot(index)(next);
    }
    deferDeselect = true;
    return next;
  });

  if (deferDeselect) {
    slotClickTimer = setTimeout(() => {
      slotClickTimer = null;
      dispatch((s) => {
        if (s.ui?.loops?.selectedSlot === index) {
          return deselectLoopSlot(s);
        }
        return s;
      });
    }, 250);
  }
};

const onSlotDblClick = (index, ev) => {
  ev.preventDefault();
  clearSlotClickTimer();
  dispatch(clearDeleteArmedSlot);
  dispatch(openLoopLibraryPanel(index));
};

const slotStrip = (state, index) => {
  const slot = getLoopSlot(state, index);
  const process = slot?.process ?? 'empty';
  const selectedSlot = state.ui?.loops?.selectedSlot;
  const deleteArmed = state.ui?.loops?.deleteArmedSlot === index;
  const canDelete = loopsSlotCount(state) > 1;
  const panels = state.ui?.loops?.panels ?? {};
  const isSelected = selectedSlot === index;
  const { pct: pgPercentage, countIn } = slotPlayRecProgress(state, slot);
  const tempoPulse = slotTempoPulseEnabled(state, slot);
  const pulseTransform = slotTempoPulseTransform(state, slot);
  const hasContent = slotHasContent(slot);
  const slotLabel = slot?.sample || `Slot ${index + 1}`;

  return div(`.loop-slot[data-slot="${index}"]`, [
    div(
      '.loop-slot-select-field',
      {
        class: {
          // Delete-arm is not a select — keep select chrome off while armed.
          active: isSelected && !deleteArmed,
          assigned: hasContent,
          'delete-armed': deleteArmed,
          'panel-library': isSelected && !deleteArmed && panels.library,
          'panel-settings': isSelected && !deleteArmed && panels.settings,
        },
      },
      [
        button(
          '.loop-slot-select',
          {
            props: {
              type: 'button',
              title: slot?.sample
                ? `${slot.sample} · Hold: delete`
                : isSelected
                  ? 'Click: deselect · Double-click: library · Hold: delete'
                  : 'Click: select · Double-click: library · Hold: delete',
            },
            on: {
              pointerdown: (ev) => {
                if (ev.pointerType === 'mouse' && ev.button !== 0) return;
                if (!canDelete) return;
                startHold(index);
              },
              pointerup: endHold,
              pointerleave: endHold,
              pointercancel: endHold,
              click: (ev) => onSlotClick(index, ev),
              dblclick: (ev) => onSlotDblClick(index, ev),
              contextmenu: (ev) => ev.preventDefault(),
            },
          },
          slotLabel,
        ),
        deleteArmed
          ? button(
              '.loop-slot-delete',
              {
                props: {
                  type: 'button',
                  title: `Delete slot ${index + 1}`,
                  'aria-label': `Delete slot ${index + 1}`,
                },
                on: {
                  click: (ev) => {
                    ev.stopPropagation();
                    clearSlotClickTimer();
                    dispatch(removeLoopSlot(index));
                  },
                },
              },
              [i('.fa.fa-trash-o')],
            )
          : null,
      ],
    ),
    button(
      '.play-rec',
      {
        class: {
          play: process === 'play',
          record: process === 'record',
          overdub: process === 'overdub',
          assigned: hasContent,
          'count-in': countIn,
          'tempo-pulse': tempoPulse,
        },
        style: {
          '--pgPercentage': String(pgPercentage),
          ...(pulseTransform ? { transform: pulseTransform } : {}),
        },
        props: {
          type: 'button',
          title: hasContent ? 'Play / Overdub' : 'Record',
          'aria-label': hasContent
            ? `Play or overdub slot ${index + 1}`
            : `Record slot ${index + 1}`,
          'aria-pressed': String(hasContent),
        },
        on: {
          click: (ev) => {
            ev.stopPropagation();
            dispatch(slotTogglePlayRec(index));
          },
        },
      },
      [],
    ),
    button(
      '.loop-slot-btn.stop',
      {
        props: {
          type: 'button',
          title: 'Stop slot · Double-click: clear',
          'aria-label': `Stop slot ${index + 1}`,
        },
        on: {
          click: (ev) => {
            ev.stopPropagation();
            dispatch(slotStop(index));
          },
          dblclick: (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            dispatch(slotClear(index));
          },
        },
      },
      [i('.fa.fa-stop')],
    ),
    ...addonSlotExtra(state, index),
  ]);
};

const inputLabel = (devices, inputId) => {
  if (inputId === 'default') return 'Default input';
  const match = devices.find((d) => d.deviceId === inputId);
  return match?.label || 'Input';
};

export default (state) => {
  const loopsTrack = getLoopsTrack(state);
  const loopsPlaying = !!loopsTrack?.transport?.playing;
  const anySlotActive = anyLoopSlotActive(state);
  const inputId = loopsTrack?.loop?.inputId ?? 'default';
  const processMic = !!loopsTrack?.loop?.processMic;
  const inputMono = loopsTrack?.loop?.inputChannels === 'mono';
  const devices = state.ui?.loops?.inputDevices ?? [];
  const gainDb = state.settings?.recording?.inputGainDb ?? INPUT_GAIN_DB_DEFAULT;

  const inputItems = [
    {
      label: 'Default input',
      active: inputId === 'default',
      onSelect: () => dispatch(setLoopsInput('default')),
    },
    ...devices.map((d) => ({
      label: d.label || `Input ${d.deviceId.slice(0, 6)}`,
      active: d.deviceId === inputId,
      onSelect: () => dispatch(setLoopsInput(d.deviceId)),
    })),
  ];

  return main('.loops-main', [
    header('.loops-header', [
      h2('Loops'),
      button(
        '.track-transport-btn.play-toggle',
        {
          class: { active: loopsPlaying },
          props: {
            type: 'button',
            title: loopsPlaying ? 'Pause loops track' : 'Play all',
            'aria-label': loopsPlaying ? 'Pause loops track' : 'Play all loops',
            'aria-pressed': String(loopsPlaying),
          },
          on: { click: () => dispatch(loopsTogglePlay) },
        },
        [i(loopsPlaying ? '.fa.fa-pause' : '.fa.fa-play')],
      ),
      button(
        '.track-transport-btn.stop',
        {
          props: {
            type: 'button',
            title: 'Stop loops track',
            'aria-label': 'Stop all loops',
            disabled: !anySlotActive,
          },
          on: { click: () => dispatch(loopsStopAll) },
        },
        [i('.fa.fa-stop')],
      ),
      button(
        '.track-transport-btn.loops-clear-all',
        {
          props: { type: 'button', title: 'Clear all slots', 'aria-label': 'Clear all slots' },
          on: { click: () => dispatch(loopsClearAll) },
        },
        [i('.fa.fa-trash')],
      ),
      button(
        '.track-transport-btn.loops-click-toggle',
        {
          class: { active: !!loopsTrack?.loop?.clickEnabled },
          props: {
            type: 'button',
            title: loopsTrack?.loop?.clickEnabled
              ? 'Record count-in click on (1 bar)'
              : 'Record count-in click off',
            'aria-label': 'Toggle count-in click',
            'aria-pressed': String(!!loopsTrack?.loop?.clickEnabled),
          },
          on: { click: () => dispatch(toggleLoopsClick) },
        },
        [i('.fa.fa-hourglass-start')],
      ),
      div('.loops-input-group', [
        dropdown('.loops-input', {
          handle: [inputLabel(devices, inputId), caret()],
          items: inputItems,
        }),
        inputLevel('.loops-input-level'),
        label('.loops-input-gain', [
          input({
            props: {
              type: 'range',
              min: INPUT_GAIN_DB_MIN,
              max: INPUT_GAIN_DB_MAX,
              step: 0.5,
              value: gainDb,
              'aria-label': 'Input gain',
            },
            on: {
              input: (ev) => dispatch(setRecordingInputGainDb(Number(ev.target.value))),
            },
          }),
        ]),
      ]),
      button(
        '.track-transport-btn.loops-process-mic-toggle',
        {
          class: { active: processMic },
          props: {
            type: 'button',
            title: processMic
              ? 'Mic processing on (echo cancel / noise / AGC)'
              : 'Mic processing off (raw — better for music)',
            'aria-label': 'Toggle mic processing',
            'aria-pressed': String(processMic),
          },
          on: { click: () => dispatch(toggleLoopsProcessMic) },
        },
        [i('.fa.fa-filter')],
      ),
      button(
        '.track-transport-btn.loops-input-channels-toggle',
        {
          class: { active: inputMono },
          props: {
            type: 'button',
            title: inputMono
              ? 'Input: mono (tap for stereo)'
              : 'Input: stereo (tap for mono)',
            'aria-label': inputMono ? 'Input mono' : 'Input stereo',
            'aria-pressed': String(inputMono),
          },
          on: { click: () => dispatch(toggleLoopsInputChannels) },
        },
        [span('.loops-channels-label', inputMono ? 'M' : 'S')],
      ),
    ]),
    div('.loop-slots', [
      ...Array.from({ length: loopsSlotCount(state) }, (_, i) => slotStrip(state, i)),
      loopsSlotCount(state) < LOOPS_SLOT_MAX
        ? div('.loop-slot.ghost-add', [
            button(
              '.loop-slot-select.loop-slot-add',
              {
                props: {
                  type: 'button',
                  title: 'Add slot',
                  'aria-label': 'Add loop slot',
                },
                on: {
                click: () =>
                  dispatch((s) => {
                    const cleared = clearDeleteArmedSlot(s);
                    const next = addLoopSlot(cleared);
                    const index = loopsSlotCount(next) - 1;
                    return index >= 0 ? selectLoopSlot(index)(next) : next;
                  }),
                },
              },
              '+',
            ),
          ])
        : null,
    ]),
  ]);
};
