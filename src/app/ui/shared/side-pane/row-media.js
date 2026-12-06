/**
 * Shared wave + play control for side-pane sample rows (library / session / search).
 */

import { span, img, button, i } from 'iblokz-snabbdom-helpers';
import { isPreviewPlaying } from '../../../util/side-pane-preview';

export const waveNode = (src) =>
  src ? img('.wave', { props: { src, alt: '' } }) : span('.wave.placeholder');

/** Keep preview control from selecting / dblclick-assigning the row. */
const stopRowAction = (ev) => {
  ev.preventDefault();
  ev.stopPropagation();
};

export const playButton = (state, { key, disabled = false, onToggle, title = 'Preview' }) => {
  const playing = isPreviewPlaying(state, key);
  return button(
    '.pane-play',
    {
      class: { playing },
      props: {
        type: 'button',
        title: playing ? 'Stop preview' : title,
        'aria-label': playing ? 'Stop preview' : title,
        disabled: !!disabled || !key,
      },
      on: {
        // mousedown/dblclick also bubble to the row (select / assign).
        mousedown: stopRowAction,
        click: (ev) => {
          stopRowAction(ev);
          onToggle?.();
        },
        dblclick: stopRowAction,
      },
    },
    [i(playing ? '.fa.fa-stop' : '.fa.fa-play')],
  );
};
