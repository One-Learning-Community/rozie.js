/**
 * `<template>` block parser (PARSE-04).
 *
 * Drives a fresh htmlparser2 `Tokenizer` instance (separate from the SFC
 * splitter's instance — different consumer, different state machine) to build
 * a typed `TemplateAST`.
 *
 * Attribute classification by prefix:
 *   - 'r-*'    → kind: 'directive'  (Rozie directives — r-if, r-for, r-model, etc.)
 *   - ':*'     → kind: 'binding'    (`:prop="expr"` — JS expression bound to attribute)
 *   - '@*'     → kind: 'event'      (`@event.modifier(args)` — event handler with modifier chain)
 *   - else     → kind: 'static'     (literal attribute)
 *
 * Modifier chain on event attributes:
 *   `@click.outside($refs.x).stop` → name='click', modifierChainText='.outside($refs.x).stop'.
 *   The chain text is preserved VERBATIM (with leading dot) for Plan 04's PEG runner.
 *
 * Mustache `{{ ... }}` interpolation:
 *   - In TEXT children: split into alternating TemplateText / TemplateInterpolation nodes.
 *   - Except inside `<style>` / `<script>`: HTML raw text, so `{{ }}` there is literal text
 *     and the run stays one TemplateText node.
 *   - In ATTRIBUTE values: preserved verbatim in `value` (Phase 2 lowers them).
 *   PROJECT.md "Specific Ideas": mustache in attribute values is permitted in Rozie
 *   (Vue forbids it).
 *
 * Source-location threading: the Tokenizer reports offsets relative to the
 * input we feed it (the block content). We add `contentLoc.start` to every
 * offset before recording it in AST nodes — every `loc` is an ABSOLUTE byte
 * offset in the original .rozie source (D-11/D-12).
 *
 * D-08 contract: NEVER throws. Tokenizer errors and unbalanced constructs
 * surface as ROZ050/ROZ051 diagnostics; the partial AST is returned.
 *
 * ROZxxx codes owned here:
 *  - ROZ050  Unclosed template element (open tag without matching close)
 *  - ROZ051  Malformed mustache `{{ }}` (unmatched `{{` in a text run)
 *
 * Threat model T-1-03-03: mustache regex uses `[^}]` (non-greedy, character-
 * class-anchored) — linear, no exponential backtracking.
 *
 * @experimental — shape may change before v1.0
 */
import { Tokenizer } from 'htmlparser2';
import type { SourceLoc } from '../ast/types.js';
import type { Diagnostic } from '../diagnostics/Diagnostic.js';
import type {
  TemplateAST,
  TemplateNode,
  TemplateElement,
  TemplateAttr,
  TemplateText,
  TemplateInterpolation,
} from '../ast/blocks/TemplateAST.js';
import { RozieErrorCode } from '../diagnostics/codes.js';
import { parseEventAttrName } from './parseEventAttr.js';

export interface ParseTemplateResult {
  node: TemplateAST | null;
  diagnostics: Diagnostic[];
}

interface PendingAttr {
  rawName: string;
  nameStart: number; // absolute offset of first byte of attribute name
  nameEnd: number; // absolute offset of byte AFTER last byte of name
  valueChunks: string[];
  valueStart: number | null;
  valueEnd: number | null;
}

interface PendingElement {
  tagName: string;
  tagOpenStart: number; // absolute offset of '<'
  attributes: TemplateAttr[];
  children: TemplateNode[];
  selfClosing: boolean;
}

const MUSTACHE_RE = /\{\{([^}]*?)\}\}/g;
// HTML raw-text elements (see `condenseWhitespace.ts`): their content is not markup.
const RAW_TEXT_TAGS = new Set(['style', 'script']);

export function parseTemplate(
  content: string,
  contentLoc: SourceLoc,
  source: string,
  filename?: string,
): ParseTemplateResult {
  const diagnostics: Diagnostic[] = [];
  const baseOffset = contentLoc.start;

  const rootChildren: TemplateNode[] = [];
  const stack: PendingElement[] = [];
  const topChildrenSink = (): TemplateNode[] =>
    stack.length === 0 ? rootChildren : (stack[stack.length - 1] as PendingElement).children;

  // Per-tag scratch state.
  let pendingTagName = '';
  let pendingTagOpenStart = 0;
  let pendingAttrs: TemplateAttr[] = [];
  let currentAttr: PendingAttr | null = null;

  const finalizeCurrentAttr = (quoteEndIndex: number): void => {
    if (!currentAttr) return;
    const a = currentAttr;
    const rawName = a.rawName;
    let kind: TemplateAttr['kind'];
    let name: string;
    let modifierChainText = '';
    let modifierChainBaseOffset = a.nameEnd; // default: end of name
    if (rawName.startsWith(':')) {
      kind = 'binding';
      name = rawName.slice(1);
    } else if (rawName.startsWith('@')) {
      kind = 'event';
      // Phase 19 D-02 — the @event-attr-name parse is now the shared helper
      // `parseEventAttrName`, also called by parseListeners. Behavior is
      // byte-identical to the prior inline branch (incl. the no-modifier
      // base-offset = end-of-name default seeded above as `a.nameEnd`).
      const parts = parseEventAttrName(rawName, a.nameStart);
      name = parts.name;
      modifierChainText = parts.modifierChainText;
      modifierChainBaseOffset = parts.modifierChainBaseOffset;
    } else if (rawName.startsWith('r-')) {
      kind = 'directive';
      const rest = rawName.slice(2);
      // Phase 12 — split a `.modifier` chain off `r-model` ONLY. The
      // directive base is `rest` up to its first `.`; the `:arg` segment
      // (`r-model:open.lazy`) always precedes that first `.`. Non-`model`
      // directives keep the whole remainder as `name` so they parse
      // byte-identically to pre-phase — a `.` on `r-show`/`r-if`/etc.
      // stays observable in `name` for the lowerer to flag (ROZ962).
      //
      // Phase 14 — `bind` is now a recognized directive base alongside
      // `model` (the bare-spread `r-bind="<expr>"` attribute-fallthrough
      // form, D-07). It needs NO new classification branch: a bare `r-bind`
      // already lands as `kind:'directive'`, `name:'bind'`, and the
      // `.modifier`-chain split below stays `r-model`-only — `r-bind` takes
      // no modifiers. The colon form `r-bind:foo` flows through the `else`
      // with `name='bind:foo'` and is rejected (ROZ969) in `lowerTemplate`.
      //
      // Phase 15 D-15 — r-on lands here for free as kind:'directive',
      // name:'on'; literal-key modifier resolution runs at lower time, NOT
      // here (Pitfall 2 — do NOT extend the r-model dotIdx split for r-on).
      //
      // Phase 71 (Landmine 1 fix, plan 71-02) — `keynav` joins `model` in the
      // colon-arg + dotted-modifier-chain split allowlist:
      // `r-keynav:<focus-model>[.<modifier>…]="…"` needs the exact same
      // "colon-arg always precedes the first `.`" split `r-model:propName.
      // modifier` already gets. `model` behavior is byte-identical — this is
      // strictly membership-widening, not a semantic change to the `model`
      // branch. `r-keynav-item` / `r-keynav-active-class` (no colon) are
      // untouched by this split (their `directiveBase` computes to the whole
      // `keynav-item` / `keynav-active-class` string, never `'keynav'`
      // exactly) and keep flowing through the `else` branch below, byte-
      // identical to every other non-modifier-bearing directive.
      const dotIdx = rest.indexOf('.');
      const colonIdx = rest.indexOf(':');
      const directiveBase =
        colonIdx >= 0
          ? rest.slice(0, colonIdx)
          : dotIdx >= 0
            ? rest.slice(0, dotIdx)
            : rest;
      if (
        (directiveBase === 'model' || directiveBase === 'keynav') &&
        dotIdx >= 0
      ) {
        name = rest.slice(0, dotIdx);
        modifierChainText = rest.slice(dotIdx);
        // The leading '.' lives at `a.nameStart + 2 (the 'r-' prefix) + dotIdx`.
        modifierChainBaseOffset = a.nameStart + 2 + dotIdx;
      } else {
        name = rest;
      }
    } else {
      kind = 'static';
      name = rawName;
    }
    const value = a.valueStart === null ? null : a.valueChunks.join('');
    const valueLoc =
      a.valueStart === null || a.valueEnd === null
        ? null
        : { start: a.valueStart, end: a.valueEnd };
    pendingAttrs.push({
      kind,
      rawName,
      name,
      modifierChainText,
      modifierChainBaseOffset,
      // chain is populated by buildRozieAST (Plan 04). Empty array at
      // construction so the field is always present even on non-event attrs.
      chain: [],
      value,
      valueLoc,
      loc: { start: a.nameStart, end: quoteEndIndex },
    });
    currentAttr = null;
  };

  // Convert a text run into alternating TemplateText / TemplateInterpolation
  // nodes. `start`/`end` are ABSOLUTE byte offsets into the .rozie source.
  const splitTextWithMustache = (text: string, start: number, end: number): TemplateNode[] => {
    const out: TemplateNode[] = [];
    let cursor = 0;
    MUSTACHE_RE.lastIndex = 0;
    let m: RegExpExecArray | null = MUSTACHE_RE.exec(text);
    while (m !== null) {
      if (m.index > cursor) {
        const t: TemplateText = {
          type: 'TemplateText',
          text: text.slice(cursor, m.index),
          loc: { start: start + cursor, end: start + m.index },
        };
        out.push(t);
      }
      const interp: TemplateInterpolation = {
        type: 'TemplateInterpolation',
        rawExpr: m[1] ?? '',
        loc: { start: start + m.index, end: start + m.index + m[0].length },
      };
      out.push(interp);
      cursor = m.index + m[0].length;
      m = MUSTACHE_RE.exec(text);
    }
    if (cursor < text.length) {
      // Detect unmatched mustache opener in the trailing tail.
      const tail = text.slice(cursor);
      const unmatched = tail.indexOf('{{');
      if (unmatched >= 0) {
        diagnostics.push({
          code: RozieErrorCode.TEMPLATE_MALFORMED_MUSTACHE,
          severity: 'error',
          message: 'Unmatched `{{` in template — expected a closing `}}` in the same text run.',
          loc: { start: start + cursor + unmatched, end: start + cursor + unmatched + 2 },
          ...(filename !== undefined ? { filename } : {}),
        });
      }
      const t: TemplateText = {
        type: 'TemplateText',
        text: tail,
        loc: { start: start + cursor, end },
      };
      out.push(t);
      if (unmatched >= 0) {
        // REQ-V13 — additive parser-error-recovery node. The diagnostic
        // above and the TemplateText node above are BOTH unchanged from
        // before this branch existed — same code, severity, message, range,
        // and text. This node is purely additive: it spans the opener
        // through the end of the run, carrying the partial expression text
        // (everything after the opener, possibly empty), marked
        // `recovered: true` so `lowerTemplate.ts` skips it and emitted
        // output stays byte-identical (T-85-09) while an editor gets a
        // usable node to answer completion at a half-typed `{{`.
        const recoveredInterp: TemplateInterpolation = {
          type: 'TemplateInterpolation',
          rawExpr: tail.slice(unmatched + 2),
          loc: { start: start + cursor + unmatched, end },
          recovered: true,
        };
        out.push(recoveredInterp);
      }
    }
    return out;
  };

  const tokenizer = new Tokenizer(
    { xmlMode: false, decodeEntities: false },
    {
      onopentagname(start, endIndex) {
        // Phase 06.2 P1 — preserve original case (D-114 PascalCase detection).
        // HTML tags are by convention lowercase in source; component tags are
        // PascalCase. The lowering rule (lowerTemplate) does string-equality
        // comparisons against lowercase 'slot'/'div' which authors write
        // lowercase anyway, so no regression on existing fixtures.
        pendingTagName = content.slice(start, endIndex);
        pendingTagOpenStart = baseOffset + start - 1; // '<' is one byte before name start
        pendingAttrs = [];
        currentAttr = null;
      },

      onattribname(start, endIndex) {
        currentAttr = {
          rawName: content.slice(start, endIndex),
          nameStart: baseOffset + start,
          nameEnd: baseOffset + endIndex,
          valueChunks: [],
          valueStart: null,
          valueEnd: null,
        };
      },

      onattribdata(start, endIndex) {
        if (!currentAttr) return;
        if (currentAttr.valueStart === null) {
          currentAttr.valueStart = baseOffset + start;
        }
        currentAttr.valueEnd = baseOffset + endIndex;
        currentAttr.valueChunks.push(content.slice(start, endIndex));
      },

      onattribend(_quote, endIndex) {
        finalizeCurrentAttr(baseOffset + endIndex);
      },

      onopentagend(endIndex) {
        const elem: PendingElement = {
          tagName: pendingTagName,
          tagOpenStart: pendingTagOpenStart,
          attributes: pendingAttrs,
          children: [],
          selfClosing: false,
        };
        // The element's start span is recorded; loc.end is patched on close.
        // We register it as a child of the parent (or root) NOW so source
        // order is preserved; final loc is mutated in place on close.
        const built: TemplateElement = {
          type: 'TemplateElement',
          tagName: elem.tagName,
          attributes: elem.attributes,
          children: elem.children,
          selfClosing: false,
          loc: { start: elem.tagOpenStart, end: baseOffset + endIndex + 1 },
        };
        topChildrenSink().push(built);
        // Track in stack with pointer to the live `built` node so we can patch loc on close.
        stack.push({
          ...elem,
          // store a reference to the built node via a property assignment hack:
          // we re-use the `selfClosing` slot? No — keep separate. Use Symbol-like
          // by stashing the node directly on the pending entry.
        });
        // Stash the built node on the top stack entry under a marker key.
        (stack[stack.length - 1] as PendingElement & { _node: TemplateElement })._node = built;
        pendingTagName = '';
        pendingAttrs = [];
        currentAttr = null;
      },

      onselfclosingtag(endIndex) {
        const built: TemplateElement = {
          type: 'TemplateElement',
          tagName: pendingTagName,
          attributes: pendingAttrs,
          children: [],
          selfClosing: true,
          loc: { start: pendingTagOpenStart, end: baseOffset + endIndex + 1 },
        };
        topChildrenSink().push(built);
        // Self-closing tags do NOT push onto stack.
        pendingTagName = '';
        pendingAttrs = [];
        currentAttr = null;
      },

      onclosetag(start, endIndex) {
        // Find matching element on stack; if not found, ignore (orphan close tag).
        // Phase 06.2 P1 — preserve case (matches onopentagname change).
        const closeName = content.slice(start, endIndex);
        // Pop until we find a matching tagName, emitting ROZ050 for each
        // unmatched element popped (they were never properly closed).
        let popped: (PendingElement & { _node?: TemplateElement }) | undefined;
        while (stack.length > 0) {
          popped = stack.pop() as PendingElement & { _node?: TemplateElement };
          if (popped.tagName === closeName) {
            // Patch loc.end on the live built node.
            if (popped._node) {
              popped._node.loc = {
                start: popped._node.loc.start,
                end: baseOffset + endIndex + 1,
              };
            }
            return;
          }
          // Mismatched — emit ROZ050 for the unclosed element.
          diagnostics.push({
            code: RozieErrorCode.TEMPLATE_UNCLOSED_ELEMENT,
            severity: 'error',
            message: `Unclosed template element <${popped.tagName}>.`,
            loc: { start: popped.tagOpenStart, end: popped.tagOpenStart + popped.tagName.length + 1 },
            ...(filename !== undefined ? { filename } : {}),
          });
        }
      },

      ontext(start, endIndex) {
        const text = content.slice(start, endIndex);
        if (text.length === 0) return;
        const absStart = baseOffset + start;
        const absEnd = baseOffset + endIndex;
        const parent = stack[stack.length - 1];
        const nodes: TemplateNode[] =
          parent !== undefined && RAW_TEXT_TAGS.has(parent.tagName.toLowerCase())
            ? [{ type: 'TemplateText', text, loc: { start: absStart, end: absEnd } }]
            : splitTextWithMustache(text, absStart, absEnd);
        const sink = topChildrenSink();
        for (const n of nodes) sink.push(n);
      },

      onattribentity() {},
      oncomment() {},
      oncdata() {},
      ondeclaration() {},
      onprocessinginstruction() {},
      ontextentity() {},
      onend() {
        // Unclosed elements remaining on stack — emit ROZ050 for each.
        while (stack.length > 0) {
          const popped = stack.pop() as PendingElement & { _node?: TemplateElement };
          diagnostics.push({
            code: RozieErrorCode.TEMPLATE_UNCLOSED_ELEMENT,
            severity: 'error',
            message: `Unclosed template element <${popped.tagName}>.`,
            loc: { start: popped.tagOpenStart, end: popped.tagOpenStart + popped.tagName.length + 1 },
            ...(filename !== undefined ? { filename } : {}),
          });
        }
      },
    },
  );

  tokenizer.write(content);
  tokenizer.end();

  return {
    node: {
      type: 'TemplateAST',
      loc: contentLoc,
      children: rootChildren,
    },
    diagnostics,
  };
}
