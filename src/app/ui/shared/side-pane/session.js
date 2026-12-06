import { ul, li, span } from 'iblokz-snabbdom-helpers';
import { dispatch } from 'iblokz-state';
import { setSessionPath } from '../../../state/side-pane';
import { getLoopsTrack, selectLoopSlot, slotHasContent } from '../../../state/loops';
import { getDrumsRows, rowSample } from '../../../state/drums';
import { selectRow } from '../../../state/sequencer';
import { setActiveWorkspace, WORKSPACE_DRUMS, WORKSPACE_LOOPS } from '../../../state/ui';
import { samples } from '../../../services/audio';
import {
  SESSION_ROOT,
  resolveSessionLeaf,
  sessionEntriesAt,
  sessionIsFolder,
  sessionIsLeaf,
  sessionNavigate,
} from '../../../util/session-browse';
import { toggleBufferPreview } from '../../../util/side-pane-preview';
import { waveThumbUrl } from '../../../util/wave-thumb';
import { playButton, waveNode } from './row-media';

const sessionPath = (state) => state.ui?.sidePane?.sessionPath ?? [SESSION_ROOT];

const leafAssigned = (state, path, name) => {
  const target = resolveSessionLeaf(state, path, name);
  if (!target) return false;
  if (target.kind === 'drums-row') {
    return !!rowSample(getDrumsRows(state)[target.index]);
  }
  if (target.kind === 'loops-slot') {
    const slots = getLoopsTrack(state)?.loop?.slots ?? [];
    return slotHasContent(slots[target.index]);
  }
  return false;
};

const activateLeaf = (state, path, name) => {
  const target = resolveSessionLeaf(state, path, name);
  if (!target) return;
  if (target.kind === 'drums-row') {
    dispatch(setActiveWorkspace(WORKSPACE_DRUMS));
    dispatch(selectRow(target.index));
    return;
  }
  if (target.kind === 'loops-slot') {
    dispatch(setActiveWorkspace(WORKSPACE_LOOPS));
    dispatch(selectLoopSlot(target.index));
  }
};

/** Resolve a playable buffer for a session leaf (tracks or media). */
const leafPreview = (state, path, name) => {
  const target = resolveSessionLeaf(state, path, name);
  if (!target) return null;

  if (target.kind === 'drums-row') {
    const sample = rowSample(getDrumsRows(state)[target.index]);
    if (!sample) return null;
    const key = samples.key(sample.kit, sample.sample);
    return { key, buffer: samples.get(key) };
  }

  if (target.kind === 'loops-slot') {
    const slot = getLoopsTrack(state)?.loop?.slots?.[target.index];
    const key = slot?.bufferKeys?.[0];
    if (!key) return null;
    return { key, buffer: samples.get(key) };
  }

  return null;
};

/** Library-shaped browser over session tracks + media (zip layout). */
export default (state) => {
  const path = sessionPath(state);
  const items = sessionEntriesAt(state, path);
  const selectedRow = state.ui?.drums?.selectedRow;
  const selectedSlot = state.ui?.loops?.selectedSlot;

  const leafSelected = (name) => {
    const target = resolveSessionLeaf(state, path, name);
    if (!target) return false;
    if (target.kind === 'drums-row') return selectedRow === target.index;
    if (target.kind === 'loops-slot') return selectedSlot === target.index;
    return false;
  };

  return ul(
    '.list.side-pane-list',
    items.map((item) => {
      const folder = sessionIsFolder(state, path, item) || item === '..';
      const leaf = sessionIsLeaf(state, path, item);
      const preview = leaf ? leafPreview(state, path, item) : null;
      const waveSrc = preview?.key ? waveThumbUrl(preview.key, preview.buffer) : '';

      return li(
        '.item',
        {
          class: {
            folder,
            parent: item === '..',
            'has-preview': !!leaf,
            selected: leaf && leafSelected(item),
            assigned: leaf && leafAssigned(state, path, item),
          },
          on: {
            click: () => {
              if (folder) {
                dispatch(setSessionPath(sessionNavigate(state, path, item)));
                return;
              }
              if (leaf) {
                activateLeaf(state, path, item);
              }
            },
          },
        },
        leaf
          ? [
              waveNode(waveSrc),
              span('.body', [span('.name', item)]),
              playButton(state, {
                key: preview?.key,
                disabled: !preview?.buffer,
                onToggle: () => toggleBufferPreview(preview.key, preview.buffer),
              }),
            ]
          : span(item),
      );
    }),
  );
};
