import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { clsx, useControllableState } from '@rozie/runtime-react';
import './Waveform.css';
// Default import is `WaveSurfer` (≠ the component name `Waveform`, so no import⇄
// component collision — Cropper had to alias; we don't). Plugin factories are
// separate v7 entry points.
import WaveSurfer from 'wavesurfer.js';
import TimelinePlugin from 'wavesurfer.js/plugins/timeline';
import HoverPlugin from 'wavesurfer.js/plugins/hover';
import RegionsPlugin from 'wavesurfer.js/plugins/regions';

// null-let so the bundled-leaf typeNeutralize pass annotates it `any`: the engine's
// strict WaveSurferOptions/return types don't match the loosely-typed .rozie props,
// and (per the engine-wrapper recipe) `ws` must be TOP-LEVEL — the Solid emitter
// splits $onMount into onMount(...) + onCleanup(...), so a mount-local `let` would
// be out of scope in teardown (TS2304).

interface WaveformProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'src' | 'peaks' | 'duration' | 'height' | 'waveColor' | 'progressColor' | 'cursorColor' | 'cursorWidth' | 'barWidth' | 'barGap' | 'barRadius' | 'minPxPerSec' | 'volume' | 'playbackRate' | 'autoplay' | 'normalizeAmplitude' | 'hideScrollbar' | 'disableInteraction' | 'disableDragToSeek' | 'timeline' | 'hover' | 'hoverColor' | 'regions' | 'defaultRegions' | 'onRegionsChange' | 'dragToCreateRegions' | 'regionColor' | 'options' | 'currentTime' | 'defaultCurrentTime' | 'onCurrentTimeChange' | 'cspNonce' | 'onRegionCreated' | 'onRegionUpdated' | 'onRegionRemoved' | 'onRegionClicked' | 'onRegionIn' | 'onRegionOut' | 'onReady' | 'onPlaying' | 'onPaused' | 'onFinished' | 'onTimeupdate' | 'onSeeking' | 'onInteraction' | 'onLoading' | 'onError' | 'children' | 'dangerouslySetInnerHTML'> {
  /**
   * The audio URL the waveform loads. Bound at construction and reconciled at runtime — changing it calls the engine `load(url)`.
   * @example
   * <Waveform src={audioUrl} currentTime={time} onCurrentTimeChange={setTime} />
   */
  src?: (string) | null;
  /**
   * Pre-computed waveform peaks (an array of channel sample arrays, or a single `number[]`). Renders the waveform without downloading or decoding audio — pair with `duration`. Construction-only.
   */
  peaks?: unknown;
  /**
   * The audio duration in seconds. Required alongside `peaks` when rendering without a decodable `src` (the timeline/ruler and region positions are derived from it). Construction-only.
   */
  duration?: (number) | null;
  /**
   * The waveform height in pixels. Reconciled at runtime via `setOptions`.
   */
  height?: number;
  /**
   * The color of the unplayed portion of the waveform. Reconciled at runtime via `setOptions`.
   */
  waveColor?: string;
  /**
   * The color of the played (progress) portion of the waveform. Reconciled at runtime via `setOptions`.
   */
  progressColor?: string;
  /**
   * The color of the playback cursor. Reconciled at runtime via `setOptions`.
   */
  cursorColor?: string;
  /**
   * The width of the playback cursor in pixels. Reconciled at runtime via `setOptions`.
   */
  cursorWidth?: number;
  /**
   * Draw the waveform as bars of this pixel width. `null` (default) renders a continuous waveform. Reconciled at runtime via `setOptions`.
   */
  barWidth?: (unknown) | null;
  /**
   * The pixel gap between bars (when `barWidth` is set). Reconciled at runtime via `setOptions`.
   */
  barGap?: (unknown) | null;
  /**
   * The corner radius of bars (when `barWidth` is set). Reconciled at runtime via `setOptions`.
   */
  barRadius?: (unknown) | null;
  /**
   * The minimum pixels-per-second zoom level. Reconciled at runtime via `zoom`.
   */
  minPxPerSec?: number;
  /**
   * Playback volume (`0`–`1`). Reconciled at runtime via `setVolume`.
   */
  volume?: number;
  /**
   * Playback speed multiplier. Reconciled at runtime via `setPlaybackRate`.
   */
  playbackRate?: number;
  /**
   * Begin playback as soon as the audio is ready. Construction-only.
   */
  autoplay?: boolean;
  /**
   * Normalize the waveform by its largest peak (wavesurfer's `normalize` option). Reconciled at runtime via `setOptions`.
   */
  normalizeAmplitude?: boolean;
  /**
   * Hide the horizontal scrollbar when the waveform is zoomed wider than its container. Construction-only.
   */
  hideScrollbar?: boolean;
  /**
   * Disable click/seek interaction with the waveform (the engine defaults to interactive). Construction-only.
   */
  disableInteraction?: boolean;
  /**
   * Disable drag-to-seek across the waveform (the engine defaults to drag-seekable). Construction-only.
   */
  disableDragToSeek?: boolean;
  /**
   * Render a time-ruler beneath the waveform (the wavesurfer Timeline plugin). Live-toggleable — registers/unregisters on the running engine, no remount.
   */
  timeline?: boolean;
  /**
   * Show a hover cursor with a time label as the pointer moves over the waveform (the wavesurfer Hover plugin). Live-toggleable — registers/unregisters on the running engine, no remount.
   */
  hover?: boolean;
  /**
   * The line color of the Hover plugin cursor (only applies when `hover` is enabled). Read/applied when the Hover plugin is (re-)created — not live on an already-registered instance.
   */
  hoverColor?: (string) | null;
  /**
   * The interactive regions as an array of `{ id?, start, end?, content?, color?, drag?, resize? }`. Providing an array (even empty) registers the Regions plugin — at construction if it's already an array, or lazily the first time `regions` transitions from `null`/`undefined` to an array. Two-way (`model: true`): user create / drag / resize / remove writes the updated array back (round-trip-guarded); a consumer write reconciles the live regions (add / update / remove by `id`).
   */
  regions?: unknown;
  defaultRegions?: unknown;
  onRegionsChange?: (regions: unknown) => void;
  /**
   * Allow drawing new regions by dragging over empty waveform space (Regions plugin `enableDragSelection`). Requires `regions` to be an array. Read/applied when the Regions plugin is (re-)created — not live on an already-registered instance.
   */
  dragToCreateRegions?: boolean;
  /**
   * Default fill color for drag-created regions (only applies when `dragToCreateRegions` is on). Read/applied when the Regions plugin is (re-)created — not live on an already-registered instance.
   */
  regionColor?: (string) | null;
  /**
   * Raw wavesurfer `WaveSurferOptions` passthrough — spread into `WaveSurfer.create()` before the curated keys (explicit props win). Use it for any v7 option not surfaced as a first-class prop (`sampleRate`, `mediaControls`, `splitChannels`, `barHeight`, …).
   */
  options?: Record<string, any>;
  /**
   * The current playback position in seconds. The lone two-way `model: true` prop: playback writes the live position back on every `timeupdate` (round-trip-guarded so a programmatic write does not ping-pong), and a consumer write seeks the engine via `setTime`.
   */
  currentTime?: unknown;
  defaultCurrentTime?: unknown;
  onCurrentTimeChange?: (currentTime: unknown) => void;
  /**
   * The page's CSP nonce, passed to wavesurfer's `cspNonce` option so the style element wavesurfer injects into its shadow root at runtime carries it. **Required under a strict Content Security Policy** (`style-src` without `'unsafe-inline'`): without a nonce the browser refuses that element and the waveform is unstyled. Empty (the default) adds no nonce. Read once when the player is created; changing it later has no effect.
   */
  cspNonce?: string;
  onRegionCreated?: (...args: any[]) => void;
  onRegionUpdated?: (...args: any[]) => void;
  onRegionRemoved?: (...args: any[]) => void;
  onRegionClicked?: (...args: any[]) => void;
  onRegionIn?: (...args: any[]) => void;
  onRegionOut?: (...args: any[]) => void;
  onReady?: (...args: any[]) => void;
  onPlaying?: (...args: any[]) => void;
  onPaused?: (...args: any[]) => void;
  onFinished?: (...args: any[]) => void;
  onTimeupdate?: (...args: any[]) => void;
  onSeeking?: (...args: any[]) => void;
  onInteraction?: (...args: any[]) => void;
  onLoading?: (...args: any[]) => void;
  onError?: (...args: any[]) => void;
}

export interface WaveformHandle {
  play: (...args: any[]) => any;
  pause: (...args: any[]) => any;
  playPause: (...args: any[]) => any;
  stop: (...args: any[]) => any;
  seekTo: (...args: any[]) => any;
  setTime: (...args: any[]) => any;
  setVolume: (...args: any[]) => any;
  setPlaybackRate: (...args: any[]) => any;
  setZoom: (...args: any[]) => any;
  load: (...args: any[]) => any;
  isPlaying: (...args: any[]) => any;
  getDuration: (...args: any[]) => any;
  getCurrentTime: (...args: any[]) => any;
  getWaveSurfer: (...args: any[]) => any;
  addRegion: (...args: any[]) => any;
  clearRegions: (...args: any[]) => any;
  getRegions: (...args: any[]) => any;
}

const Waveform = forwardRef<WaveformHandle, WaveformProps>(function Waveform(_props: WaveformProps, ref): JSX.Element {
  const __defaultOptions = useState(() => (() => ({}))())[0];
  const props: Omit<WaveformProps, 'src' | 'peaks' | 'duration' | 'height' | 'waveColor' | 'progressColor' | 'cursorColor' | 'cursorWidth' | 'barWidth' | 'barGap' | 'barRadius' | 'minPxPerSec' | 'volume' | 'playbackRate' | 'autoplay' | 'normalizeAmplitude' | 'hideScrollbar' | 'disableInteraction' | 'disableDragToSeek' | 'timeline' | 'hover' | 'hoverColor' | 'dragToCreateRegions' | 'regionColor' | 'options' | 'cspNonce'> & { src: (string) | null; peaks: (unknown) | undefined; duration: (number) | null; height: number; waveColor: string; progressColor: string; cursorColor: string; cursorWidth: number; barWidth: (unknown) | null; barGap: (unknown) | null; barRadius: (unknown) | null; minPxPerSec: number; volume: number; playbackRate: number; autoplay: boolean; normalizeAmplitude: boolean; hideScrollbar: boolean; disableInteraction: boolean; disableDragToSeek: boolean; timeline: boolean; hover: boolean; hoverColor: (string) | null; dragToCreateRegions: boolean; regionColor: (string) | null; options: Record<string, any>; cspNonce: string } = {
    ..._props,
    src: _props.src ?? null,
    peaks: _props.peaks ?? undefined,
    duration: _props.duration ?? null,
    height: _props.height ?? 128,
    waveColor: _props.waveColor ?? '#8a2be2',
    progressColor: _props.progressColor ?? '#5a189a',
    cursorColor: _props.cursorColor ?? '#333333',
    cursorWidth: _props.cursorWidth ?? 1,
    barWidth: _props.barWidth ?? null,
    barGap: _props.barGap ?? null,
    barRadius: _props.barRadius ?? null,
    minPxPerSec: _props.minPxPerSec ?? 1,
    volume: _props.volume ?? 1,
    playbackRate: _props.playbackRate ?? 1,
    autoplay: _props.autoplay ?? false,
    normalizeAmplitude: _props.normalizeAmplitude ?? false,
    hideScrollbar: _props.hideScrollbar ?? false,
    disableInteraction: _props.disableInteraction ?? false,
    disableDragToSeek: _props.disableDragToSeek ?? false,
    timeline: _props.timeline ?? false,
    hover: _props.hover ?? false,
    hoverColor: _props.hoverColor ?? null,
    dragToCreateRegions: _props.dragToCreateRegions ?? false,
    regionColor: _props.regionColor ?? null,
    options: _props.options ?? __defaultOptions,
    cspNonce: _props.cspNonce ?? '',
  };
  const attrs: Record<string, unknown> = (() => {
    const { src, peaks, duration, height, waveColor, progressColor, cursorColor, cursorWidth, barWidth, barGap, barRadius, minPxPerSec, volume, playbackRate, autoplay, normalizeAmplitude, hideScrollbar, disableInteraction, disableDragToSeek, timeline, hover, hoverColor, regions, dragToCreateRegions, regionColor, options, currentTime, cspNonce, defaultValue, onRegionsChange, defaultRegions, onCurrentTimeChange, defaultCurrentTime, onRegionCreated, onRegionUpdated, onRegionRemoved, onRegionClicked, onRegionIn, onRegionOut, onReady, onPlaying, onPaused, onFinished, onTimeupdate, onSeeking, onInteraction, onLoading, onError, ...rest } = _props as WaveformProps & Record<string, unknown>;
    void src; void peaks; void duration; void height; void waveColor; void progressColor; void cursorColor; void cursorWidth; void barWidth; void barGap; void barRadius; void minPxPerSec; void volume; void playbackRate; void autoplay; void normalizeAmplitude; void hideScrollbar; void disableInteraction; void disableDragToSeek; void timeline; void hover; void hoverColor; void regions; void dragToCreateRegions; void regionColor; void options; void currentTime; void cspNonce; void defaultValue; void onRegionsChange; void defaultRegions; void onCurrentTimeChange; void defaultCurrentTime; void onRegionCreated; void onRegionUpdated; void onRegionRemoved; void onRegionClicked; void onRegionIn; void onRegionOut; void onReady; void onPlaying; void onPaused; void onFinished; void onTimeupdate; void onSeeking; void onInteraction; void onLoading; void onError;
    return rest;
  })();
  const timelinePlugin = useRef<any>(null);
  const hoverPlugin = useRef<any>(null);
  const regionsPlugin = useRef<any>(null);
  const ws = useRef<any>(null);
  const wsReady = useRef(false);
  const regionsReady = useRef(false);
  const reconciling = useRef(false);
  const [regions, setRegions] = useControllableState({
    value: props.regions,
    defaultValue: props.defaultRegions ?? undefined,
    onValueChange: props.onRegionsChange,
  });
  const [currentTime, setCurrentTime] = useControllableState({
    value: props.currentTime,
    defaultValue: props.defaultCurrentTime ?? undefined,
    onValueChange: props.onCurrentTimeChange,
  });
  const _onErrorRef = useRef(props.onError);
  _onErrorRef.current = props.onError;
  const _onFinishedRef = useRef(props.onFinished);
  _onFinishedRef.current = props.onFinished;
  const _onInteractionRef = useRef(props.onInteraction);
  _onInteractionRef.current = props.onInteraction;
  const _onLoadingRef = useRef(props.onLoading);
  _onLoadingRef.current = props.onLoading;
  const _onPausedRef = useRef(props.onPaused);
  _onPausedRef.current = props.onPaused;
  const _onPlayingRef = useRef(props.onPlaying);
  _onPlayingRef.current = props.onPlaying;
  const _onReadyRef = useRef(props.onReady);
  _onReadyRef.current = props.onReady;
  const _onRegionClickedRef = useRef(props.onRegionClicked);
  _onRegionClickedRef.current = props.onRegionClicked;
  const _onRegionCreatedRef = useRef(props.onRegionCreated);
  _onRegionCreatedRef.current = props.onRegionCreated;
  const _onRegionInRef = useRef(props.onRegionIn);
  _onRegionInRef.current = props.onRegionIn;
  const _onRegionOutRef = useRef(props.onRegionOut);
  _onRegionOutRef.current = props.onRegionOut;
  const _onRegionRemovedRef = useRef(props.onRegionRemoved);
  _onRegionRemovedRef.current = props.onRegionRemoved;
  const _onRegionUpdatedRef = useRef(props.onRegionUpdated);
  _onRegionUpdatedRef.current = props.onRegionUpdated;
  const _onSeekingRef = useRef(props.onSeeking);
  _onSeekingRef.current = props.onSeeking;
  const _onTimeupdateRef = useRef(props.onTimeupdate);
  _onTimeupdateRef.current = props.onTimeupdate;
  const container = useRef<HTMLDivElement | null>(null);
  const _watch0Seen = useRef<unknown[] | null>(null);
  const _watch1Seen = useRef<unknown[] | null>(null);
  const _watch2Seen = useRef<unknown[] | null>(null);
  const _watch3Seen = useRef<unknown[] | null>(null);
  const _watch4Seen = useRef<unknown[] | null>(null);
  const _watch5Seen = useRef<unknown[] | null>(null);
  const _watch6Seen = useRef<unknown[] | null>(null);
  const _watch7Seen = useRef<unknown[] | null>(null);
  const _watch8Seen = useRef<unknown[] | null>(null);
  const _watch9Seen = useRef<unknown[] | null>(null);
  const _watch10Seen = useRef<unknown[] | null>(null);
  const _watch11Seen = useRef<unknown[] | null>(null);
  const _watch12Seen = useRef<unknown[] | null>(null);
  const _watch13Seen = useRef<unknown[] | null>(null);
  const _watch14Seen = useRef<unknown[] | null>(null);
  const _watch15Seen = useRef<unknown[] | null>(null);
  const _watch16Seen = useRef<unknown[] | null>(null);

  // timelinePlugin / hoverPlugin (live plugin-presence toggling) — top-level so
  // the $watch(timeline)/$watch(hover) blocks below can register/unregister them
  // on the running engine. wsReady tracks "the engine has decoded audio and
  // fired `ready`", independent of whether a regions plugin exists — it gates
  // the rare async-window lazy-registration case in the `ready` handler below.
  // Regions plugin instance + its two guards (all top-level for the Solid teardown
  // scope, same reason as `ws`). `regionsReady` gates the reconcile until the audio
  // is decoded (addRegion needs a known duration). `reconciling` is the re-entrancy
  // guard: while a controlled reconcile mutates the engine, the region-event
  // handlers must NOT emit or write back (that would fight the incoming update) —
  // only genuine USER edits (outside reconcile) drive the model + emits.
  // null-let so the bundled-leaf typeNeutralize pass annotates it `any`: the engine's
  // strict WaveSurferOptions/return types don't match the loosely-typed .rozie props,
  // and (per the engine-wrapper recipe) `ws` must be TOP-LEVEL — the Solid emitter
  // splits $onMount into onMount(...) + onCleanup(...), so a mount-local `let` would
  // be out of scope in teardown (TS2304).

  // Serialize an engine Region to the plain descriptor shape the two-way `regions`
  // model carries. Pure (no sigils) — safe at top level.
  function serializeRegion(r: any) {
    return {
      id: r.id,
      start: r.start,
      end: r.end,
      color: r.color,
      content: r.content && r.content.textContent ? r.content.textContent : undefined,
      drag: r.drag,
      resize: r.resize
    };
  }

  // Value-equality guard (by id + rounded start/end) that stops the
  // user-edit → writeback → $model.regions → $watch → reconcile loop from
  // oscillating (the Cropper `sameData` idiom, generalized to a list).
  function sameRegions(list: any, engineRegions: any) {
    if (!Array.isArray(list) || list.length !== engineRegions.length) return false;
    const key = (r: any) => `${r.id}:${Math.round((r.start ?? 0) * 1000)}:${Math.round((r.end ?? 0) * 1000)}`;
    const a = list.map(key).sort();
    const b = engineRegions.map(key).sort();
    return a.every((k: any, i: any) => k === b[i]);
  }

  // Push the live engine regions back into the two-way `regions` model (serialized).
  // No-op while `reconciling` — a controlled update must not echo back onto itself.
  function writeBackRegions() {
    if (!regionsPlugin.current || reconciling.current) return;
    setRegions(regionsPlugin.current.getRegions().map(serializeRegion));
  }

  // Reconcile the live engine regions to match a consumer-provided descriptor list:
  // update-by-id, add the new, remove the missing. Guarded by `reconciling` so the
  // add/remove/setOptions calls don't trigger writeBackRegions mid-flight. If any
  // region was added WITHOUT a consumer id, echo the engine state (now carrying the
  // assigned ids) back once so the two-way binding gains them.
  function reconcileRegions(list: any) {
    if (!regionsPlugin.current || !Array.isArray(list)) return;
    const current = regionsPlugin.current.getRegions();
    if (sameRegions(list, current)) return;
    reconciling.current = true;
    let addedWithoutId = false;
    // Build the id→region map with a no-arg `new Map()` (infers Map<any, any>) — a
    // `new Map(current.map(...))` over the `any`-typed engine list infers
    // Map<unknown, unknown>, so `.setOptions` would fail the strict leaf typecheck.
    const byId = new Map();
    for (const r of current as any) byId.set(r.id, r);
    const keep = new Set();
    for (const desc of list as any) {
      if (!desc || typeof desc.start !== 'number') continue;
      if (desc.id != null && byId.has(desc.id)) {
        byId.get(desc.id).setOptions({
          start: desc.start,
          end: desc.end,
          color: desc.color,
          drag: desc.drag,
          resize: desc.resize,
          content: desc.content
        });
        keep.add(desc.id);
      } else {
        const created = regionsPlugin.current.addRegion({
          id: desc.id,
          start: desc.start,
          end: desc.end,
          color: desc.color,
          content: desc.content,
          drag: desc.drag,
          resize: desc.resize
        });
        keep.add(created.id);
        if (desc.id == null) addedWithoutId = true;
      }
    }
    for (const r of current as any) {
      if (!keep.has(r.id)) r.remove();
    }
    reconciling.current = false;
    if (addedWithoutId) writeBackRegions();
  }

  // Attach the 6 region-event listeners to a live RegionsPlugin instance — shared
  // by the construction-time path (buildWaveSurfer) and the lazy path
  // (ensureRegionsPlugin) so both register identical behavior through one code
  // path. Each writeback/emit is a no-op during a controlled reconcile (the
  // `reconciling` guard) so a programmatic add/update/remove does not echo back
  // or double-emit; only genuine user gestures (drag-create, drag/resize,
  // delete) drive the model + emits.
  function wireRegionsPluginEvents(plugin: any) {
    plugin.on('region-created', (region: any) => {
      if (reconciling.current) return;
      _onRegionCreatedRef.current && _onRegionCreatedRef.current(serializeRegion(region));
      writeBackRegions();
    });
    plugin.on('region-updated', (region: any) => {
      if (reconciling.current) return;
      _onRegionUpdatedRef.current && _onRegionUpdatedRef.current(serializeRegion(region));
      writeBackRegions();
    });
    plugin.on('region-removed', (region: any) => {
      if (reconciling.current) return;
      _onRegionRemovedRef.current && _onRegionRemovedRef.current(serializeRegion(region));
      writeBackRegions();
    });
    plugin.on('region-clicked', (region: any) => {
      _onRegionClickedRef.current && _onRegionClickedRef.current(serializeRegion(region));
    });
    // Playback entered/left a region — pure notifications (no writeback), so they
    // fire regardless of the reconcile guard. The events for active-segment
    // highlighting, transcript/karaoke sync, and loop-a-region.
    plugin.on('region-in', (region: any) => {
      _onRegionInRef.current && _onRegionInRef.current(serializeRegion(region));
    });
    plugin.on('region-out', (region: any) => {
      _onRegionOutRef.current && _onRegionOutRef.current(serializeRegion(region));
    });
  }

  // Lazily register the Regions plugin on the LIVE engine (idempotent — a no-op
  // if it already exists or the engine isn't built yet). Shared by the `ready`
  // handler's async-window catch-up and the $watch(regions) transition-to-array
  // path, so `regions` flipping from null/undefined to an array after mount
  // registers the plugin without a remount.
  function ensureRegionsPlugin() {
    if (regionsPlugin.current || !ws.current) return regionsPlugin.current;
    regionsPlugin.current = RegionsPlugin.create();
    ws.current.registerPlugin(regionsPlugin.current);
    wireRegionsPluginEvents(regionsPlugin.current);
    if (props.dragToCreateRegions) {
      regionsPlugin.current.enableDragSelection({
        color: props.regionColor ?? undefined
      });
    }
    return regionsPlugin.current;
  }

  // Build the engine. The whole config object is untyped (ws is `any`) so the
  // constructor's options + event-callback params are unchecked against wavesurfer's
  // strict types (the Cropper buildCropper idiom).
  const buildWaveSurfer = useCallback(() => {
    let plugins = [];
    plugins = [];
    if (props.timeline) {
      timelinePlugin.current = TimelinePlugin.create();
      plugins.push(timelinePlugin.current);
    }
    if (props.hover) {
      hoverPlugin.current = HoverPlugin.create({
        lineColor: props.hoverColor ?? undefined
      });
      plugins.push(hoverPlugin.current);
    }
    // Regions plugin is registered when `regions` is an array (even empty).
    regionsPlugin.current = null;
    if (Array.isArray(regions)) {
      regionsPlugin.current = RegionsPlugin.create();
      plugins.push(regionsPlugin.current);
    }
    let cfg: any = null;
    cfg = {
      ...props.options,
      container: container.current,
      url: props.src ?? undefined,
      height: props.height,
      waveColor: props.waveColor,
      progressColor: props.progressColor,
      cursorColor: props.cursorColor,
      cursorWidth: props.cursorWidth,
      barWidth: props.barWidth ?? undefined,
      barGap: props.barGap ?? undefined,
      barRadius: props.barRadius ?? undefined,
      minPxPerSec: props.minPxPerSec,
      autoplay: props.autoplay,
      normalize: props.normalizeAmplitude,
      hideScrollbar: props.hideScrollbar,
      interact: !props.disableInteraction,
      dragToSeek: !props.disableDragToSeek,
      plugins: plugins
    };
    // peaks/duration override the `options` bag ONLY when actually provided —
    // assigning `undefined` unconditionally would clobber a caller's options.peaks.
    // CSP nonce for wavesurfer's injected shadow-root style element (D-9); only when provided so a
    // nonce given through the `options` bag is not clobbered.
    if (props.cspNonce) cfg.cspNonce = props.cspNonce;
    if (props.peaks != null) cfg.peaks = props.peaks;
    if (props.duration != null) cfg.duration = props.duration;
    ws.current = WaveSurfer.create(cfg);

    // ── engine events → emits + the two-way currentTime writeback ──────────────
    ws.current.on('ready', (duration: any) => {
      wsReady.current = true;
      // Rare async-window catch-up: `regions` became an array between mount and
      // `ready` firing, before `wsReady` was true, so the $watch(regions) lazy
      // path below couldn't gate on it yet. ensureRegionsPlugin is idempotent.
      if (Array.isArray(regions)) ensureRegionsPlugin();
      // Regions can only be placed once the duration is known — do the initial
      // reconcile + drag-selection wiring here, then open the gate for prop-driven
      // reconciles. ($watch is lazy, so it never fires at mount; this is the only
      // place initial regions get added.)
      if (regionsPlugin.current) {
        regionsReady.current = true;
        if (props.dragToCreateRegions) {
          regionsPlugin.current.enableDragSelection({
            color: props.regionColor ?? undefined
          });
        }
        reconcileRegions(regions);
      }
      _onReadyRef.current && _onReadyRef.current(duration);
    });
    ws.current.on('play', () => _onPlayingRef.current && _onPlayingRef.current());
    ws.current.on('pause', () => _onPausedRef.current && _onPausedRef.current());
    ws.current.on('finish', () => _onFinishedRef.current && _onFinishedRef.current());
    ws.current.on('timeupdate', (t: any) => {
      // Echo the live position into the two-way model, then emit. The reverse
      // $watch below is value-equality-guarded, so this write does not loop.
      setCurrentTime(t);
      _onTimeupdateRef.current && _onTimeupdateRef.current(t);
    });
    ws.current.on('seeking', (t: any) => _onSeekingRef.current && _onSeekingRef.current(t));
    ws.current.on('interaction', (t: any) => _onInteractionRef.current && _onInteractionRef.current(t));
    ws.current.on('loading', (percent: any) => _onLoadingRef.current && _onLoadingRef.current(percent));
    ws.current.on('error', (err: any) => _onErrorRef.current && _onErrorRef.current(err));

    // ── regions plugin events ───────────────────────────────────────────────────
    // Shared with the lazy ensureRegionsPlugin() path so construction-time and
    // lazy registration wire identical listener behavior through one function.
    if (regionsPlugin.current) wireRegionsPluginEvents(regionsPlugin.current);
  }, [ensureRegionsPlugin, props.autoplay, props.barGap, props.barRadius, props.barWidth, props.cspNonce, props.cursorColor, props.cursorWidth, props.disableDragToSeek, props.disableInteraction, props.dragToCreateRegions, props.duration, props.height, props.hideScrollbar, props.hover, props.hoverColor, props.minPxPerSec, props.normalizeAmplitude, props.options, props.peaks, props.progressColor, props.regionColor, props.src, props.timeline, props.waveColor, reconcileRegions, regions, setCurrentTime, wireRegionsPluginEvents]);
  // ─── imperative handle (Phase 21 $expose) ────────────────────────────────────
  // Collision-clear across all six targets: canonical media verbs play/pause/
  // playPause kept (the emits were renamed playing/paused/finished to dodge ROZ121);
  // no setCurrentTime (React model auto-setter, ROZ524 — use setTime); no Lit
  // reserved lifecycle name (update/render/firstUpdated/updated/willUpdate/requestUpdate).
  function play() {
    if (ws.current) ws.current.play();
  }
  function pause() {
    if (ws.current) ws.current.pause();
  }
  function playPause() {
    if (ws.current) ws.current.playPause();
  }
  function stop() {
    if (ws.current) ws.current.stop();
  }
  function seekTo(progress: any) {
    if (ws.current) ws.current.seekTo(progress);
  }
  function setTime(seconds: any) {
    if (ws.current) ws.current.setTime(seconds);
  }
  function setVolume(v: any) {
    if (ws.current) ws.current.setVolume(v);
  }
  function setPlaybackRate(rate: any) {
    if (ws.current) ws.current.setPlaybackRate(rate);
  }
  function setZoom(pxPerSec: any) {
    if (ws.current) ws.current.zoom(pxPerSec);
  }
  function load(url: any) {
    if (ws.current) ws.current.load(url);
  }
  function isPlaying() {
    return ws.current ? ws.current.isPlaying() : false;
  }
  function getDuration() {
    return ws.current ? ws.current.getDuration() : 0;
  }
  function getCurrentTime() {
    return ws.current ? ws.current.getCurrentTime() : 0;
  }
  function getWaveSurfer() {
    return ws.current;
  }
  // Regions imperative surface (active only when the `regions` array registered the
  // plugin). `addRegion` returns the created engine Region; NO `setRegions` verb
  // (the React `regions`-model auto-setter, ROZ524 — drive the list via the two-way
  // binding instead).
  function addRegion(opts: any) {
    return regionsPlugin.current ? regionsPlugin.current.addRegion(opts) : null;
  }
  function clearRegions() {
    if (regionsPlugin.current) regionsPlugin.current.clearRegions();
  }
  function getRegions() {
    return regionsPlugin.current ? regionsPlugin.current.getRegions() : [];
  }

  const _buildWaveSurferRef = useRef(buildWaveSurfer);
  _buildWaveSurferRef.current = buildWaveSurfer;
  useEffect(() => {
    // $refs read ONLY here (ROZ123). The container is the engine's attach target.
    _buildWaveSurferRef.current();
    return () => {
      if (ws.current) ws.current.destroy();
    };
  }, []);
  useEffect(() => {
    const _watch0Cur = [props.src];
    const _watch0Prev = _watch0Seen.current;
    _watch0Seen.current = _watch0Cur;
    if (_watch0Prev === null || _watch0Cur.every((_v, _i) => Object.is(_v, _watch0Prev[_i]))) return;
    const v = props.src;
    if (ws.current && typeof v === 'string' && v) ws.current.load(v);
  }, [props.src]);
  useEffect(() => {
    const _watch1Cur = [props.height];
    const _watch1Prev = _watch1Seen.current;
    _watch1Seen.current = _watch1Cur;
    if (_watch1Prev === null || _watch1Cur.every((_v, _i) => Object.is(_v, _watch1Prev[_i]))) return;
    const v = props.height;
    if (ws.current) ws.current.setOptions({
      height: v
    });
  }, [props.height]);
  useEffect(() => {
    const _watch2Cur = [props.waveColor];
    const _watch2Prev = _watch2Seen.current;
    _watch2Seen.current = _watch2Cur;
    if (_watch2Prev === null || _watch2Cur.every((_v, _i) => Object.is(_v, _watch2Prev[_i]))) return;
    const v = props.waveColor;
    if (ws.current) ws.current.setOptions({
      waveColor: v
    });
  }, [props.waveColor]);
  useEffect(() => {
    const _watch3Cur = [props.progressColor];
    const _watch3Prev = _watch3Seen.current;
    _watch3Seen.current = _watch3Cur;
    if (_watch3Prev === null || _watch3Cur.every((_v, _i) => Object.is(_v, _watch3Prev[_i]))) return;
    const v = props.progressColor;
    if (ws.current) ws.current.setOptions({
      progressColor: v
    });
  }, [props.progressColor]);
  useEffect(() => {
    const _watch4Cur = [props.cursorColor];
    const _watch4Prev = _watch4Seen.current;
    _watch4Seen.current = _watch4Cur;
    if (_watch4Prev === null || _watch4Cur.every((_v, _i) => Object.is(_v, _watch4Prev[_i]))) return;
    const v = props.cursorColor;
    if (ws.current) ws.current.setOptions({
      cursorColor: v
    });
  }, [props.cursorColor]);
  useEffect(() => {
    const _watch5Cur = [props.cursorWidth];
    const _watch5Prev = _watch5Seen.current;
    _watch5Seen.current = _watch5Cur;
    if (_watch5Prev === null || _watch5Cur.every((_v, _i) => Object.is(_v, _watch5Prev[_i]))) return;
    const v = props.cursorWidth;
    if (ws.current) ws.current.setOptions({
      cursorWidth: v
    });
  }, [props.cursorWidth]);
  useEffect(() => {
    const _watch6Cur = [props.barWidth];
    const _watch6Prev = _watch6Seen.current;
    _watch6Seen.current = _watch6Cur;
    if (_watch6Prev === null || _watch6Cur.every((_v, _i) => Object.is(_v, _watch6Prev[_i]))) return;
    const v = props.barWidth;
    if (ws.current) ws.current.setOptions({
      barWidth: v ?? undefined
    });
  }, [props.barWidth]);
  useEffect(() => {
    const _watch7Cur = [props.barGap];
    const _watch7Prev = _watch7Seen.current;
    _watch7Seen.current = _watch7Cur;
    if (_watch7Prev === null || _watch7Cur.every((_v, _i) => Object.is(_v, _watch7Prev[_i]))) return;
    const v = props.barGap;
    if (ws.current) ws.current.setOptions({
      barGap: v ?? undefined
    });
  }, [props.barGap]);
  useEffect(() => {
    const _watch8Cur = [props.barRadius];
    const _watch8Prev = _watch8Seen.current;
    _watch8Seen.current = _watch8Cur;
    if (_watch8Prev === null || _watch8Cur.every((_v, _i) => Object.is(_v, _watch8Prev[_i]))) return;
    const v = props.barRadius;
    if (ws.current) ws.current.setOptions({
      barRadius: v ?? undefined
    });
  }, [props.barRadius]);
  useEffect(() => {
    const _watch9Cur = [props.normalizeAmplitude];
    const _watch9Prev = _watch9Seen.current;
    _watch9Seen.current = _watch9Cur;
    if (_watch9Prev === null || _watch9Cur.every((_v, _i) => Object.is(_v, _watch9Prev[_i]))) return;
    const v = props.normalizeAmplitude;
    if (ws.current) ws.current.setOptions({
      normalize: v
    });
  }, [props.normalizeAmplitude]);
  useEffect(() => {
    const _watch10Cur = [props.volume];
    const _watch10Prev = _watch10Seen.current;
    _watch10Seen.current = _watch10Cur;
    if (_watch10Prev === null || _watch10Cur.every((_v, _i) => Object.is(_v, _watch10Prev[_i]))) return;
    const v = props.volume;
    if (ws.current && typeof v === 'number') ws.current.setVolume(v);
  }, [props.volume]);
  useEffect(() => {
    const _watch11Cur = [props.playbackRate];
    const _watch11Prev = _watch11Seen.current;
    _watch11Seen.current = _watch11Cur;
    if (_watch11Prev === null || _watch11Cur.every((_v, _i) => Object.is(_v, _watch11Prev[_i]))) return;
    const v = props.playbackRate;
    if (ws.current && typeof v === 'number') ws.current.setPlaybackRate(v);
  }, [props.playbackRate]);
  useEffect(() => {
    const _watch12Cur = [props.minPxPerSec];
    const _watch12Prev = _watch12Seen.current;
    _watch12Seen.current = _watch12Cur;
    if (_watch12Prev === null || _watch12Cur.every((_v, _i) => Object.is(_v, _watch12Prev[_i]))) return;
    const v = props.minPxPerSec;
    if (ws.current && typeof v === 'number' && v > 0) ws.current.zoom(v);
  }, [props.minPxPerSec]);
  useEffect(() => {
    const _watch13Cur = [currentTime];
    const _watch13Prev = _watch13Seen.current;
    _watch13Seen.current = _watch13Cur;
    if (_watch13Prev === null || _watch13Cur.every((_v, _i) => Object.is(_v, _watch13Prev[_i]))) return;
    const v = currentTime;
    // Round-trip guard: skip if the incoming value already matches the engine
    // position (the timeupdate → $model → $watch echo), else seek.
    if (!ws.current || typeof v !== 'number') return;
    if (Math.abs(v - ws.current.getCurrentTime()) < 0.05) return;
    ws.current.setTime(v);
  }, [currentTime]);
  useEffect(() => {
    const _watch14Cur = [props.timeline];
    const _watch14Prev = _watch14Seen.current;
    _watch14Seen.current = _watch14Cur;
    if (_watch14Prev === null || _watch14Cur.every((_v, _i) => Object.is(_v, _watch14Prev[_i]))) return;
    const v = props.timeline;
    if (!ws.current) return;
    if (v && !timelinePlugin.current) {
      timelinePlugin.current = TimelinePlugin.create();
      ws.current.registerPlugin(timelinePlugin.current);
    } else if (!v && timelinePlugin.current) {
      ws.current.unregisterPlugin(timelinePlugin.current);
      timelinePlugin.current = null;
    }
  }, [props.timeline]);
  useEffect(() => {
    const _watch15Cur = [props.hover];
    const _watch15Prev = _watch15Seen.current;
    _watch15Seen.current = _watch15Cur;
    if (_watch15Prev === null || _watch15Cur.every((_v, _i) => Object.is(_v, _watch15Prev[_i]))) return;
    const v = props.hover;
    if (!ws.current) return;
    if (v && !hoverPlugin.current) {
      hoverPlugin.current = HoverPlugin.create({
        lineColor: props.hoverColor ?? undefined
      });
      ws.current.registerPlugin(hoverPlugin.current);
    } else if (!v && hoverPlugin.current) {
      ws.current.unregisterPlugin(hoverPlugin.current);
      hoverPlugin.current = null;
    }
  }, [props.hover]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch16Cur = [regions];
    const _watch16Prev = _watch16Seen.current;
    _watch16Seen.current = _watch16Cur;
    if (_watch16Prev === null || _watch16Cur.every((_v, _i) => Object.is(_v, _watch16Prev[_i]))) return;
    const list = regions;
    // Lazy registration: `regions` transitioned to an array after mount and the
    // plugin doesn't exist yet — register it now. If the engine has already
    // decoded audio (wsReady), open the reconcile gate immediately; otherwise
    // `ready`'s own catch-up (above) opens it once duration is known.
    if (Array.isArray(list) && !regionsPlugin.current && ws.current) {
      ensureRegionsPlugin();
      if (wsReady.current) regionsReady.current = true;
    }
    // Controlled reconcile of the live regions to match the incoming list.
    // Gated on `regionsReady` (duration known) and value-equality-guarded inside
    // reconcileRegions so a writeback echo doesn't loop.
    if (!regionsReady.current) return;
    reconcileRegions(list);
  }, [regions]); // eslint-disable-line react-hooks/exhaustive-deps

  const _rozieExposeRef = useRef({ play, pause, playPause, stop, seekTo, setTime, setVolume, setPlaybackRate, setZoom, load, isPlaying, getDuration, getCurrentTime, getWaveSurfer, addRegion, clearRegions, getRegions });
  _rozieExposeRef.current = { play, pause, playPause, stop, seekTo, setTime, setVolume, setPlaybackRate, setZoom, load, isPlaying, getDuration, getCurrentTime, getWaveSurfer, addRegion, clearRegions, getRegions };
  useImperativeHandle(ref, () => ({ play: (...args: Parameters<typeof play>): ReturnType<typeof play> => flushSync(() => _rozieExposeRef.current.play(...args)), pause: (...args: Parameters<typeof pause>): ReturnType<typeof pause> => flushSync(() => _rozieExposeRef.current.pause(...args)), playPause: (...args: Parameters<typeof playPause>): ReturnType<typeof playPause> => flushSync(() => _rozieExposeRef.current.playPause(...args)), stop: (...args: Parameters<typeof stop>): ReturnType<typeof stop> => flushSync(() => _rozieExposeRef.current.stop(...args)), seekTo: (...args: Parameters<typeof seekTo>): ReturnType<typeof seekTo> => flushSync(() => _rozieExposeRef.current.seekTo(...args)), setTime: (...args: Parameters<typeof setTime>): ReturnType<typeof setTime> => flushSync(() => _rozieExposeRef.current.setTime(...args)), setVolume: (...args: Parameters<typeof setVolume>): ReturnType<typeof setVolume> => flushSync(() => _rozieExposeRef.current.setVolume(...args)), setPlaybackRate: (...args: Parameters<typeof setPlaybackRate>): ReturnType<typeof setPlaybackRate> => flushSync(() => _rozieExposeRef.current.setPlaybackRate(...args)), setZoom: (...args: Parameters<typeof setZoom>): ReturnType<typeof setZoom> => flushSync(() => _rozieExposeRef.current.setZoom(...args)), load: (...args: Parameters<typeof load>): ReturnType<typeof load> => flushSync(() => _rozieExposeRef.current.load(...args)), isPlaying: (...args: Parameters<typeof isPlaying>): ReturnType<typeof isPlaying> => flushSync(() => _rozieExposeRef.current.isPlaying(...args)), getDuration: (...args: Parameters<typeof getDuration>): ReturnType<typeof getDuration> => flushSync(() => _rozieExposeRef.current.getDuration(...args)), getCurrentTime: (...args: Parameters<typeof getCurrentTime>): ReturnType<typeof getCurrentTime> => flushSync(() => _rozieExposeRef.current.getCurrentTime(...args)), getWaveSurfer: (...args: Parameters<typeof getWaveSurfer>): ReturnType<typeof getWaveSurfer> => flushSync(() => _rozieExposeRef.current.getWaveSurfer(...args)), addRegion: (...args: Parameters<typeof addRegion>): ReturnType<typeof addRegion> => flushSync(() => _rozieExposeRef.current.addRegion(...args)), clearRegions: (...args: Parameters<typeof clearRegions>): ReturnType<typeof clearRegions> => flushSync(() => _rozieExposeRef.current.clearRegions(...args)), getRegions: (...args: Parameters<typeof getRegions>): ReturnType<typeof getRegions> => flushSync(() => _rozieExposeRef.current.getRegions(...args)) }), []);

  return (
    <>
    <div ref={container} {...attrs} className={clsx("rozie-waveform", (attrs.className as string | undefined))} data-rozie-s-0b6fbb3a="" />
    </>
  );
});
export default Waveform;
