import { obj } from 'iblokz-data';
import { aside, header, span, ul, li, button, div } from 'iblokz-snabbdom-helpers';
import { dispatch } from 'iblokz-state';
import {
  SIDE_PANE_CHAT,
  SIDE_PANE_FREESOUND,
  SIDE_PANE_LIBRARY,
  SIDE_PANE_SESSION,
  SIDE_PANE_TABS,
  setSidePaneTab,
} from '../../../state/side-pane';
import { SESSION_ROOT } from '../../../util/session-browse';
import { stopSidePanePreview } from '../../../util/side-pane-preview';
import libraryList from './library-list';
import freesoundPane from './freesound';
import sessionPane from './session';
import chatPane from './chat';

const libraryPathLabel = (state) => `> ${(state.library?.path ?? ['library']).join(' / ')}`;

const sessionPathLabel = (state) =>
  `> ${(state.ui?.sidePane?.sessionPath ?? [SESSION_ROOT]).join(' / ')}`;

const panes = {
  [SIDE_PANE_LIBRARY]: (state, opts) => [
    header([span('.path', libraryPathLabel(state))]),
    libraryList(state, opts),
  ],
  [SIDE_PANE_FREESOUND]: (state, opts) => [freesoundPane(state, opts)],
  [SIDE_PANE_SESSION]: (state) => [
    header([span('.path', sessionPathLabel(state))]),
    sessionPane(state),
  ],
  [SIDE_PANE_CHAT]: (state) => [chatPane(state)],
  default: (state, opts) => panes[SIDE_PANE_LIBRARY](state, opts),
};

/**
 * Left side pane — Library / Search / Session / Chat.
 * Same open/close contract as the old library aside.
 */
export default (state, { open, active = null, isAssigned, onAssign, section } = {}) => {
  const tab = state.ui?.sidePane?.tab ?? SIDE_PANE_LIBRARY;
  const paneOpts = { active, isAssigned, onAssign, section };

  return aside(
    '.side-pane.library',
    {
      class: {
        visible: open,
        // Stretch to workspace (`main`) height so chat can pin the composer to the bottom.
        'tab-chat': tab === SIDE_PANE_CHAT,
      },
      props: { 'aria-hidden': open ? 'false' : 'true' },
    },
    [
      ul(
        '.side-pane-tabs',
        {
          props: { role: 'tablist', 'aria-label': 'Side pane' },
        },
        SIDE_PANE_TABS.map(({ id, label }) =>
          li([
            button(
              '.side-pane-tab',
              {
                class: { active: tab === id },
                props: {
                  type: 'button',
                  role: 'tab',
                  'aria-selected': String(tab === id),
                  id: `side-pane-tab-${id}`,
                },
                on: {
                  click: () => {
                    stopSidePanePreview();
                    dispatch(setSidePaneTab(id));
                  },
                },
              },
              label,
            ),
          ]),
        ),
      ),
      div(
        '.side-pane-body',
        {
          props: {
            role: 'tabpanel',
            'aria-labelledby': `side-pane-tab-${tab}`,
          },
        },
        [].concat(obj.switch(tab, panes)(state, paneOpts) || []),
      ),
    ],
  );
};
