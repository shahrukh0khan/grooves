import { div, button } from 'iblokz-snabbdom-helpers';
import { dispatch } from 'iblokz-state';
import {
  setActiveWorkspace,
  WORKSPACE_DRUMS,
  WORKSPACE_LOOPS,
  WORKSPACE_MIXER,
  WORKSPACE_SETTINGS,
} from '../state/ui';
import {
  drumsWorkspace,
  loopsWorkspace,
  mixerWorkspace,
  settingsWorkspace,
} from './workspaces/content';

const setWorkspace = (id) => (ev) => {
  ev.preventDefault();
  dispatch(setActiveWorkspace(id));
};

const stripPreview = (id, label, content, { active, onClick }) =>
  button(
    '.workspace-strip-preview',
    {
      class: { active },
      props: {
        type: 'button',
        title: active ? `${label} (current)` : `Show ${label}`,
        'aria-label': active ? `${label} (current)` : `Show ${label}`,
        'aria-pressed': String(active),
      },
      on: { click: onClick },
    },
    [div('.workspace-preview-inner', content)],
  );

export default (state) => {
  if (!state.ui?.workspacesStripOpen) return null;

  const active = state.ui?.activeWorkspace ?? WORKSPACE_DRUMS;
  const drumsName =
    state.tracks?.find((t) => t.id === 'drums' || t.type === 'sample-seq')?.name ?? 'Drums';
  const loopsName = state.tracks?.find((t) => t.type === 'loop')?.name ?? 'Loops';

  return div('.workspaces-strip', [
    div('.workspaces-strip-tracks', [
      stripPreview(WORKSPACE_DRUMS, drumsName, drumsWorkspace(state, { preview: true }), {
        active: active === WORKSPACE_DRUMS,
        onClick: setWorkspace(WORKSPACE_DRUMS),
      }),
      stripPreview(WORKSPACE_LOOPS, loopsName, loopsWorkspace(state, { preview: true }), {
        active: active === WORKSPACE_LOOPS,
        onClick: setWorkspace(WORKSPACE_LOOPS),
      }),
    ]),
    div('.workspaces-strip-spacer'),
    div('.workspaces-strip-system', [
      stripPreview(WORKSPACE_MIXER, 'Mixer', mixerWorkspace(state), {
        active: active === WORKSPACE_MIXER,
        onClick: setWorkspace(WORKSPACE_MIXER),
      }),
      stripPreview(WORKSPACE_SETTINGS, 'Settings', settingsWorkspace(state), {
        active: active === WORKSPACE_SETTINGS,
        onClick: setWorkspace(WORKSPACE_SETTINGS),
      }),
    ]),
  ]);
};
