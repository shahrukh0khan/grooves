import { span, ul, li } from 'iblokz-snabbdom-helpers';
import { dispatch } from 'iblokz-state';
import { samples } from '../../../services/audio';
import {
  entriesAt,
  isFolder,
  isSample,
  libraryFocus,
  navigate,
  pathKit,
} from '../../../util/library';
import { toggleBufferPreview } from '../../../util/side-pane-preview';
import { waveThumbUrl } from '../../../util/wave-thumb';
import { playButton, waveNode } from './row-media';

/** Local kit/loop browser body (path header lives in the shell). */
export default (state, { active = null, isAssigned, onAssign }) => {
  const library = state.library ?? {};
  const { kits, path, selectedSample } = library;
  const items = entriesAt(kits, path);
  const kit = pathKit(path);
  const activeKit = active?.kit ?? null;
  const activeSample = active?.sample ?? null;
  const focus = libraryFocus(library);

  return ul(
    '.list.side-pane-list',
    items.map((item) => {
      const sample = isSample(kits, path, item);
      const folder = isFolder(kits, path, item) || item === '..';
      const bufferKey = sample && kit ? samples.key(kit, item) : null;
      const buffer = bufferKey ? samples.get(bufferKey) : null;
      const waveSrc = bufferKey ? waveThumbUrl(bufferKey, buffer) : '';

      return li(
        '.item',
        {
          class: {
            folder,
            parent: item === '..',
            'has-preview': !!sample,
            selected:
              item === focus ||
              (sample &&
                focus == null &&
                (selectedSample != null
                  ? item === selectedSample
                  : kit === activeKit && item === activeSample)),
            assigned:
              typeof isAssigned === 'function' && sample && isAssigned(kit, item),
          },
          on: {
            click: () => {
              if (folder) {
                dispatch((s) => ({
                  ...s,
                  library: {
                    ...s.library,
                    path: navigate(kits, path, item),
                    focus: null,
                  },
                }));
              } else if (sample) {
                dispatch((s) => ({
                  ...s,
                  library: {
                    ...s.library,
                    selectedSample: item,
                    focus: item,
                  },
                }));
              }
            },
            dblclick: (ev) => {
              ev.preventDefault();
              window.getSelection?.()?.removeAllRanges?.();
              if (!sample || !kit) return;
              onAssign?.(kit, item);
            },
          },
        },
        sample
          ? [
              waveNode(waveSrc),
              span('.body', [span('.name', item)]),
              playButton(state, {
                key: bufferKey,
                disabled: !buffer,
                onToggle: () => toggleBufferPreview(bufferKey, buffer),
              }),
            ]
          : span(item),
      );
    }),
  );
};
