/** Workspace ids + UI chrome helpers (not util). */

import { ensureLibrarySection, LOOPS_SECTION, SAMPLES_SECTION } from '../util/library';

export const WORKSPACE_DRUMS = 'drums';
export const WORKSPACE_LOOPS = 'loops';
export const WORKSPACE_MIXER = 'mixer';
export const WORKSPACE_SETTINGS = 'settings';

export const isDrumsWorkspace = (state) =>
  (state.ui?.activeWorkspace ?? WORKSPACE_DRUMS) === WORKSPACE_DRUMS;

export const isLoopsWorkspace = (state) => state.ui?.activeWorkspace === WORKSPACE_LOOPS;

export const isMixerWorkspace = (state) => state.ui?.activeWorkspace === WORKSPACE_MIXER;

export const isSettingsWorkspace = (state) => state.ui?.activeWorkspace === WORKSPACE_SETTINGS;

const isDrumsOrLoops = (id) => id === WORKSPACE_DRUMS || id === WORKSPACE_LOOPS;

/**
 * Switch workspace. Drums ↔ Loops keeps the side pane (library) open state in sync
 * and ensures a row/slot is selected so the pane can actually render.
 */
export const setActiveWorkspace = (id) => (state) => {
  const prev = state.ui?.activeWorkspace ?? WORKSPACE_DRUMS;
  if (prev === id) return state;

  let next = {
    ...state,
    ui: {
      ...state.ui,
      activeWorkspace: id,
    },
  };

  if (!isDrumsOrLoops(prev) || !isDrumsOrLoops(id)) {
    return next;
  }

  const srcPanels = prev === WORKSPACE_DRUMS ? next.ui.drums?.panels : next.ui.loops?.panels;
  const libraryOpen = !!srcPanels?.library;

  if (id === WORKSPACE_DRUMS) {
    const drums = { ...(next.ui.drums ?? {}) };
    if (libraryOpen && drums.selectedRow == null) {
      drums.selectedRow = 0;
    }
    drums.panels = {
      ...(drums.panels ?? {}),
      library: libraryOpen,
    };
    return {
      ...next,
      ui: { ...next.ui, drums },
      library: libraryOpen
        ? ensureLibrarySection(next.library, SAMPLES_SECTION)
        : next.library,
    };
  }

  const loops = { ...(next.ui.loops ?? {}) };
  if (libraryOpen && loops.selectedSlot == null) {
    loops.selectedSlot = 0;
  }
  loops.panels = {
    ...(loops.panels ?? {}),
    library: libraryOpen,
  };
  return {
    ...next,
    ui: { ...next.ui, loops },
    library: libraryOpen ? ensureLibrarySection(next.library, LOOPS_SECTION) : next.library,
  };
};
