/**
 * Pop the Overdub window out of Grooves into its own window: Chrome's Document
 * Picture-in-Picture (always on top) where available, else a normal popup window.
 * Same page, same state: the popped-out window just renders the state with its own
 * subscription (Grooves' own render loop runs on the main tab's animation frames, which
 * stop when that tab is hidden).
 */
import { patchStream } from 'iblokz-snabbdom-helpers';
import { auditTime, map } from 'rxjs';
import { toVNode } from 'snabbdom';

let win = null;
let sub = null;

export const isOpen = () => !!win;

/** Stylesheets and the theme class (theme variables live on .theme-*, on the body). */
const copyLook = (doc) => {
  for (const node of document.querySelectorAll('link[rel="stylesheet"], style')) {
    const copy = node.cloneNode(true);
    if (node.href) copy.href = node.href; // absolute: the new window has no base URL
    doc.head.appendChild(copy);
  }
  doc.body.className = document.body.className;
};

const cleanup = () => {
  sub?.unsubscribe();
  sub = null;
  win = null;
};

/**
 * Must run from a click (both window APIs need a user gesture).
 * render(state) returns ONE vnode. onClose runs when the user closes the window.
 * Resolves to true when a window opened.
 */
export const open = async ({ state$, render, onClose, title = 'Overdub' }) => {
  if (win) {
    win.focus();
    return true;
  }
  let w = null;
  try {
    if (window.documentPictureInPicture) {
      w = await window.documentPictureInPicture.requestWindow({ width: 400, height: 720 });
    }
  } catch (err) {
    console.warn('overdub: picture-in-picture window failed, using a popup', err);
  }
  if (!w) w = window.open('', 'overdub-band', 'popup,width=400,height=720');
  if (!w) return false; // popup blocked
  win = w;
  const doc = w.document;
  doc.title = title;
  copyLook(doc);
  doc.body.style.margin = '0';
  const mount = doc.createElement('div');
  doc.body.appendChild(mount);
  const vnode$ = state$.pipe(
    auditTime(40),
    map((state) => {
      doc.body.className = document.body.className; // follow theme changes
      return render(state);
    }),
  );
  sub = patchStream(vnode$, toVNode(mount));
  w.addEventListener(
    'pagehide',
    () => {
      if (win !== w) return;
      cleanup();
      onClose?.();
    },
    { once: true },
  );
  return true;
};

/** Close from code (dock button, add-on switched off, hot reload). */
export const close = () => {
  const w = win;
  cleanup();
  w?.close();
};
