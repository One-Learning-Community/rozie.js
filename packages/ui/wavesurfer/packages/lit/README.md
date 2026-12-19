# @rozie-ui/wavesurfer-lit

Idiomatic **lit** `Waveform` — a cross-framework audio waveform player compiled from one [Rozie](https://github.com/One-Learning-Community/rozie.js) source wrapping [wavesurfer.js](https://wavesurfer.xyz) (v7). The playback position is two-way bound via `currentTime` (seconds). This package is generated; do not edit `src/` by hand.

## Install

```bash
npm i @rozie-ui/wavesurfer-lit
```

Peer dependencies: the `wavesurfer.js` engine (`^7`) + `lit + @lit-labs/preact-signals + @preact/signals-core`. Install them alongside this package. wavesurfer renders a canvas — no external CSS import is required.

Also installed: `@rozie/runtime-lit` — Rozie's small, tree-shaken runtime helper package (controllable state, keyboard navigation, event modifiers, and safe interpolation). It arrives as a regular dependency, so npm pulls it for you. Your bundler keeps only the helpers this component actually uses — typically a few hundred bytes to a few KB, minified and gzipped. [What's in it and what it costs](https://github.com/One-Learning-Community/rozie.js/blob/main/docs/guide/output-and-runtime.md).

## Usage

```ts
import '@rozie-ui/wavesurfer-lit';

// <rozie-waveform> is a custom element. Bind `src`/`currentTime` as properties
// and listen for `current-time-change` (the two-way channel) + `ready`.
const el = document.querySelector('rozie-waveform');
el.src = '/audio.mp3';
el.timeline = true;
el.addEventListener('current-time-change', (e) => { el.currentTime = e.detail; });
el.addEventListener('ready', (e) => console.log('duration', e.detail));
```

## Props

| Name | Type | Default | Two-way (model) | Required |
| --- | --- | --- | :---: | :---: |
| `src` | `String` | `null` |  |  |
| `peaks` | `unknown` | `undefined` |  |  |
| `duration` | `Number` | `null` |  |  |
| `height` | `Number` | `128` |  |  |
| `waveColor` | `String` | `"#8a2be2"` |  |  |
| `progressColor` | `String` | `"#5a189a"` |  |  |
| `cursorColor` | `String` | `"#333333"` |  |  |
| `cursorWidth` | `Number` | `1` |  |  |
| `barWidth` | `unknown` | `null` |  |  |
| `barGap` | `unknown` | `null` |  |  |
| `barRadius` | `unknown` | `null` |  |  |
| `minPxPerSec` | `Number` | `1` |  |  |
| `volume` | `Number` | `1` |  |  |
| `playbackRate` | `Number` | `1` |  |  |
| `autoplay` | `Boolean` | `false` |  |  |
| `normalizeAmplitude` | `Boolean` | `false` |  |  |
| `hideScrollbar` | `Boolean` | `false` |  |  |
| `disableInteraction` | `Boolean` | `false` |  |  |
| `disableDragToSeek` | `Boolean` | `false` |  |  |
| `timeline` | `Boolean` | `false` |  |  |
| `hover` | `Boolean` | `false` |  |  |
| `hoverColor` | `String` | `null` |  |  |
| `regions` | `unknown` | `undefined` | ✓ |  |
| `dragToCreateRegions` | `Boolean` | `false` |  |  |
| `regionColor` | `String` | `null` |  |  |
| `options` | `Object` | `{}` |  |  |
| `currentTime` | `unknown` | `undefined` | ✓ |  |
| `cspNonce` | `String` | `""` |  |  |

## Events

`addEventListener` name — the Lit target dispatches multi-word event names kebab-cased.

| Event | Description |
| --- | --- |
| `region-created` | |
| `region-updated` | |
| `region-removed` | |
| `region-clicked` | |
| `region-in` | |
| `region-out` | |
| `ready` | |
| `playing` | |
| `paused` | |
| `finished` | |
| `timeupdate` | |
| `seeking` | |
| `interaction` | |
| `loading` | |
| `error` | |

## Imperative handle

Beyond props, the component exposes imperative methods (declared once in the Rozie source via `$expose`). Grab a handle with the native ref mechanism and call them directly:

```ts
// The custom element IS the handle — its exposed methods are public
// element methods.
const el = document.querySelector('rozie-waveform');
el.playPause();
const dur = el.getDuration();
```

| Method | Description |
| --- | --- |
| `play` | Start playback. |
| `pause` | Pause playback. |
| `playPause` | Toggle between play and pause. |
| `stop` | Stop playback and return the cursor to the start. |
| `seekTo` | Seek to a relative position — `seekTo(progress)` where `progress` is `0`–`1`. |
| `setTime` | Seek to an absolute position in seconds — `setTime(seconds)`. |
| `setVolume` | Set the playback volume — `setVolume(v)` where `v` is `0`–`1`. |
| `setPlaybackRate` | Set the playback speed multiplier — `setPlaybackRate(rate)`. |
| `setZoom` | Set the zoom level in pixels-per-second — `setZoom(pxPerSec)`. |
| `load` | Load a new audio source URL — `load(url)`. |
| `isPlaying` | Return whether audio is currently playing (`boolean`). |
| `getDuration` | Return the total duration in seconds (`0` before the audio is ready). |
| `getCurrentTime` | Return the current playback position in seconds. |
| `getWaveSurfer` | Return the underlying wavesurfer instance for direct API access (the engine escape hatch). Null before mount. |
| `addRegion` | Add a region imperatively — `addRegion({ start, end?, id?, content?, color?, drag?, resize? })`. Returns the created engine Region. Requires the `regions` array to have registered the plugin. Null when regions are disabled. |
| `clearRegions` | Remove all regions. |
| `getRegions` | Return the live engine Region objects (empty array when regions are disabled). |
