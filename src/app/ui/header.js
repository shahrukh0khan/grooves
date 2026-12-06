import { header, nav, a, div, img, i, span } from 'iblokz-snabbdom-helpers';

import { dispatch } from 'iblokz-state';
import { patch } from '../state';
import { THEME_FAMILIES } from '../util/theme';
import { LANGS, LANG_LABELS, flagSrc } from '../util/lang';
import { themePreview } from '../util/theme-preview';
import { toggleFullscreen } from '../util/fullscreen';
import { openSaveDialog } from '../state/project';
import { openProject } from '../util/project/save-load';
import {
  canToggleLoadMode,
  isHmrLoadMode,
  toggleLoadMode,
} from '../util/load-mode';
import dropdown from './components/dropdown';
import headerTransport from './header-transport';
import { addonHeader } from '../addons';

const headerProgress = (scrollY) => Math.min(1, scrollY / 120);

const familyLabel = (family) => family.charAt(0).toUpperCase() + family.slice(1);

const modeLabel = (mode) => mode.charAt(0).toUpperCase() + mode.slice(1);

const nextThemeMode = (mode) => (mode === 'light' ? 'dark' : 'light');

const THEME_MODE_ICONS = {
  light: 'fa-sun-o',
  dark: 'fa-moon-o',
};

const LONG_PRESS_MS = 500;
let themeLongPressTimer = null;
let themeLongPressFired = false;

const clearThemeLongPress = () => {
  if (themeLongPressTimer) {
    clearTimeout(themeLongPressTimer);
    themeLongPressTimer = null;
  }
};

const runToggleLoadMode = () => {
  Promise.resolve(toggleLoadMode()).then((result) => {
    if (!result.ok && result.reason) {
      console.warn('[load-mode]', result.reason);
      window.alert?.(result.reason);
    }
  });
};

/** Theme click toggles mode; Cap long-press toggles HMR ↔ static (ide pattern). */
const themeToggleOn = (themeMode) => {
  const on = {
    click: (ev) => {
      ev.preventDefault();
      clearThemeLongPress();
      if (themeLongPressFired) {
        themeLongPressFired = false;
        return;
      }
      dispatch(patch('themeMode', nextThemeMode(themeMode)));
    },
  };
  if (!canToggleLoadMode()) return on;
  return Object.assign(on, {
    pointerdown: (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      clearThemeLongPress();
      themeLongPressFired = false;
      themeLongPressTimer = setTimeout(() => {
        themeLongPressTimer = null;
        themeLongPressFired = true;
        runToggleLoadMode();
      }, LONG_PRESS_MS);
    },
    pointerup: clearThemeLongPress,
    pointerleave: clearThemeLongPress,
    pointercancel: clearThemeLongPress,
    contextmenu: (ev) => {
      if (themeLongPressFired || themeLongPressTimer) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    },
  });
};

/** Grooves native → notation/MIDI → DAW interchange (separators between groups). */
const SAVE_FORMATS = [
  { id: 'yaml', label: 'YAML' },
  { id: 'zip', label: 'ZIP + media' },
  { separator: true },
  { id: 'midi', label: 'MIDI' },
  { id: 'musicxml', label: 'MusicXML', disabled: true },
  { separator: true },
  { id: 'dawproject', label: 'DAWproject' },
  { id: 'multisample', label: 'Multisample' },
];

const langOption = (code) =>
  span('.lang-option', [
    span(
      '.flag-circle',
      img({
        props: {
          src: flagSrc(code),
          alt: '',
        },
      }),
    ),
    span('.lang-label', LANG_LABELS[code]),
  ]);

const themeOption = (family, mode, label) => {
  const preview = themePreview(family, mode);
  return span('.theme-option', [
    span('.theme-swatch', {
      style: { backgroundImage: preview.swatch },
    }),
    span(
      '.theme-name',
      {
        style: { fontFamily: preview.fontFamily },
      },
      label,
    ),
  ]);
};

export default (state) => {
  const lang = state.lang || 'en';
  const scrollY = state.viewport.screen.scroll?.y ?? 0;
  const progress = headerProgress(scrollY);
  const capShell = canToggleLoadMode();
  const hmr = capShell && isHmrLoadMode();
  const themeTitle = capShell
    ? `${modeLabel(state.themeMode)} — long-press: toggle HMR / static`
    : modeLabel(state.themeMode);

  return header(
    '.site-header.fixed-top',
    {
      class: { 'is-formed': progress > 0.05 },
      style: { '--header-progress': progress },
    },
    [
      nav('.site-nav', [
        div('.site-nav-start', [span('.site-title', ['Grooves'])]),
        div('.site-nav-center', [headerTransport(state)]),
        div(
          '.site-nav-end.site-controls',
          [].concat(
            addonHeader(state),
            dropdown('.flags.control', {
              flags: true,
              handle: [
                img({
                  props: {
                    src: flagSrc(lang),
                    alt: '',
                    title: LANG_LABELS[lang],
                  },
                }),
              ],
              items: LANGS.map((code) => ({
                content: langOption(code),
                active: code === lang,
                onSelect: () => {
                  if (code !== lang) dispatch(patch('lang', code));
                },
              })),
            }),
            dropdown('.theme-family.control.icon-only', {
              handle: [
                span(
                  '.theme-option',
                  {
                    props: { title: familyLabel(state.themeFamily) },
                  },
                  [
                    span('.theme-swatch', {
                      style: {
                        backgroundImage: themePreview(state.themeFamily, state.themeMode).swatch,
                      },
                    }),
                  ],
                ),
              ],
              items: THEME_FAMILIES.map((family) => ({
                content: themeOption(family, state.themeMode, familyLabel(family)),
                active: family === state.themeFamily,
                onSelect: () => dispatch(patch('themeFamily', family)),
              })),
            }),
            a(
              '.theme-toggle.control.icon-only',
              {
                props: { title: themeTitle },
                on: themeToggleOn(state.themeMode),
              },
              [i(`.fa.${THEME_MODE_ICONS[state.themeMode]}`)],
            ),
            capShell
              ? a(
                  `.load-mode-flag.control.icon-only${hmr ? '.is-hmr' : '.is-static'}`,
                  {
                    props: {
                      title: hmr
                        ? 'HMR on — tap for packaged static'
                        : 'Static (packaged) — tap for Parcel HMR',
                      'aria-label': hmr
                        ? 'HMR on — switch to static'
                        : 'Static — switch to HMR',
                    },
                    on: {
                      click: (ev) => {
                        ev.preventDefault();
                        runToggleLoadMode();
                      },
                    },
                  },
                  [i(hmr ? '.fa.fa-bolt' : '.fa.fa-cube')],
                )
              : [],
            a(
              '.load.control.icon-only',
              {
                props: { title: 'Load project', 'aria-label': 'Load project' },
                on: {
                  click: (ev) => {
                    ev.preventDefault();
                    openProject().catch((err) => console.error('project load failed:', err));
                  },
                },
              },
              [i('.fa.fa-folder-open-o')],
            ),
            dropdown('.save.control.icon-only', {
              handle: [i('.fa.fa-floppy-o', { attrs: { title: 'Save project' } })],
              toLeft: true,
              items: SAVE_FORMATS.map((format) =>
                format.separator
                  ? { separator: true }
                  : {
                      label: format.label,
                      disabled: !!format.disabled,
                      onSelect: () => dispatch(openSaveDialog(format.id)),
                    },
              ),
            }),
            a(
              '.workspaces-strip-toggle.control.icon-only',
              {
                class: { active: !!state.ui?.workspacesStripOpen },
                props: {
                  title: state.ui?.workspacesStripOpen ? 'Hide workspaces' : 'Show workspaces',
                },
                on: {
                  click: (ev) => {
                    ev.preventDefault();
                    dispatch(patch(['ui', 'workspacesStripOpen'], !state.ui?.workspacesStripOpen));
                  },
                },
              },
              [i(`.fa.${state.ui?.workspacesStripOpen ? 'fa-chevron-up' : 'fa-th-large'}`)],
            ),
            // Cap is already full-bleed — expand is for browser chrome only.
            !capShell
              ? a(
                  '.fullscreen-toggle.control.icon-only',
                  {
                    class: { active: !!state.viewport?.fullscreen },
                    props: {
                      title: state.viewport?.fullscreen ? 'Exit fullscreen' : 'Enter fullscreen',
                      'aria-label': state.viewport?.fullscreen
                        ? 'Exit fullscreen'
                        : 'Enter fullscreen',
                      'aria-pressed': String(!!state.viewport?.fullscreen),
                    },
                    on: {
                      click: (ev) => {
                        ev.preventDefault();
                        toggleFullscreen();
                      },
                    },
                  },
                  [i(`.fa.${state.viewport?.fullscreen ? 'fa-compress' : 'fa-expand'}`)],
                )
              : [],
          ),
        ),
      ]),
    ],
  );
};
