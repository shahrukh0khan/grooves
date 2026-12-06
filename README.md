# Grooves

A browser-based drum sequencer prototype built on the iBlokz stack (Snabbdom, RxJS, Web Audio).

**Live demo:** [alex-milanov.github.io/grooves](https://alex-milanov.github.io/grooves/)

## Features

- Step sequencer with configurable tracks, BPM, time signature, and resolution
- Sample library panel for browsing kits and assigning samples to tracks
- Track settings panel with per-track volume, mute, and a themed WaveSurfer waveform preview
- Waveform playback cursor synced to sequencer hits
- Theme families (pixel, terminal, studio, crm) with light/dark modes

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
