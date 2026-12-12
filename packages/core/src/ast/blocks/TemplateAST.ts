/**
 * `<template>` block AST.
 *
 * Captures both static and dynamic attributes in raw form:
 * - kind: 'static'    — `class="counter"`
 * - kind: 'binding'   — `:class="{ hovering: $data.hovering }"` (prefix ':')
 * - kind: 'event'     — `@click.outside(...)` (prefix '@'; modifierChainText preserved verbatim)
 * - kind: 'directive' — `r-if="..."` / `r-for="item in items"` / `r-model="$data.x"` (prefix 'r-')
 *
 * Mustache `{{ ... }}` inside attribute values is preserved verbatim in `value`;
 * not pre-parsed in Phase 1. Phase 2 lowers it into expression bindings.
 *
 * @experimental — shape may change before v1.0
 */
import type { SourceLoc } from '../types.js';
import type { ModifierChain } from '../../modifier-grammar/parseModifierChain.js';

export type TemplateNode =
  | TemplateElement
  | TemplateText
  | TemplateInterpolation;

export interface TemplateElement {
  type: 'TemplateElement';
  tagName: string;
  attributes: TemplateAttr[];
  children: TemplateNode[];
  selfClosing: boolean;
  loc: SourceLoc;
}

export interface TemplateAttr {
  kind: 'static' | 'binding' | 'event' | 'directive';
  /** The raw attribute name, with prefix (e.g., 'class', ':class', '@click.outside(...)', 'r-if'). */
  rawName: string;
  /** Identifier portion (without prefix or modifier chain) — e.g., 'click' for '@click.outside(...)'. */
  name: string;
  /** Modifier chain text (e.g., '.outside($refs.x).stop'); empty for non-event/non-key-modifier attrs. */
  modifierChainText: string;
  /** Absolute byte offset in source where modifierChainText begins (or attribute end if no modifiers). */
  modifierChainBaseOffset: number;
  /**
   * Parsed modifier chain (populated by buildRozieAST in Plan 04). Only
   * meaningful when kind === 'event'; for other kinds, this is always [].
   * Never null — always present for consistent downstream consumption.
   * parseTemplate (Plan 03) sets this to [] at construction time; the AST
   * normalizer re-parses modifierChainText through the peggy grammar and
   * replaces with the structured chain.
   */
  chain: ModifierChain[];
  /** Raw attribute value (string between quotes), or null for boolean attributes. */
  value: string | null;
  /** Loc of the value text (between quotes), null when value === null. */
  valueLoc: SourceLoc | null;
  /** Full attribute span including name + value + quotes. */
  loc: SourceLoc;
}

export interface TemplateText {
  type: 'TemplateText';
  text: string;
  loc: SourceLoc;
  /**
   * Set only by `condenseTemplateWhitespace` (ir/lowerers/condenseWhitespace.ts) on text inside
   * `<pre>` / `<textarea>`: the text is authored whitespace and must be emitted verbatim.
   * Optional and additive — absent everywhere else, never `false`.
   */
  preserveWhitespace?: true;
  /**
   * Set only by `condenseTemplateWhitespace` on the first text of a `<pre>` / `<textarea>` when it
   * starts with a line break, which HTML drops. An emitter whose output is not parsed as HTML
   * (JSX, Angular's `&#10;` spelling) drops that one line break itself. Optional and additive.
   */
  preLeadingNewline?: true;
  /**
   * Set only by `condenseTemplateWhitespace` on text inside a `<style>` / `<script>` written in
   * the template: HTML raw text (no tags, no character references, no expressions). It is kept
   * verbatim, never condensed, and an emitter must not apply its static-text escaping to it
   * (`{` `}` `<` `@` as character references would reach the CSS / script as written).
   * Optional and additive.
   */
  rawText?: true;
  /**
   * Set only by `condenseTemplateWhitespace` on a whitespace-only node that renders nothing (the
   * first/last child of an element, or a line break between two elements). Kept verbatim as the
   * emitted output's line layout. Optional and additive.
   */
  formatting?: true;
}

export interface TemplateInterpolation {
  type: 'TemplateInterpolation';
  /** Raw text between `{{` and `}}` (whitespace preserved verbatim). */
  rawExpr: string;
  loc: SourceLoc;
  /**
   * REQ-V13 (Phase 85 Plan 03) — set ONLY by parser error recovery in
   * `parseTemplate.ts`'s unmatched-`{{`-opener branch, on a node spanning
   * the opener through the end of its text run. Optional and additive so
   * every existing construction site (and every well-formed interpolation)
   * stays exactly as it was — `recovered` is simply absent, never `false`.
   *
   * Consumers that LOWER to IR (`ir/lowerers/lowerTemplate.ts`) MUST skip
   * any node with `recovered: true` — that's what keeps a half-typed `{{`
   * from moving a single byte of emitted output (T-85-09). Consumers that
   * only READ the AST (the Volar language server) use it the opposite way:
   * to offer completion at a caret sitting inside a still-being-typed
   * interpolation, which is the entire payoff of REQ-V13.
   */
  recovered?: true;
}

export interface TemplateAST {
  type: 'TemplateAST';
  loc: SourceLoc;
  /** The block's children (multiple roots are allowed; <template> doesn't enforce single root in Phase 1). */
  children: TemplateNode[];
}
