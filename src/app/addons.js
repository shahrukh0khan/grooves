/**
 * Optional add-ons. Grooves calls these hooks; with no add-ons, or add-ons that return
 * nothing, the app is plain Grooves. An add-on is an object with any of:
 *   start({ state$ }), stop()          service lifecycle
 *   header(state)                      vnode(s) at the end of the header
 *   side(state)                        vnode(s) in a column right of the workspace
 *   slotExtra(state, slotIndex)        vnode(s) under a loop slot
 *   stripExtra(state)                  vnode(s) after the last loop slot
 *   chatPane(state)                    vnode(s) for the side pane's Chat tab (replaces its placeholder)
 *   paneOpen(state)                    true: hold the loops side pane open (on the add-on's tab)
 */
import overdub from '../addons/overdub';

export const addons = [overdub];

const collect = (hook, ...args) =>
  addons.flatMap((addon) => {
    const out = addon[hook]?.(...args);
    return out == null ? [] : [].concat(out).filter(Boolean);
  });

export const startAddons = (deps) => addons.forEach((addon) => addon.start?.(deps));
export const stopAddons = () => addons.forEach((addon) => addon.stop?.());
export const addonHeader = (state) => collect('header', state);
export const addonSide = (state) => collect('side', state);
export const addonSlotExtra = (state, slotIndex) => collect('slotExtra', state, slotIndex);
export const addonStripExtra = (state) => collect('stripExtra', state);
export const addonChatPane = (state) => collect('chatPane', state);
export const addonPaneOpen = (state) => addons.some((addon) => !!addon.paneOpen?.(state));
