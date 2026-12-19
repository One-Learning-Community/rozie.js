import { forwardRef, useCallback, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { memo as _rozieMemo, useEffect as _rozieUseEffect, useSyncExternalStore as _rozieUseSyncExternalStore } from 'react';
import { clsx, rozieDisplay, useControllableState } from '@rozie/runtime-react';
import './TipTap.css';
import './TipTap.global.css';
import { Editor, Extension, Node } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Placeholder } from '@tiptap/extensions';
// Selection-anchored menu extensions (G2). SEPARATE packages (NOT in
// @tiptap/extensions), version-pinned in lockstep with @tiptap/core (3.23.5).
// Both export their extension as a NAMED export (`BubbleMenu` / `FloatingMenu`)
// — verified against the installed dist .d.ts — and are `.configure({ element })`
// Extensions that own Floating-UI positioning and append the host element to the
// editor's parent automatically (no manual document insertion needed).
//
// BubbleMenu is imported statically and is a REQUIRED peer: the built-in link editor
// is a BubbleMenu surface mounted on every editor. The three extensions below are
// OPTIONAL peers and are loaded with a dynamic import() only when their feature is
// used (see $onMount) — a static import would make every consumer install them
// whatever `peerDependenciesMeta` says (packages/ui/tiptap/tests/lazy-extensions.test.ts):
//   - @tiptap/extension-floating-menu   → the `floatingMenu` slot is filled
//   - @tiptap/extension-image           → `uploadImage` is set (named export `Image`)
//   - @tiptap/extension-character-count → `maxLength` is set or the `count` slot is filled
// Each is version-pinned in lockstep with @tiptap/core and read by its named export.
import { BubbleMenu } from '@tiptap/extension-bubble-menu';

// The live editor instance — null before mount / after destroy. Named `editor`
// (distinct from any template `ref="X"` name) so no capture-var-vs-ref double
// declaration trap (the Chart.js canvasEl/canvasNode lesson).

/** The `error` event payload: which optional extension chunk failed to load, and the load error. */
export interface TipTapErrorPayload {
  extension: 'floatingMenu' | 'image' | 'count';
  error: unknown;
}

interface CountCtx { characters: any; words: any; maxLength: any; over: any; }

interface ToolbarCtx { editor: any; }

interface BubbleMenuCtx { editor: any; }

interface FloatingMenuCtx { editor: any; }

interface LinkEditorCtx { editor: any; href: any; attrs: any; setLink: any; unsetLink: any; close: any; }

interface NodeViewCtx { node: any; selected: any; updateAttributes: any; getPos: any; editor: any; contentDOM: any; }

interface TipTapProps {
  /**
   * The editor's document content as an HTML string — the sole `model: true` prop (two-way `r-model`). Typing writes the new HTML back through the model path (TipTap's `onUpdate`); a consumer write reflects into the live document, echo-guarded so a programmatic set does not reset the selection or re-emit `update`.
   * @example
   * <TipTap html={content} onHtmlChange={setContent} placeholder="Start writing…" />
   */
  html?: string;
  defaultHtml?: string;
  onHtmlChange?: (html: string) => void;
  /**
   * Whether the document is editable. Toggling it calls TipTap's `setEditable` with `emitUpdate: false` (no spurious `update`). When `false`, the internal toolbar is hidden and the wrapper gets an `is-readonly` class.
   */
  editable?: boolean;
  /**
   * Placeholder text, forwarded to the editor host as `data-placeholder` + `aria-placeholder` and painted as ghost text on the first empty node via the bundled Placeholder extension. An empty string adds no placeholder.
   */
  placeholder?: string;
  /**
   * Whether to place the caret in the document on mount (TipTap's `autofocus` option).
   */
  autofocus?: boolean;
  /**
   * A CSS class applied to the contenteditable element (`editorProps.attributes.class`).
   */
  editorClass?: string;
  /**
   * The accessible name (`aria-label`) applied to the contenteditable element.
   */
  ariaLabel?: string;
  /**
   * ProseMirror `editorProps` passthrough — `handleKeyDown`, `handlePaste`, a custom `attributes`, etc. Spread **last** so consumer `editorProps` win the wrapper's attribute defaults.
   */
  editorProps?: Record<string, any>;
  /**
   * Extra TipTap extensions composed onto `StarterKit` — the consumer-extensibility passthrough (Link, Image, Mention, custom nodes/marks, …). Consumer extensions genuinely win for a StarterKit-bundled node or mark: a same-named custom extension (e.g. a custom `Link`) auto-disables the corresponding StarterKit key (unless explicitly configured via `starterKit`), and the final extension array is name-deduped keeping the last (consumer) occurrence — so a custom Link/Underline/OrderedList replaces StarterKit's without a "Duplicate extension names" warning.
   */
  extensions?: any[];
  /**
   * StarterKit config passthrough — spread into `StarterKit.configure(...)`. Accepts per-extension option objects or `false` to disable an extension, e.g. `{ heading:false }`, `{ heading:{ levels:[1,2] } }`, `{ link:false }`. A StarterKit-bundled node/mark is auto-disabled when a same-named custom extension is supplied via `extensions`; an explicitly-set key here is always respected and never overridden by that auto-disable scan.
   */
  starterKit?: Record<string, any>;
  /**
   * Custom ProseMirror node registration for the reactive `nodeView` portal slot — general facility, read ONCE at mount (setup-once construction, not reactive). Each entry: `{ name, tag, group, inline, atom, content, selectable, defining, attrs }` — `name` (required, unique node name), `tag` (required, parseHTML selector string | string[]), `group` (default `'block'`), `inline` (default `false`), `atom` (default `false` — no contentDOM), `content` (e.g. `'inline*'`; presence ⇒ the node gets an editable contentDOM), `selectable` (default `true`), `defining` (default `false`), `attrs` (`{ key: { default } }`, ProseMirror `addAttributes` shape). One `Node.create` is built per entry; all render through the SAME `nodeView` fragment, which dispatches on `scope.node.type.name`. An empty array (default) registers no custom nodes — zero overhead.
   * @example
   * <TipTap nodeSpecs={[{ name: 'mention', tag: 'span[data-mention]', group: 'inline', inline: true, atom: true, attrs: { id: { default: null } } }]} />
   */
  nodeSpecs?: any[];
  /**
   * An async image-upload hook, signature `(file: File) => Promise<...>`, resolving to the image URL, or to `{ src, alt }` to also set the alt text. When provided, the (otherwise-absent) Image extension is registered AND pasting/dropping image files uploads them via this function. Every pasted or dropped image file is uploaded at once, and each image is inserted as soon as its own upload finishes: at the caret / drop position, in file order, all of them together in the same place (the same list item or blockquote). A slow or failed upload does not hold back the others; a failed one is skipped. The caret is moved after the last inserted image only if you have not moved it or typed in the meantime, and inserting an image never focuses the editor. When `null` (default), the Image extension is absent and paste/drop are unchanged — zero overhead. The wrapper's paste/drop handling is a fallback: a consumer-supplied `editorProps.handlePaste` / `handleDrop` still wins.
   * @example
   * <TipTap uploadImage={uploadFn} />
   */
  uploadImage?: ((...args: any[]) => any) | null;
  /**
   * A soft character-count threshold. `null` (default) registers NO CharacterCount extension and renders no counter — zero overhead. A number registers CharacterCount (gated — see `enforceMaxLength`) and renders a live `characters / maxLength` counter (overridable via the `#count` slot); once `$data.count.characters` exceeds it, the counter gets the `over` state. Overflow is still ALLOWED unless `enforceMaxLength` is also set.
   * @example
   * <TipTap maxLength={500} />
   */
  maxLength?: (number) | null;
  /**
   * Opts into a HARD cap at `maxLength` (negative-opt-out — `false` by default, soft mode). When `true` AND `maxLength` is set, CharacterCount is configured with `{ limit: maxLength }`, so ProseMirror itself refuses input past the limit — no overflow ever reaches the document. When `false` (default), the counter still tracks and surfaces the `over` state past `maxLength`, but typing/pasting is never blocked. Has no effect when `maxLength` is `null`.
   */
  enforceMaxLength?: boolean;
  /**
   * A custom `shouldShow` predicate for the GENERAL `bubbleMenu` slot — the TipTap signature `({ editor, view, state, oldState, from, to }) => boolean`. When provided, it REPLACES the general bubbleMenu's default predicate (show on a non-empty text selection), turning the `bubbleMenu` slot into a fully consumer-controllable selection-tooling surface (e.g. show only inside a table, or only for a specific mark). When `null` (default), the default non-empty-selection behavior applies. Orthogonal to the built-in link editor, which is its own bubble-menu surface with a link-aware trigger. NOTE: as a Function prop it lowers to a loosely-typed callable on some targets (React `any` / Angular `unknown`) — pass a correctly-typed predicate; the wrapper forwards it verbatim to `BubbleMenu.configure({ shouldShow })`.
   * @example
   * <TipTap bubbleMenuShouldShow={({ editor }) => editor.isActive('table')} />
   */
  bubbleMenuShouldShow?: ((...args: any[]) => any) | null;
  onUpdate?: (payload: string) => void;
  onSelectionUpdate?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  onReady?: (payload: Editor) => void;
  onError?: (payload: TipTapErrorPayload) => void;
  renderCount?: (ctx: CountCtx) => ReactNode;
  renderToolbar?: (ctx: ToolbarCtx) => ReactNode;
  renderBubbleMenu?: (ctx: BubbleMenuCtx) => ReactNode;
  renderFloatingMenu?: (ctx: FloatingMenuCtx) => ReactNode;
  renderLinkEditor?: (ctx: LinkEditorCtx) => ReactNode;
  renderNodeView?: (ctx: NodeViewCtx) => ReactNode;
  slots?: Record<string, () => import('react').ReactNode>;
}

export interface TipTapHandle {
  getEditor: (...args: any[]) => any;
  focusEditor: (...args: any[]) => any;
  blurEditor: (...args: any[]) => any;
  getHTML: (...args: any[]) => any;
  getJSON: (...args: any[]) => any;
  getText: (...args: any[]) => any;
  setContent: (...args: any[]) => any;
  clearContent: (...args: any[]) => any;
  toggleBold: (...args: any[]) => any;
  toggleItalic: (...args: any[]) => any;
  toggleHeading: (...args: any[]) => any;
  toggleBulletList: (...args: any[]) => any;
  toggleUnderline: (...args: any[]) => any;
  toggleOrderedList: (...args: any[]) => any;
  undo: (...args: any[]) => any;
  redo: (...args: any[]) => any;
  chain: (...args: any[]) => any;
  isActive: (...args: any[]) => any;
  can: (...args: any[]) => any;
  isEmpty: (...args: any[]) => any;
  getCharacterCount: (...args: any[]) => any;
  getWordCount: (...args: any[]) => any;
  openLinkEditor: (...args: any[]) => any;
  setLink: (...args: any[]) => any;
  unsetLink: (...args: any[]) => any;
}

const _rozieEffectDepthKey = Symbol.for('rozie:react:effect-depth');
function _rozieEffectDepth(): number {
  return (globalThis as unknown as Record<symbol, number | undefined>)[_rozieEffectDepthKey] ?? 0;
}
function _rozieTracked<T>(fn: () => T): T {
  const g = globalThis as unknown as Record<symbol, number | undefined>;
  g[_rozieEffectDepthKey] = _rozieEffectDepth() + 1;
  try {
    return fn();
  } finally {
    g[_rozieEffectDepthKey] = _rozieEffectDepth() - 1;
  }
}
function useEffect(effect: import('react').EffectCallback, deps?: import('react').DependencyList): void {
  _rozieUseEffect(() => {
    const cleanup = _rozieTracked(effect);
    return typeof cleanup === 'function' ? () => _rozieTracked(cleanup) : cleanup;
  }, deps);
}

interface _RoziePortalEntry {
  readonly key: number;
  readonly container: Element;
  readonly content: import('react').ReactNode;
}
function _rozieCreatePortalStore() {
  let entries: readonly _RoziePortalEntry[] = [];
  let nextKey = 0;
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };
  // Inside a Rozie effect `flushSync` cannot flush (React warns and degrades to the
  // end of the passive flush), so only notify: the sync-lane render commits at the end
  // of that flush. Outside, commit before returning so the engine sees the content.
  const commit = (next: readonly _RoziePortalEntry[]): void => {
    entries = next;
    if (_rozieEffectDepth() > 0) notify();
    else flushSync(notify);
  };
  return {
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: (): readonly _RoziePortalEntry[] => entries,
    add: (container: Element, content: import('react').ReactNode): number => {
      const key = nextKey++;
      commit([...entries, { key, container, content }]);
      return key;
    },
    update: (key: number, content: import('react').ReactNode): void => {
      if (!entries.some((e) => e.key === key)) return;
      commit(entries.map((e) => (e.key === key ? { key, container: e.container, content } : e)));
    },
    remove: (key: number): void => {
      if (!entries.some((e) => e.key === key)) return;
      commit(entries.filter((e) => e.key !== key));
    },
    clear: (): void => {
      if (entries.length === 0) return;
      commit([]);
    },
  };
}
type _RoziePortalStore = ReturnType<typeof _rozieCreatePortalStore>;
const _RoziePortalHost = _rozieMemo(function _RoziePortalHost(props: { store: _RoziePortalStore }): JSX.Element {
  const entries = _rozieUseSyncExternalStore(props.store.subscribe, props.store.getSnapshot, props.store.getSnapshot);
  return <>{entries.map((entry) => createPortal(entry.content, entry.container, String(entry.key)))}</>;
});

const TipTap = forwardRef<TipTapHandle, TipTapProps>(function TipTap(_props: TipTapProps, ref): JSX.Element {
  const _roziePortalStore = useState(_rozieCreatePortalStore)[0];
  const __defaultEditorProps = useState(() => (() => ({}))())[0];
  const __defaultExtensions = useState(() => (() => [])())[0];
  const __defaultStarterKit = useState(() => (() => ({}))())[0];
  const __defaultNodeSpecs = useState(() => (() => [])())[0];
  const props: Omit<TipTapProps, 'editable' | 'placeholder' | 'autofocus' | 'editorClass' | 'ariaLabel' | 'editorProps' | 'extensions' | 'starterKit' | 'nodeSpecs' | 'uploadImage' | 'maxLength' | 'enforceMaxLength' | 'bubbleMenuShouldShow'> & { editable: boolean; placeholder: string; autofocus: boolean; editorClass: string; ariaLabel: string; editorProps: Record<string, any>; extensions: any[]; starterKit: Record<string, any>; nodeSpecs: any[]; uploadImage: ((...args: any[]) => any) | null; maxLength: (number) | null; enforceMaxLength: boolean; bubbleMenuShouldShow: ((...args: any[]) => any) | null } = {
    ..._props,
    editable: _props.editable ?? true,
    placeholder: _props.placeholder ?? '',
    autofocus: _props.autofocus ?? false,
    editorClass: _props.editorClass ?? '',
    ariaLabel: _props.ariaLabel ?? 'Rich text editor',
    editorProps: _props.editorProps ?? __defaultEditorProps,
    extensions: _props.extensions ?? __defaultExtensions,
    starterKit: _props.starterKit ?? __defaultStarterKit,
    nodeSpecs: _props.nodeSpecs ?? __defaultNodeSpecs,
    uploadImage: _props.uploadImage ?? null,
    maxLength: _props.maxLength ?? null,
    enforceMaxLength: _props.enforceMaxLength ?? false,
    bubbleMenuShouldShow: _props.bubbleMenuShouldShow ?? null,
  };
  const _renderToolbarRef = useRef(props.renderToolbar);
  _renderToolbarRef.current = props.renderToolbar;
  const _renderBubbleMenuRef = useRef(props.renderBubbleMenu);
  _renderBubbleMenuRef.current = props.renderBubbleMenu;
  const _renderFloatingMenuRef = useRef(props.renderFloatingMenu);
  _renderFloatingMenuRef.current = props.renderFloatingMenu;
  const _renderLinkEditorRef = useRef(props.renderLinkEditor);
  _renderLinkEditorRef.current = props.renderLinkEditor;
  const _renderNodeViewRef = useRef(props.renderNodeView);
  _renderNodeViewRef.current = props.renderNodeView;
  interface ReactivePortalHandle {
    update(scope: unknown): void;
    dispose(): void;
  }
  const portals = {
    toolbar: (container: HTMLElement, scope: { editor: unknown }): (() => void) => {
      const slot = _renderToolbarRef.current ?? props.slots?.['toolbar'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal toolbar { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-toolbar', '2aeee876');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
    bubbleMenu: (container: HTMLElement, scope: { editor: unknown }): (() => void) => {
      const slot = _renderBubbleMenuRef.current ?? props.slots?.['bubbleMenu'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal bubbleMenu { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-bubbleMenu', '2aeee876');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
    floatingMenu: (container: HTMLElement, scope: { editor: unknown }): (() => void) => {
      const slot = _renderFloatingMenuRef.current ?? props.slots?.['floatingMenu'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal floatingMenu { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-floatingMenu', '2aeee876');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
    linkEditor: (container: HTMLElement, scope: { editor: unknown; href: unknown; attrs: unknown; setLink: unknown; unsetLink: unknown; close: unknown }): ReactivePortalHandle => {
      const slot = _renderLinkEditorRef.current ?? props.slots?.['linkEditor'];
      if (typeof slot !== 'function') return { update() {}, dispose() {} };
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal linkEditor { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-linkEditor', '2aeee876');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return {
        update: (s: { editor: unknown; href: unknown; attrs: unknown; setLink: unknown; unsetLink: unknown; close: unknown }): void => _roziePortalStore.update(entryKey, slot(s)),
        dispose: (): void => _roziePortalStore.remove(entryKey),
      };
    },
    nodeView: (container: HTMLElement, scope: { node: unknown; selected: unknown; updateAttributes: unknown; getPos: unknown; editor: unknown; contentDOM: unknown }): ReactivePortalHandle => {
      const slot = _renderNodeViewRef.current ?? props.slots?.['nodeView'];
      if (typeof slot !== 'function') return { update() {}, dispose() {} };
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal nodeView { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-nodeView', '2aeee876');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return {
        update: (s: { node: unknown; selected: unknown; updateAttributes: unknown; getPos: unknown; editor: unknown; contentDOM: unknown }): void => _roziePortalStore.update(entryKey, slot(s)),
        dispose: (): void => _roziePortalStore.remove(entryKey),
      };
    },
  };
  const lastHtml = useRef<any>(null);
  const bubbleMenuEl = useRef<any>(null);
  const floatingMenuEl = useRef<any>(null);
  const linkEditorEl = useRef<any>(null);
  const editor = useRef<any>(null);
  const openFlag = useRef(false);
  const toolbarDispose = useRef<any>(null);
  const bubbleMenuDispose = useRef<any>(null);
  const floatingMenuDispose = useRef<any>(null);
  const linkEditorHandle = useRef<any>(null);
  const linkInputEl = useRef<any>(null);
  const lastLinkKey = useRef<any>(null);
  const [html, setHtml] = useControllableState({
    value: props.html,
    defaultValue: props.defaultHtml ?? '<p>Start writing…</p>',
    onValueChange: props.onHtmlChange,
  });
  const _ariaLabelRef = useRef(props.ariaLabel);
  _ariaLabelRef.current = props.ariaLabel;
  const _autofocusRef = useRef(props.autofocus);
  _autofocusRef.current = props.autofocus;
  const _bubbleMenuShouldShowRef = useRef(props.bubbleMenuShouldShow);
  _bubbleMenuShouldShowRef.current = props.bubbleMenuShouldShow;
  const _editableRef = useRef(props.editable);
  _editableRef.current = props.editable;
  const _editorClassRef = useRef(props.editorClass);
  _editorClassRef.current = props.editorClass;
  const _editorPropsRef = useRef(props.editorProps);
  _editorPropsRef.current = props.editorProps;
  const _enforceMaxLengthRef = useRef(props.enforceMaxLength);
  _enforceMaxLengthRef.current = props.enforceMaxLength;
  const _extensionsRef = useRef(props.extensions);
  _extensionsRef.current = props.extensions;
  const _maxLengthRef = useRef(props.maxLength);
  _maxLengthRef.current = props.maxLength;
  const _nodeSpecsRef = useRef(props.nodeSpecs);
  _nodeSpecsRef.current = props.nodeSpecs;
  const _onBlurRef = useRef(props.onBlur);
  _onBlurRef.current = props.onBlur;
  const _onErrorRef = useRef(props.onError);
  _onErrorRef.current = props.onError;
  const _onFocusRef = useRef(props.onFocus);
  _onFocusRef.current = props.onFocus;
  const _onReadyRef = useRef(props.onReady);
  _onReadyRef.current = props.onReady;
  const _onSelectionUpdateRef = useRef(props.onSelectionUpdate);
  _onSelectionUpdateRef.current = props.onSelectionUpdate;
  const _onUpdateRef = useRef(props.onUpdate);
  _onUpdateRef.current = props.onUpdate;
  const _placeholderRef = useRef(props.placeholder);
  _placeholderRef.current = props.placeholder;
  const _starterKitRef = useRef(props.starterKit);
  _starterKitRef.current = props.starterKit;
  const _uploadImageRef = useRef(props.uploadImage);
  _uploadImageRef.current = props.uploadImage;
  const _htmlRef = useRef(html);
  _htmlRef.current = html;
  const [active, setActive] = useState({
    bold: false,
    italic: false,
    h1: false,
    h2: false,
    bulletList: false,
    underline: false,
    orderedList: false,
    link: false
  });
  const [count, setCount] = useState({
    characters: 0,
    words: 0
  });
  const [linkState, setLinkState] = useState({
    href: '',
    attrs: {}
  });
  const toolbarEl = useRef<HTMLDivElement | null>(null);
  const editorEl = useRef<HTMLDivElement | null>(null);
  const _watch0Seen = useRef<unknown[] | null>(null);
  const _watch1Seen = useRef<unknown[] | null>(null);

  // Last link state refreshLink() reflected, as a compare key — lets refreshLink
  // early-return when the link mark is unchanged (a keystroke fires BOTH onUpdate
  // and onSelectionUpdate, so refreshLink would otherwise run — and re-render the
  // #linkEditor fragment — twice per keystroke).
  // ── Link editor (#2) surface. Its OWN dedicated bubble-menu instance (distinct
  // `pluginKey: 'rozieLinkEditor'`) with a link-aware trigger, orthogonal to the
  // general `bubbleMenu` slot. `linkEditorEl` is the imperatively-created host handed
  // to that BubbleMenu extension (the bubbleMenuEl discipline — engine owns
  // positioning). COMPONENT-scope for the same hoist reason as the menu els.
  //   - When the consumer fills the `#linkEditor` slot → `linkEditorHandle` is the
  //     REACTIVE portal handle ({ update, dispose }); refreshLink() re-renders it in
  //     place (Spike 016 proved a reactive portal survives the bubble-menu
  //     extension's element.remove()/appendChild detach-reattach cycles).
  //   - Otherwise → the component builds its OWN default form imperatively into
  //     `linkEditorEl` (`linkInputEl` = its URL <input>); refreshLink() imperatively
  //     refreshes the input value. Pure-script ⇒ byte-identical across all 6 targets,
  //     no framework-reconciliation risk, and no portal default-content (the emitter
  //     renders none for an unfilled portal slot).
  // `openFlag` = the toolbar Link button's create-mode trigger (set true on click,
  // cleared on Apply/Remove/Cancel/blur); the link-aware shouldShow shows the editor
  // when `editor.isActive('link')` (edit mode) OR `openFlag` (create mode).
  // The `bubbleMenu` / `floatingMenu` portal-slot dispose handles + the imperatively
  // created menu host elements. COMPONENT-scope for the same hoist reason as
  // toolbarDispose — and the host els must be reachable from BOTH the pre-`new
  // Editor` extension build (the menu extension needs its `element` at construction)
  // AND the post-construction portal mount, so they live here too (not $onMount
  // locals). Each stays null when its slot is unfilled (zero overhead, no $portals
  // reference fired — the nodeView discipline).
  // The `toolbar` portal slot's dispose handle. COMPONENT-scope (top-level let),
  // NOT a $onMount-local — the Solid emitter hoists the $onMount-returned cleanup
  // into a sibling onCleanup() OUTSIDE the mount-body IIFE, so a mount-local would
  // lose scope there (the Chart.js tooltipEl/tooltipDispose hoist lesson).
  // The raw HTML string the editor currently reflects. Compared against in the
  // $props.html reconciler so the watcher's mount-time fire is a no-op: the
  // editor is created with `content: $props.html`, so right after mount the bound
  // model already matches and setContent must NOT re-run (re-running it replaces
  // the whole ProseMirror document and resets the selection — the official
  // @tiptap/* wrappers guard the same way against the *raw* value, never against
  // the normalized `editor.getHTML()`). This is the CodeMirror suppress-echo
  // guard in HTML-string form (flatpickr lineage).
  // The live editor instance — null before mount / after destroy. Named `editor`
  // (distinct from any template `ref="X"` name) so no capture-var-vs-ref double
  // declaration trap (the Chart.js canvasEl/canvasNode lesson).
  // Recompute the internal toolbar's active-mark booleans from the live editor.
  const refreshActive = useCallback(() => {
    if (!editor.current) return;
    setActive({
      bold: editor.current.isActive('bold'),
      italic: editor.current.isActive('italic'),
      h1: editor.current.isActive('heading', {
        level: 1
      }),
      h2: editor.current.isActive('heading', {
        level: 2
      }),
      bulletList: editor.current.isActive('bulletList'),
      underline: editor.current.isActive('underline'),
      orderedList: editor.current.isActive('orderedList'),
      link: editor.current.isActive('link')
    });
  }, []);
  // ── Link editor (#2) command helpers + reactive refresh. TOP-LEVEL const arrows
  // (siblings of refreshActive/refreshCount) so every `editor` read sits at the same
  // shallow, proven-safe depth — never nested inside an object-literal method (the
  // redirectNestedThis gap [[project_emitter_redirect_nested_this_gap]]). The link
  // scope's setLink/unsetLink/close are these top-level fns, referenced by identity
  // from buildLinkScope so the consumer fragment (and the built-in form) call the
  // SAME verbs. `extendMarkRange('link')` widens the selection to the whole link so
  // an edit/removal applies to the entire mark, not just the caret word.
  //
  // DECLARATION ORDER IS LOAD-BEARING (topological, leaves first): apply/remove/close
  // → buildLinkScope → refreshLink → openLinkEditor. The React/Solid/Lit emitters lift
  // reactive closures into useCallback/memo with eager dependency ARRAYS, so a forward
  // reference to a later-declared reactive const is a hard TS2448 (use-before-decl) —
  // unlike a deferred function BODY, which is fine. apply/removeLink therefore do NOT
  // call refreshLink (which would make them depend on it and re-introduce a cycle):
  // the setLink/unsetLink chain dispatches a transaction that fires onSelectionUpdate +
  // onUpdate, both of which already call refreshLink. Only openLinkEditor (safely last)
  // calls it, for immediate prefill on the create affordance.
  function applyLink(attrs: any) {
    // A link mark requires a non-empty href — ignore an empty Apply (built-in form)
    // or a hrefless consumer setLink rather than writing a degenerate `<a href="">`.
    if (!attrs || typeof attrs.href !== 'string' || !attrs.href.trim()) return;
    editor.current?.chain().focus().extendMarkRange('link').setLink(attrs).run();
    openFlag.current = false;
  }
  function removeLink() {
    editor.current?.chain().focus().extendMarkRange('link').unsetLink().run();
    openFlag.current = false;
  }
  // Force the link-editor BubbleMenu to open/close right now, matching openFlag
  // (bug fix — quick 260809-6zp). `editor?.commands.focus()` alone is NOT
  // sufficient: TipTap's `focus` command early-returns with NO dispatch whenever
  // `view.hasFocus() && position === null` (the whole document is already
  // focused — the COMMON case once the create/close affordance is invoked from
  // a `@mousedown.prevent`-guarded control, which deliberately never blurs the
  // editor). And even a dispatched but otherwise-INERT transaction (no doc/
  // selection change) is not enough either: @tiptap/extension-bubble-menu's own
  // `update()` short-circuits with `isSame = !selectionChanged && !docChanged`
  // BEFORE it ever re-runs `shouldShow` — so a no-op dispatch is silently
  // swallowed by the extension's OWN guard, not just TipTap's `focus` command.
  // The extension's `transactionHandler` (its own doc comment: "This allows
  // external code to trigger ... via `editor.view.dispatch(editor.state.tr
  // .setMeta(pluginKey, 'updatePosition'))`") is the official escape hatch: a
  // transaction tagged with THIS surface's own `pluginKey` ('rozieLinkEditor')
  // calls `show()`/`hide()` directly, bypassing both guards. This bit both
  // `openLinkEditor` (create-mode toolbar button) and `closeLink` (built-in
  // Cancel AND any consumer `close()`), on every target, whenever the editor
  // was already focused. `editor` is the raw TipTap `Editor` instance on all 6.
  function forceMenuRecheck() {
    if (!editor.current) return;
    const visible = editor.current.isEditable && (editor.current.isActive('link') || openFlag.current);
    editor.current.view.dispatch(editor.current.state.tr.setMeta('rozieLinkEditor', visible ? 'show' : 'hide'));
  }
  function closeLink() {
    openFlag.current = false;
    // "Cancel" = discard the unsaved edit: revert the built-in form's input to the
    // current link href. The surface itself is link-anchored (like Google Docs) — it
    // stays while the caret is on a link and hides once openFlag is clear and the
    // caret is off any link (or the doc is not editable).
    if (linkInputEl.current) linkInputEl.current.value = linkState.href;
    editor.current?.commands.focus();
    forceMenuRecheck();
  }
  // The reactive `#linkEditor` slot scope — keys EXACTLY { editor, href, attrs,
  // setLink, unsetLink, close } (spec §5.3). `attrs` is the raw link mark attrs
  // object so a consumer can read custom attrs (e.g. data-course-link); setLink
  // forwards whatever attrs object it is handed VERBATIM (REQ-42 — persistence of a
  // custom attr is the consumer's Link.extend concern, not this wrapper's).
  //
  // Takes `href`/`attrs` as PARAMETERS rather than reading `$data.linkState` —
  // every caller has just computed (or is about to compute) these values
  // directly from the live editor, and reading them back off `$data`
  // immediately after a same-tick write hits the React setState-is-async
  // stale-read trap (the D-04 prefill fix's own class of bug, here on the
  // ONGOING reactive-refresh path rather than the one-time mount path). Passing
  // them straight through keeps every target reading the value that was ACTUALLY
  // just computed, not a framework-buffered echo of it.
  const buildLinkScope = useCallback((href: any, attrs: any) => ({
    editor: editor.current,
    href,
    attrs,
    setLink: applyLink,
    unsetLink: removeLink,
    close: closeLink
  }), [applyLink, closeLink, removeLink]);
  // Recompute link state from the live editor + drive the surface. Called from
  // onSelectionUpdate + onUpdate (and after content sets). When the consumer slot is
  // filled, re-render the reactive portal in place; otherwise refresh the built-in
  // form's input value — but NOT while the user is typing in it (don't stomp mid-edit).
  const refreshLink = useCallback(() => {
    if (!editor.current) return;
    const a = editor.current.getAttributes('link');
    const href = a.href || '';
    // Early-return when the link mark is unchanged — collapses the twice-per-keystroke
    // onUpdate+onSelectionUpdate double-fire to one effective refresh (no redundant
    // reactive-portal re-render of the #linkEditor fragment on caret moves that don't
    // change the link).
    const key = href + ' ' + JSON.stringify(a);
    if (key === lastLinkKey.current) return;
    lastLinkKey.current = key;
    setLinkState({
      href,
      attrs: a
    });
    if (linkEditorHandle.current) {
      linkEditorHandle.current.update(buildLinkScope(href, a));
    } else if (linkInputEl.current && !linkInputEl.current.matches(':focus')) {
      // `matches(':focus')` (NOT `document.activeElement === linkInputEl`) so the "is
      // the user typing in this input?" guard holds inside a shadow root — on the Lit
      // target document.activeElement is the shadow HOST, so a document.activeElement
      // check would always miss and stomp the user's in-progress URL. `:focus` is
      // per-element and shadow-boundary-agnostic.
      linkInputEl.current.value = href;
    }
  }, [buildLinkScope]);
  // Toolbar Link button (create affordance, ask C's deferred button): flip the
  // open flag so the link-aware shouldShow surfaces the editor on the current
  // selection, prefilled with any existing href. Declared AFTER refreshLink so its
  // reactive dep array references an already-declared const (see order note above).
  const openLinkEditor = useCallback(() => {
    openFlag.current = true;
    editor.current?.commands.focus();
    refreshLink();
    forceMenuRecheck();
  }, [forceMenuRecheck, refreshLink]);
  // Build the batteries-included default link-editor form imperatively into the
  // engine-managed host (the bubble-menu extension owns positioning). Vanilla DOM
  // so it is byte-identical across all 6 targets and the framework never reconciles
  // it. Enter = Apply, Escape = Cancel. Used ONLY when the `#linkEditor` slot is
  // unfilled; a filled slot renders the consumer fragment via the reactive portal.
  const buildDefaultLinkEditor = useCallback((el: any) => {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'rozie-tiptap-link-input';
    input.placeholder = 'https://…';
    const apply = document.createElement('button');
    apply.type = 'button';
    apply.className = 'rozie-tiptap-link-apply';
    apply.textContent = 'Apply';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'rozie-tiptap-link-remove';
    remove.textContent = 'Remove';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'rozie-tiptap-link-cancel';
    cancel.textContent = 'Cancel';
    // Keep the caret/selection in the document when a control is pressed (a plain
    // click would blur the editor and collapse the selection before the command runs).
    const keepFocus = (e: any) => e.preventDefault();
    for (const b of [apply, remove, cancel] as any) b.addEventListener('mousedown', keepFocus);
    apply.addEventListener('click', () => applyLink({
      href: input.value
    }));
    remove.addEventListener('click', removeLink);
    cancel.addEventListener('click', closeLink);
    input.addEventListener('keydown', (e: any) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyLink({
          href: input.value
        });
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeLink();
      }
    });
    el.appendChild(input);
    el.appendChild(apply);
    el.appendChild(remove);
    el.appendChild(cancel);
    linkInputEl.current = input;
  }, [applyLink, closeLink, removeLink]);
  // Recompute the character/word counter from the live editor (D-05). Robust to
  // CharacterCount being absent (maxLength unset, no #count slot): reads
  // `editor.storage.characterCount` when the extension is registered, else falls
  // back to a plain text derivation so `getCharacterCount`/`getWordCount` and the
  // #count slot's numbers are never stale.
  const refreshCount = useCallback(() => {
    if (!editor.current) return;
    const storage = editor.current.storage.characterCount;
    setCount({
      characters: storage ? storage.characters() : editor.current.getText().length,
      words: storage ? storage.words() : editor.current.getText().split(/\s+/).filter(Boolean).length
    });
  }, []);
  // ── StarterKit collision-aware config (ask A). StarterKit bundles several
  // node/mark extensions INTERNALLY (invisible to a top-level array dedup) —
  // e.g. its own `Link`. A consumer supplying a custom same-named extension via
  // `extensions` therefore collides with StarterKit's copy and TipTap warns
  // "Duplicate extension names found" while keeping BOTH; only
  // `StarterKit.configure({ link:false })` actually disables StarterKit's. This
  // map + helper make "consumer wins" true by auto-disabling the StarterKit key
  // whenever the consumer supplies a same-named extension AND has not already
  // decided that key's fate via the `starterKit` prop. Identity for the 15
  // node/mark keys StarterKit exposes as `Partial<Options> | false`, plus the
  // undo/redo option key `undoRedo` — mapped from BOTH its actual installed
  // `.name` (`'undoRedo'`, verified against `@tiptap/extensions@3.23.5`) and the
  // TipTap v2 alias `'history'` as a safety net for a consumer porting a v2
  // History extension. Structural/plumbing StarterKit keys (document, text,
  // dropcursor, gapcursor, listKeymap, trailingNode) are NOT node/mark
  // replacements and are intentionally excluded.
  const STARTERKIT_COLLISION_MAP = useMemo(() => ({
    bold: 'bold',
    italic: 'italic',
    strike: 'strike',
    code: 'code',
    heading: 'heading',
    paragraph: 'paragraph',
    blockquote: 'blockquote',
    codeBlock: 'codeBlock',
    hardBreak: 'hardBreak',
    horizontalRule: 'horizontalRule',
    bulletList: 'bulletList',
    orderedList: 'orderedList',
    listItem: 'listItem',
    link: 'link',
    underline: 'underline',
    undoRedo: 'undoRedo',
    history: 'undoRedo'
  }), []);
  // Pure helper — returns `userConfig` extended so any StarterKit-bundled
  // node/mark the consumer replaced (a same-named entry in `exts`) is disabled
  // UNLESS the consumer already decided that key's fate in `userConfig` (an `in`
  // presence check, so an explicit `false` OR an explicit options object both
  // count as "consumer decided" — D-02, consumer wins unless configured
  // explicitly). Never invokes consumer code — only reads `.name` and does key
  // presence checks (guards a non-object/missing `.name` entry by skipping it).
  const buildStarterKitConfig = useCallback((userConfig: any, exts: any) => {
    const effective = {
      ...userConfig
    };
    for (const ext of exts as any) {
      const name = ext && typeof ext === 'object' ? ext.name : undefined;
      if (typeof name !== 'string') continue;
      const optionKey = STARTERKIT_COLLISION_MAP[name];
      if (optionKey && !(optionKey in effective)) effective[optionKey] = false;
    }
    return effective;
  }, []);
  // Pure helper — D-03 last-wins safety net over the FINAL assembled extension
  // array. Dedupes by `.name`, keeping the LAST occurrence (later = consumer).
  // A nameless/unnamed entry is never collapsed against another nameless entry
  // — each survives, keyed by a per-entry unique fallback rather than a shared
  // `undefined` key.
  const dedupeExtensionsByName = useCallback((exts: any) => {
    const byKey = new Map();
    let anonSeq = 0;
    for (const ext of exts as any) {
      const name = ext && typeof ext === 'object' ? ext.name : undefined;
      const key = typeof name === 'string' ? name : `__rozie_anon_${anonSeq++}`;
      byKey.set(key, ext);
    }
    return [...byKey.values()];
  }, []);
  // ── Reactive node-view portal slot (Phase 33 — the FIRST shipped `reactive`
  // portal slot, the marquee TipTap differentiator; generalized in Phase
  // 260719-d9e / ask B). When the consumer fills the `nodeView` slot AND
  // supplies one or more `nodeSpecs`, each spec becomes its own custom
  // ProseMirror node rendering the SAME consumer fragment as a custom node
  // *in-engine*, re-rendering it in place on every transaction via the
  // reactive handle `$portals.nodeView(dom, scope) => { update, dispose }`
  // (REQ-22). The fragment dispatches on `scope.node.type.name` to tell the
  // specs apart (D-03 — single-slot-dispatch, no dynamic per-type slot names).
  //
  // A spec with NO `content` (typically `atom:true`) is a NON-EDITABLE node —
  // no contentDOM — driven purely by selectNode/deselectNode/update(node) →
  // handle.update so the fragment re-renders in place (engine-driven; no Rozie
  // reactive loop). Proven originally by the @mention-chip recipe (Spike 009 /
  // REQ-26), now shipped as a `nodeSpecs` entry in the example demos.
  //
  // A spec WITH `content` (e.g. `'inline*'`) is an EDITABLE BLOCK — it HAS a
  // contentDOM. ProseMirror owns the editable hole; the consumer fragment
  // renders chrome wrapping a [data-rozie-hole] placeholder and the per-target
  // portal bridge grafts contentDOM into that hole — native-ref on
  // React/Solid/Lit, querySelector-after-render on Vue/Svelte/Angular. The
  // .rozie source merely passes `contentDOM` in scope; the graft mechanism is
  // PER-TARGET and lives in the emitted portal bridge, not here. Proven
  // originally by the editable-callout recipe (Spike 008 / REQ-23), now shipped
  // as a `nodeSpecs` entry in the example demos.
  //
  // $portals.nodeView is read directly inside the top-level `addNodeView`
  // closure below — the emitter resolves the synthesized portals object at
  // component scope on all six targets (quick 260829-cd4), so no mount-lifecycle
  // capture is needed here. ROZ149 guards the one remaining hazard: a
  // `$portals.*` read evaluated during setup/render rather than at call time.
  // (Unrelated: $refs stays $onMount-only per ROZ123 — not a constraint on this
  // closure, which reads no $refs.)
  function makeNodeView(spec: any) {
    return (props: any) => {
      const {
        node,
        getPos,
        editor: ed
      } = props;
      // hasContentDOM derives from the spec, not a bare boolean: an editable node
      // is one that is NOT an atom and declares `content` (e.g. 'inline*').
      const hasContentDOM = !spec.atom && !!spec.content;
      // engine-owned outer host the consumer fragment mounts into.
      const dom = document.createElement(hasContentDOM ? 'div' : 'span');
      dom.className = hasContentDOM ? 'rozie-tiptap-nodeview rozie-tiptap-nodeview--block' : 'rozie-tiptap-nodeview rozie-tiptap-nodeview--inline';
      // EDITABLE nodes own a ProseMirror-managed contentDOM; the bridge grafts it
      // into the consumer fragment's [data-rozie-hole]. ATOM nodes have none.
      const contentDOM = hasContentDOM ? document.createElement(dom.tagName === 'DIV' ? 'div' : 'span') : null;
      if (contentDOM) contentDOM.className = 'rozie-tiptap-nodeview-content';
      const updateAttributes = (attrs: any) => {
        if (typeof getPos !== 'function') return;
        const pos = getPos();
        if (pos == null) return;
        ed.view.dispatch(ed.view.state.tr.setNodeMarkup(pos, undefined, {
          ...node.attrs,
          ...attrs
        }));
      };
      const buildScope = (n: any, selected: any) => ({
        node: n,
        selected,
        updateAttributes,
        getPos,
        editor: ed,
        contentDOM
      });

      // Reactive handle — { update, dispose }. The fragment mounts ONCE; every
      // engine transaction re-invokes handle.update(scope) re-rendering IN PLACE.
      const handle = portals.nodeView(dom, buildScope(node, false));

      // contentDOM graft bridge (Spike 008 / REQ-23). For an EDITABLE node the
      // consumer fragment renders chrome WRAPPING a `[data-rozie-hole]` placeholder;
      // ProseMirror manages `contentDOM` and renders the node's editable children
      // INTO it, so `contentDOM` must live inside the visible hole. The fragment is
      // rendered into `dom` by the per-target reactive portal — synchronously on
      // React/Solid/Lit (native-ref timing) but post-mount/async on Vue/Svelte/
      // Angular (REQ-23). A query-after-render graft (retried across a microtask +
      // a RAF) covers BOTH timing classes uniformly from the engine side: as soon as
      // the hole exists, contentDOM is grafted in. ProseMirror then owns that subtree
      // and the framework never reconciles it away (the hole carries no child binding).
      const graftContentDOM = (attempt: any) => {
        if (!contentDOM) return;
        const hole = dom.querySelector('[data-rozie-hole]');
        if (hole) {
          if (contentDOM.parentNode !== hole) hole.appendChild(contentDOM);
          return;
        }
        if (attempt < 5) {
          if (attempt === 0) Promise.resolve().then(() => graftContentDOM(attempt + 1));else requestAnimationFrame(() => graftContentDOM(attempt + 1));
        }
      };
      graftContentDOM(0);

      // After a reactive re-render (chrome update), re-graft so a fragment that
      // recreated its `[data-rozie-hole]` element does NOT leave contentDOM detached
      // (REQ-24 — the editable subtree survives every chrome update).
      const updateInPlace = (n: any, selected: any) => {
        handle.update(buildScope(n, selected));
        if (contentDOM) graftContentDOM(0);
      };
      return {
        dom,
        ...(contentDOM ? {
          contentDOM
        } : {}),
        // attr / content change for THIS node → re-render the fragment in place,
        // keep the view (return true). The new node identity is forwarded so the
        // fragment reads fresh node.attrs (REQ-26).
        update(nextNode: any) {
          if (nextNode.type !== node.type) return false;
          updateInPlace(nextNode, false);
          return true;
        },
        // NodeSelection enters/leaves the node → toggle `selected` in scope so the
        // chip's selected styling is pure engine-driven reactive `update`.
        selectNode() {
          updateInPlace(node, true);
        },
        deselectNode() {
          updateInPlace(node, false);
        },
        destroy() {
          handle.dispose();
        }
      };
    };
  }

  // Pure helper (ask B, D-02) — extracts { el, attr, value } from a parseHTML
  // tag selector string, e.g. 'span[data-x]' → { el: 'span', attr: 'data-x',
  // value: '' } or 'div[data-x=y]' → { el: 'div', attr: 'data-x', value: 'y' }.
  // Drives renderHTML's marker attribute so the serialized element reproduces
  // the exact shape the parseHTML rule expects. MUST NOT throw on a
  // malformed/empty selector (T-d9e-01 — a bad selector degrades only that one
  // node's render, never crashes the editor): falls back to el = the raw
  // selector (or 'span' if falsy), attr = null (no marker), value = ''.
  function parseTagSelector(selector: any) {
    const raw = typeof selector === 'string' ? selector : '';
    const elMatch = raw.match(/^[a-zA-Z][a-zA-Z0-9-]*/);
    const el = elMatch ? elMatch[0] : raw || 'span';
    const attrMatch = raw.match(/\[([^\]=]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/);
    if (!attrMatch) return {
      el,
      attr: null,
      value: ''
    };
    const attr = (attrMatch[1] ?? '').trim();
    const value = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '';
    return {
      el,
      attr,
      value
    };
  }

  // Build ONE custom Node per consumer-supplied spec, all bound to the SAME
  // reactive nodeView portal (ask B, D-02). Takes the `nodeSpecs` prop array
  // (read once at mount — setup-once, not reactive); `$portals.nodeView` is read
  // directly inside `makeNodeView`'s `addNodeView` closure, not passed through
  // here.
  const makeNodeViewExtensions = useCallback((specs: any) => specs.map((spec: any) => {
    // hasContentDOM decides the renderHTML hole: an editable (non-atom,
    // content-bearing) node gets a trailing `0` content hole; a leaf/atom node
    // must NOT (ProseMirror's DOMSerializer throws "Content hole not allowed in
    // a leaf node spec" otherwise).
    const hasContentDOM = !spec.atom && !!spec.content;
    const firstTag = Array.isArray(spec.tag) ? spec.tag[0] : spec.tag;
    const {
      el,
      attr,
      value
    } = parseTagSelector(firstTag);
    return Node.create({
      name: spec.name,
      group: spec.group ?? 'block',
      inline: spec.inline ?? false,
      atom: spec.atom ?? false,
      selectable: spec.selectable ?? true,
      defining: spec.defining ?? false,
      ...(spec.content ? {
        content: spec.content
      } : {}),
      addAttributes: () => spec.attrs ?? {},
      parseHTML: () => (Array.isArray(spec.tag) ? spec.tag : [spec.tag]).map((t: any) => ({
        tag: t
      })),
      renderHTML: ({
        HTMLAttributes
      }: any) => hasContentDOM ? [el, {
        ...(attr ? {
          [attr]: value
        } : {}),
        ...HTMLAttributes
      }, 0] : [el, {
        ...(attr ? {
          [attr]: value
        } : {}),
        ...HTMLAttributes
      }],
      addNodeView: () => makeNodeView(spec)
    });
  }), [makeNodeView, parseTagSelector]);
  // uploadImage paste/drop fallbacks (ask D / D-04) — ProseMirror `editorProps`
  // handlers. TOP-LEVEL functions (siblings of `refreshActive`/the $expose
  // verbs below), NOT nested inside $onMount's ternary/object-literal — a
  // closure reading the component-scope `editor` from several function-levels
  // deep inside $onMount (object-literal method → `.then` callback) hits a
  // `this`-rebinding gap on the class-based targets (Angular/Lit) that the
  // emitter's nested-`this` repair does not reach at that depth
  // (emitter-backlog). A top-level function is only ONE level removed from the
  // promoted-`this` boundary — the same shallow depth as the `onUpdate` /
  // `$watch` callbacks elsewhere in this file, which already compile clean —
  // so referencing `editor` here needs no repair at all.
  //
  // Each handler claims ONLY an image/* payload: it returns `true` SYNCHRONOUSLY
  // (claiming the paste/drop now — never awaits inside the handler) and hands
  // EVERY image file to the consumer's uploadImage at once. Each image is
  // inserted as soon as ITS OWN upload settles — a slow, hung or failed upload
  // never holds back another — and still lands in FILE ORDER: directly after the
  // nearest earlier file's image that is already in the document, otherwise
  // directly before the nearest later one, otherwise at the caret / drop
  // position. Every one of those positions is tracked through every transaction
  // that happens while the uploads run. uploadImage may resolve to a URL string
  // or to `{ src, alt }`. A rejected, throwing or malformed upload is skipped
  // (T-mmv-02). The editor is never focused by an insertion, and the caret is
  // put after the last image (a TEXT cursor, never a node selection on the image
  // — typed text replaces a node selection, which used to delete the image) only
  // while the selection is still where this routine left it; a caret the user
  // moved, or typed with, is left alone.
  // Returns `false` for a non-image payload — or, for drop, an internal node
  // move — so ProseMirror (or a consumer editorProps handler, which still wins
  // via the LAST spread) processes it normally.
  // Every `image/*` entry of a FileList, in list order ([] for a missing list).
  // Array.from(...).filter(...), NOT an empty array literal pushed into: under
  // the Lit leaf's strict tsconfig that literal infers `never[]` (the
  // "conditional SPREAD" trap recorded elsewhere in this file).
  function collectImageFiles(files: any) {
    return files ? Array.from(files).filter((f: any) => f && typeof f.type === 'string' && f.type.indexOf('image/') === 0) : [];
  }

  // uploadImage result → image node attrs, or null. Only `src` and `alt` are
  // forwarded (T-mmv-01): every other key and every non-conforming value is
  // dropped. A plain non-empty string is the URL.
  function toImageAttrs(result: any) {
    if (typeof result === 'string') return result ? {
      src: result
    } : null;
    if (result && typeof result.src === 'string' && result.src) {
      return typeof result.alt === 'string' ? {
        src: result.src,
        alt: result.alt
      } : {
        src: result.src
      };
    }
    return null;
  }

  // Start one upload; a synchronous throw becomes a rejection.
  function startUpload(upload: any, file: any) {
    try {
      return Promise.resolve(upload(file));
    } catch (e: any) {
      return Promise.reject(e);
    }
  }

  // The shared upload-and-insert routine behind handlePaste and handleDrop.
  // `from`/`to` is the range the images replace (the selection for paste, the
  // collapsed drop position for drop). Every upload starts at once; each image is
  // inserted when its own upload settles, as ONE chain (one transaction, one
  // `update` event), at its file-order slot.
  function insertUploadedImages(ed: any, upload: any, files: any, from: any, to: any) {
    // The editor, dropped (set to null) when the batch is released, so a promise
    // that never settles keeps this small closure alive but not the editor.
    // Nothing below reads the `ed` parameter after this line.
    let live = ed;
    // The paste/drop point + the start of the range still to be replaced. Only
    // the FIRST insertion of the batch uses them; every later one is placed
    // relative to an image that is already in the document.
    let anchorAt = to;
    let replaceFrom = from;
    // Start/end of every image this batch has inserted, by file index (-1 = not
    // inserted). Two number lists, not one list of records: a list seeded with
    // `null` infers `null[]` under the leaves' strict tsconfig.
    const starts = files.map(() => -1);
    const ends = files.map(() => -1);
    // The selection this routine last left behind (initially the paste/drop
    // point). An insertion moves the caret only while the selection is still
    // exactly this one.
    let selAnchor = ed.state.selection.anchor;
    let selHead = ed.state.selection.head;
    // Set by `place` for the transaction it is about to dispatch: the file index
    // and where the image ended up, in that transaction's own coordinates.
    let fresh = -1;
    let freshStart = -1;
    let freshEnd = -1;
    let freshCaret = false;

    // Every transaction (root and appended) maps every tracked position:
    //  - the paste/drop point with bias 1: content typed exactly at it stays
    //    BEFORE the images;
    //  - an image's start with bias 1 and its end with bias -1, so both keep
    //    hugging the image when something is inserted right next to it;
    //  - the remembered selection with bias -1: typing at the caret moves the
    //    real caret past the typed text but not this copy, so a caret the user
    //    typed with counts as moved.
    // A transaction that changed the document or the selection cancels the
    // replace — only an untouched selection is replaced (T-mmv-03).
    const onTransaction = (payload: any) => {
      const txs = [payload.transaction].concat(payload.appendedTransactions || []);
      for (let i = 0; i < txs.length; i++) {
        const tr = txs[i];
        anchorAt = tr.mapping.map(anchorAt, 1);
        selAnchor = tr.mapping.map(selAnchor, -1);
        selHead = tr.mapping.map(selHead, -1);
        for (let j = 0; j < starts.length; j++) {
          if (starts[j] >= 0) {
            starts[j] = tr.mapping.map(starts[j], 1);
            ends[j] = tr.mapping.map(ends[j], -1);
          }
        }
        if (i === 0 && fresh >= 0) {
          // This routine's own insertion: adopt what it recorded instead of what
          // the mapping made of the old values.
          starts[fresh] = freshStart;
          ends[fresh] = freshEnd;
          if (freshCaret) {
            selAnchor = tr.selection.anchor;
            selHead = tr.selection.head;
          }
          fresh = -1;
        }
        if (replaceFrom >= 0 && (tr.docChanged || tr.selectionSet)) replaceFrom = -1;
      }
    };

    // Stop tracking and let go of the editor: when every upload has settled, or
    // when the editor is destroyed (the component's unmount teardown calls
    // `editor.destroy()`, which emits `destroy`) while an upload is still out.
    const release = () => {
      const target = live;
      if (!target) return;
      live = null;
      target.off('transaction', onTransaction);
      target.off('destroy', onDestroy);
    };
    const onDestroy = () => {
      release();
    };
    ed.on('transaction', onTransaction);
    ed.on('destroy', onDestroy);

    // Insert file `index`'s image at its file-order slot.
    const place = (index: any, attrs: any) => {
      const target = live;
      if (!attrs || !target || target.isDestroyed) return;
      // The slot: directly after the nearest earlier file's image, else directly
      // before the nearest later one, else the paste/drop point.
      let at = -1;
      for (let j = index - 1; j >= 0 && at < 0; j--) {
        if (ends[j] >= 0) at = ends[j];
      }
      for (let j = index + 1; j < starts.length && at < 0; j++) {
        if (starts[j] >= 0) at = starts[j];
      }
      const where = at >= 0 ? at : replaceFrom >= 0 && replaceFrom < anchorAt ? {
        from: replaceFrom,
        to: anchorAt
      } : anchorAt;
      // Is the selection still the one this routine left? Read BEFORE inserting:
      // the insertion itself may map it (a replaced range collapses).
      const current = target.state.selection;
      const unmoved = current.anchor === selAnchor && current.head === selHead;
      const imageType = target.schema.nodes.image;
      // No `.focus()` in the chain: an insertion never takes focus.
      target.chain().insertContentAt(where, {
        type: 'image',
        attrs: attrs
      }, {
        updateSelection: false
      }).command((props: any) => {
        // Where the image went = the image node inside the new range of the
        // insertion step's map (the FIRST range of the last map; TipTap reads
        // the inserted end from the same place). NOT derived by mapping the
        // slot position: a block image inserted at the end of a paragraph is
        // fitted AFTER the paragraph, so a position inside the paragraph maps
        // to itself and would stay BEFORE the image.
        const tr = props.tr;
        const maps = tr.mapping.maps;
        if (maps.length === 0) return false;
        let rangeStart = -1;
        let rangeEnd = -1;
        maps[maps.length - 1].forEach((oldStart: any, oldEnd: any, newStart: any, newEnd: any) => {
          if (rangeEnd < 0) {
            rangeStart = newStart;
            rangeEnd = newEnd;
          }
        });
        if (rangeEnd < 0) return false;
        let imageStart = -1;
        let imageEnd = -1;
        tr.doc.nodesBetween(rangeStart, rangeEnd, (node: any, nodePos: any) => {
          if (imageStart >= 0) return false;
          if (node.type === imageType && nodePos >= rangeStart) {
            imageStart = nodePos;
            imageEnd = nodePos + node.nodeSize;
            return false;
          }
          return true;
        });
        if (imageStart < 0) return false;
        fresh = index;
        freshStart = imageStart;
        freshEnd = imageEnd;
        freshCaret = unmoved;
        if (!unmoved) return true;
        // The caret goes after the LAST image of the batch in the document —
        // a later file's image may already be there.
        let lastEnd = imageEnd;
        for (let j = ends.length - 1; j > index; j--) {
          if (ends[j] >= 0) {
            lastEnd = tr.mapping.map(ends[j], -1);
            break;
          }
        }
        const after = tr.doc.resolve(lastEnd);
        // An inline image: the cursor sits right behind it.
        if (after.parent.inlineContent) return props.commands.setTextSelection(lastEnd);
        // A block image: the start of the paragraph that directly follows it
        // in the SAME container. When none does (the container ends there, or
        // another kind of block follows) the paragraph is created right here,
        // rather than the caret jumping into a neighbouring list item / out of
        // the blockquote. StarterKit's trailing node is appended only AFTER
        // this transaction, so a document that ends in the image needs it too.
        const next = after.nodeAfter;
        if (!next || !next.isTextblock) {
          const para = tr.doc.type.schema.nodes.paragraph;
          if (!para || !after.parent.canReplaceWith(after.index(), after.index(), para)) return true;
          tr.insert(lastEnd, para.create());
        }
        return props.commands.setTextSelection(lastEnd + 1);
      }).run();
      // Not consumed: the chain dispatched nothing.
      fresh = -1;
    };

    // Every upload starts now, in order; each is reduced to attrs-or-null with
    // its own rejection handler and inserts on its own, so no promise here can
    // reject unhandled and none waits for another.
    let outstanding = files.length;
    const settled = () => {
      outstanding -= 1;
      if (outstanding <= 0) release();
    };
    files.forEach((file: any, index: any) => {
      startUpload(upload, file).then((r: any) => toImageAttrs(r), () => null).then((attrs: any) => {
        place(index, attrs);
      }).then(settled, settled);
    });
  }
  function handlePaste(view: any, event: any, slice: any) {
    // Captured into locals (not repeated `$props.uploadImage` member reads) so
    // the null-check narrows the type on every target — including Lit, where
    // the Function prop lowers to a nullable function type and a bare
    // `$props.uploadImage(file)` call trips strict-null under bundled-leaf
    // typecheck (TS2721) even though this handler is only ever wired into
    // editorProps when uploadImage is truthy (belt-and-suspenders — the D-03
    // gate already guarantees this in practice).
    const upload = props.uploadImage;
    const ed = editor.current;
    if (!upload || !ed) return false;
    const files = collectImageFiles(event.clipboardData ? event.clipboardData.files : undefined);
    if (files.length === 0) return false;
    // The image extension is an optional lazy chunk: when it failed to load there
    // is no `image` node, and claiming the payload would replace a selection with
    // nothing (T-mmv-04). Leave the paste to ProseMirror, which pastes whatever
    // text came with it. (Unlike a drop, an unclaimed paste has no harmful
    // browser default, so nothing is prevented here.)
    if (!ed.schema.nodes.image) return false;
    event.preventDefault();
    const sel = view.state.selection;
    insertUploadedImages(ed, upload, files, sel.from, sel.to);
    return true;
  }
  function handleDrop(view: any, event: any, slice: any, moved: any) {
    if (moved) return false;
    // See handlePaste — local captures for the same cross-target null-narrowing.
    const upload = props.uploadImage;
    const ed = editor.current;
    if (!upload || !ed) return false;
    const files = collectImageFiles(event.dataTransfer ? event.dataTransfer.files : undefined);
    if (files.length === 0) return false;
    // A drop that carries image files is ALWAYS prevented. ProseMirror parses no
    // slice out of a files-only DataTransfer and then returns without preventing
    // anything, so an unclaimed file drop falls through to the browser's default:
    // navigating the tab to the dropped file, and losing the document.
    event.preventDefault();
    // No `image` node (the extension chunk failed to load): swallow the drop,
    // upload nothing.
    if (!ed.schema.nodes.image) return true;
    // Drop position; with no hit-test result fall back to the caret.
    const at = view.posAtCoords({
      left: event.clientX,
      top: event.clientY
    });
    const pos = at ? at.pos : ed.state.selection.head;
    // The drop is the user's own gesture on this editor: as ProseMirror does for
    // a drop it handles itself, the caret goes to the drop point (when a text
    // cursor can sit there) and the editor takes focus — once, here, never later
    // when an upload settles.
    if (ed.state.doc.resolve(pos).parent.inlineContent) ed.commands.setTextSelection(pos);
    view.focus();
    insertUploadedImages(ed, upload, files, pos, pos);
    return true;
  }
  // ── Imperative handle (Phase 21 $expose) — TipTap is command-rich, so this is
  // the marquee surface: 25 verbs over the live Editor, uniform across all 6
  // targets. Each guards the pre-mount / destroyed `editor = null`.
  //
  // Collision discipline:
  //   - The content setter is named `setContent`, NOT `setHtml` — an `html` model
  //     prop makes React auto-generate a `setHtml` state setter, so a `setHtml`
  //     $expose verb would collide on the React target (ROZ524). (CodeMirror's
  //     setValue→replaceValue lesson, html edition.)
  //   - None of the 25 names collide with LitElement reserved lifecycle methods
  //     (update/render/firstUpdated/updated/willUpdate/requestUpdate).
  //   - The focus/blur COMMANDS are named `focusEditor`/`blurEditor`, NOT
  //     `focus`/`blur` — the component emits `focus`/`blur` EVENTS, and on
  //     class-based targets (Angular) an output field and a method cannot share a
  //     name (ROZ121). The diagnostic's own guidance: rename the method, keep the
  //     event's public name. (The expose-verb-vs-event-name collision lesson.)
  //   - None equals a prop name (html/editable/placeholder/autofocus/editorClass/
  //     ariaLabel/editorProps/extensions).
  function getEditor() {
    return editor.current;
  }
  function focusEditor() {
    editor.current?.commands.focus();
  }
  function blurEditor() {
    editor.current?.commands.blur();
  }
  function getHTML() {
    return editor.current ? editor.current.getHTML() : '';
  }
  function getJSON() {
    return editor.current ? editor.current.getJSON() : null;
  }
  // Plain-text extraction — word/char counts, search indexing, plaintext export.
  // Mirrors getHTML/getJSON (empty string before mount). Was advertised by intent
  // alongside getHTML/getJSON but never wired; now first-class.
  function getText() {
    return editor.current ? editor.current.getText() : '';
  }
  // setContent routes through the SAME suppress-echo bookkeeping as $watch(html):
  // update lastHtml first, set with emitUpdate:false (no onUpdate bounce), then
  // reflect into the model so a programmatic set keeps the bound state in sync.
  //
  // Pre-construction (`!editor`) is the async lazy-extension gap (maxLength /
  // uploadImage / #floatingMenu delay construction behind a dynamic import()) — a
  // write here must NOT be dropped. construct() always reads `$props.html` FRESH
  // (`lastHtml = $props.html` is the first thing it does — see $onMount), so
  // writing the MODEL now is enough: the editor constructs with this value once it
  // exists, instead of the caller's write silently vanishing into the gap.
  function setContent(next: any) {
    const v = next ?? '';
    if (!editor.current) {
      setHtml(v);
      return;
    }
    if (v === lastHtml.current) return;
    lastHtml.current = v;
    editor.current.commands.setContent(v, {
      emitUpdate: false
    });
    setHtml(v);
    refreshActive();
    refreshCount();
    refreshLink();
  }
  function clearContent() {
    if (!editor.current) {
      // Same pre-construction reasoning as setContent — TipTap/ProseMirror's
      // canonical empty-document HTML (StarterKit's default paragraph node), so
      // construct() seeds the SAME state `editor.commands.clearContent()` would
      // have produced had the editor already existed.
      setHtml('<p></p>');
      return;
    }
    editor.current.commands.clearContent();
    lastHtml.current = editor.current.getHTML();
    setHtml(lastHtml.current);
    refreshActive();
    refreshCount();
    refreshLink();
  }
  function toggleBold() {
    editor.current?.chain().focus().toggleBold().run();
    refreshActive();
  }
  function toggleItalic() {
    editor.current?.chain().focus().toggleItalic().run();
    refreshActive();
  }
  function toggleHeading(level: any) {
    editor.current?.chain().focus().toggleHeading({
      level: level ?? 1
    }).run();
    refreshActive();
  }
  function toggleBulletList() {
    editor.current?.chain().focus().toggleBulletList().run();
    refreshActive();
  }
  function toggleUnderline() {
    editor.current?.chain().focus().toggleUnderline().run();
    refreshActive();
  }
  function toggleOrderedList() {
    editor.current?.chain().focus().toggleOrderedList().run();
    refreshActive();
  }
  function undo() {
    editor.current?.chain().focus().undo().run();
    refreshActive();
  }
  function redo() {
    editor.current?.chain().focus().redo().run();
    refreshActive();
  }
  // Power-user escape hatch — returns a pre-focused command chain (TipTap idiom:
  // chain().focus().toggleBold().setColor('#f00').run()). null before mount.
  function chain() {
    return editor.current ? editor.current.chain().focus() : null;
  }
  // Read-side toolbar primitives. These are precisely what a bring-your-own
  // toolbar (the `toolbar`/`bubbleMenu`/`floatingMenu` portal slots) needs and
  // the component already computes internally via refreshActive() — exposing them
  // removes the per-consumer "drop to getEditor() and re-derive" boilerplate.
  //   - isActive(name, attrs?): is a mark/node active in the current selection
  //     (drive toolbar button active styling). False before mount.
  //   - can(): the command-availability chain (editor.can().chain()…run()) for
  //     enable/disable of toolbar buttons. null before mount (mirrors chain()).
  //   - isEmpty(): document-empty (submit-gating / empty-state). true before mount.
  function isActive(name: any, attrs: any) {
    return editor.current ? editor.current.isActive(name, attrs) : false;
  }
  function can() {
    return editor.current ? editor.current.can() : null;
  }
  function isEmpty() {
    return editor.current ? editor.current.isEmpty : true;
  }
  // Character/word count reads (D-04). Prefer the CharacterCount extension's live
  // storage when registered (maxLength set or #count slot filled); otherwise a
  // text-based fallback so these ALWAYS return a number — 0 before mount, and a
  // correct count even on a stock <TipTap> that never registered CharacterCount.
  function getCharacterCount() {
    if (!editor.current) return 0;
    return editor.current.storage.characterCount ? editor.current.storage.characterCount.characters() : editor.current.getText().length;
  }
  function getWordCount() {
    if (!editor.current) return 0;
    return editor.current.storage.characterCount ? editor.current.storage.characterCount.words() : editor.current.getText().split(/\s+/).filter(Boolean).length;
  }
  // setLink(attrs) / unsetLink() (D-03, residual 3) — thin delegates to the SAME
  // applyLink/removeLink the #linkEditor slot scope hands a consumer fragment
  // (buildLinkScope above), so the imperative handle and the slot-scope verb
  // implementation cannot disagree. Four-way collision check:
  //   - not a prop name — the 14 props are html / editable / placeholder /
  //     autofocus / editorClass / ariaLabel / editorProps / extensions /
  //     starterKit / nodeSpecs / uploadImage / maxLength / enforceMaxLength /
  //     bubbleMenuShouldShow;
  //   - not an emitted event name — the 4 events are update / selectionUpdate /
  //     focus / blur (the ROZ121 Angular output-field-vs-method rule);
  //   - not an existing $expose verb — the 23 names already in the object below;
  //   - not a React auto-generated model setter — the only model prop is
  //     `html`, whose setter is `setHtml` (the ROZ524 rule that forced
  //     `setContent`), and not a LitElement lifecycle method (update / render /
  //     firstUpdated / updated / willUpdate / requestUpdate).
  // applyLink already ignores an attrs object without a non-empty string href
  // (no degenerate empty-href anchor is ever written), and both verbs no-op
  // before mount / after destroy through the `editor?.` guards already inside
  // applyLink/removeLink — no second validation path is introduced.
  function setLink(attrs: any) {
    applyLink(attrs);
  }
  function unsetLink() {
    removeLink();
  }

  const _buildDefaultLinkEditorRef = useRef(buildDefaultLinkEditor);
  _buildDefaultLinkEditorRef.current = buildDefaultLinkEditor;
  const _buildLinkScopeRef = useRef(buildLinkScope);
  _buildLinkScopeRef.current = buildLinkScope;
  const _handleDropRef = useRef(handleDrop);
  _handleDropRef.current = handleDrop;
  const _handlePasteRef = useRef(handlePaste);
  _handlePasteRef.current = handlePaste;
  const _makeNodeViewExtensionsRef = useRef(makeNodeViewExtensions);
  _makeNodeViewExtensionsRef.current = makeNodeViewExtensions;
  const _refreshLinkRef = useRef(refreshLink);
  _refreshLinkRef.current = refreshLink;
  useEffect(() => {
    // mount-local (NOT a top-level script `let`) — set here so a late-resolving
    // dynamic import() below bails, and read by the returned teardown. Emitter-
    // hardening backlog item #2 (project_emitter_hardening_backlog): every
    // target keeps a $onMount setup-local in scope for its own returned
    // teardown, so this no longer needs a TOP-LEVEL-`let` workaround (mirrors
    // PdfViewer.rozie's `cancelled`). Crucially, a $onMount-LOCAL binding is
    // per-INVOCATION, not per-component-instance: React StrictMode's dev-mode
    // double-invoke re-runs this SAME function body (setup → cleanup → setup
    // again) against the SAME component instance WITHOUT creating a new one, so
    // a top-level or ref-hoisted `disposed` would be shared/reset across both
    // invocations (the bug this fixes) — a plain local re-declares fresh on each
    // invocation, so the FIRST invocation's stale `.then()` reads the closure IT
    // captured (permanently `true` after its own cleanup ran), never the SECOND
    // invocation's separate `false`.
    let disposed = false;

    // Escape pass-through. ProseMirror calls `preventDefault()` on EVERY Escape
    // keydown in an editor (prosemirror-view's `captureKeyDown`), handled or not,
    // and a default-prevented Escape never becomes a close request — so a native
    // `<dialog>` around the editor (rozie Dialog included) would not get `cancel`
    // while focus is in the editor. `escapePassthrough` (below) is the
    // lowest-priority Escape shortcut: it is reached only when no extension
    // keymap and no consumer `editorProps.handleKeyDown` consumed the key, and it
    // marks that Escape as unhandled. The capture listener gives the event a
    // `preventDefault` that ignores the call while that mark is set, so the
    // browser's default goes ahead; the bubble listener clears the mark so
    // listeners further up the tree can still prevent it. An Escape something DID
    // handle (a suggestion popup, the link editor) is prevented as before.
    let escapeUnhandled = false;
    let removeEscapeListeners: any = null;
    const escapePassthrough = Extension.create({
      name: 'rozieEscapePassthrough',
      priority: -1000,
      addKeyboardShortcuts() {
        return {
          Escape: () => {
            escapeUnhandled = true;
            return false;
          }
        };
      }
    });
    const onEscapeCapture = (e: any) => {
      escapeUnhandled = false;
      if (e.key !== 'Escape' || e.isComposing) return;
      const prevent = e.preventDefault.bind(e);
      e.preventDefault = () => {
        if (!escapeUnhandled) prevent();
      };
    };
    const onEscapeBubble = () => {
      escapeUnhandled = false;
    };

    // Which optional extensions this editor needs. Read ONCE here (setup-once, like
    // placeholder/nodeSpecs). When none is needed the editor is constructed right now,
    // synchronously; otherwise after their import() settles. Either way `ready` fires
    // with the live Editor once it exists — the signal a consumer waits on before
    // focusEditor() or any other verb.
    const needsFloating = !!(props.renderFloatingMenu ?? props.slots?.["floatingMenu"]);
    const needsImage = !!_uploadImageRef.current;
    const needsCount = _maxLengthRef.current != null || !!(props.renderCount ?? props.slots?.["count"]);
    const construct = (floatingMod: any, imageMod: any, countMod: any) => {
      const FloatingMenu = floatingMod ? floatingMod.FloatingMenu : null;
      const Image = imageMod ? imageMod.Image : null;
      const CharacterCount = countMod ? countMod.CharacterCount : null;
      lastHtml.current = _htmlRef.current;

      // Register the reactive node-view nodes ONLY when the consumer fills the
      // `nodeView` slot AND supplies one or more `nodeSpecs` (D-05 — BOTH halves
      // required). A stock <TipTap> with no nodeSpecs (or an unfilled slot) adds
      // NO custom nodes — zero overhead, no consumer-node-shaped parse rules
      // registered. $props.nodeSpecs is read ONCE here (setup-once — NOT a
      // $watch); `$portals.nodeView` is read directly inside `makeNodeView`'s
      // top-level closure, not threaded through this call.
      const nodeViewExtensions = (props.renderNodeView ?? props.slots?.["nodeView"]) && _nodeSpecsRef.current.length ? _makeNodeViewExtensionsRef.current(_nodeSpecsRef.current) : [];

      // Placeholder ghost-text (G3). Read $props.placeholder ONCE at construction
      // (setup-once, like content/editable/autofocus — no reactivity required). The
      // Placeholder extension (@tiptap/extensions, version-matched to StarterKit)
      // adds class `is-editor-empty` + a `data-placeholder` attribute to the first
      // empty node; the `::before` rule in the `:root { }` engine-DOM escape hatch
      // (in the style block) paints the ghost text. Empty placeholder = no extension.
      const placeholderExtensions = _placeholderRef.current ? [Placeholder.configure({
        placeholder: _placeholderRef.current
      })] : [];

      // Selection-anchored menu extensions (G2). Built BEFORE `new Editor` because the
      // Floating-UI menu extension needs its host `element` at construction time. Each
      // menu's host element is created imperatively (the nodeView discipline — the
      // engine owns positioning; the consumer fragment is portalled in AFTER mount).
      // An unfilled slot adds NOTHING (zero overhead, no $portals reference fired).
      //
      // The host elements are created up front (when filled) so they're captured into
      // the component-scope `bubbleMenuEl`/`floatingMenuEl` for the post-construction
      // portal mount; the extension list is then assembled by conditional SPREAD (NOT
      // `const x = []; x.push(…)`), which under the strict-typecheck'd bundled leaves
      // infers `any[]` — a bare `const x = []` would infer `never[]` and reject
      // `.push(Extension)` (the placeholderExtensions/nodeViewExtensions discipline).
      if ((props.renderBubbleMenu ?? props.slots?.["bubbleMenu"])) {
        bubbleMenuEl.current = document.createElement('div');
        bubbleMenuEl.current.className = 'rozie-tiptap-bubble-menu';
      }
      if ((props.renderFloatingMenu ?? props.slots?.["floatingMenu"])) {
        floatingMenuEl.current = document.createElement('div');
        floatingMenuEl.current.className = 'rozie-tiptap-floating-menu';
      }
      // Link editor (#2) host — a dedicated bubble-menu surface, orthogonal to the
      // general `bubbleMenu` slot. Created imperatively (bubbleMenuEl discipline).
      // ALWAYS created (not gated on editable at mount): editability is a REACTIVE prop
      // ($watch(editable) → setEditable), so SHOWING is gated on `editor.isEditable` in
      // the link-editor shouldShow below — a live check that follows a runtime toggle.
      // This closes both directions of the mount-time-gate bug: a doc mounted readonly
      // that later becomes editable gets a working link editor, and a doc toggled TO
      // readonly can no longer be link-edited (isEditable false → never shows, so no
      // Apply/Remove on a read-only document).
      linkEditorEl.current = document.createElement('div');
      linkEditorEl.current.className = 'rozie-tiptap-link-editor';
      // Each BubbleMenu instance REQUIRES a unique pluginKey (REQ-41) so the two
      // Floating-UI plugins (the general bubbleMenu + the link editor) don't collide.
      // The general bubbleMenu's `shouldShow` is the consumer-controllable predicate
      // ($props.bubbleMenuShouldShow, #4) when provided, else the extension default
      // (non-empty text selection). The link editor's shouldShow is link-aware: show
      // on a link (edit) OR when the toolbar Link button set openFlag (create) — NARROW
      // by design so it never fires on a bare selection and collide with the general one.
      const menuExtensions = [...(bubbleMenuEl.current ? [BubbleMenu.configure({
        pluginKey: 'rozieBubbleMenu',
        element: bubbleMenuEl.current,
        ...(_bubbleMenuShouldShowRef.current ? {
          shouldShow: _bubbleMenuShouldShowRef.current
        } : {})
      })] : []), ...(floatingMenuEl.current && FloatingMenu ? [FloatingMenu.configure({
        element: floatingMenuEl.current
      })] : []), ...(linkEditorEl.current ? [BubbleMenu.configure({
        pluginKey: 'rozieLinkEditor',
        element: linkEditorEl.current,
        // `editor.isEditable` gates the whole surface reactively (readonly ⇒ never
        // shows). NARROW otherwise: show on a link (edit) OR when the toolbar Link
        // button set openFlag (create) — never on a bare selection.
        shouldShow: ({
          editor
        }: any) => editor.isEditable && (editor.isActive('link') || openFlag.current)
      })] : [])];

      // Image-upload hook (ask D). Setup-once, gated on $props.uploadImage — read
      // ONCE here (not a $watch — mirrors autofocus/placeholder/nodeSpecs). When
      // absent: no Image extension, no paste/drop handlers (zero overhead, the
      // unfilled-slot discipline). Conditional SPREAD (not `const x = []; x.push`)
      // for the same never[]-inference reason as placeholderExtensions/nodeViewExtensions.
      const imageExtensions = Image ? [Image] : [];

      // Character/word count (D-01..D-03). Gated on maxLength being set OR the
      // `count` slot being filled — a stock <TipTap> with neither registers NO
      // CharacterCount extension (zero overhead, no VR drift). `limit` is ONLY
      // configured when BOTH enforceMaxLength is true AND maxLength is set (hard
      // cap); otherwise CharacterCount tracks with no limit (soft — overflow
      // allowed, surfaced via the `over` state). Setup-once, read here (NOT a
      // $watch). Conditional SPREAD (not `const x = []; x.push`) for the same
      // never[]-inference reason as placeholderExtensions/imageExtensions.
      const characterCountExtensions = CharacterCount ? [CharacterCount.configure(_enforceMaxLengthRef.current && _maxLengthRef.current != null ? {
        limit: _maxLengthRef.current
      } : {})] : [];

      // uploadHandlers — ProseMirror `editorProps` paste/drop fallbacks (D-04).
      // A SHALLOW gated object — `{}` (no-op) when $props.uploadImage is unset,
      // else the top-level handlePaste/handleDrop functions declared above (see
      // their doc comment for why they live at the top level rather than as
      // closures nested in this ternary). Each is registered through an INLINE
      // ARROW, not by bare reference: a top-level function is an unbound
      // prototype method on Lit, and ProseMirror calls editor props with no
      // receiver, so a bare reference reads `this.uploadImage` off `undefined`.
      const uploadHandlers = _uploadImageRef.current ? {
        handlePaste: (view: any, event: any, slice: any) => _handlePasteRef.current(view, event, slice),
        handleDrop: (view: any, event: any, slice: any, moved: any) => _handleDropRef.current(view, event, slice, moved)
      } : {};
      const escapeHost = editorEl.current;
      if (escapeHost) {
        escapeHost.addEventListener('keydown', onEscapeCapture, true);
        escapeHost.addEventListener('keydown', onEscapeBubble);
        removeEscapeListeners = () => {
          escapeHost.removeEventListener('keydown', onEscapeCapture, true);
          escapeHost.removeEventListener('keydown', onEscapeBubble);
        };
      }
      editor.current = new Editor({
        element: editorEl.current!,
        // TipTap's own base rules are NOT injected: by default @tiptap/core appends a
        // style element (data-tiptap-style) to document.head, which a page with a strict Content
        // Security Policy (`style-src` without 'unsafe-inline') refuses, dropping the editor's base
        // styling. The same rules ship in this component's own CSS instead (the `:root { }`
        // engine block at the bottom of the style block), delivered like every other rule here.
        injectCSS: false,
        content: _htmlRef.current,
        editable: _editableRef.current,
        autofocus: _autofocusRef.current,
        // StarterKit first (config-disabled per the collision scan below); the
        // Placeholder ext next; the reactive node-view nodes next; consumer
        // extensions LAST so they win (TipTap applies later-registered extensions
        // over earlier ones for the same node/mark) — and the whole array is
        // name-deduped keeping the LAST occurrence as a safety net (D-03) on top
        // of the config-level auto-disable (D-02), which is what actually silences
        // StarterKit's internal same-named extension (e.g. its bundled `Link`).
        extensions: dedupeExtensionsByName([StarterKit.configure(buildStarterKitConfig(_starterKitRef.current, _extensionsRef.current)), ...placeholderExtensions, ...nodeViewExtensions, ...menuExtensions, ...imageExtensions, ...characterCountExtensions, ..._extensionsRef.current, escapePassthrough]),
        editorProps: {
          attributes: {
            'aria-label': _ariaLabelRef.current,
            ...(_editorClassRef.current ? {
              class: _editorClassRef.current
            } : {}),
            ...(_placeholderRef.current ? {
              'data-placeholder': _placeholderRef.current,
              'aria-placeholder': _placeholderRef.current
            } : {})
          },
          // uploadImage paste/drop fallbacks (D-04) — spread BEFORE the consumer's
          // own editorProps so a consumer-supplied handlePaste/handleDrop wins.
          // `{}` (no-op) when $props.uploadImage is unset.
          ...uploadHandlers,
          // Consumer editorProps spread LAST — full ProseMirror editorProps control
          // (handleKeyDown, handlePaste, a custom `attributes`, …) wins.
          ..._editorPropsRef.current
        },
        onUpdate: ({
          editor
        }: any) => {
          const next = editor.getHTML();
          lastHtml.current = next;
          // Round-trip guard — see CodeMirror/Flatpickr for the same shape.
          if (next !== _htmlRef.current) setHtml(next);
          refreshCount();
          _refreshLinkRef.current();
          _onUpdateRef.current && _onUpdateRef.current(next);
        },
        onSelectionUpdate: () => {
          refreshActive();
          _refreshLinkRef.current();
          _onSelectionUpdateRef.current && _onSelectionUpdateRef.current();
        },
        onFocus: () => _onFocusRef.current && _onFocusRef.current(),
        onBlur: ({
          event
        }: any) => {
          // Clear the create-mode latch when focus truly leaves the editor + its link
          // surface — but NOT when it moves INTO the link editor host (clicking the URL
          // input blurs the editor; the buttons are already covered by their keepFocus
          // mousedown). Without this, openFlag stays true after the user dismisses the
          // create affordance by clicking away, so the editor spuriously re-surfaces on
          // the next unrelated selection.
          const to = event && event.relatedTarget;
          if (!(to instanceof Node && linkEditorEl.current && linkEditorEl.current.contains(to))) openFlag.current = false;
          _onBlurRef.current && _onBlurRef.current();
        }
      });
      refreshActive();
      refreshCount();
      _refreshLinkRef.current();

      // `toolbar` portal slot — when the consumer fills it, mount their toolbar
      // fragment into the engine-adjacent host node, handing them the live editor
      // (their buttons call editor.chain().focus()…run()). $portals.toolbar is
      // referenced ONLY here inside $onMount (the per-target portal helper is scoped
      // to the mount lifecycle — a top-level reference would fail the bundled-leaf
      // strict typecheck, the FullCalendar/CodeMirror pattern). The host div is
      // r-if-gated on $slots.toolbar so $refs.toolbarEl exists exactly when filled.
      if ((props.renderToolbar ?? props.slots?.["toolbar"]) && toolbarEl.current) {
        toolbarDispose.current = portals.toolbar(toolbarEl.current!, {
          editor: editor.current
        });
      }

      // `bubbleMenu` / `floatingMenu` portal slots — mount the consumer's menu
      // fragment into the engine-owned (imperatively-created) host element handed to
      // the Floating-UI menu extension, with the live editor in scope (their buttons
      // call editor.chain().focus()…run()). Like toolbar/nodeView, $portals.bubbleMenu
      // / $portals.floatingMenu are referenced ONLY inside $onMount (the bundled-leaf
      // strict-typecheck discipline). The element is created above only when the slot
      // is filled, so each portal fires exactly when its slot exists.
      if (bubbleMenuEl.current) {
        bubbleMenuDispose.current = portals.bubbleMenu(bubbleMenuEl.current, {
          editor: editor.current
        });
      }
      if (floatingMenuEl.current) {
        floatingMenuDispose.current = portals.floatingMenu(floatingMenuEl.current, {
          editor: editor.current
        });
      }

      // Link editor (#2) — mount the surface into its engine-managed host. When the
      // consumer fills `#linkEditor`, the REACTIVE portal renders their fragment
      // (re-rendered in place by refreshLink()'s handle.update() — Spike 016 proved
      // this survives the bubble-menu extension's detach-reattach). Otherwise the
      // component's own default form is built imperatively into the same host.
      // $portals.linkEditor is referenced ONLY here inside $onMount (portal discipline).
      if (linkEditorEl.current) {
        if ((props.renderLinkEditor ?? props.slots?.["linkEditor"])) {
          // Read the initial link attrs straight off the live editor (NOT
          // `$data.linkState`, written by the refreshLink() call above in this
          // same tick) — the same React stale-read avoidance as buildLinkScope's
          // other call site.
          const initialLinkAttrs = editor.current.getAttributes('link');
          linkEditorHandle.current = portals.linkEditor(linkEditorEl.current, _buildLinkScopeRef.current(initialLinkAttrs.href || '', initialLinkAttrs));
        } else {
          _buildDefaultLinkEditorRef.current(linkEditorEl.current);
          // Prefill correction (D-04): the refreshLink() call above (right after
          // `new Editor(...)`) already latched lastLinkKey — linkInputEl didn't
          // exist yet at that point, so every LATER refreshLink() for the same
          // link early-returns, leaving the just-created input empty even when the
          // caret starts inside a link. Seed it directly from the LIVE editor
          // (`editor.getAttributes('link')`), NOT `$data.linkState` — reading a
          // $data key immediately after refreshLink() just wrote it hits the
          // React setState-is-async stale-read trap (the same write-then-read-in-
          // one-handler class ROZ138 warns about elsewhere in this file), since
          // $data.linkState was written by the refreshLink() call directly above.
          // `editor` is a plain instance handle, not reactive state, so reading it
          // straight off the engine is synchronous and target-uniform. A no-link
          // mount leaves this the empty string (unchanged).
          if (linkInputEl.current) linkInputEl.current.value = editor.current.getAttributes('link').href || '';
        }
      }
      _onReadyRef.current && _onReadyRef.current(editor.current);
    };

    // A failed optional-extension chunk (a real-world CDN/network blip) must NOT sink
    // the whole editor — each import() is caught INDIVIDUALLY so one rejection can't
    // reject the shared Promise.all (which would otherwise leave the `.then()` below
    // never firing: no editor, no `ready`, no error, permanently — an unhandled
    // rejection that just evaporates). A caught failure is reported (console.error +
    // the `error` event, mirroring RecaptchaV3/Captcha/MapLibre/PdfViewer/Waveform's
    // `$emit('error', ...)` convention) and resolves `null` — construct() already
    // treats a `null` mod exactly like "this extension wasn't needed" (see the
    // `floatingMod ? floatingMod.FloatingMenu : null` guards below), so the editor
    // still constructs, just degraded (missing that one extension) instead of never
    // constructing at all.
    const onOptionalExtensionFailed = (name: any) => (err: any) => {
      if (!disposed) {
        console.error(`[@rozie-ui/tiptap] optional extension "${name}" failed to load — constructing without it.`, err);
        _onErrorRef.current && _onErrorRef.current({
          extension: name,
          error: err
        });
      }
      return null;
    };
    if (needsFloating || needsImage || needsCount) {
      Promise.all([needsFloating ? import('@tiptap/extension-floating-menu').catch(onOptionalExtensionFailed('floatingMenu')) : null, needsImage ? import('@tiptap/extension-image').catch(onOptionalExtensionFailed('image')) : null, needsCount ? import('@tiptap/extension-character-count').catch(onOptionalExtensionFailed('count')) : null]).then((mods: any) => {
        if (!disposed) construct(mods[0], mods[1], mods[2]);
      });
    } else {
      construct(null, null, null);
    }
    return () => {
      _roziePortalStore.clear();
      disposed = true;
      toolbarDispose.current?.();
      toolbarDispose.current = null;
      bubbleMenuDispose.current?.();
      bubbleMenuDispose.current = null;
      floatingMenuDispose.current?.();
      floatingMenuDispose.current = null;
      linkEditorHandle.current?.dispose();
      linkEditorHandle.current = null;
      linkEditorEl.current = null;
      linkInputEl.current = null;
      removeEscapeListeners?.();
      removeEscapeListeners = null;
      editor.current?.destroy();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch0Cur = [html];
    const _watch0Prev = _watch0Seen.current;
    _watch0Seen.current = _watch0Cur;
    if (_watch0Prev === null || _watch0Cur.every((_v, _i) => Object.is(_v, _watch0Prev[_i]))) return;
    const v = html;
    if (!editor.current) return;
    if (v === lastHtml.current) return;
    lastHtml.current = v;
    editor.current.commands.setContent(v, {
      emitUpdate: false
    });
    refreshActive();
    refreshCount();
    refreshLink();
  }, [html]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch1Cur = [props.editable];
    const _watch1Prev = _watch1Seen.current;
    _watch1Seen.current = _watch1Cur;
    if (_watch1Prev === null || _watch1Cur.every((_v, _i) => Object.is(_v, _watch1Prev[_i]))) return;
    const v = props.editable;
    editor.current?.setEditable(v, false);
  }, [props.editable]);

  const _rozieExposeRef = useRef({ getEditor, focusEditor, blurEditor, getHTML, getJSON, getText, setContent, clearContent, toggleBold, toggleItalic, toggleHeading, toggleBulletList, toggleUnderline, toggleOrderedList, undo, redo, chain, isActive, can, isEmpty, getCharacterCount, getWordCount, openLinkEditor, setLink, unsetLink });
  _rozieExposeRef.current = { getEditor, focusEditor, blurEditor, getHTML, getJSON, getText, setContent, clearContent, toggleBold, toggleItalic, toggleHeading, toggleBulletList, toggleUnderline, toggleOrderedList, undo, redo, chain, isActive, can, isEmpty, getCharacterCount, getWordCount, openLinkEditor, setLink, unsetLink };
  useImperativeHandle(ref, () => ({ getEditor: (...args: Parameters<typeof getEditor>): ReturnType<typeof getEditor> => flushSync(() => _rozieExposeRef.current.getEditor(...args)), focusEditor: (...args: Parameters<typeof focusEditor>): ReturnType<typeof focusEditor> => flushSync(() => _rozieExposeRef.current.focusEditor(...args)), blurEditor: (...args: Parameters<typeof blurEditor>): ReturnType<typeof blurEditor> => flushSync(() => _rozieExposeRef.current.blurEditor(...args)), getHTML: (...args: Parameters<typeof getHTML>): ReturnType<typeof getHTML> => flushSync(() => _rozieExposeRef.current.getHTML(...args)), getJSON: (...args: Parameters<typeof getJSON>): ReturnType<typeof getJSON> => flushSync(() => _rozieExposeRef.current.getJSON(...args)), getText: (...args: Parameters<typeof getText>): ReturnType<typeof getText> => flushSync(() => _rozieExposeRef.current.getText(...args)), setContent: (...args: Parameters<typeof setContent>): ReturnType<typeof setContent> => flushSync(() => _rozieExposeRef.current.setContent(...args)), clearContent: (...args: Parameters<typeof clearContent>): ReturnType<typeof clearContent> => flushSync(() => _rozieExposeRef.current.clearContent(...args)), toggleBold: (...args: Parameters<typeof toggleBold>): ReturnType<typeof toggleBold> => flushSync(() => _rozieExposeRef.current.toggleBold(...args)), toggleItalic: (...args: Parameters<typeof toggleItalic>): ReturnType<typeof toggleItalic> => flushSync(() => _rozieExposeRef.current.toggleItalic(...args)), toggleHeading: (...args: Parameters<typeof toggleHeading>): ReturnType<typeof toggleHeading> => flushSync(() => _rozieExposeRef.current.toggleHeading(...args)), toggleBulletList: (...args: Parameters<typeof toggleBulletList>): ReturnType<typeof toggleBulletList> => flushSync(() => _rozieExposeRef.current.toggleBulletList(...args)), toggleUnderline: (...args: Parameters<typeof toggleUnderline>): ReturnType<typeof toggleUnderline> => flushSync(() => _rozieExposeRef.current.toggleUnderline(...args)), toggleOrderedList: (...args: Parameters<typeof toggleOrderedList>): ReturnType<typeof toggleOrderedList> => flushSync(() => _rozieExposeRef.current.toggleOrderedList(...args)), undo: (...args: Parameters<typeof undo>): ReturnType<typeof undo> => flushSync(() => _rozieExposeRef.current.undo(...args)), redo: (...args: Parameters<typeof redo>): ReturnType<typeof redo> => flushSync(() => _rozieExposeRef.current.redo(...args)), chain: (...args: Parameters<typeof chain>): ReturnType<typeof chain> => flushSync(() => _rozieExposeRef.current.chain(...args)), isActive: (...args: Parameters<typeof isActive>): ReturnType<typeof isActive> => flushSync(() => _rozieExposeRef.current.isActive(...args)), can: (...args: Parameters<typeof can>): ReturnType<typeof can> => flushSync(() => _rozieExposeRef.current.can(...args)), isEmpty: (...args: Parameters<typeof isEmpty>): ReturnType<typeof isEmpty> => flushSync(() => _rozieExposeRef.current.isEmpty(...args)), getCharacterCount: (...args: Parameters<typeof getCharacterCount>): ReturnType<typeof getCharacterCount> => flushSync(() => _rozieExposeRef.current.getCharacterCount(...args)), getWordCount: (...args: Parameters<typeof getWordCount>): ReturnType<typeof getWordCount> => flushSync(() => _rozieExposeRef.current.getWordCount(...args)), openLinkEditor: (...args: Parameters<typeof openLinkEditor>): ReturnType<typeof openLinkEditor> => flushSync(() => _rozieExposeRef.current.openLinkEditor(...args)), setLink: (...args: Parameters<typeof setLink>): ReturnType<typeof setLink> => flushSync(() => _rozieExposeRef.current.setLink(...args)), unsetLink: (...args: Parameters<typeof unsetLink>): ReturnType<typeof unsetLink> => flushSync(() => _rozieExposeRef.current.unsetLink(...args)) }), []);

  return (
    <>
    <div className={clsx("rozie-tiptap", { "is-readonly": !props.editable })} data-rozie-s-2aeee876="">
      
      {!!(props.editable && !(props.renderToolbar ?? props.slots?.['toolbar'])) && <div className={"rozie-tiptap-toolbar"} data-rozie-s-2aeee876="">
        <button type="button" className={clsx({ active: active.bold })} aria-label="Bold" onClick={toggleBold} data-rozie-s-2aeee876=""><strong data-rozie-s-2aeee876="">B</strong></button>
        <button type="button" className={clsx({ active: active.italic })} aria-label="Italic" onClick={toggleItalic} data-rozie-s-2aeee876=""><em data-rozie-s-2aeee876="">I</em></button>
        <span className={"sep"} data-rozie-s-2aeee876="" />
        <button type="button" className={clsx({ active: active.h1 })} aria-label="Heading 1" onClick={($event) => { toggleHeading(1); }} data-rozie-s-2aeee876="">H1</button>
        <button type="button" className={clsx({ active: active.h2 })} aria-label="Heading 2" onClick={($event) => { toggleHeading(2); }} data-rozie-s-2aeee876="">H2</button>
        <span className={"sep"} data-rozie-s-2aeee876="" />
        <button type="button" className={clsx({ active: active.bulletList })} aria-label="Bullet list" onClick={toggleBulletList} data-rozie-s-2aeee876="">• List</button>
        <button type="button" className={clsx({ active: active.underline })} aria-label="Underline" onClick={toggleUnderline} data-rozie-s-2aeee876=""><u data-rozie-s-2aeee876="">U</u></button>
        <button type="button" className={clsx({ active: active.orderedList })} aria-label="Ordered list" onClick={toggleOrderedList} data-rozie-s-2aeee876="">1. List</button>
        <span className={"sep"} data-rozie-s-2aeee876="" />
        <button type="button" className={clsx({ active: active.link })} aria-label="Link" onClick={openLinkEditor} data-rozie-s-2aeee876="">Link</button>
        <span className={"sep"} data-rozie-s-2aeee876="" />
        <button type="button" aria-label="Undo" onClick={undo} data-rozie-s-2aeee876="">↺</button>
        <button type="button" aria-label="Redo" onClick={redo} data-rozie-s-2aeee876="">↻</button>
      </div>}
      
      {!!(props.editable && (props.renderToolbar ?? props.slots?.['toolbar'])) && <div className={"rozie-tiptap-toolbar rozie-tiptap-toolbar--slot"} ref={toolbarEl} data-rozie-s-2aeee876="" />}
      <div ref={editorEl} className={"rozie-tiptap-content"} data-placeholder={props.placeholder} data-rozie-s-2aeee876="" />
      
      {!!(props.maxLength != null || (props.renderCount ?? props.slots?.['count'])) && <div className={"rozie-tiptap-count"} data-rozie-s-2aeee876="">
        {(props.renderCount ?? props.slots?.['count']) ? ((props.renderCount ?? props.slots?.['count']) as Function)({ characters: count.characters, words: count.words, maxLength: props.maxLength, over: props.maxLength != null && count.characters > props.maxLength }) : <span className={clsx("rozie-tiptap-count-value", { over: props.maxLength != null && count.characters > props.maxLength })} data-rozie-s-2aeee876="">{rozieDisplay(count.characters)} / {props.maxLength}</span>}
      </div>}
    </div>









      <_RoziePortalHost store={_roziePortalStore} />
    </>
  );
});
export default TipTap;
