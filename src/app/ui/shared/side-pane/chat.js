import { div, span, button, textarea } from 'iblokz-snabbdom-helpers';
import { dispatch } from 'iblokz-state';
import { setChatDraft } from '../../../state/side-pane';
import { addonChatPane } from '../../../addons';

/** Single-line start; grow with content up to a soft max (iblokz/ide commit box). */
const CHAT_MSG_MIN = 28;
const CHAT_MSG_MAX = 140;

const fitChatMessage = (el) => {
  if (!el) return;
  el.style.height = '0px';
  const next = Math.max(CHAT_MSG_MIN, Math.min(el.scrollHeight, CHAT_MSG_MAX));
  el.style.height = `${next}px`;
  el.style.overflowY = el.scrollHeight > CHAT_MSG_MAX ? 'auto' : 'hidden';
};

/** Placeholder — assistant / chat product shape TBD. */
export default (state) => {
  const addon = addonChatPane(state);
  if (addon.length) return div('.side-pane-chat.addon-chat', addon);
  const draft = state?.ui?.sidePane?.chatDraft ?? '';

  return div('.side-pane-chat', [
    div('.side-pane-chat-thread', [
      span(
        '.side-pane-hint',
        'Chat with an assistant about grooves, samples, and session ideas — coming soon.',
      ),
    ]),
    div('.side-pane-chat-composer', [
      textarea('.side-pane-chat-message', {
        attrs: {
          rows: 1,
          placeholder: 'Ask something…',
          'aria-label': 'Chat message',
        },
        props: {
          value: draft,
        },
        hook: {
          insert: (vnode) => fitChatMessage(vnode.elm),
          postpatch: (_old, vnode) => fitChatMessage(vnode.elm),
        },
        on: {
          input: (ev) => {
            fitChatMessage(ev.target);
            dispatch(setChatDraft(ev.target.value));
          },
        },
      }),
      button({ props: { type: 'button', disabled: true, title: 'Coming soon' } }, 'Send'),
    ]),
  ]);
};
