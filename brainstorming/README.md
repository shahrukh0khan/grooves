# Brainstorming & Design

Exploratory docs for **Grooves** — vision, ecosystem references, and integration ideas.  
Implementation specs graduate to `planning/`; completed work is recorded in `summaries/` (when those folders exist).

## Folder structure

### Root
- [`vision.md`](vision.md) — what Grooves is, core principles, step-by-step approach
- [`ecosystem.md`](ecosystem.md) — sibling apps, what to borrow from each, integration status
- [`audio-routing-and-fx.md`](audio-routing-and-fx.md) — VCF inserts, reverb/delay busses, routing state & visualization
- [`project-formats.md`](project-formats.md) — JSON, ZIP, DAWproject, MIDI, MusicXML interchange
- [`track-model.md`](track-model.md) — track types, naming, session structure, MIDI mapping
- [`transport.md`](transport.md) — session vs per-track transport, shared startTime, scheduling
- [`loops.md`](loops.md) — loop track MVP (4 slots, record, quantize, virtual click)
- [`loop-recording-capture.md`](loop-recording-capture.md) — mic DSP defaults, `processMic`, ScriptProcessor PCM, input gain/meter; AudioWorklet later
- [`hmr-reconnect.md`](hmr-reconnect.md) — Parcel HMR WS drop → stale tab; reconnect via runtime patch (not app code); no reload-as-HMR
- [`workspaces.md`](workspaces.md) — strip switcher, one workspace per track, mixer & routing screens
- [`side-pane.md`](side-pane.md) — left pane tabs: Library / FreeSound / Session / Chat (xAmplR FreeSound)
- [`app-structure.md`](app-structure.md) — folder roles (`state/` / `services/` / `util/`), dual action edge, silos, UI axes; vs jam & world-metronome

**Stack-wide (iblokz):** [`org/iblokz/brainstorming/architecture/folder-constraints.md`](../../../org/iblokz/brainstorming/architecture/folder-constraints.md) — one-way loop, `actions.*` vs `dispatch(reducer)`, service silos, util/lib, UI structure vs content (2026-10-29 session).

### Future (as topics grow)
- `design/` — UI/UX specs, panel layouts, interaction patterns
- `architecture/` — deeper service / element-bound notes; start from [`app-structure.md`](app-structure.md) + iblokz folder-constraints
- `integrations/` — per-feature port notes (scheduling, library, MIDI, etc.)

## Current focus

**Active:** polish + scenes path — FreeSound attribution store, manual record-latency trim, AudioWorklet PCM, scenes / `target-shape` v2.

**Implemented (recent):** side pane (Library / Search / Session / Chat), FreeSound assign MVP, PCM loop capture + input meter/gain, routing heal for grown rows/slots, BPM remount without double grid, loop track MVP, workspaces strip + mixer, **grooves-project** YAML ± ZIP, **MIDI** / **DAWproject** export, **MIDI controller** (MPK mini IV). **Still open:** scenes v2, MIDI clock / learn, attribution store, latency UI.

## Quick links

- 🎯 **Vision:** [`vision.md`](vision.md)
- 🗂️ **App structure:** [`app-structure.md`](app-structure.md)
- 🔗 **Ecosystem map:** [`ecosystem.md`](ecosystem.md)
- 🎛️ **FX & routing:** [`audio-routing-and-fx.md`](audio-routing-and-fx.md)
- 💾 **Project formats:** [`project-formats.md`](project-formats.md)
- 🎚️ **Track model:** [`track-model.md`](track-model.md)
- ⏯️ **Transport:** [`transport.md`](transport.md)
- 🔁 **Loops:** [`loops.md`](loops.md)
- 🎙️ **Loop capture:** [`loop-recording-capture.md`](loop-recording-capture.md)
- 🔥 **HMR reconnect:** [`hmr-reconnect.md`](hmr-reconnect.md)
- 🖥️ **Workspaces:** [`workspaces.md`](workspaces.md)
- 📚 **Side pane:** [`side-pane.md`](side-pane.md)
- 📦 **What exists today:** [README](../README)
