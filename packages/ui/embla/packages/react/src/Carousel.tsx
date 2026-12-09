import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { clsx, rozieAttr, rozieDisplay, useControllableState } from '@rozie/runtime-react';
import './Carousel.css';
import EmblaCarousel from 'embla-carousel';
import Autoplay from 'embla-carousel-autoplay';

// Top-level null-let (untyped → auto type-neutralized to `any`; React hoists it to
// useRef cleanly). Do NOT annotate to a concrete EmblaCarouselType.

interface SlideCtx { slide: any; index: any; }

interface ThumbCtx { slide: any; index: any; }

interface CarouselProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'slides' | 'loop' | 'align' | 'axis' | 'slidesToScroll' | 'dragFree' | 'draggable' | 'containScroll' | 'startIndex' | 'skipSnaps' | 'duration' | 'direction' | 'autoplay' | 'autoplayDelay' | 'dots' | 'arrows' | 'thumbnails' | 'plugins' | 'options' | 'selectedIndex' | 'defaultSelectedIndex' | 'onSelectedIndexChange' | 'onSelect' | 'onSettle' | 'onReInit' | 'onPointerDown' | 'renderSlide' | 'children' | 'renderThumb' | 'slots' | 'dangerouslySetInnerHTML'> {
  /**
   * Slide data for config-array mode (mode a): Rozie renders one `.rozie-embla__slide` per item, optionally via the scoped `slide` slot for custom markup. Optional — leave it unset and use the default slot (mode b) to drop slide DOM directly.
   * @example
   * <Carousel slides={['A', 'B', 'C']} selectedIndex={idx} onSelectedIndexChange={setIdx} />
   */
  slides?: any[];
  /**
   * Wrap from the last snap back to the first (the Embla `loop` option). Runtime-updatable — toggling it re-inits the engine.
   */
  loop?: boolean;
  /**
   * Snap alignment of slides within the viewport — one of `'start'`, `'center'`, or `'end'`. Runtime-updatable.
   */
  align?: string;
  /**
   * Scroll axis — `'x'` for a horizontal carousel or `'y'` for a vertical one. Runtime-updatable.
   */
  axis?: string;
  /**
   * Number of slides advanced per snap (the Embla `slidesToScroll` option). Runtime-updatable.
   */
  slidesToScroll?: number;
  /**
   * Enable momentum/free-scroll dragging with no hard snapping (the Embla `dragFree` option). Runtime-updatable.
   */
  dragFree?: boolean;
  /**
   * Enable pointer drag (mapped to the Embla `watchDrag` option — a Vue-clarity rename). Set `false` to disable dragging and leave only programmatic/arrow navigation. Runtime-updatable.
   */
  draggable?: boolean;
  /**
   * Edge-snap containment (the Embla `containScroll` option) — `''` (off), `'trimSnaps'`, or `'keepSnaps'`. Runtime-updatable.
   */
  containScroll?: string;
  /**
   * Initial snap index the carousel starts at (the Embla `startIndex` option). Init-only — to move after mount use the `scrollToIndex()` handle verb or the `selectedIndex` model.
   */
  startIndex?: number;
  /**
   * Allow a fast flick to skip intermediate snaps (the Embla `skipSnaps` option). Runtime-updatable.
   */
  skipSnaps?: boolean;
  /**
   * Scroll transition duration in Embla's relative unit (the `duration` option) — lower is snappier. Runtime-updatable.
   */
  duration?: number;
  /**
   * Text/scroll direction — `'ltr'` or `'rtl'` (the Embla `direction` option). Runtime-updatable.
   */
  direction?: string;
  /**
   * Mount the `embla-carousel-autoplay` plugin to auto-advance the carousel. Toggling it at runtime rebuilds the plugin set.
   */
  autoplay?: boolean;
  /**
   * Delay in milliseconds between auto-advances when `autoplay` is on. Runtime-updatable.
   */
  autoplayDelay?: number;
  /**
   * Show built-in dot pagination — one dot per scroll snap, the active snap highlighted, and clicking a dot scrolls to it. Opt-in, off by default.
   */
  dots?: boolean;
  /**
   * Show built-in prev/next arrow buttons overlaid on the viewport. The arrows disable at the ends unless `loop` is set. Opt-in, off by default.
   */
  arrows?: boolean;
  /**
   * Show a synced thumbnail strip below the carousel — its own Embla instance with one thumb per slide (config-array mode). Fill the `thumb` scoped slot for custom thumb content (falls back to the slide value). Clicking a thumb scrolls the main carousel; the main selection highlights and scrolls the active thumb. Opt-in, off by default.
   */
  thumbnails?: boolean;
  /**
   * Escape hatch — extra Embla plugins (Fade, Class Names, Wheel Gestures, …) appended verbatim after the built-in Autoplay plugin.
   */
  plugins?: any[];
  /**
   * Escape hatch — a raw `EmblaOptionsType` object spread last over the curated option props, so a consumer can override anything Embla supports.
   */
  options?: Record<string, any>;
  /**
   * The current scroll-snap index (two-way `r-model`). Dragging or scrolling writes the new index back (echo-guarded so a programmatic `scrollTo` does not ping-pong); a consumer write scrolls the carousel. Distinct from the `select` emit — a model prop must not share a name with an emit.
   * @example
   * <Carousel slides={items} selectedIndex={idx} onSelectedIndexChange={setIdx} />
   */
  selectedIndex?: number;
  defaultSelectedIndex?: number;
  onSelectedIndexChange?: (selectedIndex: number) => void;
  onSelect?: (...args: any[]) => void;
  onSettle?: (...args: any[]) => void;
  onReInit?: (...args: any[]) => void;
  onPointerDown?: (...args: any[]) => void;
  renderSlide?: (ctx: SlideCtx) => ReactNode;
  children?: ReactNode;
  renderThumb?: (ctx: ThumbCtx) => ReactNode;
  slots?: Record<string, () => import('react').ReactNode>;
}

export interface CarouselHandle {
  scrollNext: (...args: any[]) => any;
  scrollPrev: (...args: any[]) => any;
  scrollToIndex: (...args: any[]) => any;
  reInitCarousel: (...args: any[]) => any;
  canScrollNext: (...args: any[]) => any;
  canScrollPrev: (...args: any[]) => any;
  getSelectedIndex: (...args: any[]) => any;
  scrollSnapList: (...args: any[]) => any;
  scrollProgress: (...args: any[]) => any;
  slidesInView: (...args: any[]) => any;
  slidesNotInView: (...args: any[]) => any;
  previousScrollSnap: (...args: any[]) => any;
  getPlugins: (...args: any[]) => any;
  getInstance: (...args: any[]) => any;
}

const Carousel = forwardRef<CarouselHandle, CarouselProps>(function Carousel(_props: CarouselProps, ref): JSX.Element {
  const __defaultSlides = useState(() => (() => [])())[0];
  const __defaultPlugins = useState(() => (() => [])())[0];
  const __defaultOptions = useState(() => (() => ({}))())[0];
  const props: Omit<CarouselProps, 'slides' | 'loop' | 'align' | 'axis' | 'slidesToScroll' | 'dragFree' | 'draggable' | 'containScroll' | 'startIndex' | 'skipSnaps' | 'duration' | 'direction' | 'autoplay' | 'autoplayDelay' | 'dots' | 'arrows' | 'thumbnails' | 'plugins' | 'options'> & { slides: any[]; loop: boolean; align: string; axis: string; slidesToScroll: number; dragFree: boolean; draggable: boolean; containScroll: string; startIndex: number; skipSnaps: boolean; duration: number; direction: string; autoplay: boolean; autoplayDelay: number; dots: boolean; arrows: boolean; thumbnails: boolean; plugins: any[]; options: Record<string, any> } = {
    ..._props,
    slides: _props.slides ?? __defaultSlides,
    loop: _props.loop ?? false,
    align: _props.align ?? 'center',
    axis: _props.axis ?? 'x',
    slidesToScroll: _props.slidesToScroll ?? 1,
    dragFree: _props.dragFree ?? false,
    draggable: _props.draggable ?? true,
    containScroll: _props.containScroll ?? 'trimSnaps',
    startIndex: _props.startIndex ?? 0,
    skipSnaps: _props.skipSnaps ?? false,
    duration: _props.duration ?? 25,
    direction: _props.direction ?? 'ltr',
    autoplay: _props.autoplay ?? false,
    autoplayDelay: _props.autoplayDelay ?? 4000,
    dots: _props.dots ?? false,
    arrows: _props.arrows ?? false,
    thumbnails: _props.thumbnails ?? false,
    plugins: _props.plugins ?? __defaultPlugins,
    options: _props.options ?? __defaultOptions,
  };
  const attrs: Record<string, unknown> = (() => {
    const { slides, loop, align, axis, slidesToScroll, dragFree, draggable, containScroll, startIndex, skipSnaps, duration, direction, autoplay, autoplayDelay, dots, arrows, thumbnails, plugins, options, selectedIndex, defaultValue, onSelectedIndexChange, defaultSelectedIndex, onSelect, onSettle, onReInit, onPointerDown, renderSlide, children, renderThumb, slots, ...rest } = _props as CarouselProps & Record<string, unknown>;
    void slides; void loop; void align; void axis; void slidesToScroll; void dragFree; void draggable; void containScroll; void startIndex; void skipSnaps; void duration; void direction; void autoplay; void autoplayDelay; void dots; void arrows; void thumbnails; void plugins; void options; void selectedIndex; void defaultValue; void onSelectedIndexChange; void defaultSelectedIndex; void onSelect; void onSettle; void onReInit; void onPointerDown; void renderSlide; void children; void renderThumb; void slots;
    return rest;
  })();
  const embla = useRef<any>(null);
  const emblaThumbs = useRef<any>(null);
  const remeasureRafOuter = useRef<any>(null);
  const remeasureRafInner = useRef<any>(null);
  const remeasureTimer = useRef<any>(null);
  const [selectedIndex, setSelectedIndex] = useControllableState({
    value: props.selectedIndex,
    defaultValue: props.defaultSelectedIndex ?? 0,
    onValueChange: props.onSelectedIndexChange,
  });
  const _onPointerDownRef = useRef(props.onPointerDown);
  _onPointerDownRef.current = props.onPointerDown;
  const _onReInitRef = useRef(props.onReInit);
  _onReInitRef.current = props.onReInit;
  const _onSelectRef = useRef(props.onSelect);
  _onSelectRef.current = props.onSelect;
  const _onSettleRef = useRef(props.onSettle);
  _onSettleRef.current = props.onSettle;
  const _thumbnailsRef = useRef(props.thumbnails);
  _thumbnailsRef.current = props.thumbnails;
  const [snaps, setSnaps] = useState<any[]>([]);
  const [selected, setSelected] = useState(0);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const viewportEl = useRef<HTMLDivElement | null>(null);
  const thumbsViewportEl = useRef<HTMLDivElement | null>(null);
  const _watch0Seen = useRef<unknown[] | null>(null);
  const _watch1Seen = useRef<unknown[] | null>(null);
  const _watch2Seen = useRef<unknown[] | null>(null);
  const _watch3Seen = useRef<unknown[] | null>(null);
  const _watch4Seen = useRef<unknown[] | null>(null);
  const _watch5Seen = useRef<unknown[] | null>(null);

  // D7: the two mount-time remeasure rAF handles + the macrotask handle, captured
  // so the mount cleanup can cancel them on unmount. Null-lets (not `= 0`) so they
  // type-neutralize to `any` — setTimeout's return type differs between the DOM
  // and Node lib shapes across the six leaves' tsconfigs.
  // The SECOND Embla instance powering the optional synced thumbnail strip (null
  // when `thumbnails` is off). Top-level let for the same hoist reason as `embla`.
  // Top-level null-let (untyped → auto type-neutralized to `any`; React hoists it to
  // useRef cleanly). Do NOT annotate to a concrete EmblaCarouselType.

  // Stable key for config-array slides — prefer an object id, fall back to value/index.
  function keyFor(slide: any, i: any) {
    if (slide !== null && typeof slide === 'object') return slide.id ?? slide.key ?? i;
    return slide ?? i;
  }

  // Map the curated props → an EmblaOptionsType. `draggable` → `watchDrag`. The
  // `...$props.options` escape hatch spreads last so a consumer can override anything.
  //
  // NOTE the null-let return discipline: Embla's EmblaOptionsType narrows the string
  // options to literal unions (align→'start'|'center'|'end', axis→'x'|'y', …). The
  // untyped `String` props are `string`, which does NOT structurally narrow to those
  // unions under strict tsc on the emitted leaves. Building the object into a
  // pre-nulled `let` (auto type-neutralized to `any`) launders the literal so the
  // engine accepts it — the .rozie-native fix (no codegen type-aid, no lang="ts"),
  // the same laundering discipline MapLibre uses for its untyped option object.
  const initialOptions = useCallback(() => {
    let opts: any = null;
    opts = {
      // quick 260807-cor (D4) — CONDITIONAL: the selector string on the FALSE
      // branch, an explicit element list only on the TRUE branch. This is
      // deliberately NOT an unconditional array — Embla's own `storeElements()`
      // re-resolves a STRING selector fresh via `container.querySelectorAll()`
      // on EVERY `reInit()` call, including its OWN internally-triggered ones
      // (the native `watchSlides: true` MutationObserver calls `reInit()` with
      // NO arguments, which reuses whatever `slides` value was last explicitly
      // set — a materialized ARRAY would freeze at that point, silently
      // breaking watchSlides' self-healing for ANY post-mount slide-count
      // change on ALL SIX targets, not just Lit; verified live via the VR
      // union matrix, not just reasoned about). Keeping the selector string as
      // the DEFAULT branch preserves 100% of the pre-D4 native-self-healing
      // behavior — for config-array mode on every target, AND for declarative
      // mode on the five hostless targets, AND for Lit's config-array mode
      // (all of those cases have real shadow/light-DOM descendants the
      // selector correctly re-finds every time, exactly as before this task).
      // `$slotted.default.length` is a compile-time-constant `0` on the five
      // hostless targets (Task 1 lowers `$slotted.default` to `[]`), so this
      // ternary is UNCONDITIONALLY the selector-string branch there — a cheap,
      // always-false runtime check, byte-behavior-identical to the pre-D4
      // `slides: '.rozie-embla__slide'` line. Only on Lit, and only when
      // there IS declarative (light-DOM) content assigned to the default slot,
      // does it switch to the explicit list — the phantom-slot problem
      // (`container.children` fallback catching the trailing empty <slot>) is
      // avoided the same way it always was: the selector filters to
      // `.rozie-embla__slide` elements only. `...$props.options` still
      // overrides `slides` last if a consumer needs to.
      slides: [].length > 0 ? [...viewportEl.current!.querySelectorAll('.rozie-embla__slide'), ...[]] : '.rozie-embla__slide',
      loop: props.loop,
      align: props.align,
      axis: props.axis,
      slidesToScroll: props.slidesToScroll,
      dragFree: props.dragFree,
      watchDrag: props.draggable,
      containScroll: props.containScroll,
      startIndex: props.startIndex,
      skipSnaps: props.skipSnaps,
      duration: props.duration,
      direction: props.direction,
      ...props.options
    };
    return opts;
  }, [props.align, props.axis, props.containScroll, props.direction, props.dragFree, props.draggable, props.duration, props.loop, props.options, props.skipSnaps, props.slidesToScroll, props.startIndex]);
  // startIndex is INIT-ONLY. Embla's reActivate preserves the live position by
  // merging mergeOptions({ startIndex: selectedScrollSnap() }, withOptions) — and
  // withOptions WINS (embla-carousel@8 esm :1450, :1558). So any startIndex left
  // in a reInit payload teleports the carousel back to the prop's value on every
  // option flip, slide add/remove, and no-arg reInitCarousel(). Delete it AFTER
  // the ...$props.options spread so the raw escape hatch cannot reintroduce it
  // either. To move programmatically, use the scrollToIndex() handle verb.
  const reinitOptions = useCallback(() => {
    let opts: any = null;
    opts = initialOptions();
    delete opts.startIndex;
    return opts;
  }, [initialOptions]);
  // Build the plugin array: gate Autoplay behind the `autoplay` prop, then append
  // any consumer-supplied plugins verbatim.
  const emblaPluginsFromProps = useCallback(() => {
    const builtins = props.autoplay ? [Autoplay({
      delay: props.autoplayDelay
    })] : [];
    return [...builtins, ...props.plugins];
  }, [props.autoplay, props.autoplayDelay, props.plugins]);
  // Thumbnail-strip Embla options (the canonical Embla "thumbs" config): keep every
  // snap reachable + free dragging so the strip scrolls independently of the main
  // carousel, sharing the main axis. Built into a pre-nulled let for the same
  // literal-union laundering reason as initialOptions (axis is a `string`).
  const thumbsOptionsFromProps = useCallback(() => {
    let opts: any = null;
    opts = {
      containScroll: 'keepSnaps',
      dragFree: true,
      axis: props.axis
    };
    return opts;
  }, [props.axis]);
  // Mirror the engine's live nav state into reactive $data so the built-in dots /
  // arrows re-render on every snap change. `snaps` is an INDEX array (one entry per
  // scroll snap → one dot), so the dot r-for needs no unused loop value. Also keeps
  // the thumbnail strip's scroll position in sync with the main selection.
  const syncNav = useCallback(() => {
    if (!embla.current) return;
    const i = embla.current.selectedScrollSnap();
    setSnaps(embla.current.scrollSnapList().map((_: any, n: any) => n));
    setSelected(i);
    setCanPrev(embla.current.canScrollPrev());
    setCanNext(embla.current.canScrollNext());
    if (emblaThumbs.current) emblaThumbs.current.scrollTo(i);
  }, []);
  // Thumb click → scroll the MAIN carousel. Calls the $expose'd scrollToIndex verb
  // directly (below) — arg-light internal calls to an exposed verb now typecheck
  // cleanly on all six targets: the emitter lowers a TRAILING $expose verb param
  // optional (`jump?: any` / `index`+`jump?`) whenever it sees a fewer-arg internal
  // call site (emitter-hardening backlog item #5). The prior raw-engine
  // navPrev/navNext/navTo bypass existed ONLY to dodge the pre-fix required-arg
  // TS2554 and is gone now that the compiler owns the arity.
  //
  // NB: no `clickAllowed()` drag-vs-click guard. Embla 8 dropped `clickAllowed`
  // from the public API entirely (it isn't a method on EmblaCarouselType), so the
  // old guard threw `TypeError: emblaThumbs.clickAllowed is not a function` on
  // every thumb tap. The modern Embla thumbs idiom calls `scrollTo` directly; a
  // drag that ends on a thumb simply scrolls, which is acceptable for a nav strip.
  const selectThumb = useCallback((i: any) => {
    scrollToIndex(i);
  }, [scrollToIndex]);
  // ─── imperative handle (Phase 21 $expose) — collision-suffix discipline ──────
  // 14 verbs, each guarding the pre-mount/destroyed `embla = null`.
  //  - reInitCarousel ≠ the `reInit` emit (ROZ121 expose-verb==emit collision).
  //    260802-tmo D1: a DELIBERATE behavior change to this published verb —
  //    no-arg reInitCarousel() now PRESERVES the current snap (via
  //    reinitOptions()) instead of resetting to `startIndex` on every call. Pass
  //    raw options to override. See docs/components/embla.md's handle table.
  //  - getSelectedIndex ≠ the `selectedIndex` model prop (ROZ524-class — avoids any
  //    setter collision on Lit/Angular; it's a method, the prop is the two-way value).
  //  - scrollToIndex ≠ the inherited DOM/LitElement `HTMLElement.scrollTo(x, y)`. A
  //    bare `scrollTo` expose verb becomes a public method on the Lit custom-element
  //    class and its `(index, jump)` signature is INCOMPATIBLE with the inherited
  //    `Element.scrollTo` overloads (TS2416 → the whole class decorator fails to
  //    resolve). This is a NEW collision class: expose-verb shadows an inherited DOM
  //    method on the Lit target. Suffix it (the reInit→reInitCarousel discipline).
  //  - getPlugins ≠ the `plugins` prop (bare `plugins` collides with the prop + its
  //    React `setPlugins` auto-setter) — the get* getter convention. Returns the
  //    live plugin API map (e.g. `getPlugins().autoplay.play()/.stop()`).
  //  - scrollProgress/slidesInView/slidesNotInView/previousScrollSnap drive custom
  //    progress bars, lazy-load/in-view dots, and directional transitions — no
  //    matching prop, emit, or inherited DOM method — clear.
  //  - scrollNext/scrollPrev/canScrollNext/canScrollPrev/scrollSnapList clear.
  function scrollNext(jump?: any) {
    if (embla.current) embla.current.scrollNext(jump);
  }
  function scrollPrev(jump?: any) {
    if (embla.current) embla.current.scrollPrev(jump);
  }
  function scrollToIndex(index: any, jump?: any) {
    if (embla.current) embla.current.scrollTo(index, jump);
  }
  function reInitCarousel(opts: any) {
    if (embla.current) embla.current.reInit(opts ?? reinitOptions(), emblaPluginsFromProps());
  }
  function canScrollNext() {
    return embla.current ? embla.current.canScrollNext() : false;
  }
  function canScrollPrev() {
    return embla.current ? embla.current.canScrollPrev() : false;
  }
  function getSelectedIndex() {
    return embla.current ? embla.current.selectedScrollSnap() : 0;
  }
  function scrollSnapList() {
    return embla.current ? embla.current.scrollSnapList() : [];
  }
  function scrollProgress() {
    return embla.current ? embla.current.scrollProgress() : 0;
  }
  function slidesInView() {
    return embla.current ? embla.current.slidesInView() : [];
  }
  function slidesNotInView() {
    return embla.current ? embla.current.slidesNotInView() : [];
  }
  function previousScrollSnap() {
    return embla.current ? embla.current.previousScrollSnap() : 0;
  }
  function getPlugins() {
    return embla.current ? embla.current.plugins() : null;
  }
  function getInstance() {
    return embla.current;
  }

  const _emblaPluginsFromPropsRef = useRef(emblaPluginsFromProps);
  _emblaPluginsFromPropsRef.current = emblaPluginsFromProps;
  const _initialOptionsRef = useRef(initialOptions);
  _initialOptionsRef.current = initialOptions;
  const _reinitOptionsRef = useRef(reinitOptions);
  _reinitOptionsRef.current = reinitOptions;
  const _thumbsOptionsFromPropsRef = useRef(thumbsOptionsFromProps);
  _thumbsOptionsFromPropsRef.current = thumbsOptionsFromProps;
  useEffect(() => {
    embla.current = EmblaCarousel(viewportEl.current!, _initialOptionsRef.current(), _emblaPluginsFromPropsRef.current());

    // Build the thumbnail strip's own Embla instance when enabled. $refs.thumbsViewportEl
    // exists exactly when the `thumbnails` r-if has rendered (read here in $onMount, the
    // only $refs-safe site). Stays null otherwise (zero overhead).
    if (_thumbnailsRef.current && thumbsViewportEl.current) {
      emblaThumbs.current = EmblaCarousel(thumbsViewportEl.current!, _thumbsOptionsFromPropsRef.current());
    }

    // engine → consumer: on every snap change write the two-way model AND fire the
    // distinctly-named `select` emit (model `selectedIndex` ≠ emit `select`). syncNav
    // refreshes the built-in dots/arrows + thumb sync.
    embla.current.on('select', () => {
      const i = embla.current.selectedScrollSnap();
      setSelectedIndex(i);
      _onSelectRef.current && _onSelectRef.current(i);
      syncNav();
    });
    embla.current.on('settle', () => _onSettleRef.current && _onSettleRef.current());
    embla.current.on('reInit', () => {
      _onReInitRef.current && _onReInitRef.current();
      syncNav();
    });
    embla.current.on('pointerDown', () => _onPointerDownRef.current && _onPointerDownRef.current());
    // Embla caches SLIDE sizes at init. If a slide's CSS (or a root width applied via
    // attribute fallthrough) settles a frame after $onMount, the snap COUNT measured
    // at init is stale — and a slide-size change (vs a viewport resize or slide
    // add/remove) fires neither `resize` nor `reInit`, so Embla never re-measures on
    // its own. Re-measure once after the first layout flush via reInit (its `reInit`
    // handler resyncs the dot count); `resize` keeps the viewport-resize case covered.
    embla.current.on('resize', () => syncNav());

    // seed the nav state immediately (covers the already-laid-out case)…
    syncNav();
    // …then re-measure after layout fully settles (a consumer's slide CSS / a root
    // width via attribute fallthrough can land a couple of frames after $onMount;
    // Embla caches slide sizes at init and a slide-size change alone fires no
    // re-measure). Two rAFs out, then a macrotask, each reInit → its handler resyncs
    // the dot count. Idempotent: a reInit on already-correct sizes is a no-op diff.
    if (typeof requestAnimationFrame === 'function') {
      const remeasure = () => {
        if (embla.current) embla.current.reInit(_reinitOptionsRef.current(), _emblaPluginsFromPropsRef.current());
      };
      remeasureRafOuter.current = requestAnimationFrame(() => {
        remeasureRafInner.current = requestAnimationFrame(remeasure);
      });
      remeasureTimer.current = setTimeout(remeasure, 0);
    }

    // D7: cancel every scheduled handle AND null both engines on unmount. Nulling
    // both (not just calling destroy()) makes all 14 exposed verbs + getInstance()
    // fall through their existing `if (embla)` / ternary guards after unmount, so
    // the handle-manifest's "Null / 0 / Empty before mount" contract becomes
    // symmetric — null before mount AND after unmount — instead of calling into a
    // destroyed engine.
    return () => {
      if (remeasureRafOuter.current) cancelAnimationFrame(remeasureRafOuter.current);
      if (remeasureRafInner.current) cancelAnimationFrame(remeasureRafInner.current);
      if (remeasureTimer.current) clearTimeout(remeasureTimer.current);
      remeasureRafOuter.current = null;
      remeasureRafInner.current = null;
      remeasureTimer.current = null;
      if (embla.current) {
        embla.current.destroy();
        embla.current = null;
      }
      if (emblaThumbs.current) {
        emblaThumbs.current.destroy();
        emblaThumbs.current = null;
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch0Cur = [selectedIndex];
    const _watch0Prev = _watch0Seen.current;
    _watch0Seen.current = _watch0Cur;
    if (_watch0Prev === null || _watch0Cur.every((_v, _i) => Object.is(_v, _watch0Prev[_i]))) return;
    const i = selectedIndex;
    if (embla.current && typeof i === 'number' && i !== embla.current.selectedScrollSnap()) embla.current.scrollTo(i);
  }, [selectedIndex]);
  useEffect(() => {
    const _watch1Cur = [props.align, props.axis, props.containScroll, props.direction, props.dragFree, props.draggable, props.duration, props.loop, props.skipSnaps, props.slidesToScroll];
    const _watch1Prev = _watch1Seen.current;
    _watch1Seen.current = _watch1Cur;
    if (_watch1Prev === null || _watch1Cur.every((_v, _i) => Object.is(_v, _watch1Prev[_i]))) return;
    embla.current?.reInit(reinitOptions());
  }, [props.align, props.axis, props.containScroll, props.direction, props.dragFree, props.draggable, props.duration, props.loop, props.skipSnaps, props.slidesToScroll]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch2Cur = [props.autoplay, props.autoplayDelay];
    const _watch2Prev = _watch2Seen.current;
    _watch2Seen.current = _watch2Cur;
    if (_watch2Prev === null || _watch2Cur.every((_v, _i) => Object.is(_v, _watch2Prev[_i]))) return;
    embla.current?.reInit(reinitOptions(), emblaPluginsFromProps());
  }, [props.autoplay, props.autoplayDelay]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch3Cur = [props.slides.length];
    const _watch3Prev = _watch3Seen.current;
    _watch3Seen.current = _watch3Cur;
    if (_watch3Prev === null || _watch3Cur.every((_v, _i) => Object.is(_v, _watch3Prev[_i]))) return;
    embla.current?.reInit(reinitOptions());
    emblaThumbs.current?.reInit(thumbsOptionsFromProps());
    syncNav();
  }, [props.slides.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch4Cur = [];
    const _watch4Prev = _watch4Seen.current;
    _watch4Seen.current = _watch4Cur;
    if (_watch4Prev === null || _watch4Cur.every((_v, _i) => Object.is(_v, _watch4Prev[_i]))) return;
    embla.current?.reInit(reinitOptions());
    syncNav();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch5Cur = [props.thumbnails];
    const _watch5Prev = _watch5Seen.current;
    _watch5Seen.current = _watch5Cur;
    if (_watch5Prev === null || _watch5Cur.every((_v, _i) => Object.is(_v, _watch5Prev[_i]))) return;
    const on = props.thumbnails;
    if (!on) {
      if (emblaThumbs.current) {
        emblaThumbs.current.destroy();
        emblaThumbs.current = null;
      }
      return;
    }
    if (emblaThumbs.current) return;
    // The r-if'd thumbs viewport mounts in the SAME tick this watch fires, and a
    // pre-flush watcher (Vue's default) runs BEFORE that render — $refs.thumbs-
    // ViewportEl is still null when the callback runs, so a synchronous build
    // silently no-ops and a runtime thumbnails toggle never gets an engine.
    // Double-schedule an idempotent pass through queueMicrotask AND rAF (the
    // DatePicker scheduleFocus idiom, DatePicker.rozie:656-673) so whichever
    // lands first after the flush wins; targets that already flushed
    // synchronously take the immediate fast path in `build()` below and never
    // wait on the deferred passes.
    const build = () => {
      if (!embla.current) return; // unmounted — the $onMount cleanup nulled it
      if (!props.thumbnails) return; // toggled back off before this pass ran
      if (emblaThumbs.current) return; // idempotent across the double-schedule
      if (!thumbsViewportEl.current) return;
      emblaThumbs.current = EmblaCarousel(thumbsViewportEl.current!, thumbsOptionsFromProps());
      syncNav();
    };
    build();
    if (typeof queueMicrotask !== 'undefined') queueMicrotask(build);
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(build);
  }, [props.thumbnails]); // eslint-disable-line react-hooks/exhaustive-deps

  const _rozieExposeRef = useRef({ scrollNext, scrollPrev, scrollToIndex, reInitCarousel, canScrollNext, canScrollPrev, getSelectedIndex, scrollSnapList, scrollProgress, slidesInView, slidesNotInView, previousScrollSnap, getPlugins, getInstance });
  _rozieExposeRef.current = { scrollNext, scrollPrev, scrollToIndex, reInitCarousel, canScrollNext, canScrollPrev, getSelectedIndex, scrollSnapList, scrollProgress, slidesInView, slidesNotInView, previousScrollSnap, getPlugins, getInstance };
  useImperativeHandle(ref, () => ({ scrollNext: (...args: Parameters<typeof scrollNext>): ReturnType<typeof scrollNext> => flushSync(() => _rozieExposeRef.current.scrollNext(...args)), scrollPrev: (...args: Parameters<typeof scrollPrev>): ReturnType<typeof scrollPrev> => flushSync(() => _rozieExposeRef.current.scrollPrev(...args)), scrollToIndex: (...args: Parameters<typeof scrollToIndex>): ReturnType<typeof scrollToIndex> => flushSync(() => _rozieExposeRef.current.scrollToIndex(...args)), reInitCarousel: (...args: Parameters<typeof reInitCarousel>): ReturnType<typeof reInitCarousel> => flushSync(() => _rozieExposeRef.current.reInitCarousel(...args)), canScrollNext: (...args: Parameters<typeof canScrollNext>): ReturnType<typeof canScrollNext> => flushSync(() => _rozieExposeRef.current.canScrollNext(...args)), canScrollPrev: (...args: Parameters<typeof canScrollPrev>): ReturnType<typeof canScrollPrev> => flushSync(() => _rozieExposeRef.current.canScrollPrev(...args)), getSelectedIndex: (...args: Parameters<typeof getSelectedIndex>): ReturnType<typeof getSelectedIndex> => flushSync(() => _rozieExposeRef.current.getSelectedIndex(...args)), scrollSnapList: (...args: Parameters<typeof scrollSnapList>): ReturnType<typeof scrollSnapList> => flushSync(() => _rozieExposeRef.current.scrollSnapList(...args)), scrollProgress: (...args: Parameters<typeof scrollProgress>): ReturnType<typeof scrollProgress> => flushSync(() => _rozieExposeRef.current.scrollProgress(...args)), slidesInView: (...args: Parameters<typeof slidesInView>): ReturnType<typeof slidesInView> => flushSync(() => _rozieExposeRef.current.slidesInView(...args)), slidesNotInView: (...args: Parameters<typeof slidesNotInView>): ReturnType<typeof slidesNotInView> => flushSync(() => _rozieExposeRef.current.slidesNotInView(...args)), previousScrollSnap: (...args: Parameters<typeof previousScrollSnap>): ReturnType<typeof previousScrollSnap> => flushSync(() => _rozieExposeRef.current.previousScrollSnap(...args)), getPlugins: (...args: Parameters<typeof getPlugins>): ReturnType<typeof getPlugins> => flushSync(() => _rozieExposeRef.current.getPlugins(...args)), getInstance: (...args: Parameters<typeof getInstance>): ReturnType<typeof getInstance> => flushSync(() => _rozieExposeRef.current.getInstance(...args)) }), []);

  return (
    <>
    <div {...attrs} className={clsx(clsx("rozie-embla", { "rozie-embla--vertical": props.axis === 'y' }), (attrs.className as string | undefined))} data-rozie-s-4143c216="">
      
      <div className={"rozie-embla__stage"} data-rozie-s-4143c216="">
        {!!(props.arrows) && <button type="button" className={"rozie-embla__arrow rozie-embla__arrow--prev"} disabled={!canPrev} aria-label="Previous slide" onClick={($event) => { scrollPrev(); }} data-rozie-s-4143c216="">‹</button>}
        <div className={"rozie-embla__viewport"} ref={viewportEl} data-rozie-s-4143c216="">
          <div className={"rozie-embla__container"} data-rozie-s-4143c216="">
            
            {props.slides.map((slide, i) => <div key={keyFor(slide, i)} className={"rozie-embla__slide"} data-rozie-s-4143c216="">
              {(props.renderSlide ?? props.slots?.['slide']) ? ((props.renderSlide ?? props.slots?.['slide']) as Function)({ slide, index: i }) : (rozieDisplay(slide))}
            </div>)}
            
            {(typeof (props.children ?? props.slots?.['']) === 'function' ? ((props.children ?? props.slots?.['']) as Function)() : (props.children ?? props.slots?.['']))}
          </div>
        </div>
        {!!(props.arrows) && <button type="button" className={"rozie-embla__arrow rozie-embla__arrow--next"} disabled={!canNext} aria-label="Next slide" onClick={($event) => { scrollNext(); }} data-rozie-s-4143c216="">›</button>}
      </div>

      
      {!!(props.dots) && <div className={"rozie-embla__dots"} data-rozie-s-4143c216="">
        {snaps.map((di) => <button key={di} type="button" className={clsx("rozie-embla__dot", { "is-selected": di === selected })} aria-label={rozieAttr('Go to slide ' + (di + 1))} onClick={($event) => { scrollToIndex(di); }} data-rozie-s-4143c216="" />)}
      </div>}

      
      {!!(props.thumbnails) && <div className={"rozie-embla__thumbs"} data-rozie-s-4143c216="">
        <div className={"rozie-embla__thumbs-viewport"} ref={thumbsViewportEl} data-rozie-s-4143c216="">
          <div className={"rozie-embla__thumbs-container"} data-rozie-s-4143c216="">
            {props.slides.map((item, i) => <div key={keyFor(item, i)} className={clsx("rozie-embla__thumb", { "is-selected": i === selected })} onClick={($event) => { selectThumb(i); }} data-rozie-s-4143c216="">
              {(props.renderThumb ?? props.slots?.['thumb']) ? ((props.renderThumb ?? props.slots?.['thumb']) as Function)({ slide: item, index: i }) : (rozieDisplay(item))}
            </div>)}
          </div>
        </div>
      </div>}
    </div>
    </>
  );
});
export default Carousel;
