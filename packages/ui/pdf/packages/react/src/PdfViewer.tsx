import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { clsx, useControllableState } from '@rozie/runtime-react';
import './PdfViewer.css';
import './PdfViewer.global.css';

interface PdfViewerProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'src' | 'page' | 'defaultPage' | 'onPageChange' | 'scale' | 'rotation' | 'workerSrc' | 'standardFontDataUrl' | 'renderAllPages' | 'textLayer' | 'password' | 'query' | 'autoFit' | 'options' | 'onPagerendered' | 'onError' | 'onPagesrendered' | 'onPasswordrequest' | 'onProgress' | 'onLoad' | 'onPagechange' | 'onFindresult' | 'children' | 'dangerouslySetInnerHTML'> {
  /**
   * The PDF source — a URL string, a `data:` base64 URL, or binary data (`ArrayBuffer` / `Uint8Array`). Changing it tears down the previous document (via its loading task) and loads the new one; `undefined` renders an empty viewer.
   * @example
   * <PdfViewer src={pdfUrl} page={page} onPageChange={setPage} />
   */
  src?: unknown;
  /**
   * The 1-based current page. The sole `model: true` prop — **two-way** (`r-model:page` / `v-model:page` / `bind:page` / `[(page)]`), so `page` also drives the Angular `ControlValueAccessor`. In single-page mode it drives which page renders; in `render-all-pages` mode it reflects the scrolled-to page (and scrolls the container when the consumer writes it). Clamped to `[1, pageCount]`.
   */
  page?: number;
  defaultPage?: number;
  onPageChange?: (page: number) => void;
  /**
   * The zoom scale (`1` = 100%). One-way: the `setScale` / `zoomIn` / `zoomOut` / `fitWidth` / `fitPage` handle verbs override it imperatively, while a consumer write reconciles the live render.
   */
  scale?: number;
  /**
   * Rotation in degrees (`0` / `90` / `180` / `270`). One-way: the `rotateCW` / `rotateCCW` verbs override it. Normalized into `[0, 360)`.
   */
  rotation?: number;
  /**
   * The PDF.js worker URL, set on `GlobalWorkerOptions.workerSrc` before loading. Defaults to the jsDelivr CDN copy matching the installed `pdfjs-dist`'s own `.version` (read at runtime, not a hand-typed string), so the component works with zero config and the default can't drift from the engine version your app resolves. Override for offline / a strict CSP / a bundled worker.
   */
  workerSrc?: string;
  /**
   * The directory of PDF.js's standard-font data so the base-14 fonts (Helvetica / Times / Courier / …) render with correct glyphs. Defaults to the jsDelivr CDN dir matching the installed `pdfjs-dist`'s own `.version` (same runtime-version rationale as `workerSrc`). Override (or pass a bundled dir) for offline / a strict CSP.
   */
  standardFontDataUrl?: string;
  /**
   * `false` (default) renders a single page with nav (the two-way `page` drives it). `true` renders a continuous scroll of every page; the most-visible page reflects back into `page` and the `pagechange` event via an `IntersectionObserver`.
   */
  renderAllPages?: boolean;
  /**
   * Render PDF.js's selectable / copyable text-layer spans over each page canvas (the differentiator vs a dumb canvas image). On by default; the required `.textLayer` CSS + `--scale-factor` var ship with the component, so no extra import is needed.
   */
  textLayer?: boolean;
  /**
   * Password for an encrypted PDF. If the document is encrypted and no (or a wrong) password is set, the `passwordrequest` event fires with `{ reason }`. Changing it reloads the document.
   */
  password?: unknown;
  /**
   * A reactive search query — the **controlled** alternative to the imperative `find()` handle. Setting it to a non-empty string scans every page, navigates to + coarse-highlights the first match, and emits `findresult` with the total occurrence count; clearing it (empty string / `null`) clears the highlight. Reactive so it works uniformly across all six targets (an Angular child-component `ref` cannot reach the `$expose` handle from a template event handler — the same reason `page` is a two-way model rather than a handle call).
   */
  query?: unknown;
  /**
   * Opt-in resize-observed auto-refit: `'width'` calls the equivalent of `fitWidth()` whenever the container resizes; `'page'` calls the equivalent of `fitPage()`. Unset (default) leaves today's behavior unchanged — no automatic refit; wire your own resize sensor if you need one. **Not recommended combined with a content-driven container height** (see the no-scroll container recipe): `'page'` mode measures both width and height, and a `height: auto` container can feedback-loop with the refit. `'width'` mode has no such risk — its measurement stays layout-driven either way.
   */
  autoFit?: unknown;
  /**
   * Raw `getDocument` `DocumentInitParameters` passthrough — spread **before** the curated keys (explicit `src` / `password` win). For `cMapUrl`, `httpHeaders`, `withCredentials`, etc.
   */
  options?: Record<string, any>;
  onPagerendered?: (...args: any[]) => void;
  onError?: (...args: any[]) => void;
  onPagesrendered?: (...args: any[]) => void;
  onPasswordrequest?: (...args: any[]) => void;
  onProgress?: (...args: any[]) => void;
  onLoad?: (...args: any[]) => void;
  onPagechange?: (...args: any[]) => void;
  onFindresult?: (...args: any[]) => void;
}

export interface PdfViewerHandle {
  getDocument: (...args: any[]) => any;
  getPageCount: (...args: any[]) => any;
  goToPage: (...args: any[]) => any;
  nextPage: (...args: any[]) => any;
  prevPage: (...args: any[]) => any;
  setScale: (...args: any[]) => any;
  zoomIn: (...args: any[]) => any;
  zoomOut: (...args: any[]) => any;
  fitWidth: (...args: any[]) => any;
  fitPage: (...args: any[]) => any;
  rotateCW: (...args: any[]) => any;
  rotateCCW: (...args: any[]) => any;
  download: (...args: any[]) => any;
  getMetadata: (...args: any[]) => any;
  getOutline: (...args: any[]) => any;
  getPageElement: (...args: any[]) => any;
  find: (...args: any[]) => any;
  findNext: (...args: any[]) => any;
  findPrev: (...args: any[]) => any;
  clearFind: (...args: any[]) => any;
}

const PdfViewer = forwardRef<PdfViewerHandle, PdfViewerProps>(function PdfViewer(_props: PdfViewerProps, ref): JSX.Element {
  const __defaultOptions = useState(() => (() => ({}))())[0];
  const props: Omit<PdfViewerProps, 'src' | 'scale' | 'rotation' | 'workerSrc' | 'standardFontDataUrl' | 'renderAllPages' | 'textLayer' | 'password' | 'query' | 'autoFit' | 'options'> & { src: (unknown) | undefined; scale: number; rotation: number; workerSrc: (string) | undefined; standardFontDataUrl: (string) | undefined; renderAllPages: boolean; textLayer: boolean; password: (unknown) | undefined; query: (unknown) | undefined; autoFit: (unknown) | undefined; options: Record<string, any> } = {
    ..._props,
    src: _props.src ?? undefined,
    scale: _props.scale ?? 1,
    rotation: _props.rotation ?? 0,
    workerSrc: _props.workerSrc ?? undefined,
    standardFontDataUrl: _props.standardFontDataUrl ?? undefined,
    renderAllPages: _props.renderAllPages ?? false,
    textLayer: _props.textLayer ?? true,
    password: _props.password ?? undefined,
    query: _props.query ?? undefined,
    autoFit: _props.autoFit ?? undefined,
    options: _props.options ?? __defaultOptions,
  };
  const attrs: Record<string, unknown> = (() => {
    const { src, page, scale, rotation, workerSrc, standardFontDataUrl, renderAllPages, textLayer, password, query, autoFit, options, defaultValue, onPageChange, defaultPage, onPagerendered, onError, onPagesrendered, onPasswordrequest, onProgress, onLoad, onPagechange, onFindresult, ...rest } = _props as PdfViewerProps & Record<string, unknown>;
    void src; void page; void scale; void rotation; void workerSrc; void standardFontDataUrl; void renderAllPages; void textLayer; void password; void query; void autoFit; void options; void defaultValue; void onPageChange; void defaultPage; void onPagerendered; void onError; void onPagesrendered; void onPasswordrequest; void onProgress; void onLoad; void onPagechange; void onFindresult;
    return rest;
  })();
  const containerEl = useRef<any>(null);
  const resizeObserver = useRef<any>(null);
  const pdfjsLib = useRef<any>(null);
  const instance = useRef<any>(null);
  const renderToken = useRef(0);
  const observer = useRef<any>(null);
  const loadingTask = useRef<any>(null);
  const findQuery = useRef('');
  const findMatches = useRef([]);
  const findIndex = useRef(-1);
  const [page, setPage] = useControllableState({
    value: props.page,
    defaultValue: props.defaultPage ?? 1,
    onValueChange: props.onPageChange,
  });
  const _autoFitRef = useRef(props.autoFit);
  _autoFitRef.current = props.autoFit;
  const _onErrorRef = useRef(props.onError);
  _onErrorRef.current = props.onError;
  const _onFindresultRef = useRef(props.onFindresult);
  _onFindresultRef.current = props.onFindresult;
  const _onLoadRef = useRef(props.onLoad);
  _onLoadRef.current = props.onLoad;
  const _onPagechangeRef = useRef(props.onPagechange);
  _onPagechangeRef.current = props.onPagechange;
  const _onPagerenderedRef = useRef(props.onPagerendered);
  _onPagerenderedRef.current = props.onPagerendered;
  const _onPagesrenderedRef = useRef(props.onPagesrendered);
  _onPagesrenderedRef.current = props.onPagesrendered;
  const _onPasswordrequestRef = useRef(props.onPasswordrequest);
  _onPasswordrequestRef.current = props.onPasswordrequest;
  const _onProgressRef = useRef(props.onProgress);
  _onProgressRef.current = props.onProgress;
  const _rotationRef = useRef(props.rotation);
  _rotationRef.current = props.rotation;
  const _scaleRef = useRef(props.scale);
  _scaleRef.current = props.scale;
  const _workerSrcRef = useRef(props.workerSrc);
  _workerSrcRef.current = props.workerSrc;
  const _pageRef = useRef(page);
  _pageRef.current = page;
  const [current, setCurrent] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [rot, setRot] = useState(0);
  const [engineReady, setEngineReady] = useState(0);
  const viewerEl = useRef<HTMLDivElement | null>(null);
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

  // pdfjs is DYNAMICALLY imported in $onMount, NOT a top-level import: pdfjs's main
  // build evaluates browser globals (DOMMatrix, …) at module-load time, which
  // crashes SSR (Next / Nuxt / SvelteKit / Analog / VitePress). Lazy-importing it on
  // mount makes the component SSR-safe for ALL consumers AND code-splits the ~1MB
  // engine out of the initial bundle. `pdfjsLib` is a null-let → typeNeutralize
  // `any` (so pdfjsLib.getDocument / .TextLayer / .GlobalWorkerOptions are unchecked).

  // version-locked jsDelivr CDN base for the workerSrc/standardFontDataUrl
  // defaults — built from pdfjsLib.version (read at runtime off the dynamically
  // imported engine, once resolved) rather than a hand-typed version string, so
  // the default can never drift from the pdfjs-dist actually installed. NOT
  // `new URL(..., import.meta.url)`: that idiom is left unresolved by the
  // Angular (analogjs) AOT pipeline and trips ngtsc into a JIT fallback (see the
  // PdfViewerDemo `?url`-worker note) — a plain CDN string works uniformly across
  // every target's own build tooling AND every downstream consumer bundler.
  function cdnBase() {
    return 'https://cdn.jsdelivr.net/npm/pdfjs-dist@' + pdfjsLib.current.version;
  }

  // more null-lets (→ `any`): `instance` is the PDFDocumentProxy (whose strict types
  // the loosely-typed props don't satisfy — the maplibre mapOptions idiom),
  // containerEl is the scroll host, observer is the continuous-mode scroll spy,
  // resizeObserver is the autoFit resize sensor (separate from `observer` — that
  // one is IntersectionObserver-typed, this one ResizeObserver-typed).

  // the PDFDocumentLoadingTask — it (NOT the PDFDocumentProxy, which has no
  // destroy() in pdfjs v6) owns teardown of the worker + document. Held so a
  // src/password change or unmount can tear the previous load down.

  // monotonic token cancels stale async loads/renders (src can change mid-render,
  // pages render async — the SortableList rebuild-cancel discipline).

  // find/search state. findQuery is the active lowercased query (''=inactive);
  // findMatches is a flat per-OCCURRENCE list [{ page }] (drives the count + the
  // next/prev cycle); findIndex is the current match (-1=none). TOP-LEVEL lets (not
  // $onMount-local) so renderPage's coarse highlight pass + the find verbs can read
  // them across renders.
  // ─── build the getDocument() source (no sigils beyond $props/$snapshot) ──────
  function buildSource() {
    let cfg: any = null;
    cfg = {
      ...props.options
    };
    // NOTE: the local must NOT be named `src` — a local `const src = $props.src`
    // (same name as the `src` prop) hits a Svelte-emitter scope bug where the
    // renamed local's initializer mis-resolves to itself (`const src2 = src2`, a
    // TDZ ReferenceError) instead of the prop accessor. Naming it `srcInput`
    // sidesteps the shadow on every target.
    const srcInput = props.src;
    if (typeof srcInput === 'string') {
      if (srcInput.startsWith('data:')) {
        // decode a `data:` base64 URL to bytes — pdfjs `url` doesn't fetch data URLs.
        const base64 = srcInput.substring(srcInput.indexOf(',') + 1);
        const bin = atob(base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        cfg.data = bytes;
      } else {
        cfg.url = srcInput;
      }
    } else if (srcInput) {
      // clone before handing to pdfjs — getDocument() transfers cfg.data.buffer to
      // the worker, which DETACHES the source ArrayBuffer (byteLength -> 0). A
      // consumer that reuses the same reference (remount, re-render with the same
      // src, password retry) would then load from an empty buffer and throw. The
      // clone is the throwaway that gets transferred; the caller's array survives.
      cfg.data = srcInput instanceof Uint8Array ? srcInput.slice() : srcInput;
    }
    if (props.password != null) cfg.password = props.password;
    cfg.standardFontDataUrl = props.standardFontDataUrl || cdnBase() + '/standard_fonts/';
    return cfg;
  }

  // ─── render one page (canvas + optional text layer) into the container ───────
  async function renderPage(pdf: any, pageNum: any, container: any) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({
      scale: zoom,
      rotation: rot
    });
    const pageDiv = document.createElement('div');
    pageDiv.className = 'rozie-pdf-page';
    pageDiv.setAttribute('data-page', String(pageNum));
    pageDiv.style.width = Math.floor(viewport.width) + 'px';
    pageDiv.style.height = Math.floor(viewport.height) + 'px';
    // the text layer positions its spans with calc(var(--scale-factor) * …px).
    pageDiv.style.setProperty('--scale-factor', String(zoom));
    const outputScale = window.devicePixelRatio || 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width * outputScale);
    canvas.height = Math.floor(viewport.height * outputScale);
    canvas.style.width = Math.floor(viewport.width) + 'px';
    canvas.style.height = Math.floor(viewport.height) + 'px';
    pageDiv.appendChild(canvas);
    const transform = outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined;
    await page.render({
      canvas,
      viewport,
      transform
    }).promise;
    if (props.textLayer) {
      const tl = document.createElement('div');
      tl.className = 'textLayer';
      pageDiv.appendChild(tl);
      const layer = new pdfjsLib.current.TextLayer({
        textContentSource: page.streamTextContent(),
        container: tl,
        viewport
      });
      await layer.render();
      // coarse find-highlight: add .rozie-pdf-find to text-layer spans whose text
      // CONTAINS the active query. Span-level / COARSE — a query straddling two
      // adjacent spans won't highlight (documented). Runs only while a find is active.
      if (findQuery.current) {
        const spans = tl.querySelectorAll('span');
        for (const sp of spans as any) {
          const t = sp.textContent;
          if (t && t.toLowerCase().indexOf(findQuery.current) !== -1) sp.classList.add('rozie-pdf-find');
        }
      }
    }
    container.appendChild(pageDiv);
    // reactive per-page geometry for a consumer overlay — see the DOM contract
    // docs. Fired once the page is in the document (appendChild above), so
    // getBoundingClientRect() etc. are valid immediately. pageDiv itself is NOT
    // stable across zoom/rotation/mode changes (renderView() rebuilds every page
    // from scratch on those) — re-acquire via getPageElement() each time this
    // fires for a given pageNumber, don't cache the node.
    _onPagerenderedRef.current && _onPagerenderedRef.current({
      pageNumber: pageNum,
      viewport,
      scale: zoom,
      rotation: rot,
      width: Math.floor(viewport.width),
      height: Math.floor(viewport.height)
    });
    return pageDiv;
  }

  // continuous-mode scroll spy — reflect the most-visible page into $data.current.
  // It ONLY writes $data.current (which echoes to $model.page + the `pagechange`
  // event via the $data.current $watch); it deliberately does NOT scroll. The
  // scroll-into-view lives at the navigation origins (goToPage + the `page`-prop
  // $watch) so an observer-driven page change never snaps the view back under the
  // user's own scroll. This is the origin-distinguishing fix for the render-all-
  // pages scroll fight: a suppress flag set here and read by the ASYNC $data.current
  // effect is defeated by flush timing (the flag is already reset by the time the
  // deferred effect runs — true on Vue's flush:'pre' and every other target's
  // deferred-effect model), so origin is encoded by WHERE scrollToPage is called,
  // not by a boolean held across a flush.
  function setupScrollSpy() {
    if (observer.current) {
      observer.current.disconnect();
      observer.current = null;
    }
    if (!containerEl.current) return;
    observer.current = new IntersectionObserver((entries: any) => {
      let best: any = null;
      let bestRatio = 0;
      for (const e of entries as any) {
        if (e.intersectionRatio > bestRatio) {
          bestRatio = e.intersectionRatio;
          best = e.target;
        }
      }
      if (best) {
        const n = Number(best.getAttribute('data-page'));
        if (n && n !== current) setCurrent(n);
      }
    }, {
      root: containerEl.current,
      threshold: [0.25, 0.5, 0.75]
    });
    for (const child of containerEl.current.children as any) observer.current.observe(child);
  }
  function scrollToPage(n: any) {
    if (!containerEl.current) return;
    const el = containerEl.current.querySelector('[data-page="' + n + '"]');
    if (el) el.scrollIntoView({
      block: 'start',
      behavior: 'auto'
    });
  }

  // ─── render the current view (single page, or all pages) ─────────────────────
  async function renderView() {
    if (!instance.current || !containerEl.current) return;
    const token = ++renderToken.current;
    if (observer.current) {
      observer.current.disconnect();
      observer.current = null;
    }
    containerEl.current.innerHTML = '';
    const total = instance.current.numPages;
    const pages = props.renderAllPages ? Array.from({
      length: total
    }, (_: any, i: any) => i + 1) : [Math.min(Math.max(current, 1), total)];
    for (const n of pages as any) {
      if (token !== renderToken.current) return;
      try {
        await renderPage(instance.current, n, containerEl.current);
      } catch (e: any) {
        if (token === renderToken.current) _onErrorRef.current && _onErrorRef.current(e);
      }
    }
    if (token !== renderToken.current) return;
    if (props.renderAllPages) setupScrollSpy();
    _onPagesrenderedRef.current && _onPagesrenderedRef.current();
  }

  // ─── load the document ───────────────────────────────────────────────────────
  async function load() {
    if (!pdfjsLib.current) return;
    const token = ++renderToken.current;
    if (observer.current) {
      observer.current.disconnect();
      observer.current = null;
    }
    // tear down the previous load via the loading task (PDFDocumentProxy has no
    // destroy() in pdfjs v6).
    if (loadingTask.current) {
      loadingTask.current.destroy();
      loadingTask.current = null;
    }
    instance.current = null;
    if (containerEl.current) containerEl.current.innerHTML = '';
    if (!props.src) return;
    try {
      loadingTask.current = pdfjsLib.current.getDocument(buildSource());
      loadingTask.current.onPassword = (_updatePassword: any, reason: any) => {
        _onPasswordrequestRef.current && _onPasswordrequestRef.current({
          reason
        });
      };
      // download progress in bytes; `total` may be 0/undefined when the server sends
      // no Content-Length header — pass the raw pdfjs onProgress payload through as-is.
      loadingTask.current.onProgress = (p: any) => _onProgressRef.current && _onProgressRef.current({
        loaded: p && p.loaded,
        total: p && p.total
      });
      const pdf = await loadingTask.current.promise;
      // stale (a newer load bumped the token + destroyed this task) — drop it.
      if (token !== renderToken.current) return;
      instance.current = pdf;
      if (current > pdf.numPages) setCurrent(pdf.numPages);
      _onLoadRef.current && _onLoadRef.current({
        numPages: pdf.numPages
      });
      await renderView();
    } catch (e: any) {
      // a destroyed task rejects its promise — suppress the abort for stale loads.
      if (token === renderToken.current) _onErrorRef.current && _onErrorRef.current(e);
    }
  }
  const applyFit = useCallback(async (mode: any) => {
    if (!instance.current || !containerEl.current) return;
    const n = Math.min(Math.max(current, 1), instance.current.numPages);
    const page = await instance.current.getPage(n);
    const vp = page.getViewport({
      scale: 1,
      rotation: rot
    });
    const cw = containerEl.current.clientWidth - 24;
    const ch = containerEl.current.clientHeight - 24;
    if (mode === 'width') setZoom(cw / vp.width);else setZoom(Math.min(cw / vp.width, ch / vp.height));
  }, [current, rot]);
  // ─── imperative handle (Phase 21 $expose) ────────────────────────────────────
  // 20 verbs. Collision-clear: NO `setPage` (React `page`-model auto-setter,
  // ROZ524 — use goToPage); none equals an emit name (load/error/pagechange/
  // pagesrendered/pagerendered/passwordrequest/progress/findresult); none is a Lit
  // reserved lifecycle. The navigation/zoom/rotate verbs drive $data (not the props),
  // so they work whether or not the consumer binds `page`. The document-level verbs
  // below are cheap passthroughs over the held PDFDocumentProxy (`instance`) that a
  // consumer can't reach otherwise without `getDocument()` + pdf.js knowledge:
  //   - download(filename?): save the original PDF bytes (instance.getData() ->
  //     Blob -> anchor click) — the single most-expected viewer affordance.
  //   - getMetadata(): document title/author/page-labels (tab title / info panel).
  //   - getOutline(): the bookmark/TOC tree (powers a navigation sidebar; outline
  //     dests map onto goToPage).
  //   - getPageElement(n): the rendered `.rozie-pdf-page[data-page]` DOM node for
  //     page n, or null if it isn't currently rendered — the documented mount
  //     point for a consumer overlay (see the DOM contract docs), paired with the
  //     `pagerendered` event for reactive geometry. NOT stable across zoom/
  //     rotation/mode changes — re-acquire per `pagerendered` firing, don't cache.
  // The four find verbs (find/findNext/findPrev/clearFind) drive the coarse
  // span-level highlight pass + emit `findresult`. `find/findNext/findPrev/clearFind`
  // are collision-vetted (no Lit reserved lifecycle, no `page`-model auto-setter clash).
  function getDocument() {
    return instance.current;
  }
  function getPageCount() {
    return instance.current ? instance.current.numPages : 0;
  }
  function goToPage(n: any) {
    if (!instance.current) return;
    const clamped = Math.min(Math.max(n, 1), instance.current.numPages);
    setCurrent(clamped);
    // programmatic navigation origin — scroll the target into view in continuous
    // mode (single-page mode re-renders that page via the $data.current $watch).
    // Called unconditionally (not gated on a change) so an explicit re-navigation
    // to the page the user has scrolled partly out of view re-centers it.
    if (props.renderAllPages) scrollToPage(clamped);
  }
  function nextPage() {
    goToPage(current + 1);
  }
  function prevPage() {
    goToPage(current - 1);
  }
  function setScale(s: any) {
    if (typeof s === 'number' && s > 0) setZoom(s);
  }
  function zoomIn() {
    setZoom(prev => Math.min(prev * 1.25, 10));
  }
  function zoomOut() {
    setZoom(prev => Math.max(prev / 1.25, 0.1));
  }
  function fitWidth() {
    applyFit('width');
  }
  function fitPage() {
    applyFit('page');
  }
  function rotateCW() {
    setRot(prev => (prev + 90) % 360);
  }
  function rotateCCW() {
    setRot(prev => (prev + 270) % 360);
  }
  // Save the original PDF bytes. getData() resolves the raw Uint8Array; wrap in a
  // Blob and trigger a download via a transient anchor. Resolves false before mount.
  async function download(filename: any) {
    if (!instance.current) return false;
    const bytes = await instance.current.getData();
    const url = URL.createObjectURL(new Blob([bytes], {
      type: 'application/pdf'
    }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'document.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return true;
  }
  // Document info (title/author/page labels) — resolves null before mount.
  function getMetadata() {
    return instance.current ? instance.current.getMetadata() : null;
  }
  // Bookmark / table-of-contents tree — resolves null when absent or before mount.
  function getOutline() {
    return instance.current ? instance.current.getOutline() : null;
  }
  // The rendered page's DOM node (see the DOM contract docs), or null if page n
  // isn't currently rendered (single-page mode viewing a different page, or
  // before any render). Mirrors scrollToPage's own lookup.
  function getPageElement(n: any) {
    return containerEl.current ? containerEl.current.querySelector('[data-page="' + n + '"]') : null;
  }

  // ─── text find/search (coarse span-level highlight) ──────────────────────────
  // find(query) scans EVERY page's extracted text for occurrences, navigates to +
  // highlights the first match, returns the match count, and emits `findresult`. The
  // highlight is COARSE / span-level: renderPage adds .rozie-pdf-find to whole
  // text-layer spans that CONTAIN the query (a query straddling two spans won't
  // highlight). findNext/findPrev cycle (wrap) through the per-occurrence match list;
  // clearFind resets the query + highlights. All async-safe over the `any`
  // PDFDocumentProxy (`instance`); no-op / return 0 before the document loads.
  async function find(query: any) {
    const q = (query == null ? '' : String(query)).trim().toLowerCase();
    findQuery.current = q;
    findMatches.current = [];
    findIndex.current = -1;
    if (!instance.current || !q) {
      renderView();
      _onFindresultRef.current && _onFindresultRef.current({
        query: q,
        matches: 0,
        current: 0
      });
      return 0;
    }
    const total = instance.current.numPages;
    for (let p = 1; p <= total; p++) {
      const page = await instance.current.getPage(p);
      const tc = await page.getTextContent();
      const text = tc.items.map((it: any) => it && it.str != null ? it.str : '').join('').toLowerCase();
      let from = 0;
      while (true) {
        const at = text.indexOf(q, from);
        if (at === -1) break;
        findMatches.current.push({
          page: p
        });
        from = at + q.length;
      }
    }
    if (findMatches.current.length) {
      findIndex.current = 0;
      const target = findMatches.current[0].page;
      // navigate if needed; if already on the target page, force a re-render so the
      // highlight pass runs (a no-op goToPage wouldn't trip the $data.current $watch).
      if (target !== current) goToPage(target);else renderView();
    } else {
      renderView();
    }
    _onFindresultRef.current && _onFindresultRef.current({
      query: q,
      matches: findMatches.current.length,
      current: findMatches.current.length ? 1 : 0
    });
    return findMatches.current.length;
  }
  function findNext() {
    if (!findMatches.current.length) return;
    findIndex.current = (findIndex.current + 1) % findMatches.current.length;
    const target = findMatches.current[findIndex.current].page;
    if (target !== current) goToPage(target);
    _onFindresultRef.current && _onFindresultRef.current({
      query: findQuery.current,
      matches: findMatches.current.length,
      current: findIndex.current + 1
    });
  }
  function findPrev() {
    if (!findMatches.current.length) return;
    findIndex.current = (findIndex.current - 1 + findMatches.current.length) % findMatches.current.length;
    const target = findMatches.current[findIndex.current].page;
    if (target !== current) goToPage(target);
    _onFindresultRef.current && _onFindresultRef.current({
      query: findQuery.current,
      matches: findMatches.current.length,
      current: findIndex.current + 1
    });
  }
  function clearFind() {
    findQuery.current = '';
    findMatches.current = [];
    findIndex.current = -1;
    renderView();
    _onFindresultRef.current && _onFindresultRef.current({
      query: '',
      matches: 0,
      current: 0
    });
  }

  const _applyFitRef = useRef(applyFit);
  _applyFitRef.current = applyFit;
  useEffect(() => {
    // mount-local (not a top-level script `let`) — set here so a late-resolving
    // dynamic import() below bails, and read by the returned teardown. Emitter-
    // hardening backlog item #2 (project_emitter_hardening_backlog): every
    // target keeps a $onMount setup-local in scope for its own returned
    // teardown, so this no longer needs the prior TOP-LEVEL-`let` workaround.
    let cancelled = false;
    containerEl.current = viewerEl.current;
    setCurrent(Math.max(1, _pageRef.current));
    setZoom(_scaleRef.current);
    setRot(_rotationRef.current);
    // autoFit resize sensor — always observing (cheap when idle); the callback
    // itself gates on the current $props.autoFit so toggling it at runtime needs
    // no observer teardown/recreation. No-ops via applyFit's own instance/
    // containerEl guard before a document has loaded.
    resizeObserver.current = new ResizeObserver(() => {
      if (_autoFitRef.current) _applyFitRef.current(_autoFitRef.current === 'width' ? 'width' : 'page');
    });
    resizeObserver.current.observe(containerEl.current);
    // lazy-load the engine (SSR-safe + code-split), then configure the worker and
    // load the document.
    import('pdfjs-dist').then((mod: any) => {
      if (cancelled) return;
      pdfjsLib.current = mod;
      pdfjsLib.current.GlobalWorkerOptions.workerSrc = _workerSrcRef.current || cdnBase() + '/build/pdf.worker.min.mjs';
      // hand off to the lazy $watch below rather than calling load() from this
      // (React: mount-frozen) closure — see the $data.engineReady note above.
      setEngineReady(prev => prev + 1);
    });
    return () => {
      cancelled = true;
      renderToken.current++;
      if (observer.current) {
        observer.current.disconnect();
        observer.current = null;
      }
      if (resizeObserver.current) {
        resizeObserver.current.disconnect();
        resizeObserver.current = null;
      }
      if (loadingTask.current) {
        loadingTask.current.destroy();
        loadingTask.current = null;
      }
      instance.current = null;
    };
  }, []);
  useEffect(() => {
    const _watch0Cur = [engineReady];
    const _watch0Prev = _watch0Seen.current;
    _watch0Seen.current = _watch0Cur;
    if (_watch0Prev === null || _watch0Cur.every((_v, _i) => Object.is(_v, _watch0Prev[_i]))) return;
    load();
  }, [engineReady]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch1Cur = [props.src];
    const _watch1Prev = _watch1Seen.current;
    _watch1Seen.current = _watch1Cur;
    if (_watch1Prev === null || _watch1Cur.every((_v, _i) => Object.is(_v, _watch1Prev[_i]))) return;
    load();
  }, [props.src]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch2Cur = [props.password];
    const _watch2Prev = _watch2Seen.current;
    _watch2Seen.current = _watch2Cur;
    if (_watch2Prev === null || _watch2Cur.every((_v, _i) => Object.is(_v, _watch2Prev[_i]))) return;
    load();
  }, [props.password]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch3Cur = [props.workerSrc];
    const _watch3Prev = _watch3Seen.current;
    _watch3Seen.current = _watch3Cur;
    if (_watch3Prev === null || _watch3Cur.every((_v, _i) => Object.is(_v, _watch3Prev[_i]))) return;
    const v = props.workerSrc;
    if (pdfjsLib.current && v) pdfjsLib.current.GlobalWorkerOptions.workerSrc = v;
  }, [props.workerSrc]);
  useEffect(() => {
    const _watch4Cur = [page];
    const _watch4Prev = _watch4Seen.current;
    _watch4Seen.current = _watch4Cur;
    if (_watch4Prev === null || _watch4Cur.every((_v, _i) => Object.is(_v, _watch4Prev[_i]))) return;
    const v = page;
    if (typeof v === 'number' && v >= 1 && v !== current) {
      setCurrent(v);
      if (props.renderAllPages) scrollToPage(v);
    }
  }, [page]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch5Cur = [props.scale];
    const _watch5Prev = _watch5Seen.current;
    _watch5Seen.current = _watch5Cur;
    if (_watch5Prev === null || _watch5Cur.every((_v, _i) => Object.is(_v, _watch5Prev[_i]))) return;
    const v = props.scale;
    if (typeof v === 'number' && v > 0) setZoom(v);
  }, [props.scale]);
  useEffect(() => {
    const _watch6Cur = [props.rotation];
    const _watch6Prev = _watch6Seen.current;
    _watch6Seen.current = _watch6Cur;
    if (_watch6Prev === null || _watch6Cur.every((_v, _i) => Object.is(_v, _watch6Prev[_i]))) return;
    const v = props.rotation;
    if (typeof v === 'number') setRot((v % 360 + 360) % 360);
  }, [props.rotation]);
  useEffect(() => {
    const _watch7Cur = [current];
    const _watch7Prev = _watch7Seen.current;
    _watch7Seen.current = _watch7Cur;
    if (_watch7Prev === null || _watch7Cur.every((_v, _i) => Object.is(_v, _watch7Prev[_i]))) return;
    const v = current;
    setPage(v);
    _onPagechangeRef.current && _onPagechangeRef.current({
      page: v
    });
    if (!props.renderAllPages) renderView();
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch8Cur = [zoom];
    const _watch8Prev = _watch8Seen.current;
    _watch8Seen.current = _watch8Cur;
    if (_watch8Prev === null || _watch8Cur.every((_v, _i) => Object.is(_v, _watch8Prev[_i]))) return;
    renderView();
  }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch9Cur = [rot];
    const _watch9Prev = _watch9Seen.current;
    _watch9Seen.current = _watch9Cur;
    if (_watch9Prev === null || _watch9Cur.every((_v, _i) => Object.is(_v, _watch9Prev[_i]))) return;
    renderView();
  }, [rot]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch10Cur = [props.renderAllPages];
    const _watch10Prev = _watch10Seen.current;
    _watch10Seen.current = _watch10Cur;
    if (_watch10Prev === null || _watch10Cur.every((_v, _i) => Object.is(_v, _watch10Prev[_i]))) return;
    renderView();
  }, [props.renderAllPages]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch11Cur = [props.textLayer];
    const _watch11Prev = _watch11Seen.current;
    _watch11Seen.current = _watch11Cur;
    if (_watch11Prev === null || _watch11Cur.every((_v, _i) => Object.is(_v, _watch11Prev[_i]))) return;
    renderView();
  }, [props.textLayer]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch12Cur = [props.query];
    const _watch12Prev = _watch12Seen.current;
    _watch12Seen.current = _watch12Cur;
    if (_watch12Prev === null || _watch12Cur.every((_v, _i) => Object.is(_v, _watch12Prev[_i]))) return;
    const v = props.query;
    if (v == null) return;
    const q = String(v);
    if (q) find(q);else clearFind();
  }, [props.query]); // eslint-disable-line react-hooks/exhaustive-deps

  const _rozieExposeRef = useRef({ getDocument, getPageCount, goToPage, nextPage, prevPage, setScale, zoomIn, zoomOut, fitWidth, fitPage, rotateCW, rotateCCW, download, getMetadata, getOutline, getPageElement, find, findNext, findPrev, clearFind });
  _rozieExposeRef.current = { getDocument, getPageCount, goToPage, nextPage, prevPage, setScale, zoomIn, zoomOut, fitWidth, fitPage, rotateCW, rotateCCW, download, getMetadata, getOutline, getPageElement, find, findNext, findPrev, clearFind };
  useImperativeHandle(ref, () => ({ getDocument: (...args: Parameters<typeof getDocument>): ReturnType<typeof getDocument> => flushSync(() => _rozieExposeRef.current.getDocument(...args)), getPageCount: (...args: Parameters<typeof getPageCount>): ReturnType<typeof getPageCount> => flushSync(() => _rozieExposeRef.current.getPageCount(...args)), goToPage: (...args: Parameters<typeof goToPage>): ReturnType<typeof goToPage> => flushSync(() => _rozieExposeRef.current.goToPage(...args)), nextPage: (...args: Parameters<typeof nextPage>): ReturnType<typeof nextPage> => flushSync(() => _rozieExposeRef.current.nextPage(...args)), prevPage: (...args: Parameters<typeof prevPage>): ReturnType<typeof prevPage> => flushSync(() => _rozieExposeRef.current.prevPage(...args)), setScale: (...args: Parameters<typeof setScale>): ReturnType<typeof setScale> => flushSync(() => _rozieExposeRef.current.setScale(...args)), zoomIn: (...args: Parameters<typeof zoomIn>): ReturnType<typeof zoomIn> => flushSync(() => _rozieExposeRef.current.zoomIn(...args)), zoomOut: (...args: Parameters<typeof zoomOut>): ReturnType<typeof zoomOut> => flushSync(() => _rozieExposeRef.current.zoomOut(...args)), fitWidth: (...args: Parameters<typeof fitWidth>): ReturnType<typeof fitWidth> => flushSync(() => _rozieExposeRef.current.fitWidth(...args)), fitPage: (...args: Parameters<typeof fitPage>): ReturnType<typeof fitPage> => flushSync(() => _rozieExposeRef.current.fitPage(...args)), rotateCW: (...args: Parameters<typeof rotateCW>): ReturnType<typeof rotateCW> => flushSync(() => _rozieExposeRef.current.rotateCW(...args)), rotateCCW: (...args: Parameters<typeof rotateCCW>): ReturnType<typeof rotateCCW> => flushSync(() => _rozieExposeRef.current.rotateCCW(...args)), download: (...args: Parameters<typeof download>): ReturnType<typeof download> => flushSync(() => _rozieExposeRef.current.download(...args)), getMetadata: (...args: Parameters<typeof getMetadata>): ReturnType<typeof getMetadata> => flushSync(() => _rozieExposeRef.current.getMetadata(...args)), getOutline: (...args: Parameters<typeof getOutline>): ReturnType<typeof getOutline> => flushSync(() => _rozieExposeRef.current.getOutline(...args)), getPageElement: (...args: Parameters<typeof getPageElement>): ReturnType<typeof getPageElement> => flushSync(() => _rozieExposeRef.current.getPageElement(...args)), find: (...args: Parameters<typeof find>): ReturnType<typeof find> => flushSync(() => _rozieExposeRef.current.find(...args)), findNext: (...args: Parameters<typeof findNext>): ReturnType<typeof findNext> => flushSync(() => _rozieExposeRef.current.findNext(...args)), findPrev: (...args: Parameters<typeof findPrev>): ReturnType<typeof findPrev> => flushSync(() => _rozieExposeRef.current.findPrev(...args)), clearFind: (...args: Parameters<typeof clearFind>): ReturnType<typeof clearFind> => flushSync(() => _rozieExposeRef.current.clearFind(...args)) }), []);

  return (
    <>
    <div ref={viewerEl} {...attrs} className={clsx("rozie-pdf", (attrs.className as string | undefined))} data-rozie-s-3c863364="" />
    </>
  );
});
export default PdfViewer;
