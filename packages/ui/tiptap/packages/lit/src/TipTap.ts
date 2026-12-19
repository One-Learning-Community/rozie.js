import { LitElement, css, html, nothing, render } from 'lit';
import { customElement, property, query, queryAssignedElements, state } from 'lit/decorators.js';
import { SignalWatcher, effect, signal, untracked } from '@lit-labs/preact-signals';
import { adoptDocumentStyles, createLitControllableProperty, injectGlobalStyles, rozieDisplay } from '@rozie/runtime-lit';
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

export interface RozieTipTapEventMap extends Omit<HTMLElementEventMap, 'update' | 'selection-update' | 'focus' | 'blur' | 'ready' | 'error' | 'html-change'> {
  'update': CustomEvent<string>;
  'selection-update': CustomEvent<undefined>;
  'focus': CustomEvent<undefined>;
  'blur': CustomEvent<undefined>;
  'ready': CustomEvent<Editor>;
  'error': CustomEvent<TipTapErrorPayload>;
  'html-change': CustomEvent<string>;
}

interface ReactivePortalHandle {
  update(scope: unknown): void;
  dispose(): void;
}

interface RozieCountSlotCtx {
  characters: any;
  words: any;
  maxLength: any;
  over: any;
}

interface RozieToolbarSlotCtx {
  editor: any;
}

interface RozieBubbleMenuSlotCtx {
  editor: any;
}

interface RozieFloatingMenuSlotCtx {
  editor: any;
}

interface RozieLinkEditorSlotCtx {
  editor: any;
  href: any;
  attrs: any;
  setLink: any;
  unsetLink: any;
  close: any;
}

interface RozieNodeViewSlotCtx {
  node: any;
  selected: any;
  updateAttributes: any;
  getPos: any;
  editor: any;
  contentDOM: any;
}

@customElement('rozie-tip-tap')
export default class TipTap extends SignalWatcher(LitElement) {
  static styles = css`
:host{display:contents}
.rozie-tiptap[data-rozie-s-2aeee876] {
  border: var(--rozie-tiptap-border, var(--rtt-border, 1px solid rgba(0, 0, 0, 0.15)));
  border-radius: var(--rozie-tiptap-radius, 6px);
  overflow: hidden;
  background: var(--rozie-tiptap-bg, var(--rtt-bg, white));
}
.rozie-tiptap.is-readonly[data-rozie-s-2aeee876] {
  background: var(--rozie-tiptap-readonly-bg, var(--rtt-readonly-bg, #fafafa));
}
.rozie-tiptap-toolbar[data-rozie-s-2aeee876] {
  display: flex;
  align-items: center;
  gap: var(--rozie-tiptap-toolbar-gap, 0.125rem);
  padding: var(--rozie-tiptap-toolbar-padding, 0.25rem 0.375rem);
  border-bottom: var(--rozie-tiptap-toolbar-border, var(--rtt-toolbar-border, 1px solid rgba(0, 0, 0, 0.08)));
  background: var(--rozie-tiptap-toolbar-bg, var(--rtt-toolbar-bg, #f5f5f7));
}
.rozie-tiptap-toolbar[data-rozie-s-2aeee876] button[data-rozie-s-2aeee876] {
  padding: var(--rozie-tiptap-button-padding, 0.25rem 0.5rem);
  border: var(--rozie-tiptap-button-border, 1px solid transparent);
  background: var(--rozie-tiptap-button-bg, transparent);
  border-radius: var(--rozie-tiptap-button-radius, 3px);
  cursor: pointer;
  font: inherit;
  font-size: var(--rozie-tiptap-button-font-size, 0.8125rem);
  min-width: var(--rozie-tiptap-button-min-width, 1.75rem);
  color: var(--rozie-tiptap-button-color, var(--rtt-button-color, rgba(0, 0, 0, 0.65)));
}
.rozie-tiptap-toolbar[data-rozie-s-2aeee876] button[data-rozie-s-2aeee876]:hover {
  background: var(--rozie-tiptap-button-hover-bg, var(--rtt-button-hover-bg, rgba(0, 0, 0, 0.06)));
}
.rozie-tiptap-toolbar[data-rozie-s-2aeee876] button.active[data-rozie-s-2aeee876] {
  background: var(--rozie-tiptap-button-active-bg, var(--rtt-button-active-bg, #1a1a1a));
  color: var(--rozie-tiptap-button-active-color, var(--rtt-button-active-color, white));
  border-color: var(--rozie-tiptap-button-active-border-color, var(--rtt-button-active-border-color, #1a1a1a));
}
.rozie-tiptap-toolbar[data-rozie-s-2aeee876] .sep[data-rozie-s-2aeee876] {
  width: var(--rozie-tiptap-toolbar-sep-width, 1px);
  height: var(--rozie-tiptap-toolbar-sep-height, 1rem);
  background: var(--rozie-tiptap-toolbar-sep-bg, var(--rtt-toolbar-sep-bg, rgba(0, 0, 0, 0.1)));
  margin: var(--rozie-tiptap-toolbar-sep-margin, 0 0.25rem);
}
.rozie-tiptap-content[data-rozie-s-2aeee876] {
  padding: var(--rozie-tiptap-content-padding, 0.625rem 0.875rem);
  min-height: var(--rozie-tiptap-content-min-height, 6rem);
  font: inherit;
  outline: none;
}
.rozie-tiptap-content[data-rozie-s-2aeee876] p[data-rozie-s-2aeee876] { margin: var(--rozie-tiptap-content-p-margin, 0 0 0.5rem); }
.rozie-tiptap-content[data-rozie-s-2aeee876] p[data-rozie-s-2aeee876]:last-child { margin-bottom: 0; }
.rozie-tiptap-content[data-rozie-s-2aeee876] h1[data-rozie-s-2aeee876] { font-size: var(--rozie-tiptap-content-h1-font-size, 1.5rem); margin: var(--rozie-tiptap-content-h1-margin, 0.5rem 0 0.375rem); }
.rozie-tiptap-content[data-rozie-s-2aeee876] h2[data-rozie-s-2aeee876] { font-size: var(--rozie-tiptap-content-h2-font-size, 1.25rem); margin: var(--rozie-tiptap-content-h2-margin, 0.5rem 0 0.375rem); }
.rozie-tiptap-content[data-rozie-s-2aeee876] ul[data-rozie-s-2aeee876] { margin: var(--rozie-tiptap-content-list-margin, 0 0 0.5rem); padding-left: var(--rozie-tiptap-content-list-indent, 1.5rem); }
.rozie-tiptap-count[data-rozie-s-2aeee876] {
  display: flex;
  justify-content: flex-end;
  padding: var(--rozie-tiptap-count-padding, 0.25rem 0.625rem);
  border-top: var(--rozie-tiptap-count-border, var(--rtt-count-border, 1px solid rgba(0, 0, 0, 0.08)));
  font-size: var(--rozie-tiptap-count-font-size, 0.75rem);
  color: var(--rozie-tiptap-count-color, var(--rtt-count-color, rgba(0, 0, 0, 0.5)));
}
.rozie-tiptap-count-value.over[data-rozie-s-2aeee876] {
  color: var(--rozie-tiptap-count-over-color, var(--rtt-count-over-color, #c0392b));
}
@media (prefers-color-scheme: dark) {
    :where(:root:not(.light):not([data-theme="light"])) {
      --rtt-bg: #1e293b;
      --rtt-toolbar-bg: #0f172a;
      --rtt-button-color: #cbd5e1;
      --rtt-readonly-bg: #0f172a;
      --rtt-border: 1px solid rgba(255, 255, 255, 0.14);
      --rtt-toolbar-border: 1px solid rgba(255, 255, 255, 0.1);
      --rtt-button-hover-bg: rgba(255, 255, 255, 0.08);
      --rtt-button-active-bg: #1e3a8a;
      --rtt-button-active-color: #bfdbfe;
      --rtt-button-active-border-color: #1e3a8a;
      --rtt-toolbar-sep-bg: rgba(255, 255, 255, 0.12);
      --rtt-count-border: 1px solid rgba(255, 255, 255, 0.1);
      --rtt-count-color: rgba(255, 255, 255, 0.5);
      --rtt-count-over-color: #f87171;
      --rtt-placeholder-color: rgba(255, 255, 255, 0.35);
    }
  }
.rozie-tiptap-content .is-editor-empty:first-child::before {
    content: attr(data-placeholder);
    color: var(--rozie-tiptap-placeholder-color, var(--rtt-placeholder-color, rgba(0, 0, 0, 0.4)));
    float: left;
    height: 0;
    pointer-events: none;
  }
.rozie-tiptap-link-editor {
    display: flex;
    align-items: center;
    gap: var(--rozie-tiptap-link-gap, 0.25rem);
    padding: var(--rozie-tiptap-link-padding, 0.3125rem 0.375rem);
    background: var(--rozie-tiptap-link-bg, #1a1a1a);
    border: var(--rozie-tiptap-link-border, 1px solid rgba(0, 0, 0, 0.2));
    border-radius: var(--rozie-tiptap-link-radius, 6px);
    box-shadow: var(--rozie-tiptap-link-shadow, 0 4px 16px rgba(0, 0, 0, 0.25));
  }
.rozie-tiptap-link-input {
    font: inherit;
    font-size: var(--rozie-tiptap-link-input-font-size, 0.8125rem);
    padding: var(--rozie-tiptap-link-input-padding, 0.1875rem 0.375rem);
    min-width: var(--rozie-tiptap-link-input-min-width, 11rem);
    border: var(--rozie-tiptap-link-input-border, 1px solid #444);
    border-radius: var(--rozie-tiptap-link-input-radius, 4px);
    background: var(--rozie-tiptap-link-input-bg, #fff);
    color: var(--rozie-tiptap-link-input-color, #000);
  }
.rozie-tiptap-link-editor button {
    font: inherit;
    font-size: var(--rozie-tiptap-link-button-font-size, 0.8125rem);
    padding: var(--rozie-tiptap-link-button-padding, 0.1875rem 0.5rem);
    border: var(--rozie-tiptap-link-button-border, 1px solid transparent);
    border-radius: var(--rozie-tiptap-link-button-radius, 4px);
    background: var(--rozie-tiptap-link-button-bg, rgba(255, 255, 255, 0.12));
    color: var(--rozie-tiptap-link-button-color, #fff);
    cursor: pointer;
  }
.rozie-tiptap-link-editor button:hover {
    background: var(--rozie-tiptap-link-button-hover-bg, rgba(255, 255, 255, 0.22));
  }
.rozie-tiptap-link-editor .rozie-tiptap-link-remove {
    color: var(--rozie-tiptap-link-remove-color, #ff9b9b);
  }
.ProseMirror {
    position: relative;
  }
.ProseMirror {
    word-wrap: break-word;
    white-space: pre-wrap;
    white-space: break-spaces;
    -webkit-font-variant-ligatures: none;
    font-variant-ligatures: none;
    font-feature-settings: "liga" 0; /* the above doesn't seem to work in Edge */
  }
.ProseMirror [contenteditable="false"] {
    white-space: normal;
  }
.ProseMirror [contenteditable="false"] [contenteditable="true"] {
    white-space: pre-wrap;
  }
.ProseMirror pre {
    white-space: pre-wrap;
  }
img.ProseMirror-separator {
    display: inline !important;
    border: none !important;
    margin: 0 !important;
    width: 0 !important;
    height: 0 !important;
  }
.ProseMirror-gapcursor {
    display: none;
    pointer-events: none;
    position: absolute;
    margin: 0;
  }
.ProseMirror-gapcursor:after {
    content: "";
    display: block;
    position: absolute;
    top: -2px;
    width: 20px;
    border-top: 1px solid black;
    animation: ProseMirror-cursor-blink 1.1s steps(2, start) infinite;
  }
@keyframes ProseMirror-cursor-blink {
    to {
      visibility: hidden;
    }
  }
.ProseMirror-hideselection *::selection {
    background: transparent;
  }
.ProseMirror-hideselection *::-moz-selection {
    background: transparent;
  }
.ProseMirror-hideselection * {
    caret-color: transparent;
  }
.ProseMirror-focused .ProseMirror-gapcursor {
    display: block;
  }
`;

  /**
   * The editor's document content as an HTML string — the sole `model: true` prop (two-way `r-model`). Typing writes the new HTML back through the model path (TipTap's `onUpdate`); a consumer write reflects into the live document, echo-guarded so a programmatic set does not reset the selection or re-emit `update`.
   * @example
   * <rozie-tip-tap .html=${content} @html-change=${…} placeholder="Start writing…"></rozie-tip-tap>
   */
  @property({ type: String, attribute: 'html' }) _html_attr: string = '<p>Start writing…</p>';
  private _htmlControllable = createLitControllableProperty<string>({ host: this, eventName: 'html-change', defaultValue: '<p>Start writing…</p>', initialControlledValue: undefined });
  /**
   * Whether the document is editable. Toggling it calls TipTap's `setEditable` with `emitUpdate: false` (no spurious `update`). When `false`, the internal toolbar is hidden and the wrapper gets an `is-readonly` class.
   */
  @property({ type: Boolean, reflect: true }) editable: boolean = true;
  /**
   * Placeholder text, forwarded to the editor host as `data-placeholder` + `aria-placeholder` and painted as ghost text on the first empty node via the bundled Placeholder extension. An empty string adds no placeholder.
   */
  @property({ type: String, reflect: true }) placeholder: string = '';
  /**
   * Whether to place the caret in the document on mount (TipTap's `autofocus` option).
   */
  @property({ type: Boolean, reflect: true }) autofocus: boolean = false;
  /**
   * A CSS class applied to the contenteditable element (`editorProps.attributes.class`).
   */
  @property({ type: String, reflect: true, attribute: 'editor-class' }) editorClass: string = '';
  /**
   * The accessible name (`aria-label`) applied to the contenteditable element.
   */
  @property({ type: String, reflect: true, attribute: 'aria-label' }) ariaLabel: string = 'Rich text editor';
  /**
   * ProseMirror `editorProps` passthrough — `handleKeyDown`, `handlePaste`, a custom `attributes`, etc. Spread **last** so consumer `editorProps` win the wrapper's attribute defaults.
   */
  @property({ type: Object, attribute: 'editor-props' }) editorProps: any = {};
  /**
   * Extra TipTap extensions composed onto `StarterKit` — the consumer-extensibility passthrough (Link, Image, Mention, custom nodes/marks, …). Consumer extensions genuinely win for a StarterKit-bundled node or mark: a same-named custom extension (e.g. a custom `Link`) auto-disables the corresponding StarterKit key (unless explicitly configured via `starterKit`), and the final extension array is name-deduped keeping the last (consumer) occurrence — so a custom Link/Underline/OrderedList replaces StarterKit's without a "Duplicate extension names" warning.
   */
  @property({ type: Array }) extensions: any[] = [];
  /**
   * StarterKit config passthrough — spread into `StarterKit.configure(...)`. Accepts per-extension option objects or `false` to disable an extension, e.g. `{ heading:false }`, `{ heading:{ levels:[1,2] } }`, `{ link:false }`. A StarterKit-bundled node/mark is auto-disabled when a same-named custom extension is supplied via `extensions`; an explicitly-set key here is always respected and never overridden by that auto-disable scan.
   */
  @property({ type: Object, attribute: 'starter-kit' }) starterKit: any = {};
  /**
   * Custom ProseMirror node registration for the reactive `nodeView` portal slot — general facility, read ONCE at mount (setup-once construction, not reactive). Each entry: `{ name, tag, group, inline, atom, content, selectable, defining, attrs }` — `name` (required, unique node name), `tag` (required, parseHTML selector string | string[]), `group` (default `'block'`), `inline` (default `false`), `atom` (default `false` — no contentDOM), `content` (e.g. `'inline*'`; presence ⇒ the node gets an editable contentDOM), `selectable` (default `true`), `defining` (default `false`), `attrs` (`{ key: { default } }`, ProseMirror `addAttributes` shape). One `Node.create` is built per entry; all render through the SAME `nodeView` fragment, which dispatches on `scope.node.type.name`. An empty array (default) registers no custom nodes — zero overhead.
   * @example
   * <rozie-tip-tap .nodeSpecs=${[{ name: 'mention', tag: 'span[data-mention]', group: 'inline', inline: true, atom: true, attrs: { id: { default: null } } }]}></rozie-tip-tap>
   */
  @property({ type: Array, attribute: 'node-specs' }) nodeSpecs: any[] = [];
  /**
   * An async image-upload hook, signature `(file: File) => Promise<...>`, resolving to the image URL, or to `{ src, alt }` to also set the alt text. When provided, the (otherwise-absent) Image extension is registered AND pasting/dropping image files uploads them via this function. Every pasted or dropped image file is uploaded at once, and each image is inserted as soon as its own upload finishes: at the caret / drop position, in file order, all of them together in the same place (the same list item or blockquote). A slow or failed upload does not hold back the others; a failed one is skipped. The caret is moved after the last inserted image only if you have not moved it or typed in the meantime, and inserting an image never focuses the editor. When `null` (default), the Image extension is absent and paste/drop are unchanged — zero overhead. The wrapper's paste/drop handling is a fallback: a consumer-supplied `editorProps.handlePaste` / `handleDrop` still wins.
   * @example
   * <rozie-tip-tap .uploadImage=${uploadFn}></rozie-tip-tap>
   */
  @property({ type: Function, attribute: 'upload-image' }) uploadImage: ((...args: any[]) => any) | null = null;
  /**
   * A soft character-count threshold. `null` (default) registers NO CharacterCount extension and renders no counter — zero overhead. A number registers CharacterCount (gated — see `enforceMaxLength`) and renders a live `characters / maxLength` counter (overridable via the `#count` slot); once `$data.count.characters` exceeds it, the counter gets the `over` state. Overflow is still ALLOWED unless `enforceMaxLength` is also set.
   * @example
   * <rozie-tip-tap .maxLength=${500}></rozie-tip-tap>
   */
  @property({ type: Number, reflect: true, attribute: 'max-length' }) maxLength: number | null = null;
  /**
   * Opts into a HARD cap at `maxLength` (negative-opt-out — `false` by default, soft mode). When `true` AND `maxLength` is set, CharacterCount is configured with `{ limit: maxLength }`, so ProseMirror itself refuses input past the limit — no overflow ever reaches the document. When `false` (default), the counter still tracks and surfaces the `over` state past `maxLength`, but typing/pasting is never blocked. Has no effect when `maxLength` is `null`.
   */
  @property({ type: Boolean, reflect: true, attribute: 'enforce-max-length' }) enforceMaxLength: boolean = false;
  /**
   * A custom `shouldShow` predicate for the GENERAL `bubbleMenu` slot — the TipTap signature `({ editor, view, state, oldState, from, to }) => boolean`. When provided, it REPLACES the general bubbleMenu's default predicate (show on a non-empty text selection), turning the `bubbleMenu` slot into a fully consumer-controllable selection-tooling surface (e.g. show only inside a table, or only for a specific mark). When `null` (default), the default non-empty-selection behavior applies. Orthogonal to the built-in link editor, which is its own bubble-menu surface with a link-aware trigger. NOTE: as a Function prop it lowers to a loosely-typed callable on some targets (React `any` / Angular `unknown`) — pass a correctly-typed predicate; the wrapper forwards it verbatim to `BubbleMenu.configure({ shouldShow })`.
   * @example
   * <rozie-tip-tap .bubbleMenuShouldShow=${({ editor }) => editor.isActive('table')}></rozie-tip-tap>
   */
  @property({ type: Function, attribute: 'bubble-menu-should-show' }) bubbleMenuShouldShow: ((...args: any[]) => any) | null = null;
  private _active = signal({
  bold: false,
  italic: false,
  h1: false,
  h2: false,
  bulletList: false,
  underline: false,
  orderedList: false,
  link: false
});
  private _count = signal({
  characters: 0,
  words: 0
});
  private _linkState = signal({
  href: '',
  attrs: {}
});
  @query('[data-rozie-ref="toolbarEl"]') private _refToolbarEl!: HTMLElement;
  @query('[data-rozie-ref="editorEl"]') private _refEditorEl!: HTMLElement;
private __rozieWatchInitial_0 = true;
private __rozieFirstUpdateDone = false;
private _portalContainers = new Set<HTMLElement>();
private portals = {
  toolbar: (container: HTMLElement, scope: { editor: unknown }): (() => void) => {
    const tpl = this.toolbar;
    if (typeof tpl !== 'function') return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-toolbar', '2aeee876');
    render(tpl(scope), container);
    this._portalContainers.add(container);
    return () => {
      render(nothing, container);
      this._portalContainers.delete(container);
    };
  },
  bubbleMenu: (container: HTMLElement, scope: { editor: unknown }): (() => void) => {
    const tpl = this.bubbleMenu;
    if (typeof tpl !== 'function') return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-bubbleMenu', '2aeee876');
    render(tpl(scope), container);
    this._portalContainers.add(container);
    return () => {
      render(nothing, container);
      this._portalContainers.delete(container);
    };
  },
  floatingMenu: (container: HTMLElement, scope: { editor: unknown }): (() => void) => {
    const tpl = this.floatingMenu;
    if (typeof tpl !== 'function') return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-floatingMenu', '2aeee876');
    render(tpl(scope), container);
    this._portalContainers.add(container);
    return () => {
      render(nothing, container);
      this._portalContainers.delete(container);
    };
  },
  linkEditor: (container: HTMLElement, scope: { editor: unknown; href: unknown; attrs: unknown; setLink: unknown; unsetLink: unknown; close: unknown }): ReactivePortalHandle => {
    const tpl = this.linkEditor;
    if (typeof tpl !== 'function') return { update() {}, dispose() {} };
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-linkEditor', '2aeee876');
    const renderScope = (s: { editor: unknown; href: unknown; attrs: unknown; setLink: unknown; unsetLink: unknown; close: unknown }): void => {
      render(tpl(s), container);
    };
    renderScope(scope);
    this._portalContainers.add(container);
    return {
      update: (s: { editor: unknown; href: unknown; attrs: unknown; setLink: unknown; unsetLink: unknown; close: unknown }): void => renderScope(s),
      dispose: (): void => {
        render(nothing, container);
        this._portalContainers.delete(container);
      },
    };
  },
  nodeView: (container: HTMLElement, scope: { node: unknown; selected: unknown; updateAttributes: unknown; getPos: unknown; editor: unknown; contentDOM: unknown }): ReactivePortalHandle => {
    const tpl = this.nodeView;
    if (typeof tpl !== 'function') return { update() {}, dispose() {} };
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-nodeView', '2aeee876');
    const renderScope = (s: { node: unknown; selected: unknown; updateAttributes: unknown; getPos: unknown; editor: unknown; contentDOM: unknown }): void => {
      render(tpl(s), container);
    };
    renderScope(scope);
    this._portalContainers.add(container);
    return {
      update: (s: { node: unknown; selected: unknown; updateAttributes: unknown; getPos: unknown; editor: unknown; contentDOM: unknown }): void => renderScope(s),
      dispose: (): void => {
        render(nothing, container);
        this._portalContainers.delete(container);
      },
    };
  },
};

  @state() private _hasSlotCount = false;
  @queryAssignedElements({ slot: 'count', flatten: true }) private _slotCountElements!: Element[];
  @property({ attribute: false }) count?: (scope: { characters: any; words: any; maxLength: any; over: any }) => unknown;
  @state() private _hasSlotToolbar = false;
  @queryAssignedElements({ slot: 'toolbar', flatten: true }) private _slotToolbarElements!: Element[];
  @property({ attribute: false }) toolbar?: (scope: { editor: any }) => unknown;
  @state() private _hasSlotBubbleMenu = false;
  @queryAssignedElements({ slot: 'bubbleMenu', flatten: true }) private _slotBubbleMenuElements!: Element[];
  @property({ attribute: false }) bubbleMenu?: (scope: { editor: any }) => unknown;
  @state() private _hasSlotFloatingMenu = false;
  @queryAssignedElements({ slot: 'floatingMenu', flatten: true }) private _slotFloatingMenuElements!: Element[];
  @property({ attribute: false }) floatingMenu?: (scope: { editor: any }) => unknown;
  @state() private _hasSlotLinkEditor = false;
  @queryAssignedElements({ slot: 'linkEditor', flatten: true }) private _slotLinkEditorElements!: Element[];
  @property({ attribute: false }) linkEditor?: (scope: { editor: any; href: any; attrs: any; setLink: any; unsetLink: any; close: any }) => unknown;
  @state() private _hasSlotNodeView = false;
  @queryAssignedElements({ slot: 'nodeView', flatten: true }) private _slotNodeViewElements!: Element[];
  @property({ attribute: false }) nodeView?: (scope: { node: any; selected: any; updateAttributes: any; getPos: any; editor: any; contentDOM: any }) => unknown;
  // Phase 79 Plan 08 (R4) contract for 79-09: the record intake for
  // record-routed slot fills. 79-09's consumer-side emitSlotFiller
  // accumulates an object literal onto the SAME `.rozieSlots=${{ ... }}`
  // open-tag binding; the KEY is the fill's authored (possibly
  // non-identifier) name and the VALUE is a scope-taking render
  // function. `rozieSlots?.[name]` must be checked BEFORE the legacy
  // named function-prop / <slot> fallback (AC-9). Attribute
  // deserialization is disabled — this is a function-valued record,
  // never reflected to/from an HTML attribute.
  @property({ attribute: false }) rozieSlots?: Record<string, (scope: any) => unknown>;

  private _disconnectCleanups: Array<() => void> = [];
  // Re-parenting guard: set true once the deferred teardown has actually
  // run (a genuine un-mount), so a subsequent reconnect knows to re-arm.
  private _rozieTornDown = false;

  private _armListeners(): void {
    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="count"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotCount = this._slotCountElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="toolbar"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotToolbar = this._slotToolbarElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="bubbleMenu"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotBubbleMenu = this._slotBubbleMenuElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="floatingMenu"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotFloatingMenu = this._slotFloatingMenuElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="linkEditor"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotLinkEditor = this._slotLinkEditorElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="nodeView"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotNodeView = this._slotNodeViewElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }
  }

  connectedCallback(): void {
    // Phase 07.3.1 D-LIT-15 — pre-seed _hasSlot<X> from light DOM so first render isn't deadlocked.
    this._hasSlotCount = Array.from(this.children).some((el) => el.getAttribute('slot') === 'count');
    this._hasSlotToolbar = Array.from(this.children).some((el) => el.getAttribute('slot') === 'toolbar');
    this._hasSlotBubbleMenu = Array.from(this.children).some((el) => el.getAttribute('slot') === 'bubbleMenu');
    this._hasSlotFloatingMenu = Array.from(this.children).some((el) => el.getAttribute('slot') === 'floatingMenu');
    this._hasSlotLinkEditor = Array.from(this.children).some((el) => el.getAttribute('slot') === 'linkEditor');
    this._hasSlotNodeView = Array.from(this.children).some((el) => el.getAttribute('slot') === 'nodeView');
    super.connectedCallback();
    if (this.hasUpdated && this._rozieTornDown) { this._rozieTornDown = false; this.firstUpdated(); }
  }

  firstUpdated(): void {
    this._rozieTornDown = false;
    adoptDocumentStyles(this);

    if (!this.isConnected) { this._rozieTornDown = true; return; }

    this._armListeners();

    this._disconnectCleanups.push((() => {
      disposed = true;
      this.toolbarDispose?.();
      this.toolbarDispose = null;
      this.bubbleMenuDispose?.();
      this.bubbleMenuDispose = null;
      this.floatingMenuDispose?.();
      this.floatingMenuDispose = null;
      this.linkEditorHandle?.dispose();
      this.linkEditorHandle = null;
      this.linkEditorEl = null;
      this.linkInputEl = null;
      removeEscapeListeners?.();
      removeEscapeListeners = null;
      this.editor?.destroy();
    }));

    this._disconnectCleanups.push(effect(() => { const __watchVal = (() => this.html)(); untracked(() => { if (this.__rozieWatchInitial_0) { this.__rozieWatchInitial_0 = false; return; } ((v: any) => {
      if (!this.editor) return;
      if (v === this.lastHtml) return;
      this.lastHtml = v;
      this.editor.commands.setContent(v, {
        emitUpdate: false
      });
      this.refreshActive();
      this.refreshCount();
      this.refreshLink();
    })(__watchVal); }); }));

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
    const needsFloating = !!(this.floatingMenu !== undefined);
    const needsImage = !!this.uploadImage;
    const needsCount = this.maxLength != null || !!(this._hasSlotCount || this.count !== undefined || this.rozieSlots?.["count"] !== undefined);
    const construct = (floatingMod: any, imageMod: any, countMod: any) => {
      const FloatingMenu = floatingMod ? floatingMod.FloatingMenu : null;
      const Image = imageMod ? imageMod.Image : null;
      const CharacterCount = countMod ? countMod.CharacterCount : null;
      this.lastHtml = this.html;

      // Register the reactive node-view nodes ONLY when the consumer fills the
      // `nodeView` slot AND supplies one or more `nodeSpecs` (D-05 — BOTH halves
      // required). A stock <TipTap> with no nodeSpecs (or an unfilled slot) adds
      // NO custom nodes — zero overhead, no consumer-node-shaped parse rules
      // registered. $props.nodeSpecs is read ONCE here (setup-once — NOT a
      // $watch); `$portals.nodeView` is read directly inside `makeNodeView`'s
      // top-level closure, not threaded through this call.
      const nodeViewExtensions = this.nodeView !== undefined && this.nodeSpecs.length ? this.makeNodeViewExtensions(this.nodeSpecs) : [];

      // Placeholder ghost-text (G3). Read $props.placeholder ONCE at construction
      // (setup-once, like content/editable/autofocus — no reactivity required). The
      // Placeholder extension (@tiptap/extensions, version-matched to StarterKit)
      // adds class `is-editor-empty` + a `data-placeholder` attribute to the first
      // empty node; the `::before` rule in the `:root { }` engine-DOM escape hatch
      // (in the style block) paints the ghost text. Empty placeholder = no extension.
      const placeholderExtensions = this.placeholder ? [Placeholder.configure({
        placeholder: this.placeholder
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
      if (this.bubbleMenu !== undefined) {
        this.bubbleMenuEl = document.createElement('div');
        this.bubbleMenuEl.className = 'rozie-tiptap-bubble-menu';
      }
      if (this.floatingMenu !== undefined) {
        this.floatingMenuEl = document.createElement('div');
        this.floatingMenuEl.className = 'rozie-tiptap-floating-menu';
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
      this.linkEditorEl = document.createElement('div');
      this.linkEditorEl.className = 'rozie-tiptap-link-editor';
      // Each BubbleMenu instance REQUIRES a unique pluginKey (REQ-41) so the two
      // Floating-UI plugins (the general bubbleMenu + the link editor) don't collide.
      // The general bubbleMenu's `shouldShow` is the consumer-controllable predicate
      // ($props.bubbleMenuShouldShow, #4) when provided, else the extension default
      // (non-empty text selection). The link editor's shouldShow is link-aware: show
      // on a link (edit) OR when the toolbar Link button set openFlag (create) — NARROW
      // by design so it never fires on a bare selection and collide with the general one.
      const menuExtensions = [...(this.bubbleMenuEl ? [BubbleMenu.configure({
        pluginKey: 'rozieBubbleMenu',
        element: this.bubbleMenuEl,
        ...(this.bubbleMenuShouldShow ? {
          shouldShow: this.bubbleMenuShouldShow
        } : {})
      })] : []), ...(this.floatingMenuEl && FloatingMenu ? [FloatingMenu.configure({
        element: this.floatingMenuEl
      })] : []), ...(this.linkEditorEl ? [BubbleMenu.configure({
        pluginKey: 'rozieLinkEditor',
        element: this.linkEditorEl,
        // `editor.isEditable` gates the whole surface reactively (readonly ⇒ never
        // shows). NARROW otherwise: show on a link (edit) OR when the toolbar Link
        // button set openFlag (create) — never on a bare selection.
        shouldShow: ({
          editor
        }: any) => editor.isEditable && (editor.isActive('link') || this.openFlag)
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
      const characterCountExtensions = CharacterCount ? [CharacterCount.configure(this.enforceMaxLength && this.maxLength != null ? {
        limit: this.maxLength
      } : {})] : [];

      // uploadHandlers — ProseMirror `editorProps` paste/drop fallbacks (D-04).
      // A SHALLOW gated object — `{}` (no-op) when $props.uploadImage is unset,
      // else the top-level handlePaste/handleDrop functions declared above (see
      // their doc comment for why they live at the top level rather than as
      // closures nested in this ternary). Each is registered through an INLINE
      // ARROW, not by bare reference: a top-level function is an unbound
      // prototype method on Lit, and ProseMirror calls editor props with no
      // receiver, so a bare reference reads `this.uploadImage` off `undefined`.
      const uploadHandlers = this.uploadImage ? {
        handlePaste: (view: any, event: any, slice: any) => this.handlePaste(view, event, slice),
        handleDrop: (view: any, event: any, slice: any, moved: any) => this.handleDrop(view, event, slice, moved)
      } : {};
      const escapeHost = this._refEditorEl;
      if (escapeHost) {
        escapeHost.addEventListener('keydown', onEscapeCapture, true);
        escapeHost.addEventListener('keydown', onEscapeBubble);
        removeEscapeListeners = () => {
          escapeHost.removeEventListener('keydown', onEscapeCapture, true);
          escapeHost.removeEventListener('keydown', onEscapeBubble);
        };
      }
      this.editor = new Editor({
        element: this._refEditorEl,
        // TipTap's own base rules are NOT injected: by default @tiptap/core appends a
        // style element (data-tiptap-style) to document.head, which a page with a strict Content
        // Security Policy (`style-src` without 'unsafe-inline') refuses, dropping the editor's base
        // styling. The same rules ship in this component's own CSS instead (the `:root { }`
        // engine block at the bottom of the style block), delivered like every other rule here.
        injectCSS: false,
        content: this.html,
        editable: this.editable,
        autofocus: this.autofocus,
        // StarterKit first (config-disabled per the collision scan below); the
        // Placeholder ext next; the reactive node-view nodes next; consumer
        // extensions LAST so they win (TipTap applies later-registered extensions
        // over earlier ones for the same node/mark) — and the whole array is
        // name-deduped keeping the LAST occurrence as a safety net (D-03) on top
        // of the config-level auto-disable (D-02), which is what actually silences
        // StarterKit's internal same-named extension (e.g. its bundled `Link`).
        extensions: this.dedupeExtensionsByName([StarterKit.configure(this.buildStarterKitConfig(this.starterKit, this.extensions)), ...placeholderExtensions, ...nodeViewExtensions, ...menuExtensions, ...imageExtensions, ...characterCountExtensions, ...this.extensions, escapePassthrough]),
        editorProps: {
          attributes: {
            'aria-label': this.ariaLabel,
            ...(this.editorClass ? {
              class: this.editorClass
            } : {}),
            ...(this.placeholder ? {
              'data-placeholder': this.placeholder,
              'aria-placeholder': this.placeholder
            } : {})
          },
          // uploadImage paste/drop fallbacks (D-04) — spread BEFORE the consumer's
          // own editorProps so a consumer-supplied handlePaste/handleDrop wins.
          // `{}` (no-op) when $props.uploadImage is unset.
          ...uploadHandlers,
          // Consumer editorProps spread LAST — full ProseMirror editorProps control
          // (handleKeyDown, handlePaste, a custom `attributes`, …) wins.
          ...this.editorProps
        },
        onUpdate: ({
          editor
        }: any) => {
          const next = editor.getHTML();
          this.lastHtml = next;
          // Round-trip guard — see CodeMirror/Flatpickr for the same shape.
          if (next !== this.html) this._htmlControllable.write(next);
          this.refreshCount();
          this.refreshLink();
          this.dispatchEvent(new CustomEvent<string>("update", {
            detail: next,
            bubbles: false,
            composed: false
          }));
        },
        onSelectionUpdate: () => {
          this.refreshActive();
          this.refreshLink();
          this.dispatchEvent(new CustomEvent("selection-update", {
            detail: undefined,
            bubbles: false,
            composed: false
          }));
        },
        onFocus: () => this.dispatchEvent(new CustomEvent("focus", {
          detail: undefined,
          bubbles: false,
          composed: false
        })),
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
          if (!(to instanceof Node && this.linkEditorEl && this.linkEditorEl.contains(to))) this.openFlag = false;
          this.dispatchEvent(new CustomEvent("blur", {
            detail: undefined,
            bubbles: false,
            composed: false
          }));
        }
      });
      this.refreshActive();
      this.refreshCount();
      this.refreshLink();

      // `toolbar` portal slot — when the consumer fills it, mount their toolbar
      // fragment into the engine-adjacent host node, handing them the live editor
      // (their buttons call editor.chain().focus()…run()). $portals.toolbar is
      // referenced ONLY here inside $onMount (the per-target portal helper is scoped
      // to the mount lifecycle — a top-level reference would fail the bundled-leaf
      // strict typecheck, the FullCalendar/CodeMirror pattern). The host div is
      // r-if-gated on $slots.toolbar so $refs.toolbarEl exists exactly when filled.
      if (this.toolbar !== undefined && this._refToolbarEl) {
        this.toolbarDispose = this.portals.toolbar(this._refToolbarEl, {
          editor: this.editor
        });
      }

      // `bubbleMenu` / `floatingMenu` portal slots — mount the consumer's menu
      // fragment into the engine-owned (imperatively-created) host element handed to
      // the Floating-UI menu extension, with the live editor in scope (their buttons
      // call editor.chain().focus()…run()). Like toolbar/nodeView, $portals.bubbleMenu
      // / $portals.floatingMenu are referenced ONLY inside $onMount (the bundled-leaf
      // strict-typecheck discipline). The element is created above only when the slot
      // is filled, so each portal fires exactly when its slot exists.
      if (this.bubbleMenuEl) {
        this.bubbleMenuDispose = this.portals.bubbleMenu(this.bubbleMenuEl, {
          editor: this.editor
        });
      }
      if (this.floatingMenuEl) {
        this.floatingMenuDispose = this.portals.floatingMenu(this.floatingMenuEl, {
          editor: this.editor
        });
      }

      // Link editor (#2) — mount the surface into its engine-managed host. When the
      // consumer fills `#linkEditor`, the REACTIVE portal renders their fragment
      // (re-rendered in place by refreshLink()'s handle.update() — Spike 016 proved
      // this survives the bubble-menu extension's detach-reattach). Otherwise the
      // component's own default form is built imperatively into the same host.
      // $portals.linkEditor is referenced ONLY here inside $onMount (portal discipline).
      if (this.linkEditorEl) {
        if (this.linkEditor !== undefined) {
          // Read the initial link attrs straight off the live editor (NOT
          // `$data.linkState`, written by the refreshLink() call above in this
          // same tick) — the same React stale-read avoidance as buildLinkScope's
          // other call site.
          const initialLinkAttrs = this.editor.getAttributes('link');
          this.linkEditorHandle = this.portals.linkEditor(this.linkEditorEl, this.buildLinkScope(initialLinkAttrs.href || '', initialLinkAttrs));
        } else {
          this.buildDefaultLinkEditor(this.linkEditorEl);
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
          if (this.linkInputEl) this.linkInputEl.value = this.editor.getAttributes('link').href || '';
        }
      }
      this.dispatchEvent(new CustomEvent<Editor>("ready", {
        detail: this.editor,
        bubbles: false,
        composed: false
      }));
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
        this.dispatchEvent(new CustomEvent<TipTapErrorPayload>("error", {
          detail: {
            extension: name,
            error: err
          },
          bubbles: false,
          composed: false
        }));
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
  }

  updated(changedProperties: Map<string, unknown>): void {
    if (this.__rozieFirstUpdateDone && (changedProperties.has('editable'))) { const __watchVal = (() => this.editable)(); ((v: any) => this.editor?.setEditable(v, false))(__watchVal); }
    this.__rozieFirstUpdateDone = true;
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    queueMicrotask(() => {
      if (this.isConnected || this._rozieTornDown) return;
      this._rozieTornDown = true;
      for (const container of this._portalContainers) render(nothing, container);
      this._portalContainers.clear();
      for (const fn of this._disconnectCleanups) fn();
      this._disconnectCleanups = [];
      this.__rozieWatchInitial_0 = true;
    });
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    super.attributeChangedCallback(name, old, value);
    if (name === 'html') this._htmlControllable.notifyAttributeChange(value as unknown as string);
  }

  render() {
    return html`<div class="${Object.entries({ "rozie-tiptap": true, 'is-readonly': !this.editable }).filter(([, v]) => v).map(([k]) => k).join(' ')}" data-rozie-s-2aeee876>${this.editable && !(this.toolbar !== undefined) ? html`<div class="rozie-tiptap-toolbar" data-rozie-s-2aeee876><button class="${Object.entries({ active: this._active.value.bold }).filter(([, v]) => v).map(([k]) => k).join(' ')}" type="button" aria-label="Bold" @click=${this.toggleBold} data-rozie-s-2aeee876><strong data-rozie-s-2aeee876>B</strong></button><button class="${Object.entries({ active: this._active.value.italic }).filter(([, v]) => v).map(([k]) => k).join(' ')}" type="button" aria-label="Italic" @click=${this.toggleItalic} data-rozie-s-2aeee876><em data-rozie-s-2aeee876>I</em></button><span class="sep" data-rozie-s-2aeee876></span><button class="${Object.entries({ active: this._active.value.h1 }).filter(([, v]) => v).map(([k]) => k).join(' ')}" type="button" aria-label="Heading 1" @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.toggleHeading(1); }} data-rozie-s-2aeee876>H1</button><button class="${Object.entries({ active: this._active.value.h2 }).filter(([, v]) => v).map(([k]) => k).join(' ')}" type="button" aria-label="Heading 2" @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.toggleHeading(2); }} data-rozie-s-2aeee876>H2</button><span class="sep" data-rozie-s-2aeee876></span><button class="${Object.entries({ active: this._active.value.bulletList }).filter(([, v]) => v).map(([k]) => k).join(' ')}" type="button" aria-label="Bullet list" @click=${this.toggleBulletList} data-rozie-s-2aeee876>• List</button><button class="${Object.entries({ active: this._active.value.underline }).filter(([, v]) => v).map(([k]) => k).join(' ')}" type="button" aria-label="Underline" @click=${this.toggleUnderline} data-rozie-s-2aeee876><u data-rozie-s-2aeee876>U</u></button><button class="${Object.entries({ active: this._active.value.orderedList }).filter(([, v]) => v).map(([k]) => k).join(' ')}" type="button" aria-label="Ordered list" @click=${this.toggleOrderedList} data-rozie-s-2aeee876>1. List</button><span class="sep" data-rozie-s-2aeee876></span><button class="${Object.entries({ active: this._active.value.link }).filter(([, v]) => v).map(([k]) => k).join(' ')}" type="button" aria-label="Link" @click=${this.openLinkEditor} data-rozie-s-2aeee876>Link</button><span class="sep" data-rozie-s-2aeee876></span><button type="button" aria-label="Undo" @click=${this.undo} data-rozie-s-2aeee876>↺</button><button type="button" aria-label="Redo" @click=${this.redo} data-rozie-s-2aeee876>↻</button></div>` : nothing}${this.editable && this.toolbar !== undefined ? html`<div class="rozie-tiptap-toolbar rozie-tiptap-toolbar--slot" data-rozie-ref="toolbarEl" data-rozie-s-2aeee876></div>` : nothing}<div class="rozie-tiptap-content" data-placeholder=${this.placeholder} data-rozie-ref="editorEl" data-rozie-s-2aeee876></div>${this.maxLength != null || this._hasSlotCount || this.count !== undefined || this.rozieSlots?.["count"] !== undefined ? html`<div class="rozie-tiptap-count" data-rozie-s-2aeee876>${this.rozieSlots?.['count'] !== undefined ? this.rozieSlots?.['count']!({characters: this._count.value.characters, words: this._count.value.words, maxLength: this.maxLength, over: this.maxLength != null && this._count.value.characters > this.maxLength}) : this.count !== undefined ? this.count({characters: this._count.value.characters, words: this._count.value.words, maxLength: this.maxLength, over: this.maxLength != null && this._count.value.characters > this.maxLength}) : html`<slot name="count" data-rozie-params=${(() => { try { return JSON.stringify({characters: this._count.value.characters, words: this._count.value.words, maxLength: this.maxLength, over: this.maxLength != null && this._count.value.characters > this.maxLength}); } catch { return '{}'; } })()}><span class="${Object.entries({ "rozie-tiptap-count-value": true, over: this.maxLength != null && this._count.value.characters > this.maxLength }).filter(([, v]) => v).map(([k]) => k).join(' ')}" data-rozie-s-2aeee876>${rozieDisplay(this._count.value.characters)} / ${this.maxLength}</span></slot>`}</div>` : nothing}</div><slot name="toolbar"></slot><slot name="bubbleMenu"></slot><slot name="floatingMenu"></slot><slot name="linkEditor"></slot><slot name="nodeView"></slot>`;
  }

  editor: any = null;

  // The raw HTML string the editor currently reflects. Compared against in the
  // $props.html reconciler so the watcher's mount-time fire is a no-op: the
  // editor is created with `content: $props.html`, so right after mount the bound
  // model already matches and setContent must NOT re-run (re-running it replaces
  // the whole ProseMirror document and resets the selection — the official
  // @tiptap/* wrappers guard the same way against the *raw* value, never against
  // the normalized `editor.getHTML()`). This is the CodeMirror suppress-echo
  // guard in HTML-string form (flatpickr lineage).
  lastHtml: any = null;

  // The `toolbar` portal slot's dispose handle. COMPONENT-scope (top-level let),
  // NOT a $onMount-local — the Solid emitter hoists the $onMount-returned cleanup
  // into a sibling onCleanup() OUTSIDE the mount-body IIFE, so a mount-local would
  // lose scope there (the Chart.js tooltipEl/tooltipDispose hoist lesson).
  toolbarDispose: any = null;

  // The `bubbleMenu` / `floatingMenu` portal-slot dispose handles + the imperatively
  // created menu host elements. COMPONENT-scope for the same hoist reason as
  // toolbarDispose — and the host els must be reachable from BOTH the pre-`new
  // Editor` extension build (the menu extension needs its `element` at construction)
  // AND the post-construction portal mount, so they live here too (not $onMount
  // locals). Each stays null when its slot is unfilled (zero overhead, no $portals
  // reference fired — the nodeView discipline).
  bubbleMenuEl: any = null;

  bubbleMenuDispose: any = null;

  floatingMenuEl: any = null;

  floatingMenuDispose: any = null;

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
  linkEditorEl: any = null;

  linkEditorHandle: any = null;

  linkInputEl: any = null;

  openFlag = false;

  // Last link state refreshLink() reflected, as a compare key — lets refreshLink
  // early-return when the link mark is unchanged (a keystroke fires BOTH onUpdate
  // and onSelectionUpdate, so refreshLink would otherwise run — and re-render the
  // #linkEditor fragment — twice per keystroke).
  lastLinkKey: any = null;

  // Recompute the internal toolbar's active-mark booleans from the live editor.
  refreshActive = () => {
  if (!this.editor) return;
  this._active.value = {
    bold: this.editor.isActive('bold'),
    italic: this.editor.isActive('italic'),
    h1: this.editor.isActive('heading', {
      level: 1
    }),
    h2: this.editor.isActive('heading', {
      level: 2
    }),
    bulletList: this.editor.isActive('bulletList'),
    underline: this.editor.isActive('underline'),
    orderedList: this.editor.isActive('orderedList'),
    link: this.editor.isActive('link')
  };
};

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
  applyLink = (attrs: any) => {
  // A link mark requires a non-empty href — ignore an empty Apply (built-in form)
  // or a hrefless consumer setLink rather than writing a degenerate `<a href="">`.
  if (!attrs || typeof attrs.href !== 'string' || !attrs.href.trim()) return;
  this.editor?.chain().focus().extendMarkRange('link').setLink(attrs).run();
  this.openFlag = false;
};

  removeLink = () => {
  this.editor?.chain().focus().extendMarkRange('link').unsetLink().run();
  this.openFlag = false;
};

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
  forceMenuRecheck = () => {
  if (!this.editor) return;
  const visible = this.editor.isEditable && (this.editor.isActive('link') || this.openFlag);
  this.editor.view.dispatch(this.editor.state.tr.setMeta('rozieLinkEditor', visible ? 'show' : 'hide'));
};

  closeLink = () => {
  this.openFlag = false;
  // "Cancel" = discard the unsaved edit: revert the built-in form's input to the
  // current link href. The surface itself is link-anchored (like Google Docs) — it
  // stays while the caret is on a link and hides once openFlag is clear and the
  // caret is off any link (or the doc is not editable).
  if (this.linkInputEl) this.linkInputEl.value = this._linkState.value.href;
  this.editor?.commands.focus();
  this.forceMenuRecheck();
};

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
  buildLinkScope = (href: any, attrs: any) => ({
  editor: this.editor,
  href,
  attrs,
  setLink: this.applyLink,
  unsetLink: this.removeLink,
  close: this.closeLink
});

  // Recompute link state from the live editor + drive the surface. Called from
  // onSelectionUpdate + onUpdate (and after content sets). When the consumer slot is
  // filled, re-render the reactive portal in place; otherwise refresh the built-in
  // form's input value — but NOT while the user is typing in it (don't stomp mid-edit).
  refreshLink = () => {
  if (!this.editor) return;
  const a = this.editor.getAttributes('link');
  const href = a.href || '';
  // Early-return when the link mark is unchanged — collapses the twice-per-keystroke
  // onUpdate+onSelectionUpdate double-fire to one effective refresh (no redundant
  // reactive-portal re-render of the #linkEditor fragment on caret moves that don't
  // change the link).
  const key = href + ' ' + JSON.stringify(a);
  if (key === this.lastLinkKey) return;
  this.lastLinkKey = key;
  this._linkState.value = {
    href,
    attrs: a
  };
  if (this.linkEditorHandle) {
    this.linkEditorHandle.update(this.buildLinkScope(href, a));
  } else if (this.linkInputEl && !this.linkInputEl.matches(':focus')) {
    // `matches(':focus')` (NOT `document.activeElement === linkInputEl`) so the "is
    // the user typing in this input?" guard holds inside a shadow root — on the Lit
    // target document.activeElement is the shadow HOST, so a document.activeElement
    // check would always miss and stomp the user's in-progress URL. `:focus` is
    // per-element and shadow-boundary-agnostic.
    this.linkInputEl.value = href;
  }
};

  // Toolbar Link button (create affordance, ask C's deferred button): flip the
  // open flag so the link-aware shouldShow surfaces the editor on the current
  // selection, prefilled with any existing href. Declared AFTER refreshLink so its
  // reactive dep array references an already-declared const (see order note above).
  openLinkEditor = () => {
  this.openFlag = true;
  this.editor?.commands.focus();
  this.refreshLink();
  this.forceMenuRecheck();
};

  // Build the batteries-included default link-editor form imperatively into the
  // engine-managed host (the bubble-menu extension owns positioning). Vanilla DOM
  // so it is byte-identical across all 6 targets and the framework never reconciles
  // it. Enter = Apply, Escape = Cancel. Used ONLY when the `#linkEditor` slot is
  // unfilled; a filled slot renders the consumer fragment via the reactive portal.
  buildDefaultLinkEditor = (el: any) => {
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
  apply.addEventListener('click', () => this.applyLink({
    href: input.value
  }));
  remove.addEventListener('click', this.removeLink);
  cancel.addEventListener('click', this.closeLink);
  input.addEventListener('keydown', (e: any) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      this.applyLink({
        href: input.value
      });
    } else if (e.key === 'Escape') {
      e.preventDefault();
      this.closeLink();
    }
  });
  el.appendChild(input);
  el.appendChild(apply);
  el.appendChild(remove);
  el.appendChild(cancel);
  this.linkInputEl = input;
};

  // Recompute the character/word counter from the live editor (D-05). Robust to
  // CharacterCount being absent (maxLength unset, no #count slot): reads
  // `editor.storage.characterCount` when the extension is registered, else falls
  // back to a plain text derivation so `getCharacterCount`/`getWordCount` and the
  // #count slot's numbers are never stale.
  refreshCount = () => {
  if (!this.editor) return;
  const storage = this.editor.storage.characterCount;
  this._count.value = {
    characters: storage ? storage.characters() : this.editor.getText().length,
    words: storage ? storage.words() : this.editor.getText().split(/\s+/).filter(Boolean).length
  };
};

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
  STARTERKIT_COLLISION_MAP = {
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
};

  // Pure helper — returns `userConfig` extended so any StarterKit-bundled
  // node/mark the consumer replaced (a same-named entry in `exts`) is disabled
  // UNLESS the consumer already decided that key's fate in `userConfig` (an `in`
  // presence check, so an explicit `false` OR an explicit options object both
  // count as "consumer decided" — D-02, consumer wins unless configured
  // explicitly). Never invokes consumer code — only reads `.name` and does key
  // presence checks (guards a non-object/missing `.name` entry by skipping it).
  buildStarterKitConfig = (userConfig: any, exts: any) => {
  const effective = {
    ...userConfig
  };
  for (const ext of exts as any) {
    const name = ext && typeof ext === 'object' ? ext.name : undefined;
    if (typeof name !== 'string') continue;
    const optionKey = this.STARTERKIT_COLLISION_MAP[name];
    if (optionKey && !(optionKey in effective)) effective[optionKey] = false;
  }
  return effective;
};

  // Pure helper — D-03 last-wins safety net over the FINAL assembled extension
  // array. Dedupes by `.name`, keeping the LAST occurrence (later = consumer).
  // A nameless/unnamed entry is never collapsed against another nameless entry
  // — each survives, keyed by a per-entry unique fallback rather than a shared
  // `undefined` key.
  dedupeExtensionsByName = (exts: any) => {
  const byKey = new Map();
  let anonSeq = 0;
  for (const ext of exts as any) {
    const name = ext && typeof ext === 'object' ? ext.name : undefined;
    const key = typeof name === 'string' ? name : `__rozie_anon_${anonSeq++}`;
    byKey.set(key, ext);
  }
  return [...byKey.values()];
};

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
  makeNodeView = (spec: any) => (props: any) => {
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
  const handle = this.portals.nodeView(dom, buildScope(node, false));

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

  // Pure helper (ask B, D-02) — extracts { el, attr, value } from a parseHTML
  // tag selector string, e.g. 'span[data-x]' → { el: 'span', attr: 'data-x',
  // value: '' } or 'div[data-x=y]' → { el: 'div', attr: 'data-x', value: 'y' }.
  // Drives renderHTML's marker attribute so the serialized element reproduces
  // the exact shape the parseHTML rule expects. MUST NOT throw on a
  // malformed/empty selector (T-d9e-01 — a bad selector degrades only that one
  // node's render, never crashes the editor): falls back to el = the raw
  // selector (or 'span' if falsy), attr = null (no marker), value = ''.
  parseTagSelector = (selector: any) => {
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
};

  // Build ONE custom Node per consumer-supplied spec, all bound to the SAME
  // reactive nodeView portal (ask B, D-02). Takes the `nodeSpecs` prop array
  // (read once at mount — setup-once, not reactive); `$portals.nodeView` is read
  // directly inside `makeNodeView`'s `addNodeView` closure, not passed through
  // here.
  makeNodeViewExtensions = (specs: any) => specs.map((spec: any) => {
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
  } = this.parseTagSelector(firstTag);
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
    addNodeView: () => this.makeNodeView(spec)
  });
});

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
  collectImageFiles = (files: any) => files ? Array.from(files).filter((f: any) => f && typeof f.type === 'string' && f.type.indexOf('image/') === 0) : [];

  // uploadImage result → image node attrs, or null. Only `src` and `alt` are
  // forwarded (T-mmv-01): every other key and every non-conforming value is
  // dropped. A plain non-empty string is the URL.
  toImageAttrs = (result: any) => {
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
};

  // Start one upload; a synchronous throw becomes a rejection.
  startUpload = (upload: any, file: any) => {
  try {
    return Promise.resolve(upload(file));
  } catch (e: any) {
    return Promise.reject(e);
  }
};

  // The shared upload-and-insert routine behind handlePaste and handleDrop.
  // `from`/`to` is the range the images replace (the selection for paste, the
  // collapsed drop position for drop). Every upload starts at once; each image is
  // inserted when its own upload settles, as ONE chain (one transaction, one
  // `update` event), at its file-order slot.
  insertUploadedImages = (ed: any, upload: any, files: any, from: any, to: any) => {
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
    this.startUpload(upload, file).then((r: any) => this.toImageAttrs(r), () => null).then((attrs: any) => {
      place(index, attrs);
    }).then(settled, settled);
  });
};

  handlePaste(view: any, event: any, slice: any) {
    // Captured into locals (not repeated `$props.uploadImage` member reads) so
    // the null-check narrows the type on every target — including Lit, where
    // the Function prop lowers to a nullable function type and a bare
    // `$props.uploadImage(file)` call trips strict-null under bundled-leaf
    // typecheck (TS2721) even though this handler is only ever wired into
    // editorProps when uploadImage is truthy (belt-and-suspenders — the D-03
    // gate already guarantees this in practice).
    const upload = this.uploadImage;
    const ed = this.editor;
    if (!upload || !ed) return false;
    const files = this.collectImageFiles(event.clipboardData ? event.clipboardData.files : undefined);
    if (files.length === 0) return false;
    // The image extension is an optional lazy chunk: when it failed to load there
    // is no `image` node, and claiming the payload would replace a selection with
    // nothing (T-mmv-04). Leave the paste to ProseMirror, which pastes whatever
    // text came with it. (Unlike a drop, an unclaimed paste has no harmful
    // browser default, so nothing is prevented here.)
    if (!ed.schema.nodes.image) return false;
    event.preventDefault();
    const sel = view.state.selection;
    this.insertUploadedImages(ed, upload, files, sel.from, sel.to);
    return true;
  }

  handleDrop(view: any, event: any, slice: any, moved: any) {
    if (moved) return false;
    // See handlePaste — local captures for the same cross-target null-narrowing.
    const upload = this.uploadImage;
    const ed = this.editor;
    if (!upload || !ed) return false;
    const files = this.collectImageFiles(event.dataTransfer ? event.dataTransfer.files : undefined);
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
    this.insertUploadedImages(ed, upload, files, pos, pos);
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
  getEditor() {
    return this.editor;
  }

  focusEditor() {
    this.editor?.commands.focus();
  }

  blurEditor() {
    this.editor?.commands.blur();
  }

  getHTML() {
    return this.editor ? this.editor.getHTML() : '';
  }

  getJSON() {
    return this.editor ? this.editor.getJSON() : null;
  }

  // Plain-text extraction — word/char counts, search indexing, plaintext export.
  // Mirrors getHTML/getJSON (empty string before mount). Was advertised by intent
  // alongside getHTML/getJSON but never wired; now first-class.
  getText() {
    return this.editor ? this.editor.getText() : '';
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
  setContent(next: any) {
    const v = next ?? '';
    if (!this.editor) {
      this._htmlControllable.write(v);
      return;
    }
    if (v === this.lastHtml) return;
    this.lastHtml = v;
    this.editor.commands.setContent(v, {
      emitUpdate: false
    });
    this._htmlControllable.write(v);
    this.refreshActive();
    this.refreshCount();
    this.refreshLink();
  }

  clearContent() {
    if (!this.editor) {
      // Same pre-construction reasoning as setContent — TipTap/ProseMirror's
      // canonical empty-document HTML (StarterKit's default paragraph node), so
      // construct() seeds the SAME state `editor.commands.clearContent()` would
      // have produced had the editor already existed.
      this._htmlControllable.write('<p></p>');
      return;
    }
    this.editor.commands.clearContent();
    this.lastHtml = this.editor.getHTML();
    this._htmlControllable.write(this.lastHtml);
    this.refreshActive();
    this.refreshCount();
    this.refreshLink();
  }

  toggleBold() {
    this.editor?.chain().focus().toggleBold().run();
    this.refreshActive();
  }

  toggleItalic() {
    this.editor?.chain().focus().toggleItalic().run();
    this.refreshActive();
  }

  toggleHeading(level: any) {
    this.editor?.chain().focus().toggleHeading({
      level: level ?? 1
    }).run();
    this.refreshActive();
  }

  toggleBulletList() {
    this.editor?.chain().focus().toggleBulletList().run();
    this.refreshActive();
  }

  toggleUnderline() {
    this.editor?.chain().focus().toggleUnderline().run();
    this.refreshActive();
  }

  toggleOrderedList() {
    this.editor?.chain().focus().toggleOrderedList().run();
    this.refreshActive();
  }

  undo() {
    this.editor?.chain().focus().undo().run();
    this.refreshActive();
  }

  redo() {
    this.editor?.chain().focus().redo().run();
    this.refreshActive();
  }

  // Power-user escape hatch — returns a pre-focused command chain (TipTap idiom:
  // chain().focus().toggleBold().setColor('#f00').run()). null before mount.
  chain() {
    return this.editor ? this.editor.chain().focus() : null;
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
  isActive(name: any, attrs: any) {
    return this.editor ? this.editor.isActive(name, attrs) : false;
  }

  can() {
    return this.editor ? this.editor.can() : null;
  }

  isEmpty() {
    return this.editor ? this.editor.isEmpty : true;
  }

  // Character/word count reads (D-04). Prefer the CharacterCount extension's live
  // storage when registered (maxLength set or #count slot filled); otherwise a
  // text-based fallback so these ALWAYS return a number — 0 before mount, and a
  // correct count even on a stock <TipTap> that never registered CharacterCount.
  getCharacterCount() {
    if (!this.editor) return 0;
    return this.editor.storage.characterCount ? this.editor.storage.characterCount.characters() : this.editor.getText().length;
  }

  getWordCount() {
    if (!this.editor) return 0;
    return this.editor.storage.characterCount ? this.editor.storage.characterCount.words() : this.editor.getText().split(/\s+/).filter(Boolean).length;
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
  setLink(attrs: any) {
    this.applyLink(attrs);
  }

  unsetLink() {
    this.removeLink();
  }

  get html(): string { return this._htmlControllable.read(); }
  set html(v: string) { this._htmlControllable.notifyPropertyWrite(v); }

  addEventListener<K extends keyof RozieTipTapEventMap>(type: K, listener: (this: TipTap, ev: RozieTipTapEventMap[K]) => any, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void {
    super.addEventListener(type, listener, options);
  }
  removeEventListener<K extends keyof RozieTipTapEventMap>(type: K, listener: (this: TipTap, ev: RozieTipTapEventMap[K]) => any, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void {
    super.removeEventListener(type, listener, options);
  }
}

injectGlobalStyles('rozie-tip-tap-e905804b-global', `
@media (prefers-color-scheme: dark) {
    :where(:root:not(.light):not([data-theme="light"])) {
      --rtt-bg: #1e293b;
      --rtt-toolbar-bg: #0f172a;
      --rtt-button-color: #cbd5e1;
      --rtt-readonly-bg: #0f172a;
      --rtt-border: 1px solid rgba(255, 255, 255, 0.14);
      --rtt-toolbar-border: 1px solid rgba(255, 255, 255, 0.1);
      --rtt-button-hover-bg: rgba(255, 255, 255, 0.08);
      --rtt-button-active-bg: #1e3a8a;
      --rtt-button-active-color: #bfdbfe;
      --rtt-button-active-border-color: #1e3a8a;
      --rtt-toolbar-sep-bg: rgba(255, 255, 255, 0.12);
      --rtt-count-border: 1px solid rgba(255, 255, 255, 0.1);
      --rtt-count-color: rgba(255, 255, 255, 0.5);
      --rtt-count-over-color: #f87171;
      --rtt-placeholder-color: rgba(255, 255, 255, 0.35);
    }
  }
.rozie-tiptap-content .is-editor-empty:first-child::before {
    content: attr(data-placeholder);
    color: var(--rozie-tiptap-placeholder-color, var(--rtt-placeholder-color, rgba(0, 0, 0, 0.4)));
    float: left;
    height: 0;
    pointer-events: none;
  }
.rozie-tiptap-link-editor {
    display: flex;
    align-items: center;
    gap: var(--rozie-tiptap-link-gap, 0.25rem);
    padding: var(--rozie-tiptap-link-padding, 0.3125rem 0.375rem);
    background: var(--rozie-tiptap-link-bg, #1a1a1a);
    border: var(--rozie-tiptap-link-border, 1px solid rgba(0, 0, 0, 0.2));
    border-radius: var(--rozie-tiptap-link-radius, 6px);
    box-shadow: var(--rozie-tiptap-link-shadow, 0 4px 16px rgba(0, 0, 0, 0.25));
  }
.rozie-tiptap-link-input {
    font: inherit;
    font-size: var(--rozie-tiptap-link-input-font-size, 0.8125rem);
    padding: var(--rozie-tiptap-link-input-padding, 0.1875rem 0.375rem);
    min-width: var(--rozie-tiptap-link-input-min-width, 11rem);
    border: var(--rozie-tiptap-link-input-border, 1px solid #444);
    border-radius: var(--rozie-tiptap-link-input-radius, 4px);
    background: var(--rozie-tiptap-link-input-bg, #fff);
    color: var(--rozie-tiptap-link-input-color, #000);
  }
.rozie-tiptap-link-editor button {
    font: inherit;
    font-size: var(--rozie-tiptap-link-button-font-size, 0.8125rem);
    padding: var(--rozie-tiptap-link-button-padding, 0.1875rem 0.5rem);
    border: var(--rozie-tiptap-link-button-border, 1px solid transparent);
    border-radius: var(--rozie-tiptap-link-button-radius, 4px);
    background: var(--rozie-tiptap-link-button-bg, rgba(255, 255, 255, 0.12));
    color: var(--rozie-tiptap-link-button-color, #fff);
    cursor: pointer;
  }
.rozie-tiptap-link-editor button:hover {
    background: var(--rozie-tiptap-link-button-hover-bg, rgba(255, 255, 255, 0.22));
  }
.rozie-tiptap-link-editor .rozie-tiptap-link-remove {
    color: var(--rozie-tiptap-link-remove-color, #ff9b9b);
  }
.ProseMirror {
    position: relative;
  }
.ProseMirror {
    word-wrap: break-word;
    white-space: pre-wrap;
    white-space: break-spaces;
    -webkit-font-variant-ligatures: none;
    font-variant-ligatures: none;
    font-feature-settings: "liga" 0; /* the above doesn't seem to work in Edge */
  }
.ProseMirror [contenteditable="false"] {
    white-space: normal;
  }
.ProseMirror [contenteditable="false"] [contenteditable="true"] {
    white-space: pre-wrap;
  }
.ProseMirror pre {
    white-space: pre-wrap;
  }
img.ProseMirror-separator {
    display: inline !important;
    border: none !important;
    margin: 0 !important;
    width: 0 !important;
    height: 0 !important;
  }
.ProseMirror-gapcursor {
    display: none;
    pointer-events: none;
    position: absolute;
    margin: 0;
  }
.ProseMirror-gapcursor:after {
    content: "";
    display: block;
    position: absolute;
    top: -2px;
    width: 20px;
    border-top: 1px solid black;
    animation: ProseMirror-cursor-blink 1.1s steps(2, start) infinite;
  }
@keyframes ProseMirror-cursor-blink {
    to {
      visibility: hidden;
    }
  }
.ProseMirror-hideselection *::selection {
    background: transparent;
  }
.ProseMirror-hideselection *::-moz-selection {
    background: transparent;
  }
.ProseMirror-hideselection * {
    caret-color: transparent;
  }
.ProseMirror-focused .ProseMirror-gapcursor {
    display: block;
  }
`);
