# Grooves

A browser-based drum sequencer prototype built on the iBlokz stack (Snabbdom, RxJS, Web Audio).

**Live demo:** [alex-milanov.github.io/grooves](https://alex-milanov.github.io/grooves/)

## Features

- Step sequencer with configurable tracks, BPM, time signature, and resolution
- Sample library panel for browsing kits and assigning samples to tracks
- Track settings panel with per-track volume, mute, and a themed WaveSurfer waveform preview
- Waveform playback cursor synced to sequencer hits
- Theme families (pixel, terminal, studio, crm) with light/dark modes

## Overdub add-on (this fork)

This fork adds **[Overdub](https://github.com/shahrukh0khan/overdub)**, an AI band from Stable Audio 3, as an optional add-on. Built at Music Hackspace London (5–6 Dec 2026). Switched off, Grooves is unchanged.

**Run it** (needs the Overdub backend on :8000; its README covers the model and keys):

```bash
# terminal 1, in the overdub repo
uv run uvicorn app.server:app --port 8000

# terminal 2, here
pnpm install && pnpm start:local    # http://localhost:37852
```

`start:local` serves plain HTTP on localhost. [`.proxyrc.json`](.proxyrc.json) forwards `/api` and `/files` to the backend, for `pnpm start` too.

**Use it** on the Loops screen:

- **Overdub** in the header opens the Overdub window in the side pane's **Chat** tab (turning the add-on on first); click again to hide it. The power button in the window's title bar switches the add-on off.
- **Prompt box** (bottom of the window): "funky drums and a slap bass in D minor", "build a band", "a jazzy piano". Generated layers land in free loop slots, and the strip grows with Grooves' own add slot (up to 8). Nothing needs to be recorded first.
- **Select any slot** to change it: type to it ("more plucked", "make it a cello", "redo bar 2", "-3 dB", "polish"), or use its buttons (take, vary, polish, redo bar) and the keep↔change slider. Your own recordings and library loops work too: edits replace the slot in place, and **↺ original** brings your loop back (Overdub never deletes it). ↻ under each AI slot is a new take.
- **▶ auto mode** adds instruments one at a time, two loops apart. Turned on early, it starts when any slot has a loop.
- **Maximise** covers the workspace; **pop out** opens an always-on-top window (Document Picture-in-Picture in Chrome).
- **On a phone** in portrait, Overdub opens maximised (the docked pane would shrink the whole Loops screen). If the backend stops, the window says so and reconnects every 3 s.

**How it plugs in.** The add-on lives in [`src/addons/overdub/`](src/addons/overdub/). Grooves calls a few hooks from [`src/app/addons.js`](src/app/addons.js); with no add-on, each returns nothing.

| Hook | Where Grooves calls it | Overdub uses it for |
|---|---|---|
| `start` / `stop` | `src/app/index.js` | connect to the backend; stop on hot reload |
| `header` | `src/app/ui/header.js` | the Overdub button |
| `chatPane` | `src/app/ui/shared/side-pane/chat.js` | the window, in place of the Chat tab placeholder |
| `paneOpen` | `src/app/ui/workspaces/content.js`, `src/app/services/viewport.js` | holding the side pane open (the viewport refits as for the library) |
| `side` | `src/app/ui/index.js` | the maximised window |
| `slotExtra` | `src/app/ui/sections/loops/main.js` | ↻ under each AI slot |

Other core changes: the viewport also refits when the slot count changes; the hot-reload cleanup no longer calls `vnode$.complete()` (it isn't a Subject, so the page froze after an edit); side-pane tabs use the app font, at a smaller size in the pixel theme so they fit.

## Development

```bash
pnpm install
cp .env.example .env   # set FS_TOKEN for FreeSound Search (Parcel inlines it)
pnpm start
```

Open the URL Parcel prints (HTTPS on port **37852**). The dev server listens on all interfaces (`0.0.0.0`), so you can also open it from other devices on your LAN.

```bash
pnpm run build   # production build to dist/ (GitHub Pages /grooves/)
pnpm run check   # Biome lint + format
```

GitHub Pages and Android CI build with repo secret **`FS_TOKEN`** (same pattern as xAmplR). Add it under Settings → Secrets and variables → Actions if Search should work in those builds.

### Android (Capacitor)

Thin Cap 6 shell — see [`planning/2026-12-05-01-android-cap-shell.md`](planning/2026-12-05-01-android-cap-shell.md).

```bash
./bin/init.sh --android              # once: deps + cap add + patch shell (native/android/)
./bin/start.sh --android             # HTTPS :37852 + HTTP :37853 + Cap live-reload
./bin/start.sh --android --no-hmr    # same Parcels; Cap uses bundled dist
./bin/build.sh --android && ./bin/deploy.sh --android   # packaged APK
./bin/tag-push.sh                        # after version bump: tag v* + push → CI APK release
```

`/android` is local (gitignored); custom Java/theme live in [`native/android/`](native/android/) and are applied by init/build/start. CI runs `./bin/init.sh --android` then `./bin/build.sh --android` ([`.github/workflows/native.yml`](.github/workflows/native.yml)); APK attaches on `v*` tags.

Set `CAP_DEV_HOST=<lan-ip>` if auto-detect fails. One command starts desktop HTTPS **:37852** and Cap HTTP **:37853**.

On device (Cap): **bolt** in the header (while on HMR) or **long-press the theme icon** toggles HMR ↔ packaged. Settings → Session stores the Parcel URL for switching back to HMR.

## Stack

- [Parcel](https://parceljs.org/) — bundler
- [Snabbdom](https://github.com/snabbdom/snabbdom) + [iblokz-snabbdom-helpers](https://github.com/iblokz/iblokz-snabbdom-helpers) — UI
- [iblokz-state](https://github.com/iblokz/iblokz-state) + RxJS — state
- Web Audio API + [wavesurfer.js](https://wavesurfer.xyz/) — playback and waveform

See [docs/theming.md](docs/theming.md) and [docs/linting.md](docs/linting.md) for more.

**Vision & integration ideas:** [`brainstorming/`](brainstorming/)  
**Planning:** [`planning/`](planning/)

## License

This project is licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)** — same as [Jam Station](https://github.com/alex-milanov/jam-station). See [LICENSE](LICENSE) for the full text.

## Samples & attribution

Drum samples in `src/assets/kits/basic-drum-kit.zip` are from [Freesound](https://freesound.org/). All nine sounds in the kit are **[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)** (public domain). Full credits with links are in [References.md](References.md).
