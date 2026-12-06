# Loop recording capture quality

**Date:** 2026-11-01  
**Status:** Implemented (constraints + bitrate + UI toggle + ScriptProcessor PCM); AudioWorklet PCM still future  
**Related:** [`loops.md`](loops.md), `services/audio/recording.js`, `services/audio/input-monitor.js`, `state/loops.js` (`processMic`), `state/settings.js` (`inputGainDb`)

---

## Problem

On some Macs, loop takes sounded processed — pumping, watery/gated texture, mushy transients — like call-style noise cancel or heavy compression. Suspected stack:

1. **`getUserMedia` defaults** — with `{ audio: true }` (or only `deviceId`), browsers typically enable **echoCancellation**, **noiseSuppression**, and **autoGainControl**. Fine for meetings; hostile to music, especially when other slots play through speakers while recording.
2. **`MediaRecorder` at 128 kbps**, no mime preference — usually Opus-in-WebM, soft for percussion/loops.
3. **OS mic modes** (macOS Voice Isolation, headset ANC) — outside app control; can still rewrite the mic before the browser sees it.

## Project decisions

| Piece | Choice |
|-------|--------|
| Default mic mode | **Raw** — request echo / noise / AGC **off** |
| Opt-in processed mic | `loop.processMic` (default `false`); header filter toggle reconnects the stream |
| Encoder | Prefer `audio/webm;codecs=opus` (then webm / mp4); **256 kbps** with fallbacks if options throw |
| Still decode path | Same: blob → `decodeAudioData` → trim/quantize |

Headphones + OS mic mode **Standard / Wide Spectrum** remain recommended; constraints are best-effort (UAs may ignore flags).

## PCM capture (implemented)

Prefer **PCM** via `MediaStreamSource` → ScriptProcessor → `AudioBuffer` (no MediaRecorder encode/decode lag after stop). MediaRecorder remains the fallback. Same finish/quantize pipeline afterward.

**Still later:** AudioWorklet PCM (replace deprecated ScriptProcessor); optional manual latency trim (Settings → Audio).

## Input trim & meter

- Default `settings.recording.inputGainDb` = **+6 dB** (unity = 0).
- Live post-trim level meter under input source (loops header + Settings → Recording).
- Record compensation still uses monitor latency only (`baseLatency + outputLatency`) — residual input-path lag possible until a user trim exists.

## Quick checks

- Artifacts gone with raw + headphones → browser DSP was the main culprit.
- Still mushy → confirm OS Voice Isolation is off; try higher bitrate / Worklet PCM later.
- Toggle **filter** (process mic) on if a quiet built-in mic needs AGC for speech-like takes.
