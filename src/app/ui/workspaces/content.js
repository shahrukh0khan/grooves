import { div } from 'iblokz-snabbdom-helpers';
import { dispatch } from 'iblokz-state';
import library from '../shared/library';
import sequencer from '../sections/sequencer';
import loops from '../sections/loops';
import mixer from '../sections/mixer';
import settingsSection from '../sections/settings';
import { SAMPLES_SECTION, LOOPS_SECTION } from '../../util/library';
import { assignRowSample } from '../../state/sequencer';
import { getDrumsRows, rowSample } from '../../state/drums';
import {
  assignLoopSample,
  getLoopSlot,
  getLoopsTrack,
  loopBufferKey,
} from '../../state/loops';
import { fitLibraryLoopToSlot } from '../../util/loop-tempo';
import { context, samples } from '../../services/audio';
import { addonPaneOpen } from '../../addons';

const isAssignedDrumSample = (state, kit, sample) =>
  getDrumsRows(state).some((row) => {
    const a = rowSample(row);
    return a?.kit === kit && a?.sample === sample;
  });

const assignSampleToLoopSlot = (slotIndex, kit, sample) => {
  dispatch((s) => {
    const buffer = samples.get(samples.key(kit, sample));
    if (!buffer) {
      console.warn('loop sample not loaded:', kit, sample);
      return s;
    }
    const fitted = fitLibraryLoopToSlot(context, buffer, s.transport);
    const key = loopBufferKey(slotIndex, 0);
    samples.set(key, fitted.buffer);
    return assignLoopSample(slotIndex, {
      bufferKey: key,
      sourceBpm: fitted.sourceBpm,
      duration: fitted.duration,
      kit,
      sample,
    })(s);
  });
};

export const drumsWorkspace = (state, { preview = false } = {}) => {
  const row = state.ui?.drums?.selectedRow;
  const open = row != null && !!state.ui?.drums?.panels?.library;
  const assignment = row != null ? rowSample(getDrumsRows(state)[row]) : null;
  const [editor, rowSettings] = sequencer(state);

  return div('.workspace-inner', [
    preview
      ? null
      : library(state, {
          open,
          section: SAMPLES_SECTION,
          active: assignment,
          isAssigned: (kit, sample) => isAssignedDrumSample(state, kit, sample),
          onAssign: (kit, sample) => {
            if (row == null) return;
            dispatch(assignRowSample(row, kit, sample));
          },
        }),
    editor,
    preview ? null : rowSettings,
  ]);
};

export const loopsWorkspace = (state, { preview = false } = {}) => {
  const slotIndex = state.ui?.loops?.selectedSlot;
  const open = (slotIndex != null && !!state.ui?.loops?.panels?.library) || addonPaneOpen(state);
  const slot = slotIndex != null ? getLoopSlot(state, slotIndex) : null;
  const [editor, slotSettings] = loops(state);

  return div('.workspace-inner', [
    preview
      ? null
      : library(state, {
          open,
          section: LOOPS_SECTION,
          active: slot ? { kit: slot.kit, sample: slot.sample } : null,
          isAssigned: (kit, sample) =>
            (getLoopsTrack(state)?.loop?.slots ?? []).some(
              (s) => s?.kit === kit && s?.sample === sample,
            ),
          onAssign: (kit, sample) => {
            if (slotIndex == null) return;
            assignSampleToLoopSlot(slotIndex, kit, sample);
          },
        }),
    editor,
    preview ? null : slotSettings,
  ]);
};

export const mixerWorkspace = (state) => mixer(state);

export const settingsWorkspace = (state) => settingsSection(state);
