# Side pane (Library / FreeSound / Session / Chat)

**Date:** 2026-12-05  
**Status:** Implemented (Library / Search / Session / Chat stub; FreeSound assign MVP) — attribution store still open  
**Related:** [`workspaces.md`](workspaces.md), [`ecosystem.md`](ecosystem.md) (xAmplR), [`vision.md`](vision.md), iblokz [`folder-constraints.md`](../../../org/iblokz/brainstorming/architecture/folder-constraints.md)

---

## Decision

Promote the left **library** slide-in into a **side pane** with tabs:

| Order | Tab id | UI label | Role |
|-------|--------|----------|------|
| 1 | `library` | **Library** | Local zip kits / loops |
| 2 | `freesound` | **Search** | Freesound.org (xAmplR approach) |
| 3 | `session` | **Session** | Current drums rows + loop slots + media |
| 4 | `chat` | **Chat** | Placeholder for assistant / chat |

Same open/close chrome as today (`ui.drums|loops.panels.library`). Tab lives in `ui.sidePane.tab`.

---

## Layout

```
┌─ aside.side-pane ──────────────────────┐
│  [ Library | FreeSound | Session | Chat ] │
│  ───────────────────────────────────── │
│  tab body (list / search / stub)         │
└────────────────────────────────────────┘
```

- Keep slide `max-width` transition; bump open width (~18em) for tabs + FreeSound names.
- One pane host; content switches by tab (settings-console pattern).

---

## FreeSound (xAmplR)

**Ref:** `music/xAmplR/src/js/services/samples.js`, `ui/board/index.js`

- Direct API v2: `https://freesound.org/apiv2/search/text/`
- Token: `process.env.FS_TOKEN` (Parcel replace; do not commit)
- Fields: `id,name,username,license,duration,images,previews`
- Map → `{ id, name, author, sound, image, license, duration }`
- UI: query form → results list → preview play + CC icons; **dblclick assign** into selected row/slot (MVP)
- Attribution: license + author on results; **persisted attribution store** still open

Audio Commons proxy path in xAmplR is legacy; prefer direct Freesound like current xAmplR.

---

## Session tab

Library-shaped folder browser (`ui.sidePane.sessionPath`), mirrored on the zip / `project.yaml` layout:

```text
session/
  tracks/
    {Drums}/     → row leaves (click → selectRow)
    {Loops}/     → slot leaves (click → selectLoopSlot)
  media/
    samples/{kit}/{file}     → in-use drum samples
    loops/{slot-id}/L{n}.wav → embedded loop layers
```

Same list UX as Library (`..`, folders, leaves). No duplicate editors — leaf click jumps workspace + selection.

---

## Chat tab

Stub only: short copy + disabled input. Product shape TBD (local LLM / remote / scripted).

---

## Layering (iblokz)

| Piece | Where |
|-------|--------|
| Tab id + `setSidePaneTab` | `state/side-pane.js` |
| FreeSound query/list document | `state/freesound.js` |
| HTTP search helper | `util/freesound.js` |
| Side effects (fetch → dispatch) | UI submit for MVP; promote to `services/freesound.js` if it grows |
| View shell + panes | `ui/shared/side-pane/` |

---

## Slice order

1. ~~Shell + tabs; Library body = existing list; Chat stub~~  
2. ~~Session list + select~~  
3. ~~FreeSound search + preview~~  
4. ~~FreeSound → assign to drums/loops~~ — **attribution store** still open  
