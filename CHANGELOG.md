# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.12.0] - 2026-12-05

### Added

- Ghost “+” to add a sequencer row (shorter dashed label) or a loop slot (⅓-width dashed Slot label, max 8)
- Hold row/slot label ~450ms to reveal inset delete (ide / measures-strip); tap trash to remove (min 1)
- Theme `danger` / `danger-hover` tokens for delete affordances

### Fixed

- Clearing a loop slot also clears its kit/sample label

## [0.11.0] - 2026-12-05

### Added

- CI: pass `FS_TOKEN` secret into GitHub Pages and Android Parcel builds (xAmplR-style)

### Changed

- Workspace fill scale max 1.4 (was 1.2)
- Side pane open width 17em (was 14em)
- Settings → Recording: stacked input / meter / gain layout

## [0.10.0] - 2026-12-05

### Added

- Chat side pane: expandable composer (ide commit-box style) pinned to the bottom of workspace height

### Changed

- Empty row/slot library open jumps into the default kit folder (`basic_drum_kit` / `basic_loops`) instead of the section root

### Fixed

- Side-pane preview play/stop no longer selects or dblclick-assigns the sample/loop row

## [0.9.0] - 2026-12-05

### Added

- Side pane tabs: Library / Search (FreeSound) / Session / Chat — FreeSound search + preview + dblclick assign; Session browser over tracks + media
- Loop PCM capture (ScriptProcessor → `AudioBuffer`, MediaRecorder fallback) for faster post-stop arming
- Input level meter under source (loops header + Settings → Recording); default input gain +6 dB; input source in Recording settings
- FreeSound token via `.env` / Parcel (`FS_TOKEN`; `.env` gitignored, `.env.example` shipped)

### Fixed

- Drums rows beyond the initial routing size (and mismatched loop slot counts) silent — derive/heal routing from live tracks and rewire edges
- Sequencer double-pattern after stop → change BPM → play (and mid-play BPM remount stacking an old grid)
- Loop finish: defer pickup wrap; don’t race play on a stale buffer; treat same-arm auto-stop as a play transition

### Changed

- Default loop/insert VCF cutoff open (`1`, was `0.64`)
- Workspace fit: boot retries after first paint; scale max 1.2
- Parcel `--watch-ignore` comma-separated (`package.json` start + `bin/start.sh`)

## [0.8.0] - 2026-12-05

### Added

- Loop record pre-roll pickup: capture during count-in/pre-buffer and wrap early signal onto the end of the last cycle (multi-bar takes)

### Fixed

- BPM transport input: debounce commits so typing is not clamped mid-edit
- Library loop assign: quantize at source BPM and tempo-stretch into the session bar (no half-cycle silence pad)

### Changed

- Parcel serve ignores `package.json` / `pnpm-lock.yaml` watches so version bumps don’t full-reload the session (restart after real dep changes)

## [0.7.0] - 2026-12-05

### Added

- Capacitor 6 Android shell (BraX3 / iodé): `bin/init|start|build|deploy.sh`, Cap HMR on HTTP `:37853` beside desktop HTTPS `:37852`; `/android` gitignored (ide-style), shell patches from `native/android/` on init
- Cap load-mode toggle (HMR ↔ packaged): header bolt/cube, Settings → Session, `KeepInWebView` native plugin
- Loops input channels: mono / stereo (M/S) toggle on the loops transport
- GitHub Actions native workflow (ide-style): build debug APK on push/PR; attach to GitHub Release on `v*` tags
- `bin/tag-push.sh` for version tags

### Changed

- Mobile landscape header: safe-area / cutout handling, compact chrome, centered session transport
- Portrait: horizontal scroll for workspace strip previews

## [0.6.0] - 2026-11-09

### Added

- **MIDI controller input** (Settings → MIDI): Web MIDI + MPK mini IV scheme — drum pads, loop Bank B, session keys, CC knobs, sequencer record arm
- Native **grooves-project** save/load: YAML session document and `.grooves.zip` (`project.yaml` + `media/samples` + `media/loops`)
- **MIDI export** (Save → MIDI): Type-1 SMF of the drums pattern (tempo, meter, row MIDI notes)
- **DAWproject export** (Save → DAWproject): Bitwig-friendly `.dawproject` with Scene ClipSlots (drums Notes + loop Audio), effect Channels + post Sends
- **Multisample export** (Save → Multisample): Bitwig/PreSonus `.multisample` drum kit
- Save-name dialog and save-menu polish
- Audio unlock path for gesture-gated contexts

## [0.5.0] - 2026-11-04

### Added

- Settings workspace (recording / MIDI / audio / session panes)
- Frame UI clock and resolution-aware transport chrome
- Mobile viewport fit, fullscreen toggle, and screen wake lock (browser + Cap KeepAwake)

### Changed

- Workspace shell styles split; all strip previews shown
- Loop capture defaults to raw mic with clearer recorder settings

### Fixed

- Steady workspace scale during panel motion; clearer full loop slots

## [0.4.0] - 2026-10-30

### Added

- Multi-bar measures, shared sample library, and sequencer rows
- Media Session transport wiring

### Changed

- Nest drums under `tracks[]` (drop dual-home state)
- Store drum steps per measure; schedule one bar per cycle
- App-structure: `services/audio` silo and `state/transport`

### Fixed

- Keep drums locked to a running loop and refresh grid lookahead
- Align loop takes with monitor latency; harden mic errors (earlier in the window)

## [0.3.0] - 2026-06-24

### Added

- Initial loops integration (capture, slots, library samples)
- Global session transport and inter-track scheduling / sync
- Tempo-stretch loops and bar-aligned playback with beat pulse
- Workspaces strip and initial mixer
- Background-tab sequencer scheduling keep-alive

### Fixed

- Cold-start loops and drums on a shared transport downbeat
- Loop record quantize and post-take session sync
- Playback start / transport / schedule edge cases

## [0.2.0] - 2026-06-23

### Added

- Per-track FX chain and explicit `routing` state (`nodes` + `edges`)
- `mixer` service syncing routing and track params to the audio graph
- Themed knob component (Cutoff, Res, Rev, Dly) — radial interaction
- `getOutputLatency()` — UI playhead / waveform cursor offset by `baseLatency + outputLatency`
- Custom header dropdown controls; panel interaction improvements
- Track settings; time signature and resolution
- GitHub Pages deploy workflow

### Changed

- Audio graph: `track-in → VCF → fader → master` with post-fader sends to shared reverb/delay
- Firefox CSS and mobile workspace scale

## [0.1.0] - 2026-06-08

### Added

- Initial Parcel app: theming families, linting, site header / logo
- Basic drum sequencer UI, play button, bundled basic-drum-kit
- Sample library UI + service; library → sequencer sample selection
- Initial playback and playhead

### Notes

- Scaffolding and theme experiments from 2026-03 through 2026-05 preceded this cut

[Unreleased]: https://github.com/alex-milanov/grooves/compare/v0.8.0...HEAD
[0.8.0]: https://github.com/alex-milanov/grooves/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/alex-milanov/grooves/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/alex-milanov/grooves/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/alex-milanov/grooves/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/alex-milanov/grooves/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/alex-milanov/grooves/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/alex-milanov/grooves/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/alex-milanov/grooves/releases/tag/v0.1.0
