/**
 * emitSlotFiller — Phase 07.2 Plan 02 Task 3 (Svelte target).
 *
 * Consumer-side mirror of emitSlotInvocation (producer side). Where the
 * producer emits `{@render header?.(close)}` reads, the consumer emits the
 * matching `{#snippet header({ close })}…body…{/snippet}` BLOCK inside the
 * component tag.
 *
 * Slot-key mapping (mirrors producer-side emitSlotInvocation.ts L47):
 *   - '' (default) → 'children'  (Svelte 5 magic-prop convention)
 *   - 'header'     → 'header'   (verbatim)
 *
 * Output shapes (per RESEARCH §"Pattern 3.c Svelte 5"):
 *
 *   { name: 'header', params: [] }
 *     → `{#snippet header()}…body…{/snippet}`
 *
 *   { name: 'header', params: [{name:'close'}] }
 *     → `{#snippet header({ close })}…body…{/snippet}`
 *
 *   { name: '', params: [] }                            (default-shorthand)
 *     → bare children inside the component tag (Svelte 5 implicit `children`
 *       snippet). No {#snippet} block needed for the no-param default form.
 *
 *   { name: '', params: [{name:'item'}] }              (scoped default)
 *     → `{#snippet children({ item })}…body…{/snippet}`
 *       ↑ explicit snippet form when scoped — bare children can't carry
 *         params in Svelte 5.
 *
 *   { isDynamic: true, dynamicNameExpr } — R5 dynamic name
 *     → emit a `snippets={{ [expr]: ... }}` prop fragment (RESEARCH §3.c
 *       "Dynamic name D-04 Svelte"). The current Wave-1 consumer-named-fill
 *       fixture has no dynamic names; the dynamic branch ships now so
 *       emitTemplateNode dispatches symmetrically with vue/react. Wave 2
 *       fixtures exercise the full round-trip.
 *
 * Body recursion uses the parent emitNode pipeline — magic-identifier
 * rewrites (`$props.x` → `x`, `$data.x` → `x`, etc.) apply naturally via
 * `rewriteTemplateExpression` on any TemplateInterpolation nested inside
 * the fill body. No separate rewrite pass needed.
 *
 * Phase 07.1 self-reference pattern: SlotFillerDecl is imported via the
 * `@rozie/core` package specifier, NOT the deep ../../../core/src/ir/types.js
 * relative path that would reintroduce the cross-package `.d.ts` identity
 * bug Phase 07.1 fixed.
 *
 * @experimental — shape may change before v1.0
 */
// Per Phase 07.1 self-reference pattern, SlotFillerDecl + IRComponent come
// from the `@rozie/core` barrel. The barrel re-exports the IR-side
// TemplateNode under the name `IRTemplateNode` (the bare `TemplateNode`
// barrel export refers to the AST-side TemplateNode for parser consumers).
// We need the IR-side type here, so alias on the way in.
import type {
  SlotFillerDecl,
  IRComponent,
  IRTemplateNode as TemplateNode,
} from '@rozie/core';
import {
  rewriteTemplateExpression,
  type ScopeRename,
} from '../rewrite/rewriteTemplateExpression.js';
import { isSlotNameIdentifier } from '../../../../core/src/codegen/slotNameIdentifier.js';
import { renderRecordKey } from './refineSlotTypes.js';

/**
 * Phase 61 Plan 08 — RUNTIME-ONLY slot-PARAM shadow auto-fix (collision-svelte
 * §3 risk 1). The `$$slot` suffix mirrors the producer-side
 * `findRForSlotNameCollisions` snippet-rename convention. A param `node`
 * shadowing an enclosing `{#each rows as node}` loop var is renamed `node$$slot`
 * (destructure + body reads), so the snippet body reads its own param and the
 * loop var stays intact. No svelte-check / leaf-typecheck catches the un-renamed
 * shadow → the rename is the only guard.
 */
const SLOT_PARAM_SHADOW_SUFFIX = '$$slot';

/**
 * Slot-key mapping. Mirrors producer-side emitSlotInvocation.ts L47.
 */
function snippetKey(slotName: string): string {
  return slotName === '' ? 'children' : slotName;
}

/**
 * Render the snippet-arg destructure for a scoped fill.
 *   - []                                 → ''
 *   - [{name:'close'}]                   → '{ close }'
 *   - [{name:'a'},{name:'b'}]            → '{ a, b }'
 *   - [{name:'item', bindAs:'column'}]   → '{ item: column }'  (rename)
 *
 * Phase 61 Plan 08 — a param that shadows an enclosing loop var (`shadowed` set)
 * and has NO explicit `bindAs` is destructured-and-renamed: `{ node: node$$slot }`.
 * A param with `bindAs` already binds to a distinct local, so it never collides.
 */
function paramsDestructure(
  filler: SlotFillerDecl,
  shadowed: ReadonlySet<string>,
): string {
  // Whole scope `#row="scope"` (round 4, C1): the snippet argument itself.
  if (filler.scopeAs !== undefined) return filler.scopeAs;
  if (filler.params.length === 0) return '';
  return `{ ${filler.params
    .map((p) => {
      if (p.bindAs) return `${p.name}: ${p.bindAs}`;
      if (shadowed.has(p.name)) return `${p.name}: ${p.name}${SLOT_PARAM_SHADOW_SUFFIX}`;
      return p.name;
    })
    .join(', ')} }`;
}

/**
 * Context shape this module needs. Mirrors the producer-side
 * EmitSlotInvocationCtx pattern — we accept a recursive emitChildren callback
 * so we don't have to import emitNode here (which would create a static
 * cycle with emitTemplateNode that imports this module).
 */
export interface EmitSlotFillerCtx {
  ir: IRComponent;
  /**
   * Recursive call back into emitNode for fill bodies. `extraRenames` (Phase 61
   * Plan 08) threads the slot-param-shadow rename into the body emit so a
   * shadowed param read (`node` → `node$$slot`) is rewritten consistently with
   * its renamed destructure.
   */
  emitChildren: (
    children: TemplateNode[],
    extraRenames?: readonly ScopeRename[],
  ) => string;
  /**
   * Phase 61 Plan 08 — the loop-var names of every ENCLOSING `r-for`. A filler
   * param whose name is in this set shadows the loop var (risk 1, runtime-only)
   * and is renamed `<param>$$slot`. Empty/undefined off-collision → byte-identical.
   */
  enclosingLoopVars?: ReadonlySet<string>;
}

/**
 * Phase 61 Plan 08 — the set of this filler's params that shadow an enclosing
 * loop var AND have no explicit `bindAs` (a `bindAs` param already binds a
 * distinct local, so it never collides). These are renamed `<param>$$slot`.
 */
function shadowedParams(
  filler: SlotFillerDecl,
  enclosingLoopVars: ReadonlySet<string>,
): Set<string> {
  const out = new Set<string>();
  for (const p of filler.params) {
    if (!p.bindAs && enclosingLoopVars.has(p.name)) out.add(p.name);
  }
  return out;
}

/**
 * Format ONE static-named filler (or default-shorthand) as a single Svelte 5
 * markup string suitable for inclusion as a CHILD of the component tag.
 *
 * Default-shorthand without params returns bare children (no {#snippet}
 * wrapper). All other forms return a `{#snippet key(args)}…{/snippet}` block.
 */
export function emitSlotFiller(
  filler: SlotFillerDecl,
  ctx: EmitSlotFillerCtx,
): string {
  // Phase 79 Plan 05 (R12/D-03) — a fill targeting a non-identifier,
  // non-default slot name (e.g. `#cell-status`) has no `{#snippet name(...)}`
  // path: Svelte's snippet-block name is a bare identifier, so a hyphenated
  // one wouldn't even parse. It is folded into the merged `snippets={{ ... }}`
  // record prop by `emitDynamicSnippetsProp` instead (the SAME record path
  // the R5 dynamic-name fills already use). Returning '' here is safe: the
  // emitTemplateNode.ts caller joins fillerParts with `''` (Svelte markup
  // concatenation), so an empty entry is inert.
  // Phase 79 Plan 10 (R5/D-09) — a `matchedFamily` fill has no producer
  // named-prop path either (its exact name never appeared as a producer
  // SlotDecl — it only matched a name-PREFIX family), so it must ALSO be
  // excluded here even when its name happens to be identifier-shaped,
  // otherwise it would emit BOTH a `{#snippet name(...)}` block AND a
  // record entry.
  if (filler.matchedFamily === true) return '';
  if (filler.name !== '' && !isSlotNameIdentifier(filler.name)) return '';

  const shadowed = shadowedParams(filler, ctx.enclosingLoopVars ?? new Set());
  const bodyRenames: ScopeRename[] = [...shadowed].map((name) => ({
    kind: 'slot-param',
    from: name,
    to: `${name}${SLOT_PARAM_SHADOW_SUFFIX}`,
  }));
  const bodyMarkup = ctx.emitChildren(filler.body, bodyRenames);

  // Default-shorthand without params: bare children inside the component
  // tag. Svelte 5's implicit `children` snippet picks them up.
  if (!filler.isDynamic && filler.name === '' && filler.params.length === 0 && filler.scopeAs === undefined) {
    return bodyMarkup;
  }

  // All other cases: emit a {#snippet} block.
  const key = snippetKey(filler.name);
  const destructure = paramsDestructure(filler, shadowed);
  const argList = destructure === '' ? '()' : `(${destructure})`;
  return `{#snippet ${key}${argList}}${bodyMarkup}{/snippet}`;
}

/**
 * R5 dynamic-name path — collect ALL dynamic fillers on a single component
 * tag into one `snippets={{ [expr]: __rozieDynSlot_<N>, … }}` prop +
 * matching `{#snippet __rozieDynSlot_<N>(...)}…{/snippet}` body blocks.
 *
 * Returns `{ prop: null, snippetBlocks: [] }` when no dynamic fillers are
 * present. Otherwise returns:
 *   - `prop`: the `snippets={{ … }}` attribute string for the component tag's
 *     head (caller appends after the existing `head` text).
 *   - `snippetBlocks`: one `{#snippet __rozieDynSlot_<N>(args)}body{/snippet}`
 *     per dynamic filler — caller emits them inside the component tag's
 *     children alongside the static-name snippet blocks from `emitSlotFiller`.
 *
 * Per D-04 Svelte: Svelte 5's snippet primitive is declarative inside the
 * template — you cannot synthesise an inline `(args) => snippet(args)` JS
 * value for a `snippets={{…}}` map directly. The standard idiom is to
 * declare a `{#snippet name(args)}body{/snippet}` block by identifier and
 * reference that identifier in the map. We adopt that idiom here: each
 * dynamic filler becomes a sibling snippet block keyed by a deterministic
 * synthetic name (`__rozieDynSlot_<index>`); the snippets prop carries the
 * `[<rewritten expression>]: __rozieDynSlot_<index>` entry.
 *
 * Silent fallback on runtime miss (D-05): the producer-side Svelte 5
 * `{@render header?.(…)}` already short-circuits on undefined. When the
 * dynamic key doesn't match any producer slot, the projection silently
 * no-ops and the producer's defaultContent renders.
 *
 * Index counter is local to the per-component-tag invocation — synthesised
 * names won't collide across siblings because each component-tag's emit
 * runs the helper independently.
 *
 * Phase 79 Plan 05 (R12/D-03) — ALSO collects any STATIC filler whose target
 * slot name is not a valid JS identifier (e.g. `#cell-status`): `emitSlotFiller`
 * above already returns `''` for such a filler (no `{#snippet cell-status()}`
 * path exists), so it is folded into this SAME merged `snippets={{ ... }}`
 * record instead, keyed on the escaped LITERAL name (`renderRecordKey`,
 * T-79-07) rather than a computed `[expr]`. A single filter predicate over
 * the FULL `fillers` array (not two separate filtered passes) preserves true
 * IR/authoring order when a component mixes a dynamic-name fill with a
 * non-identifier static fill on the same tag.
 */
export function emitDynamicSnippetsProp(
  fillers: readonly SlotFillerDecl[],
  ir: IRComponent,
  emitChildren: (
    children: TemplateNode[],
    extraRenames?: readonly ScopeRename[],
  ) => string,
  enclosingLoopVars: ReadonlySet<string> = new Set(),
): { prop: string | null; snippetBlocks: string[] } {
  void ir; // kept in signature for future use (e.g. expression-source diagnostics)
  // Phase 79 Plan 10 (R5/D-09) — a fill whose name had NO exact producer
  // SlotDecl match but resolved against a producer name-PREFIX family
  // instead (`matchedFamily`) merges into this SAME record — reuses Phase
  // 07.3.2's existing emit verbatim, keyed on the fill's own static name.
  const recordOnly = fillers.filter(
    (f) =>
      f.isDynamic ||
      f.matchedFamily === true ||
      (f.name !== '' && !isSlotNameIdentifier(f.name)),
  );
  if (recordOnly.length === 0) return { prop: null, snippetBlocks: [] };

  const entries: string[] = [];
  const snippetBlocks: string[] = [];
  let idx = 0;
  for (const filler of recordOnly) {
    if (filler.isDynamic && !filler.dynamicNameExpr) continue; // ROZ946 emitted upstream
    const snippetName = `__rozieDynSlot_${idx}`;
    const shadowed = shadowedParams(filler, enclosingLoopVars);
    const bodyRenames: ScopeRename[] = [...shadowed].map((name) => ({
      kind: 'slot-param',
      from: name,
      to: `${name}${SLOT_PARAM_SHADOW_SUFFIX}`,
    }));
    const destructure = paramsDestructure(filler, shadowed);
    const argList = destructure === '' ? '()' : `(${destructure})`;
    const body = emitChildren(filler.body, bodyRenames);
    snippetBlocks.push(`{#snippet ${snippetName}${argList}}${body}{/snippet}`);
    const keyExpr = filler.isDynamic
      ? rewriteTemplateExpression(filler.dynamicNameExpr!, ir)
      : renderRecordKey(filler.name);
    entries.push(`[${keyExpr}]: ${snippetName}`);
    idx++;
  }
  if (entries.length === 0) return { prop: null, snippetBlocks: [] };
  return {
    prop: `snippets={{ ${entries.join(', ')} }}`,
    snippetBlocks,
  };
}
