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
  addInstrument,
  askBandleader,
  initialBand,
  isOverdubSlot,
  polishSlot,
  punchSlot,
  regenerateSlot,
  removeSlotLayer,
  setGenre,
  dock,
  popOut,
  setKey,
  toggleMax,
  toggleEnabled,
  setTweakAmount,
  toggleAuto,
  tweakSlot,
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

const QUICK = ['drums', 'bass', 'keys', 'pad', 'guitar', 'strings'];
const ASK = ['+ next instrument', 'build a band', 'polish one (large)'];
const ASK_TEXT = {
  '+ next instrument': 'Add the next instrument that would help this most.',
  'build a band': 'Build a small band around my part: drums, bass and one more.',
  'polish one (large)': 'Polish the most important layer with the large model.',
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

const onAdd = (ev) => {
  ev.preventDefault();
  const f = ev.target.elements;
  const instrument = f.instrument.value.trim();
  if (!instrument) return;
  addInstrument(instrument, f.sound.value.trim(), f.tier.value);
  f.sound.value = '';
};

const onChat = (ev) => {
  ev.preventDefault();
  let el = ev.target.elements.msg;
  const text = el.value.trim();
  if (!text) return;
  el.value = '';
  askBandleader(text);
};

const slotTools = (state, b) => {
  const idx = state.ui?.loops?.selectedSlot;
  const slot = idx != null ? getLoopSlot(state, idx) : null;
  if (!isOverdubSlot(slot)) {
    if (slotHasContent(slot)) {
      return div(
        '.band-hint',
        'This is your own take: re-record it to change it. Select an AI slot to tweak it.',
      );
    }
    return div(
      '.band-hint',
      `Select an AI slot to regenerate${b.caps.polish ? ', polish' : ''} or redo single bars.`,
    );
  }
  const bars = b.bars || 4;
  return div('.band-slot', [
    tweakForm(idx, slot, b),
    div('.band-slot-tools', [
      span('.band-slot-name', slot.sample),
      button(
        {
          props: { type: 'button', title: 'New take (small, ~1s)', disabled: b.busy },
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
      button(
        {
          props: { type: 'button', title: 'Remove this layer', disabled: b.busy },
          on: { click: () => removeSlotLayer(idx) },
        },
        [i('.fa.fa-trash')],
      ),
    ]),
  ]);
};

/** Tweak the selected AI slot: its own take + your words, keep ↔ change sets the strength. */
const tweakForm = (idx, slot, b) =>
  form(
    '.band-tweak',
    {
      on: {
        submit: (ev) => {
          ev.preventDefault();
          tweakSlot(idx, ev.target.elements.words.value);
        },
      },
    },
    [
      span('.band-tweak-target', `tweak ${slot.sample.split(' · ')[0]}`),
      input({
        props: {
          name: 'words',
          placeholder: 'describe the sound: short, plucked, dry',
          autocomplete: 'off',
          title:
            'Describe how it should sound (e.g. "pizzicato, short plucked notes"). Instructions like "less boomy" may not work.',
        },
      }),
      label(
        '.band-tweak-amount',
        { props: { title: `How much may change (strength ${b.tweakAmount.toFixed(2)})` } },
        [
          span('keep'),
          input({
            props: {
              type: 'range',
              min: TWEAK_MIN,
              max: TWEAK_MAX,
              step: 0.05,
              value: b.tweakAmount,
            },
            on: { input: (ev) => setTweakAmount(ev.target.value) },
          }),
          span('change'),
        ],
      ),
      button({ props: { type: 'submit', disabled: b.busy } }, 'Tweak'),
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
        !b.auto
          ? '▶ auto band'
          : b.autoWaiting
            ? '● auto armed · waiting for a loop'
            : '■ stop auto',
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
    div(
      '.band-quick',
      QUICK.map((name) =>
        button(
          {
            props: { type: 'button', disabled: b.busy || b.online === false },
            on: { click: () => addInstrument(name) },
          },
          `+ ${name}`,
        ),
      ),
    ),
    form('.band-add', { on: { submit: onAdd } }, [
      input({
        props: { name: 'instrument', placeholder: 'instrument (e.g. cello)', autocomplete: 'off' },
      }),
      input({
        props: {
          name: 'sound',
          placeholder: 'sound (optional), e.g. warm, plucked',
          autocomplete: 'off',
        },
      }),
      select({ props: { name: 'tier' } }, [
        option({ props: { value: 'small' } }, 'small · live, free'),
        ...(b.caps.polish ? [option({ props: { value: 'large' } }, 'large · polish ($)')] : []),
      ]),
      button({ props: { type: 'submit', disabled: b.busy || b.online === false } }, 'Add'),
    ]),
    slotTools(state, b),
    ...(b.caps.chat ? [bandChat(b)] : []),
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
    ...(b.caps.chat ? [] : ['the bandleader chat needs ANTHROPIC_API_KEY']),
  ];
  return gone.length
    ? [div('.band-hint.band-missing', `Off: ${gone.join('; ')} (in the backend's .env).`)]
    : [];
};

const bandChat = (b) =>
  div('.band-chat', [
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
    div(
      '.band-quick',
      ASK.filter((q) => b.caps.polish || !q.startsWith('polish')).map((q) =>
        button(
          {
            props: { type: 'button', disabled: b.busy || b.online === false },
            on: { click: () => askBandleader(ASK_TEXT[q]) },
          },
          q,
        ),
      ),
    ),
    form('.band-chatform', { on: { submit: onChat } }, [
      input({
        props: {
          name: 'msg',
          placeholder: 'talk to the bandleader… "make the bass funkier"',
          autocomplete: 'off',
        },
      }),
      button({ props: { type: 'submit', disabled: b.busy || b.online === false } }, 'Send'),
    ]),
  ]);
