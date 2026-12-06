import {
  div,
  h2,
  button,
  form,
  input,
  label,
  select,
  option,
  span,
  i,
} from 'iblokz-snabbdom-helpers';
import {
  initialBand,
  isOverdubSlot,
  polishSlot,
  punchSlot,
  regenerateSlot,
  removeSlotLayer,
  restoreSlot,
  slotLabel,
  setGenre,
  dock,
  popOut,
  setKey,
  toggleMax,
  toggleEnabled,
  setTweakAmount,
  toggleAuto,
  sendPrompt,
  TWEAK_MAX,
  TWEAK_MIN,
  varySlot,
} from './service';
import { getLoopSlot, slotHasContent } from '../../app/state/loops';

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const KEYS = NOTES.flatMap((n) => [`${n} major`, `${n} minor`]);

const keySelect = (b) => {
  const value = b.keySource === 'auto' ? 'auto' : b.keySource === 'off' ? '' : b.key || '';
  const keys = b.key && !KEYS.includes(b.key) ? [...KEYS, b.key] : KEYS;
  return select(
    '.band-key',
    {
      props: {
        title: 'Key for new layers. auto = detected from the loop the band plays along with',
        disabled: b.online === false,
      },
      on: { change: (ev) => setKey(ev.target.value) },
    },
    [
      option(
        { props: { value: 'auto', selected: value === 'auto' } },
        `key: auto${b.keySource === 'auto' && b.key ? ` · detected ${b.key}` : ''}`,
      ),
      option({ attrs: { value: '' }, props: { selected: value === '' } }, 'no key'),
      ...keys.map((k) => option({ props: { value: k, selected: value === k } }, k)),
    ],
  );
};

/** One-click new take under each AI slot (empty placeholder under other slots keeps rows even). */
export const slotRegen = (state, idx) => {
  const b = { ...initialBand(), ...state.ui?.band };
  const slot = getLoopSlot(state, idx);
  if (!isOverdubSlot(slot))
    return span('.band-slot-regen.placeholder', { attrs: { 'aria-hidden': 'true' } });
  return button(
    '.band-slot-regen',
    {
      props: {
        type: 'button',
        title: `New take of ${slot.sample} (small, ~1s)`,
        'aria-label': `Regenerate slot ${idx + 1}`,
        disabled: b.busy,
      },
      on: {
        click: (ev) => {
          ev.stopPropagation();
          regenerateSlot(idx, 'small');
        },
      },
    },
    '↻',
  );
};

/** The selected slot, if it has audio: AI-made, or yours (recorded / library), editable too. */
const selectedSlot = (state) => {
  const idx = state.ui?.loops?.selectedSlot;
  const slot = idx != null ? getLoopSlot(state, idx) : null;
  if (!slot || !slotHasContent(slot)) return null;
  const ai = isOverdubSlot(slot);
  const imported = ai && !!slot.overdubImported;
  const name = ai
    ? String(slot.sample ?? '').split(' · ')[0] || slotLabel(slot, idx)
    : slotLabel(slot, idx);
  return { idx, slot, ai, imported, yours: !ai || imported, name };
};

const slotTools = (state, b) => {
  const sel = selectedSlot(state);
  if (!sel) return null;
  const { idx, slot, imported, yours } = sel;
  const bars = b.bars || 4;
  return div('.band-slot', [
    div('.band-slot-target', [
      span('.band-slot-name', yours ? `${sel.name} · your loop` : slot.sample),
      tweakAmount(b),
    ]),
    div('.band-slot-tools', [
      button(
        {
          props: {
            type: 'button',
            title: yours
              ? 'New take: re-voice your loop (same notes and rhythm, new sound)'
              : 'New take (small, ~1s)',
            disabled: b.busy,
          },
          on: { click: () => regenerateSlot(idx, 'small') },
        },
        [i('.fa.fa-refresh'), ' take'],
      ),
      button(
        {
          props: { type: 'button', title: 'Variation of this take', disabled: b.busy },
          on: { click: () => varySlot(idx) },
        },
        '~ vary',
      ),
      ...(b.caps.polish
        ? [
            button(
              {
                props: {
                  type: 'button',
                  title:
                    'Polish: Stable Audio 3 Large re-renders this take, same notes (API, $0.08)',
                  disabled: b.busy,
                },
                on: { click: () => polishSlot(idx) },
              },
              [i('.fa.fa-star'), ' polish'],
            ),
          ]
        : []),
      span('.band-label', 'redo bar'),
      ...Array.from({ length: bars }, (_, n) =>
        button(
          '.band-bar',
          {
            props: { type: 'button', title: `Redo only bar ${n + 1}`, disabled: b.busy },
            on: { click: () => punchSlot(idx, n + 1) },
          },
          String(n + 1),
        ),
      ),
      // your loop is never deleted from here: once edited, it can go back to the original
      ...(imported
        ? [
            button(
              {
                props: { type: 'button', title: 'Back to your original loop', disabled: b.busy },
                on: { click: () => restoreSlot(idx) },
              },
              '↺ original',
            ),
          ]
        : yours
          ? []
          : [
              button(
                {
                  props: { type: 'button', title: 'Remove this layer', disabled: b.busy },
                  on: { click: () => removeSlotLayer(idx) },
                },
                [i('.fa.fa-trash')],
              ),
            ]),
    ]),
  ]);
};

/** How far a tweak may move from the take (strength 0.45-0.65; listening tests, 6 Dec). */
const tweakAmount = (b) =>
  label(
    '.band-tweak-amount',
    {
      props: {
        title: `How much a tweak may change the take (strength ${b.tweakAmount.toFixed(2)})`,
      },
    },
    [
      span('keep'),
      input({
        props: { type: 'range', min: TWEAK_MIN, max: TWEAK_MAX, step: 0.05, value: b.tweakAmount },
        on: { input: (ev) => setTweakAmount(ev.target.value) },
      }),
      span('change'),
    ],
  );

export default (state) => {
  const b = { ...initialBand(), ...state.ui?.band };
  return div('.band-panel', { class: { busy: b.busy } }, [
    div('.band-head', [
      h2('Band'),
      span('.band-sub', 'Stable Audio 3 · plays along with your loop'),
      span('.band-dot', { class: { on: b.online === true, off: b.online === false } }),
      windowButtons(b),
    ]),
    div('.band-status', b.status),
    div('.band-autorow', [
      keySelect(b),
      select(
        '.band-genre',
        {
          props: {
            title: 'Genre for new layers (picks matching sounds)',
            disabled: b.online === false,
          },
          on: { change: (ev) => setGenre(ev.target.value) },
        },
        [
          option({ attrs: { value: '' }, props: { selected: !b.style } }, 'no genre'),
          ...b.genres.map((g) => option({ props: { value: g, selected: b.style === g } }, g)),
          // a custom style typed elsewhere (e.g. by the bandleader) still shows
          ...(b.style && !b.genres.includes(b.style)
            ? [option({ props: { value: b.style, selected: true } }, b.style)]
            : []),
        ],
      ),
      button(
        '.band-auto',
        {
          class: { on: b.auto, waiting: b.auto && b.autoWaiting },
          props: {
            type: 'button',
            disabled: b.online === false,
            title:
              'Add instruments one by one, letting the loop play 2 times between each. ' +
              'Turn it on before recording and it starts when your loop is in.',
          },
          on: { click: toggleAuto },
        },
        !b.auto ? '▶ auto mode' : '■ auto mode',
      ),
      ...(b.autoLog.length
        ? [
            div(
              '.band-autolog',
              b.autoLog.map((l) => div(l)),
            ),
          ]
        : []),
    ]),
    div(
      '.band-chords',
      b.chords.length
        ? [span('.band-label', b.key || ''), ...b.chords.map((c) => span('.band-chord', c))]
        : [span('.band-label', 'chords appear after the first layer')],
    ),
    slotTools(state, b),
    promptBox(state, b),
    ...missingKeys(b),
  ]);
};

const winButton = (title, icon, onClick) =>
  button(
    '.band-winbtn',
    { props: { type: 'button', title, 'aria-label': title }, on: { click: onClick } },
    [i(`.fa.${icon}`)],
  );

/** Switch Overdub off: plain Grooves again (the header button turns it back on). */
const offButton = () => winButton('Turn Overdub off', 'fa-power-off', toggleEnabled);

/** Maximise / pop out, or (in the popped-out window) back into Grooves. */
const windowButtons = (b) =>
  div(
    '.band-winbtns',
    b.view === 'popout'
      ? [winButton('Back into Grooves', 'fa-sign-in', dock), offButton()]
      : [
          b.view === 'max'
            ? winButton('Restore', 'fa-compress', toggleMax)
            : winButton('Maximise', 'fa-expand', toggleMax),
          winButton('Pop out into its own window (stays on top)', 'fa-external-link', popOut),
          offButton(),
        ],
  );

/** What the backend's keys leave out, in one quiet line (nothing when all is there). */
const missingKeys = (b) => {
  if (b.online !== true) return [];
  const gone = [
    ...(b.caps.polish ? [] : ['polish needs STABILITY_API_KEY']),
    ...(b.caps.chat ? [] : ['no Claude key, so prompts are read by code (simple requests)']),
  ];
  return gone.length
    ? [div('.band-hint.band-missing', `Off: ${gone.join('; ')} (in the backend's .env).`)]
    : [];
};

/** The one prompt box: new layers, or (with an AI slot selected) changes to that slot. */
const promptBox = (state, b) => {
  const sel = selectedSlot(state);
  const ours = !!sel;
  const idx = sel?.idx;
  const name = sel?.name;
  return div('.band-chat', [
    div(
      '.band-log',
      b.chat
        .slice(-8)
        .map((m) =>
          div(`.band-msg.${m.role}`, [
            m.text,
            ...(m.acts?.length ? [div('.band-acts', m.acts.join('\n'))] : []),
          ]),
        ),
    ),
    form(
      '.band-chatform',
      {
        on: {
          submit: (ev) => {
            ev.preventDefault();
            const el = ev.target.elements.msg;
            const text = el.value.trim();
            if (!text) return;
            el.value = '';
            sendPrompt(text, ours ? idx : null);
          },
        },
      },
      [
        input({
          props: {
            name: 'msg',
            placeholder: ours
              ? sel.yours
                ? `${name}: "make it a cello", "more staccato", "redo bar 2", "polish"`
                : `${name}: "more plucked", "redo bar 2", "-3 dB", "polish"`
              : '"funky drums and a slap bass in D minor"',
            autocomplete: 'off',
            title: ours
              ? `Goes to ${name}. Deselect the slot to add new layers.`
              : 'Name instruments, a genre or a key. Select a slot to change it instead.',
          },
        }),
        button({ props: { type: 'submit', disabled: b.busy || b.online === false } }, 'Go'),
      ],
    ),
  ]);
};
