/**
 * Central registry of stable ROZxxx diagnostic codes (D-07).
 *
 * Phase 1 owns ROZ001..ROZ099. Phase 2 starts at ROZ100.
 *
 * Per D-07, codes are namespaced by phase. Per D-06/D-08, every diagnostic
 * carries a code from this registry; renderers (frame.ts) display the code
 * alongside the message and the offending source frame.
 *
 * Constant object pattern (NOT enum) per `verbatimModuleSyntax: true` —
 * tree-shakable and works without `isolatedModules` exemptions.
 *
 * Stability contract: code STRINGS (`'ROZ001'`, etc.) are public API and never
 * renumber. The exported member names (`MISSING_ROZIE_ENVELOPE`, etc.) are
 * developer-facing and may rename across minor versions if clarity demands.
 */
export const RozieErrorCode = {
  // ---- SFC envelope (Plan 02) — ROZ001..ROZ009 ----
  MISSING_ROZIE_ENVELOPE: 'ROZ001', // error — the .rozie file has no <rozie> root element wrapping its blocks.
  MULTIPLE_ROZIE_ENVELOPES: 'ROZ002', // error — more than one <rozie> root, or a <rozie> nested inside another envelope.
  UNKNOWN_TOP_LEVEL_BLOCK: 'ROZ003', // error — a tag at envelope top level is not a recognized block (<props> <data> <script> <listeners> <template> <style> <components> <types> <emits>).
  DUPLICATE_BLOCK: 'ROZ004', // error — the same block name appears more than once inside one <rozie> (each block is allowed at most once).
  // 260603 — error: a literal close sequence (e.g. `</script>` inside a JS
  // string or comment in the `<script>` block) terminated its own block early.
  // Block bodies end at the first literal `</blockname>` sequence regardless of
  // JS/CSS context — exactly like HTML itself, and like Vue/Svelte SFCs
  // (htmlparser2 RAWTEXT for <script>/<style>; the splitter's opaque-block
  // discipline for <props>/<data>/<listeners>/<components>). Without this code
  // the failure surfaced as a misleading cascade (ROZ031 unterminated-string +
  // ROZ003 unknown-block pointing at the author's own template content). The
  // splitter detects the signature — a SECOND `</blockname>` close tag arriving
  // after the block already closed, while no block is open — and reports the
  // real cause, code-framed at the premature close, with the standard HTML
  // escape (`<\/script>`) as the hint. Collateral ROZ002/003/004 noise located
  // after the premature close is suppressed.
  PREMATURE_BLOCK_CLOSE: 'ROZ005', // error — literal `</script>` (or other block close sequence) inside the block's own body ended the block early; escape it as `<\/script>`
  RAWTEXT_TAG_IN_OPAQUE_BLOCK: 'ROZ006', // retired — never emitted: an interim pre-release check for `<script`/`<style`/`<title`/`<textarea` text inside a <types>/<emits>/<props>/<data>/<listeners>/<components> body. The splitter now masks opaque block bodies before tokenizing, so such text (`Array<Style>`, a `<style>` in a docs string, a `// the <script> lang` comment) is inert; the code is kept (never reused) per the registry stability contract.

  // ---- Block parse — declarative <props>/<data>/<listeners> (Plan 03) — ROZ010..ROZ029 ----
  INVALID_DECLARATIVE_EXPRESSION: 'ROZ010', // error — a <props>/<data>/<components> body fails to parse as a single JS expression.
  NOT_OBJECT_LITERAL: 'ROZ011', // error — a <props>/<data>/<components> body parses but is not an object literal — it lowered to an array or some other expression type.
  LISTENER_KEY_NOT_STRING: 'ROZ012', // retired — DORMANT since Phase 19 (was error): a <listeners> object-literal key was not a string; the object-walk that emitted this was replaced by the <listener> element form
  LISTENER_VALUE_NOT_OBJECT: 'ROZ013', // retired — DORMANT since Phase 19 (was error): a <listeners> object-literal value was not an object; replaced by the <listener> element form
  // A `<props>` entry declared `required: true` also carries a `default:` —
  // the default can never fire (a required prop is always passed), so Rozie
  // drops the default. Warning severity (260521-oao).
  REQUIRED_PROP_HAS_DEFAULT: 'ROZ014',
  // Phase 19 (D-06): a `<listener>` element carries zero `@event` attributes —
  // it wires nothing. The element form replaces the object-literal `<listeners>`
  // walk (which emitted ROZ010/011/012/013 — those DEFINITIONS are kept below
  // but their emission is retired from parseListeners). Error severity; the tag
  // is skipped. Next free code after ROZ014 in the block-parse cluster.
  LISTENER_ELEMENT_NO_EVENT: 'ROZ015', // error — a <listener> element carries zero @event attributes — it wires nothing; the tag is skipped
  // Phase 19 (code-review WR-01): distinct codes for the two OTHER element-walk
  // failure modes, split out of ROZ015 so consumers (IDE suppressors,
  // lint-as-code) can target each precisely. ROZ016 = a non-`<listener>` element
  // inside `<listeners>`; ROZ017 = a `<listener>` left unterminated (no `/>` or
  // close tag).
  LISTENERS_UNEXPECTED_ELEMENT: 'ROZ016', // error — a non-<listener> element appears inside <listeners>; only <listener> elements are allowed (split out of ROZ015, WR-01)
  // Phase 19 (code-review WR-01): a `<listener>` element is left unterminated —
  // no self-closing `/>` and no closing tag. Error severity; the malformed tag
  // produces no listener and parsing recovers at the next element.
  LISTENER_ELEMENT_UNTERMINATED: 'ROZ017',
  // Phase 58 (SC-1) — a `<props>` entry's `docs:` key carries a malformed
  // shape: `docs` is not an object literal, or a sub-key is wrongly typed
  // (`description`/`example` non-string, `deprecated` neither boolean-`true`
  // nor string), or an UNKNOWN sub-key appears. Documentation is metadata only
  // — a bad shape must degrade gracefully (emit no JSDoc) and NEVER block the
  // compile (T-58-02 DoS) — so this is WARNING severity, collected-not-thrown
  // (D-08). The offending docs (or just the offending sub-key) is dropped; the
  // rest of the prop lowers normally. The allowed shape is
  // `docs: { description?: string, deprecated?: true | string, example?: string }`.
  // Emitted from lowerProps (findPropDocs), mirroring the ROZ014 collected
  // precedent. ROZ018 is the next free code after ROZ017 in the ROZ010-029
  // block-parse cluster.
  INVALID_PROP_DOCS_SHAPE: 'ROZ018', // warning — a <props> `docs:` key is malformed (non-object, wrong-typed description/deprecated/example, or unknown sub-key); the bad docs/sub-key is dropped and no JSDoc is emitted. Shape: docs: { description?: string, deprecated?: true | string, example?: string }.

  // Typed public surface (spec 2026-09-29) — ROZ019..ROZ025 continue the
  // ROZ010-029 declarative-block band.
  TYPES_BLOCK_DISALLOWED_STATEMENT: 'ROZ019', // error — the <types> block holds a statement that is not type-only (runtime code, a value import, enum, declare const, …); only `import type`, interface, type, and export of those are allowed, so hoisting <types> into every target can never change runtime behaviour.
  TYPES_BLOCK_PARSE_ERROR: 'ROZ020', // error — the <types> block is not valid TypeScript.
  INVALID_EMIT_DECL: 'ROZ021', // error — an <emits> entry is not `{}` / `{ payload?: '<TS type>', docs?: {...} }`, or uses a computed/spread key, an unknown sub-key, a duplicate event name, or a repeated `payload`/`docs` sub-key.
  INVALID_AUTHORED_TYPE: 'ROZ022', // error — an author-written type string (an <emits> payload, a :param-types value, an $expose signature, or a <props> tsType) is not a single valid TypeScript type.
  INVALID_EMIT_DOCS_SHAPE: 'ROZ023', // warning — an <emits> `docs:` is malformed (same shape as <props> docs: { description?, deprecated?, example? }); the bad docs/sub-key is dropped.
  TYPES_SCRIPT_IMPORT_CONFLICT: 'ROZ024', // error — a <types> import binds a local name that a <script> import already binds to a DIFFERENT source or imported name; both land in one module scope on every target. (Same source + same name is fine: the <types> copy is dropped from the module.) Rename one with `as`.
  TYPES_NAME_COLLISION: 'ROZ025', // error — a <types> name (declaration, import or export alias) collides with a name the compiled module already binds: a name the compiler generates on some target (`<Name>Props`, `<Name>Handle`, `Rozie<Name>EventMap`, the component name, Svelte's `Props`, Solid's `JSX`, a slot context interface such as `RowCtx`/`RowSlotCtx`/`RozieRowSlotCtx`); a name the emitters import — a `<components>` local name, the `<Local>Handle` React/Solid import for it, or any framework / `@rozie/runtime-*` import (`ReactNode`, `Fragment`, `Snippet`, `TemplateRef`, `Show`, `LitElement`, …), reserved on every target even when the import is conditional (an export alias binds no local, so only generated names apply to it); or a top-level <script> declaration that shares the module scope (an import vs any declaration; a type vs a class/interface/type/enum/import). Rename the <types> name.
  // Typed props (tsType) — ROZ026/ROZ027 continue the ROZ010-029 band.
  PROP_TSTYPE_CONTRADICTS_TYPE: 'ROZ026', // warning — a <props> tsType visibly contradicts the runtime type: (e.g. type: Number with tsType: 'string'). Best-effort primitive check; a type it cannot classify (an imported name, a generic) never warns.
  PROP_TSTYPE_BOOLEAN_NOT_TRUE: 'ROZ027', // error — a <props> entry whose runtime type: includes Boolean has a tsType that cannot be true. Vue prints such props as `true | (tsType)` so compiler-sfc keeps Boolean casting (a bare attribute means true); include boolean or true in the tsType, or drop Boolean from type:.

  // ---- Script parse (Plan 03) — ROZ030..ROZ049 ----
  SCRIPT_PARSE_ERROR: 'ROZ030', // error — recoverable <script> syntax error(s) Babel collected under errorRecovery (one diagnostic per lifted error).
  SCRIPT_UNRECOVERABLE: 'ROZ031', // error — the <script> block failed to parse at all (Babel threw); caught and collected, not re-thrown.
  // Phase 9 (WR-03): `<script lang="...">` carries an unrecognized value
  // (e.g. `tsx`). Only `ts`/`typescript` enable the TypeScript parser plugin;
  // any other non-empty `lang` would otherwise parse as plain JS and surface
  // confusing syntax errors with no hint at the real cause.
  SCRIPT_UNRECOGNIZED_LANG: 'ROZ032', // error — <script lang="..."> value unrecognized; only ts/typescript enable the TypeScript parser plugin

  // ---- Template parse (Plan 03) — ROZ050..ROZ069 ----
  TEMPLATE_UNCLOSED_ELEMENT: 'ROZ050', // error — a <template> element is left open (a mismatched close tag, or elements still on the stack at input end).
  TEMPLATE_MALFORMED_MUSTACHE: 'ROZ051', // error — an unmatched {{ with no closing }} in the same text run.

  // ---- Modifier grammar (Plan 04) — ROZ070..ROZ079 ----
  MODIFIER_GRAMMAR_ERROR: 'ROZ070', // error — a malformed @event.modifier(args) chain the modifier grammar could not parse.

  // ---- Style parse (Plan 03) — ROZ080..ROZ089 ----
  STYLE_PARSE_ERROR: 'ROZ080', // error — PostCSS threw parsing the <style> body, or an inline :style / style string literal.
  STYLE_MIXED_ROOT_SELECTOR: 'ROZ081', // error — a comma-separated selector list mixes :root with other selectors (like ':root, .foo {}'); split the unscoped :root rule from the scoped rules.
  STYLE_PORTAL_INVALID_NESTING: 'ROZ082', // error — @portal nested inside @media (or any non-@portal at-rule) — invalid per Spike 004 locked decision #2
  // Spike 004 (string-form `:style` lowering, quick-task 260520-8iu): a
  // string-literal `:style` carries `!important` AND the target's object-form
  // lowering (React/Solid) silently drops it — per Spike 004 locked decision
  // #7 this is a WARN. Codes are public API and never renumber.
  STYLE_IMPORTANT_DROPPED_IN_STYLE_OBJECT: 'ROZ083',
  STYLE_PORTAL_SELECTOR_PARSE_ERROR: 'ROZ084', // error — @portal block has empty/malformed prelude or unparseable inner content
  // Phase 10: `<style lang="scss">` was used but the optional `sass` (dart-sass)
  // peer dependency is not installed. Error severity, fail loud — there is no
  // SCSS-to-CSS path without the compiler, so emitting partial/raw output would
  // ship un-preprocessed SCSS to the scoping pass. Mirrors the `ROZ085`-must-be-
  // an-error reasoning in 10-SPEC.md.
  STYLE_MISSING_SASS: 'ROZ085',
  // Phase 10: dart-sass threw on invalid SCSS during `sass.compileString`. Per
  // D-08 the exception is COLLECTED, never propagated — the thrown
  // `sass.Exception` becomes this diagnostic and `parseStyle` returns node null.
  STYLE_SCSS_COMPILE_ERROR: 'ROZ086', // error — dart-sass threw on invalid SCSS; the exception is collected (D-08) and parseStyle returns node null
  // Phase 10 (D-02): a `<style lang>` value that is neither `scss` nor `css`
  // (nor absent). Error severity with no `<style>` output — feeding Less/Sass-
  // indented syntax to `postcss.parse` would otherwise surface as a confusing
  // ROZ080. The `lang="less"` case carries a Less-aware deferral hint (D-03).
  STYLE_UNRECOGNIZED_LANG: 'ROZ087',
  // Phase 38 (D-01..D-05): a plain SCOPED <style> rule whose subject class/tag
  // is used EXCLUSIVELY inside portal-slot fill content (a `<template #body>` /
  // `#node` / `<slot portal>` fill, incl. $portals.default). That content
  // teleports into the wrapper component's shadow root on Lit, where the
  // consumer's `[data-rozie-s-*]` scope attribute is absent, so the scoped rule
  // silently never applies (the 5 light-DOM targets are one document,
  // attribute-hashed, and are unaffected — it looks fine there). The fix is to
  // move the rule into a `:root { }` engine-DOM block (the Phase 34 escape
  // hatch, adopted into the wrapper's shadow root) so it reaches the teleported
  // content on all six targets; `:global()` is forbidden (ROZ128).
  // warning — output is correct on 5/6 targets, so this is collected not thrown.
  STYLE_SCOPED_RULE_TARGETS_PORTAL_CONTENT: 'ROZ088',

  // ---- Phase 79 producer-side dynamic slot names (R7/R13) — ROZ090..ROZ095 ----
  // This range was originally reserved as "late-Phase-1 needs" and never used —
  // grep-confirmed zero live members before this cluster. Phase 79 claims the
  // first six codes (ROZ090..ROZ095); ROZ096..ROZ099 remain free (see the HONEST
  // BAND NOTE below, which this cluster also corrects).
  //
  // 79-CONTEXT.md § Claude's Discretion nominated `ROZ948..ROZ959` for this
  // cluster and asserted "no allocation decision needed" — that nomination was
  // WRONG, grep-confirmed: the block is fully consumed (Phase 07.2 ROZ948,
  // Phase 07.3 ROZ949-952, Phase 11 ROZ953-959). The other candidate free block,
  // `ROZ929..ROZ939`, was rejected too — its own comment above reserves it for
  // future `<components>` composition (ROZ-COMP) diagnostics, a different
  // semantic cluster than slot-name diagnostics. `ROZ090..ROZ099` carries only a
  // stale chronological reservation ("late-Phase-1 needs", long dead), so it is
  // the genuinely free block.
  //
  // R7a-e cover the producer-side `:name` (dynamic slot name) syntax; R13 covers
  // the reserved slot-record `<props>` property names (`slots`/`snippets`/
  // `templates`/`rozieSlots`) that the emitted per-target consumer surface would
  // otherwise collide with. Detected in `validateSlotRecordPropCollision.ts`,
  // wired into `lowerToIR` (the chokepoint compile() AND @rozie/unplugin share).
  SLOT_NAME_STATIC_AND_BOUND: 'ROZ090', // error — a <slot> carries both a static name= attribute and a bound :name — the two cannot both define the slot's name (R7a)
  SLOT_NAME_PARAM_ON_DYNAMIC_SLOT: 'ROZ091', // error — a <slot> with a bound :name also declares a scope param whose key is 'name'; :name is reserved on <slot> as of Phase 79 and can no longer be a scope-param key (R7b)
  SLOT_DYNAMIC_NAME_ON_PORTAL: 'ROZ092', // error — a bound :name on a portal slot; portalKey() needs a compile-time string for the $portals.<key> closure key (R7c)
  SLOT_FAMILY_PREFIX_DUPLICATE: 'ROZ093', // error — two producer <slot>s derive an identical namePrefix, so a consumer fill matching that prefix has no unique family to resolve to (R7d)
  SLOT_DYNAMIC_NAME_NO_PREFIX: 'ROZ094', // warning — a bound :name yields no static leading prefix (bare identifier, call expression, or a template literal with an empty first quasi); legal, but consumer params degrade and no ROZ947 can fire (R7e)
  SLOT_RECORD_PROP_NAME_RESERVED: 'ROZ095', // error — a <props> key equals its target's slot-record property name (slots/snippets/templates/rozieSlots); the emitted component would declare the identifier twice (R13)
  // Plan 79-06 Task 1 (Rule 2 — mitigates T-79-12): claims the next free code
  // in this same cluster. A bound `:name` whose value fails to parse as a JS
  // expression previously fell through to a silent `undefined` identifier
  // (mirroring collectParamsFromSlotElement's pre-existing catch-and-default
  // behavior) — that would resolve to the DEFAULT slot at runtime with zero
  // compile-time signal, exactly the tampering surface T-79-12 flags. No
  // Phase-79 planning doc pre-allocated a code for this failure mode; ROZ096
  // is the next genuinely free code in the reserved ROZ090..ROZ099 block.
  SLOT_DYNAMIC_NAME_PARSE_ERROR: 'ROZ096', // error — a <slot>'s bound :name value failed to parse as a JavaScript expression; never silently falls back to an `undefined` identifier (T-79-12)
  // Phase 81 Plan 03 (R3 / SPEC D-04) claims the next free code in this same
  // reserved block. A prop's `docs.example` string, once classified by
  // `classifyExampleMarkup` (Plan 01) as containing a construct the
  // per-target example renderer cannot map, is a hard error on every
  // target — SPEC D-04 leaves no silent-degrade path for this cluster. This
  // allocation deliberately avoids the 9xx composition-reserved range (see
  // the HONEST BAND NOTE below, earmarked for `<components>` composition
  // diagnostics) and the band's last code (ROZ099), per that same note's
  // guidance.
  PROP_DOCS_EXAMPLE_UNSUPPORTED_CONSTRUCT: 'ROZ097', // error — a prop's `docs.example` contains a construct `renderExampleMarkup` cannot render (a slot fill, mustache interpolation, a non-model r-* directive, a bare or modifier-chained model/event directive, or malformed markup); the classifier's reason string names the specific construct (Phase 81 Plan 03, R3/SPEC D-04)
  // Phase 82 (multi-root consumer attribute fallthrough) claims the final two
  // codes in this reserved ROZ090..ROZ099 block — the same "genuinely free"
  // block Phase 79 and Phase 81 Plan 03 already drew from above. These two
  // entries exhaust it end to end; the next allocation in this numeric
  // neighborhood must use a different reserved gap (see the HONEST BAND NOTE
  // below).
  //
  // Both diagnose the SAME underlying gap: a template whose sole structural
  // root is a `TemplateConditional` or `TemplateMatch` (an `r-if`/`r-else-if`/
  // `r-else` or `r-match`/`r-case` chain as the only top-level node) has no
  // element `synthesizeAttrsFallthrough` / `synthesizeListenersFallthrough`
  // can resolve to receive the auto-fallthrough spread, while `countRootElements`
  // still reports exactly 1 root, so neither ROZ970 nor ROZ973 fires either.
  // Before these two codes existed, that combination silently dropped the
  // consumer's inherited attributes/listeners with no compile-time signal
  // whatsoever. `examples/Modal.rozie` and `examples/PortalOverlay.rozie` are
  // both authored this way and will now warn on every compile — that is a
  // deliberate, tracked consequence of shipping this diagnostic, NOT a
  // regression.
  //
  // The actual repair — descending fallthrough synthesis into each branch of
  // the conditional/match root instead of merely diagnosing the drop — is
  // explicitly DEFERRED per D-02 (82-PLAN.md); these two codes are a warning,
  // not a fix.
  ATTR_FALLTHROUGH_GATED_ROOT: 'ROZ098', // warning — inheritAttrs !== false and no element can receive the synthesized $attrs spread. Two shapes, two messages: a TemplateConditional root or a hostElement-less TemplateMatch (`<template r-match>`) is genuinely gated (branch-descent fix DEFERRED, D-02); a TemplateMatch whose hostElement is a COMPONENT tag renders unconditionally but is skipped by Plan 14-05, so it gets component-tag wording instead. A `<div r-match>` host (tagKind 'html') is exempt — the spread lands on it (WR-01). The predicate matches the synthesizer's exactly, so the two cannot drift
  LISTENER_FALLTHROUGH_GATED_ROOT: 'ROZ099', // warning — D-17 twin of ROZ098: inheritListeners !== false and the same gated-root shape, independent of ROZ098 exactly as ROZ973 is independent of ROZ970
  // ROZ090..ROZ099 is now fully consumed — Phase 82 took the last two codes.

  // ---- Semantic-binding errors (Phase 2 Plan 02) — ROZ100..ROZ199 ----
  UNKNOWN_PROPS_REF: 'ROZ100', // error — SEM-01: $props.foo where foo not declared
  UNKNOWN_DATA_REF: 'ROZ101', // error — SEM-01: $data.foo where foo not declared
  UNKNOWN_REFS_REF: 'ROZ102', // error — SEM-01: $refs.foo where no template ref="foo"
  UNKNOWN_SLOTS_REF: 'ROZ103', // error — SEM-01: $slots.foo where no <slot name="foo">
  LIFECYCLE_OUTSIDE_SCRIPT: 'ROZ104', // error — $onMount/$onUnmount/$onUpdate called outside <script> block / Program top level
  ASYNC_ONMOUNT_RETURN: 'ROZ105', // warning — D-19 edge case: $onMount(async () => …) Promise return cannot be cleanup
  COMPUTED_MAGIC_ACCESS: 'ROZ106', // error — $props['foo'] / $portals[name] — magic accessors require static keys
  CONDITIONAL_CLEANUP_RETURN: 'ROZ107', // warning — $onMount(() => { return condition ? cleanA : cleanB }) — conditional cleanup shape
  NON_FUNCTION_CLEANUP_RETURN: 'ROZ108', // warning — $onMount(() => { return null / 42 / 'x' }) — the return value is statically not a function, so there is no cleanup (`return undefined` is the silent way to say so; a value that may be a function, like `return off`, is registered only when it is one)
  WATCH_INVALID_ARGS: 'ROZ109', // warning — $watch requires (getterFn, callbackFn); skipping malformed call. Plan quick-260515-u2b.
  UNKNOWN_MODIFIER: 'ROZ110', // error — .escspe (typo) — name not registered in ModifierRegistry
  MODIFIER_ARITY_MISMATCH: 'ROZ111', // error — .debounce() (missing required ms arg)
  MODIFIER_ARG_SHAPE: 'ROZ112', // error — .outside('not-a-ref') — refExpr expected, got literal
  // Phase 18 (D-08): `$model.<x>` where `x` is not a declared prop at all.
  // Sibling of UNKNOWN_PROPS_REF (ROZ100) in the 100 semantic-binding cluster.
  // NOTE: the 1-0-4 slot is TAKEN (LIFECYCLE_OUTSIDE_SCRIPT) and ROZ100..ROZ112
  // are all allocated — ROZ113 is the next free 100-cluster code (RESEARCH
  // §"Free ROZ Codes", Pitfall 1). Emitted from unknownRefValidator's `scope === 'model'`
  // branch; codeframe; never throws.
  UNKNOWN_MODEL_REF: 'ROZ113', // error — $model.bogus — 'bogus' is not a declared prop
  // Phase 19 (D-04/D-06): a `<listener :target="...">` whose target is neither
  // `window` nor `document` (nor omitted → `$el`). `$refs.x` and arbitrary
  // expressions are DEFERRED (the IR `decodeTarget` already supports
  // `{kind:'ref'}`, so widening is purely additive). The restriction is enforced
  // at the parser layer, NOT by crippling `decodeTarget`. Error severity; the
  // offending tag produces NO ListenerEntry and never throws. Next free code
  // after ROZ113 in the 100 semantic-binding cluster.
  UNSUPPORTED_LISTENER_TARGET: 'ROZ114',
  // Phase 21 ($expose imperative-handle sigil) — six distinct malformed-form
  // codes in the 100 semantic-binding cluster (ROZ114 was the last allocated;
  // ROZ115–120 were free). `runExposeValidator` emits at most ONE of these per
  // offending site; all error severity; compile() never throws (D-08). Each
  // malformed `$expose` shape gets its own code so IDE suppressors / lint-as-
  // code can target it precisely.
  EXPOSE_ARG_NOT_OBJECT: 'ROZ115', // error — $expose(x) — argument is not an object literal
  EXPOSE_SPREAD_PROPERTY: 'ROZ116', // error — $expose({ ...o }) — a property is a spread
  EXPOSE_COMPUTED_KEY: 'ROZ117', // error — $expose({ [k]: v }) — a property has a computed key
  EXPOSE_VALUE_NOT_FUNCTION: 'ROZ118', // error — $expose({ a: 1 }) / { a: notInScope } / { a: someComputed } — value is not an in-scope <script> function nor an inline arrow/function
  EXPOSE_DUPLICATE_CALL: 'ROZ119', // error — two top-level $expose(...) calls — only one is allowed
  EXPOSE_NOT_TOP_LEVEL: 'ROZ120', // error — $expose(...) called inside a nested function (not <script> Program top level)
  // Quick 260601-jsy — an `$expose`'d method name collides with an emitted event
  // (`$emit('name', ...)`) OR, on class-based targets (Angular), a same-named
  // declared prop (`<props>` field, model or not). On class-based targets the
  // event/prop materializes as a class field (`open = output()` / `date =
  // input()`/`model()`) and the exposed method materializes as a class method —
  // two members cannot share a name, so the Angular emitter silently renames the
  // method (`_open`) or emits a duplicate member, quietly breaking the uniform
  // imperative handle on 1 of 6 targets. Error severity; case-sensitive
  // (`Open` ≠ `open`); fires once per colliding property, code-framed at the
  // `$expose` property; suppressed when the `$expose` call is structurally
  // malformed (ROZ115–117). The diagnostic makes the collision unrepresentable —
  // it is the fix; the emitters are deliberately untouched. Rename the exposed
  // method (events/props keep their public consumer-facing names). Structurally
  // identical to ROZ524 (React auto-setter `set<X>` vs user `setX`), the
  // model-setter-collision precedent. Investigation 260601-jsy confirmed: both a
  // model and a non-model `<props>` field break Angular the same way events do,
  // and ROZ524 does NOT cover the Angular direct-name (`$expose({ date })` vs
  // prop `date`) field-vs-method case — only the React `setX` setter form.
  EXPOSE_EVENT_NAME_COLLISION: 'ROZ121', // error — $expose({ open }) where 'open' is an emitted event, or (on class-based targets) a same-named declared prop — field/method name clash
  // Quick 260601-l2u — a `$emit` call whose first argument is a STRING LITERAL
  // whose `.value.trim() === ''` (empty OR whitespace-only). An empty event name
  // is meaningless on every target — Angular emits a class field with an empty
  // name; consumers cannot bind it — so this mirrors the ROZ121 collision work:
  // it makes a structurally-meaningless `$emit` shape an explicit compile error
  // instead of broken codegen on 1-of-6 targets. Error severity; emitted from the
  // emitNameValidator across all three expression contexts (<script> + template
  // handlers + <listeners>); fires once per offending call, code-framed at the
  // `$emit` call site; never throws (D-08). Non-string-literal first args
  // (dynamic names — `$emit(name)`, template literals, member exprs) are OUT OF
  // SCOPE — no false positive. ROZ122 is the next free code after ROZ121 in the
  // 100 semantic-binding cluster.
  EMIT_EMPTY_EVENT_NAME: 'ROZ122', // error — $emit('') / $emit('   ') — empty/whitespace-only string-literal event name
  // Quick 260602-dv1 — a `$refs.<member>` read in a PRE-MOUNT evaluation position.
  // `$refs` are only populated AFTER the component mounts, so reading one in a
  // position that is evaluated during setup/render is a silent cross-target
  // divergence: on solid the eager memo / `$watch` effect reads `$refs` at setup
  // (before the ref callback assigns the element) → TDZ crash / null; on lit and
  // the other targets it simply yields null. This exact shape — `$computed(() =>
  // [rangePlugin({ input: $refs.rangeEnd })])` — was falsified in debug session
  // lit-rangeplugin-shadow-dom (the $computed crashed solid and silently no-op'd
  // lit), and Dan blessed turning the divergence into a LOUD compile error.
  //
  // FLAGGED (the two pre-mount eval contexts), emitted by refsPreMountValidator:
  //   - inside a `$computed(...)` argument body in <script>;
  //   - inside the `$watch(getter, cb)` GETTER (argument[0]) in <script> — the
  //     getter is EAGER on solid: it lowers to `createEffect(on(() => getter(),
  //     …))`, whose deps-fn runs at setup BEFORE the `let elRef = null` ref
  //     binding is assigned (empirically confirmed, 260602-dv1 probe), the same
  //     hazard as a `$computed` body;
  //   - inside a <template> binding (`:plugins="…"`), a `{{ }}` interpolation,
  //     or an `r-if` / `r-show` / `r-for`-iterable expression (all render-time).
  // DO-NOT-FLAG (all run post-mount when invoked): `$onMount`/`$onUnmount`/
  // `$onUpdate` bodies; the `$watch` CALLBACK (argument[1]); `@event` handler
  // expressions (`@click="$refs.x.focus()"`); `<listeners>` handlers; r-model
  // targets; r-for LHS aliases (not a JS expr); and plain function/method bodies
  // (and a `$refs` read at <script> Program top level — a separate concern, not
  // this validator's).
  // OUT OF SCOPE: computed `$refs['x']` is ROZ106's concern (detectMagicAccess
  // returns null for it); non-`$refs` magic accessors are unaffected.
  // Error severity; fires once per offending `$refs` read, code-framed at the
  // read, naming the member. Never throws (D-08): all template re-parses are
  // try/catch-wrapped. ROZ123 is the next free code after ROZ122 in the 100
  // semantic-binding cluster.
  REFS_READ_BEFORE_MOUNT: 'ROZ123', // error — $refs.x read in a $computed body / $watch getter / template binding|interpolation|r-if|r-show|r-for-iterable — evaluated before mount
  // Phase 23 (angular-cva-forms-integration) — a `$expose`d name that collides
  // with a reserved Angular ControlValueAccessor method name (`writeValue` /
  // `registerOnChange` / `registerOnTouched` / `setDisabledState`) on a
  // component that WILL receive the CVA emit (i.e. its single `model: true`
  // prop is the auto-wired cvaModelProp — cvaModelProp !== null). When CVA is
  // active the Angular component IS the ControlValueAccessor, so a public
  // method with one of those four names would be silently overwritten by (or
  // collide with) the generated accessor method, quietly breaking either the
  // imperative handle OR the forms integration on the Angular target alone.
  // Structurally identical to ROZ121 (EXPOSE_EVENT_NAME_COLLISION): error
  // severity; case-sensitive (`WriteValue` ≠ `writeValue`); fires once per
  // colliding exposed property, code-framed at the `$expose` property;
  // suppressed when the `$expose` call is structurally malformed (ROZ115–117);
  // never throws (D-08). Does NOT fire when CVA is inactive (cva:false, or a
  // non-single-model component) — without an auto-emitted accessor there is no
  // method to collide with. The code definition lives here in core's central
  // registry; the emission logic lives in the Angular package (per
  // 23-RESEARCH.md). ROZ124 is the next free code after ROZ123 in the 100
  // semantic-binding cluster.
  EXPOSE_CVA_NAME_COLLISION: 'ROZ124', // error — $expose({ writeValue }) (or registerOnChange/registerOnTouched/setDisabledState) on a single-model CVA-receiving Angular component — collides with the auto-emitted ControlValueAccessor method
  // Phase 23 — info diagnostic: a component declares ≥2 `model: true` props, so
  // Angular's single-control ControlValueAccessor contract cannot be satisfied
  // (a CVA wraps exactly ONE form value). No accessor is auto-emitted; the
  // multi-model two-way binding still works via the standard per-prop
  // `valueChange.emit(...)` outputs, just without ngModel/formControl forms
  // integration. Info severity (NOT an error — this is a legitimate,
  // documented shape, e.g. LeafletMap's center+zoom); collected, never throws.
  CVA_MULTI_MODEL_NO_ACCESSOR: 'ROZ125', // info — ≥2 model:true props — no single-control ControlValueAccessor auto-emitted on the Angular target
  // Phase 23 — info diagnostic: a single-model CVA component declares NO
  // `disabled` prop, so the generated `setDisabledState(isDisabled)` accessor
  // method has no prop to write and is emitted as a documented no-op. Info
  // severity; the component still integrates with Angular forms — it just
  // ignores the disabled state Angular forwards. Collected, never throws.
  CVA_NO_DISABLED_PROP: 'ROZ126', // info — single-model CVA component with no `disabled` prop — setDisabledState is a no-op on the Angular target
  // Phase 28 (slot/prop same-name collision class) — a `<slot name="X">` whose
  // `X` equals a declared `<props>` key. Unsupportable uniformly across targets
  // because Svelte 5 unifies snippets and props into ONE `$props()` namespace:
  // the regenerated Svelte leaf's `Props` interface would declare `X` TWICE
  // (the prop's type AND a `Snippet`), both sourcing from the same
  // `props.X` key, so setting the prop poisons the slot derivation. The other 5
  // targets keep prop and slot in distinct consumer namespaces (React `slots={{}}`,
  // Vue `#slot`, Angular contentChild, Solid `XSlot`, Lit `.XSlot`) and are
  // immune — making this a silent cross-target divergence on 1 of 6. Conceptually
  // adjacent to ROZ121 (EXPOSE_EVENT_NAME_COLLISION) / ROZ122 — a declaration-
  // namespace collision. Detected by the IR-level `validateSlotPropCollision`
  // validator (collected-not-thrown, D-08), wired into `lowerToIR` so it fires
  // for BOTH `compile()` AND `@rozie/unplugin`. Error severity; case-sensitive;
  // dual code-frame (primary at the slot decl, `related[]` at the colliding prop
  // decl). Remediation: rename the slot (append `Content` / the engine hook name).
  // ROZ127 is the next free code after ROZ126 in the 100 semantic-binding cluster.
  SLOT_PROP_NAME_COLLISION: 'ROZ127', // error — <slot name="X"> where X equals a declared <props> key; Svelte 5 collapses snippets+props into one namespace, so the names cannot coexist
  // Phase 34 (CSS engine-DOM escape hatch) — a `:global(...)` pseudo used in a
  // `<style>` selector. It "works" only on Vue and Svelte (whose compilers
  // understand `:global()`) and is SILENTLY DROPPED on React, Solid, and Lit
  // (in a non-CSS-Modules / runtime-injected / shadow-DOM pipeline the browser
  // sees `:global(...)` as an unknown pseudo and discards the whole rule). That
  // makes it a cross-target-half-supported footgun in the exact same class as
  // ROZ127 / ROZ125. Detected selector-only in parseStyle (the PARSE phase,
  // collected-not-thrown, D-08); compile() merges parse diagnostics, and
  // @rozie/unplugin throws on parse-phase error diagnostics (transform.ts) — so
  // it surfaces on BOTH paths. (Unlike ROZ127, which IS a lowerToIR validator;
  // ROZ128 never touches a lowerToIR validator.)
  // Remediation: use the `:root { .selector { ... } }` engine-DOM escape hatch,
  // which lowers to the engineRules bucket and emits unscoped/global across all
  // six targets. ROZ128 is the next free code after ROZ127 in the 100 cluster.
  STYLE_GLOBAL_PSEUDO_FORBIDDEN: 'ROZ128', // error — :global(...) used in <style>; works only on Vue/Svelte, silently dead on React/Solid/Lit. Use :root { ... } for the engine-DOM escape hatch.
  // Phase 36 ($provide/$inject cross-component context primitive) — four
  // malformed-form codes in the 100 semantic-binding cluster (D-04 locked names;
  // ROZ128 was the verified highest used, so ROZ129–132 were free). The context
  // validator (contextValidator.ts, mirroring runExposeValidator) emits these
  // collected-not-thrown (D-08) — compile() never throws on malformed
  // $provide/$inject. Each malformed shape gets its own code so IDE suppressors /
  // lint-as-code can target it precisely. The `$provide`/`$inject` keys MUST be
  // string literals (ROZ129/130) — no runtime-computed token keys (ASVS V5,
  // T-36-01). `$provide` is a statement-only sigil (ROZ131); `$inject` must bind
  // to a `const x = $inject(...)` (ROZ132).
  INVALID_PROVIDE_KEY: 'ROZ129', // error — $provide(key, …) key is not a string literal.
  INVALID_INJECT_KEY: 'ROZ130', // error — $inject(key, …) key is not a string literal.
  PROVIDE_NOT_STATEMENT: 'ROZ131', // error — $provide(...) used in expression position (must be a top-level statement).
  INJECT_UNBOUND: 'ROZ132', // error — $inject(...) not bound to a `const x = $inject(...)`.
  // Phase 36 (code-review CR-02) — a `$provide('key')` call with no value (or a
  // non-expression second argument). The collector silently drops a valueless
  // $provide (no ProvideEntry, no emit), so an author who forgot the value got a
  // clean compile that provided nothing — every descendant $inject('key') then
  // resolved to fallback/undefined with zero indication why. This is the exact
  // "silent compile failure" anti-pattern ROZ977 outlaws. Error severity; emitted
  // from runContextValidator alongside ROZ129/ROZ131 when a $provide call site
  // has arguments.length < 2 (or arguments[1] is not an expression). ROZ133 is
  // the next free code after ROZ132 in the 100 semantic-binding cluster.
  PROVIDE_MISSING_VALUE: 'ROZ133', // error — $provide(key) called with no value (or a non-expression second argument); $provide(key, value) requires a value.
  // Phase 36 (code-review WR-02) — a `const x = $inject('k'), y = 5` mixed
  // declaration: `$inject` is bound to a const but is NOT the sole declarator.
  // The residual-body strip in every target's emitScript uses a per-STATEMENT
  // `.every(... $inject)` test, so a mixed declaration fails the test and the
  // WHOLE statement leaks into the output — the bare `$inject` identifier becomes
  // an undefined runtime ref, and emitContext separately re-emits `const x =
  // inject(...)`, double-declaring `x`. Rather than re-emit partial declarations
  // across five divergent emitters, the mixed shape is forbidden: $inject must be
  // the sole declarator of its const. Error severity; emitted from
  // runContextValidator. ROZ134 is the next free code after ROZ133.
  INJECT_MIXED_DECLARATION: 'ROZ134', // error — $inject(...) shares a `const` declaration with other declarators; it must be the sole declarator (const x = $inject('k')).
  // Phase 45 (D-02) — a `structuredClone(<member rooted at $props/$data/$model>)`
  // call. `structuredClone` THROWS ("could not be cloned") on a Vue reactive()
  // proxy and on a Svelte $state proxy — a silent, target-asymmetric footgun
  // (works on React/Solid/Lit/Angular, throws on Vue/Svelte ONLY). The new
  // `$clone(x)` sigil deep-clones AND strips the proxy on all six targets
  // (structuredClone(toRaw(x)) on Vue, $state.snapshot(x) on Svelte,
  // structuredClone(x) elsewhere). Warn (not error) so a legitimate
  // structuredClone(someKnownPlainLocal) still compiles — the match is purely
  // syntactic (argument is a member rooted at $props/$data/$model), no dep-graph
  // analysis, so zero false positives. Auto-rewrite is explicitly rejected
  // (D-02 — warn, never silently rewrite). Emitted from
  // structuredCloneReactiveValidator, wired into analyzeAST so it fires once for
  // both compile() and @rozie/unplugin (both route through lowerToIR).
  // ROZ135 is the next free code after ROZ134 in the 100 semantic-binding cluster.
  STRUCTURED_CLONE_REACTIVE: 'ROZ135', // warn — structuredClone($props/$data/$model.x) throws on Vue reactive()/Svelte $state proxies; use $clone(x).
  // Phase 45 (D-01) — a `$clone(...)` call with anything other than exactly one
  // plain (non-spread) argument: `$clone()`, `$clone(a, b)`, `$clone(...x)`. The
  // sigil's per-target lowering hard-codes the single-argument
  // `structuredClone(toRaw(x))` (Vue) / `$state.snapshot(x)` (Svelte) /
  // `structuredClone(x)` (React/Solid/Angular/Lit) shape and cannot mechanically
  // interpret any other arity — a malformed call would otherwise fall through the
  // unary lowering guard and emit a DANGLING `$clone` identifier (runtime
  // ReferenceError on all six targets, zero compile signal — the ROZ977
  // anti-pattern). Error (not warn) so the footgun-fix is not itself
  // footgun-bearing — a wrong-arity `$clone` is an unrecoverable footgun. Emitted
  // from validateClone, wired into lowerToIR directly after validateRestoreFocus
  // so it fires once for both compile() and @rozie/unplugin (both route through
  // lowerToIR). ROZ136 is the next free code after ROZ135 in the 100
  // semantic-binding cluster.
  CLONE_BAD_ARITY: 'ROZ136', // error — $clone(value) requires exactly one non-spread argument; the per-target lowering cannot interpret any other arity.
  // Phase 46 (ITEM-3, D-02/D-03b) — an `$expose` verb whose name shadows an
  // INHERITED member of the emitted class. On the class-based targets (Angular +
  // Lit) the exposed method becomes a class method; if its name is an
  // `Object.prototype` member (`valueOf`/`toString`/`hasOwnProperty`/…) it
  // breaks the legacy `@property` decorator's `Object`-assignability and cascades
  // TS1240/TS1271 to EVERY decorator on the Lit class (the listbox `valueOf`
  // finding — 38 errors from one name). On Lit ALSO an `HTMLElement`/`Element`/
  // `Node` inherited member (`focus`/`blur`/`scrollTo`/`nodeType`/…) collides
  // with the LitElement base-class method (the Embla `scrollTo`→TS2416 finding).
  // Warn (not error) so a legitimate non-class-target build still compiles —
  // it is a target-asymmetric footgun, not a universal break. Emitted from
  // exposeReservedMemberValidator, wired into analyzeAST so it fires once for
  // both compile() and @rozie/unplugin (both route through lowerToIR).
  // ROZ137 is the next free code after ROZ136 in the 100 authoring cluster.
  EXPOSE_RESERVED_MEMBER: 'ROZ137', // warn — an $expose verb shadows an inherited Object.prototype member (Angular+Lit) or HTMLElement/Element/Node member (Lit); suffix-rename it (e.g. readValue).
  // Phase 46 (ITEM-4, D-03b/A3) — a React stale-read: within ONE <script>
  // function body, a read of `$data.x`/`$model.x`/`$props.x` that is dominated by
  // (textually after) an earlier WRITE to the SAME key. On React the write lowers
  // to an async `setState`, so the dominated read in the same synchronous body
  // binds the PRE-write value (the listbox combobox `onInput`:
  // `$data.query = e.target.value; fireSearch($data.query)` searched the stale
  // query). The other five targets assign reactively/synchronously, so the same
  // source works there — a target-asymmetric React footgun. Warn (not error):
  // the scan is conservative-syntactic (same-body, no control-flow graph) and
  // false-positive-aware (A3); a warning is non-blocking and never mutates emit.
  // Emitted from reactStaleReadValidator, wired into analyzeAST so it fires once
  // for both compile() and @rozie/unplugin (both route through lowerToIR).
  // ROZ138 is the next free code after ROZ137 in the 100 authoring cluster.
  REACT_STALE_READ: 'ROZ138', // warn — read of $data/$model/$props.x dominated by an earlier write to the same key in one function body; React setState is async so the read binds the pre-write value. Capture the fresh local instead.
  // Phase 54 (R6, D-04) — a `.rzts`/`.rzjs` script-partial inlined declaration
  // whose name equals an EXISTING host-<script> top-level binding OR a name
  // already inlined from an EARLIER partial. The splice lands in host scope, so
  // two same-named top-level declarations would emit structurally-invalid code
  // (`const value` twice). This is a LEXICAL collision and a HARD error — the
  // colliding declaration is dropped from the splice and ROZ139 is collected
  // with a `related` frame citing BOTH the existing site and the partial site.
  // DISTINCT from expose/emit MERGED-surface collisions (ROZ137/ROZ138/*-change),
  // which already run post-splice over the merged program inside lowerToIR
  // (deconflictStateExposeCollision) — do NOT duplicate those here.
  // Emitted from inlineScriptPartials (ir/inlineScriptPartials.ts), which runs
  // as the first statement of lowerToIR for both compile() and @rozie/unplugin.
  // ROZ139 is the next free code after ROZ138 in the 100 authoring cluster.
  PARTIAL_INLINE_COLLISION: 'ROZ139', // error — an inlined .rzts/.rzjs declaration name collides with a host binding or an already-inlined partial name; rename one. Frame cites both sites.
  // Phase 54 (R5, T-54-03 DoS mitigation) — a script-partial import CYCLE: a
  // `.rzts`/`.rzjs` partial that (transitively) imports itself. Detected via a
  // fresh `visiting` Set<resolvedPath> per inlineScriptPartials invocation; when
  // a resolution re-enters a path already on the recursion stack the cycle is
  // reported and recursion terminates — never recurses to a stack overflow at
  // compile time (the only attack surface; no runtime surface). Diamond imports
  // (the same partial reached twice via distinct paths) are NOT a cycle — they
  // dedup once by resolved path (D-03). Emitted from inlineScriptPartials.
  // ROZ140 is the next free code after ROZ139 in the 100 authoring cluster.
  PARTIAL_INLINE_CYCLE: 'ROZ140', // error — a .rzts/.rzjs script partial (transitively) imports itself; the cycle is broken and reported instead of overflowing the stack.
  // Phase 54 (code-review WR-02) — a `.rzts`/`.rzjs` script-partial import that
  // carries NO named specifiers: a default (`import Foo from './p.rzts'`) or a
  // namespace (`import * as p from './p.rzts'`) import. A partial is a
  // compile-time INLINE, not a module — it has no default/namespace module
  // surface to bind, so `namedImports()` returns `[]` and the importer's
  // BFS finds nothing. Previously the import statement was silently removed and
  // nothing inlined, leaving any reference to `Foo`/`p.x` as a confusing
  // downstream "unknown identifier" with no Rozie-level explanation (the ROZ977
  // silent-compile-failure anti-pattern). Error severity; the statement is
  // removed (no inline) and this diagnostic is collected (never thrown, D-08).
  // Emitted from inlineScriptPartials for both the HOST loop and nested
  // partial-of-partial imports. Remediation: switch to a named import
  // (`import { foo } from './partial.rzts'`). ROZ141 is the next free code after
  // ROZ140 in the 100 authoring cluster.
  PARTIAL_UNSUPPORTED_IMPORT_FORM: 'ROZ141', // error — a .rzts/.rzjs partial imported via a default or namespace import; only named imports have an inlinable surface. Use `import { foo } from './partial.rzts'`.
  // Phase 61 (Half B, SC-1) — a PUBLIC-CONTRACT author identifier (a `<props>`
  // key, slot name, emit/event name, `$expose` verb, or `$provide`/`$inject`
  // key) collides with a per-target RESERVED name and therefore CANNOT be
  // auto-renamed (renaming a public name would break the consumer's binding
  // surface). The reserved tables come from the single source of truth
  // `rewrite/reservedNames.ts` (transcribed from the per-target collision
  // research): Vue reserved props (`key`/`ref`/`is`, silently stripped — no TS
  // error), React SILENT-tier props (`key`/`ref`/`children`/
  // `dangerouslySetInnerHTML`), Lit Groups A+B+C inherited/lifecycle members,
  // Angular Object.prototype ∪ lifecycle ∪ CVA-quartet (single-model-gated),
  // Svelte runes + reserved words, and the shared JS reserved words. Error
  // severity with a did-you-mean rename hint (e.g. `id`→`idBase`,
  // `key`→`itemKey`). This is the linter complement to the Half A auto-rename
  // (deconflict.ts): auto-fix handles the INTERNAL kinds silently, this fires
  // for the PUBLIC kinds that must surface as an actionable author diagnostic.
  // ROZ142 is the next free code after ROZ141 in the 100 authoring cluster.
  PUBLIC_CONTRACT_NAME_COLLISION: 'ROZ142', // error — a public-contract identifier (prop/slot/emit/$expose verb/provide-inject key) collides with a per-target reserved name; it cannot be auto-renamed. Rename it (did-you-mean provided).
  // Spike-012 (target-agnostic silent miscompile) — a template `@event="..."`
  // handler whose text fails to parse as a single JS EXPRESSION via
  // `tryParseExpression` (both the plain and the `typescript`-plugin passes).
  // The dominant cause is a STATEMENT-body handler (`if (...) { a() } else {
  // b() }`, a `for`/`while` loop, or a bare block) — none of those are
  // expressions. Previously this silently lowered to a no-op `undefined`
  // handler on ALL SIX targets with zero diagnostic (the ROZ977-class silent-
  // compile-failure anti-pattern): the author's handler simply never fires,
  // discoverable only by clicking the element and nothing happening. Error
  // severity; the `undefined`-handler fallback is UNCHANGED (emit-neutral —
  // this diagnostic only ADDS a signal, never alters codegen). Emitted inline
  // in lowerTemplate's attribute loop (the `attr.kind === 'event'` branch),
  // right where `tryParseExpression` is called on the handler text. Does NOT
  // fire for a valueless handler (`attr.value === null`) — that is a
  // different, pre-existing case. Remediation: extract the statement body
  // into a `<script>` method and bind `@click="method()"`. ROZ143 is the next
  // free code after ROZ142 in the 100 semantic-binding cluster.
  EVENT_HANDLER_NOT_EXPRESSION: 'ROZ143', // error — a template @event handler's text failed to parse as a single expression (dominant cause: a statement-body handler, e.g. an `if`/`for`/`while`/block). Extract it into a <script> method and bind `@click="method()"`. The undefined-handler fallback is unchanged; this only adds the diagnostic.

  // ROZ144 (STYLE_BINDING_ARRAY_UNSUPPORTED) was RETIRED by quick task
  // 260717-uvk: array-form `:style="[a, b]"` merge is now uniformly supported
  // on all 6 targets (react/solid `parseInlineStyle`, lit/svelte `rozieStyle`,
  // angular `[attr.style]="__rozieMergeStyle(...)"`, vue native), so the
  // fail-loud guard that used to point authors at the object/`$computed`
  // workaround is gone. The code is intentionally left RETIRED (not reused)
  // to avoid confusing historical diagnostics/logs that recorded ROZ144.

  // ROZ145 is the next free code after ROZ143 in the 100 semantic-binding
  // cluster. Spike-012 R9: a `$emit` call with TWO OR MORE positional payload
  // args (`$emit('change', a, b)` — idiomatic multi-arg Vue emit) is not
  // portable. React/Vue/Svelte/Solid lower it to a callback receiving `(a, b)`,
  // but the class-based targets are single-payload: Lit's `CustomEvent` carries
  // one `detail` (so it SILENTLY drops every arg past the first), and Angular's
  // `output().emit(value)` takes one value (drops the rest + a latent TS2554).
  // Every shipped `.rozie` already packs multi-value payloads into ONE object
  // (`$emit('change', { a, b })`), which lowers identically on all six targets.
  // Rather than silently drop data on 2/6 targets, fail loud. A real
  // multi-positional-arg lowering (a portable payload tuple) is backlogged.
  EMIT_MULTIPLE_POSITIONAL_ARGS: 'ROZ145', // error — a `$emit` call with 2+ positional payload args. Lit (CustomEvent single `detail`) and Angular (output single value) silently drop every arg past the first. Pack the payload into a single object/array: `$emit('name', { a, b })`.

  // Quick 260717-8zb — ROZ146 is the next free code after ROZ145 in the 100
  // semantic-binding cluster. `$memo(fn, keyFn)` is a new author-side language
  // primitive (uniform reference-keyed memoization ×6). `expandMemo` (core,
  // shared lower path) recognizes and expands ONLY the well-formed top-level
  // shape (`const X = $memo(fnArrow, keyFnArrow)`, exactly two arrow-function
  // args) BEFORE analyzeAST runs — any `$memo(...)` call still present when
  // this validator walks the script is therefore, by construction, one
  // expandMemo declined to expand: not a top-level `const`, wrong arg count/
  // shape, or nested inside a function. Fail loud with an actionable
  // did-you-mean instead of leaving a dangling `$memo` free identifier that
  // would ReferenceError at runtime on every target.
  MEMO_MISUSE: 'ROZ146', // error — `$memo(...)` was not a well-formed top-level `const X = $memo(fnArrow, keyFnArrow)` call (exactly two arrow-function args). Bind it to a top-level const with exactly two arrow-function arguments.

  // Quick 260717-8zb — ROZ147 is the next free code after ROZ146. The
  // property-sibling gap of the existing ROZ142 `PUBLIC_CONTRACT_NAME_COLLISION`
  // prop-warning tier: ROZ142's `LIT_DOM_PROP_FOOTGUNS` is a deliberately
  // CURATED, corpus-absent subset of `LIT_DOM_MEMBERS` (methods are folded in
  // wholesale, but reflected DATA properties are hand-curated to avoid flagging
  // already-shipped safe names like `id`/`title`/`style`/aria*). ROZ147 widens
  // coverage to the REMAINING inherited HTMLElement/Element/Node PROPERTY names
  // not already covered by ROZ142 (so the two never double-fire on the same
  // prop) — suppressible warning, not an error, because the corpus may already
  // ship a grandfathered collision. See litInheritedPropertyValidator.ts.
  LIT_INHERITED_PROPERTY_PROP_NAME: 'ROZ147', // warning (suppressible) — a <props> key collides with an inherited HTMLElement/Element/Node PROPERTY name that becomes a Lit class field, shadowing the base-class property.

  // Quick 260807-2qn — ROZ148 is the next free code after ROZ147. Dan decided
  // this fork 2026-08-07: React/Solid both synthesize an `on<Pascal>(...)`
  // callback field on the generated props interface for every declared
  // `$emit`. If the author ALSO declares a `<props>` key exactly equal to
  // that synthesized name, both fields land on the SAME props interface with
  // different types — a hard TS2300 duplicate-identifier break on every
  // strict-TS consumer, on two of six targets, with no typecheck net at
  // author time. A silent dedup would pick a consumer-visible return type by
  // accident (neither side is obviously the one that should move), so this
  // fails loud instead — mirroring the ROZ127 prop/slot collision precedent.
  // Scope fence (D-05): the emit axis ONLY — the two model-companion sibling
  // shapes (`default<X>`/`on<X>Change` vs a model prop) are deliberately NOT
  // covered here; see propEmitCallbackCollisionValidator.ts.
  PROP_EMIT_CALLBACK_NAME_COLLISION: 'ROZ148', // error — a <props> key equal to the on<Pascal> callback field React/Solid synthesize for a declared emit; both fields land on one props interface with different types (TS2300). Rename the prop or the emit.

  // Quick 260829-cd4 — ROZ149 is the next free code after ROZ148 in the 100
  // semantic-binding cluster (ROZ144 is RETIRED/burned — see the note above
  // ROZ145 — and is never reused). `.planning/notes/class-a-sigil-scoping.md`
  // proved `$portals.<name>` reads the synthesized `portals` closure, which on
  // every target degrades an early call to an inert `{ update(){},
  // dispose(){} }` handle rather than crashing — a SILENT wrong result, not a
  // throw, so nothing before this diagnostic ever warned about it. The
  // Quick 260829-cd4 emitter fix hoists the closure to component scope on
  // react/angular/lit (closing the "dropped entirely" / "wrong scope" failure
  // shapes), but four positions stay wrong on EVERY target even after that
  // fix, because the portal anchor genuinely does not exist yet at those
  // points: <script> Program top level (no enclosing function), a
  // `$computed(...)` body, the `$watch(getter, cb)` GETTER (argument[0] —
  // mirrors ROZ123's $watch-getter verdict), and the four render-time
  // <template> positions (`binding`/`directive` for if/show/text/html, the
  // `r-for` ITERABLE, and a `{{ }}` interpolation). Modeled directly on
  // `refsPreMountValidator.ts` (ROZ123), which solves the identical class of
  // problem for `$refs`. Severity: error, mirroring ROZ123 — a call that can
  // only ever return a no-op handle is never useful to compile silently.
  // Scope fence: computed access `$portals['x']` is ROZ106's concern (same
  // precedent as ROZ123); `@event` handlers, `<listeners>` handlers, the
  // `$watch` CALLBACK (argument[1]), and `$onMount`/`$onUnmount`/`$onUpdate`
  // bodies are DO-NOT-FLAG — they all run post-mount, which is the entire
  // point of the Quick 260829-cd4 emitter fix; re-flagging them here would
  // re-teach the tax that fix removes.
  PORTAL_CALL_BEFORE_MOUNT: 'ROZ149', // error — $portals.<name> evaluated during setup/render (script Program top level, a $computed body, a $watch GETTER, or a template binding/directive/r-for-iterable/interpolation) — the portal anchor does not exist yet, so the call can only ever return an inert { update(){}, dispose(){} } handle. Move the call into $onMount, $onUpdate, a $watch CALLBACK, or an ordinary function body invoked post-mount.

  // Quick 260922-hk4 — ROZ150 is the next free code after ROZ149 in the 100
  // semantic-binding cluster (N-04, HANDOFF-EMITTER.md; owner decision
  // "DIAGNOSTIC ONLY"). A top-level `<script>` statement is setup-once code.
  // On Angular it runs in the constructor (statements) or as a class-field
  // initializer (declarations) — both BEFORE Angular sets inputs, so a
  // `$props.<x>` / `$model.<x>` read there returns the input's DEFAULT. On Lit
  // a top-level declaration initializer is likewise a class field (measured);
  // Lit's statements run in firstUpdated() and are fine. Vue, React, Svelte and
  // Solid are correct. Real instance: EditorDate opened EMPTY on Angular for
  // every row (data-table, fixed at source in 52d279314 — the corpus now has
  // zero such reads). Scope fence: reads inside ANY function body ($onMount,
  // $watch, $computed, helpers, methods) are live and never flagged; template
  // and <listeners> reads are never walked; writes are ROZ200/ROZ203's.
  // Severity: warning, because this is about cross-target PARITY, not
  // validity — a Vue-only author has done nothing wrong. It is not a codegen
  // change because moving setup-once statements to ngOnInit would change WHEN
  // every setup-once statement runs on Angular, library-wide, for a pattern
  // the shipped corpus does not use. See setupOncePropReadValidator.ts.
  SETUP_ONCE_PROP_READ: 'ROZ150', // warning (suppressible) — setup-once <script> code (no enclosing function) reads $props.<x>/$model.<x>; on Angular (and Lit, for a top-level declaration initializer) that runs before consumer-bound inputs arrive, so it sees the default. Read it through a derived function (`const xValue = () => $props.x`) instead.

  // Typed public surface (spec 2026-09-29) — ROZ151..ROZ157.
  EMIT_UNDECLARED: 'ROZ151', // error — <emits> is present and a $emit('x') (in <script>, <template> or <listeners>) names an event it does not declare; <emits> is the complete list. Reported at the $emit call (at the <emits> block only when the call carries no source location).
  EMIT_DECLARED_UNUSED: 'ROZ152', // warning — <emits> declares an event that no $emit call ever fires. Reported at the event's <emits> entry (there is no call to point at).
  SLOT_PARAM_TYPES_UNKNOWN_KEY: 'ROZ153', // error — a <slot :param-types> key is not a param the slot passes (via :params or a scoped attribute).
  SLOT_PARAM_TYPES_INVALID: 'ROZ154', // error — <slot :param-types> must be an object literal whose values are string literals holding TypeScript types, e.g. :param-types="{ row: 'Row<T>', index: 'number' }".
  EXPOSE_SIGNATURE_UNKNOWN_VERB: 'ROZ155', // error — an $expose signature key (second argument) names a verb that the first argument does not expose.
  EXPOSE_SIGNATURES_INVALID: 'ROZ156', // error — the $expose second argument must be an object literal mapping exposed verbs to string-literal TypeScript function types, e.g. $expose({ gotoDate }, { gotoDate: '(date: DateInput) => void' }); it is compile-time only.
  EMIT_PAYLOAD_ARITY: 'ROZ157', // warning — with <emits> present, a $emit call's argument count disagrees with the declaration: arguments passed to an event declared without a payload, no argument for an event that declares one, or more than one payload argument. The typed leaf build can reject the call on some targets while others accept it silently; make the call match the declared payload.
  // Removed-member tombstones (quick 261002-ekf F8) — `name: { removed: '<msg>' }`
  // in <emits> / <props> keeps a removed or renamed member visible to typed
  // React/Solid/Svelte consumers (`<handler>?: never` + `@deprecated <msg>`) with
  // no runtime presence on any target.
  REMOVED_MEMBER_REFERENCED: 'ROZ158', // error — the component itself uses a member it declares removed: $emit('x') of an <emits> tombstone, or a $props.x / $model.x read or write of a <props> tombstone. The tombstone has no runtime presence; fire or read the replacement named in its message instead.
  REMOVED_MEMBER_INVALID: 'ROZ159', // error — a removed-member tombstone is malformed: it must be exactly `{ removed: '<non-empty message>' }` — no payload/docs (<emits>) or type/default/model/required/docs/tsType (<props>) alongside `removed`, and the message must be a non-empty string literal.
  // ROZ160 is the next free code after ROZ159. An aliased / inline / method
  // `$expose` verb is bound to a script binding of its own name (core's
  // expandExposeAliases); when that name is taken, the verb is rejected here
  // instead of being silently dropped by the emitters.
  EXPOSE_ALIAS_NAME_TAKEN: 'ROZ160', // error — $expose({ open: openGated }) / { open: () => … } / { open() {} } where `open` is already a top-level <script> binding; the verb would need a binding of that name. Use the shorthand for the existing binding, or rename one.
  // ROZ161 — an r-for alias named like a <data> key or a prop: every target
  // lowers `$data.x` / `$props.x` to a bare `x`, which the alias shadows, and
  // each resolved the clash differently (all wrong). Rejected instead.
  RFOR_ALIAS_SHADOWS_STATE: 'ROZ161', // error — r-for="open in items" where `open` is a <data> key or a prop; inside the loop `open` and `$data.open` / `$props.open` lower to the same bare name. Rename the alias.
  // ROZ162 — a plain top-level `let` is NOT reactive state on any target (React keeps it in a ref,
  // Vue / Svelte / Solid / Lit / Angular in a plain variable or field): writing it never re-renders
  // the view. It looks like it works on Angular under zone.js, where any in-zone task triggers a
  // change-detection pass, and silently does not on the other five. Declared once, in core, so all
  // six targets report the same thing.
  PLAIN_LET_NOT_REACTIVE: 'ROZ162', // warning — a plain top-level `let` that the <template> reads (directly or through a helper) is written from inside a lifecycle hook, $watch, <listeners> handler or other nested function. A plain script variable is not reactive on any target, so the view does not update when it changes. Declare it in <data> and write $data.x.
  // ROZ163 — a whole-scope slot binding `<template #name="scope">` must be a plain binding name:
  // `$`-prefixed names are Rozie's sigil namespace (`#row="$props"` would shadow the sigil) and a
  // reserved word (`let`, `await`, `arguments`, …) cannot name a parameter in the emitted code.
  SLOT_SCOPE_NAME_INVALID: 'ROZ163', // error — `<template #name="x">` where `x` starts with `$` or is a reserved word; it cannot be the whole-scope binding. Rename it.
  // ROZ164 — `$onUpdate` has no cleanup (Vue's `onUpdated` model, Task 3b): a returned value is
  // ignored on every target. React's `useEffect` and Svelte's `$effect` used to run a returned
  // function as a cleanup while the other four dropped it. Warned only for a statically known
  // function (a function literal); a returned call or identifier is evaluated and ignored, silently.
  UPDATE_CLEANUP_RETURN: 'ROZ164', // warning — $onUpdate(() => { …; return () => teardown() }): $onUpdate does not support a cleanup return, so the function is never called. Return the cleanup from $onMount, or tear down in $onUnmount.
  // ROZ165 — React and Solid name the setter of every `<data>` key and every `model: true` prop
  // `set` + the capitalized name (`log` → `setLog`). A binding with that exact name (another
  // `<data>` key, a model prop, a `$computed`, a ref) is declared twice in their output, while the
  // other four targets compile it. An error on every target keeps the source portable. A top-level
  // `<script>` helper named like a setter is renamed by the emitters and stays ROZ524's internal
  // assertion. ROZ166 is the next free code after ROZ165.
  STATE_SETTER_NAME_COLLISION: 'ROZ165', // error — a `<data>` key, model prop, `$computed` or ref is named like the setter React and Solid generate for another `<data>` key or model prop (`log` + `setLog`), so it would be declared twice there. Rename one of the two.

  // ---- Compile-time correctness errors (Phase 2 Plan 02) — ROZ200..ROZ299 ----
  WRITE_TO_NON_MODEL_PROP: 'ROZ200', // error — SEM-02: $props.foo = … where foo lacks model: true (Phase 2 success criterion 2)
  WRITE_TO_REF: 'ROZ201', // error — $refs.foo = … (refs are read-only DOM-element wrappers)
  RESERVED_IDENTIFIER_COLLISION: 'ROZ202', // error — <data> field or r-for loop var named $el / $props / $data / $refs / $slots / $emit / $event / $attrs / $listeners / $restoreFocus / $model / $expose / $provide / $inject / $clone / $slotted / $snapshot / $classSelector. ($event is the closure-param name for event-handler emits — see emitTemplate's `($event) =>` convention in target-{react,svelte,solid,lit}.) Wired in semantic/validators/reservedIdentifierValidator.ts — keep RESERVED_SIGILS there in sync with this list.
  // 260530: expression-context `++`/`--` on reactive state ($data.<key> or a
  // model:true $props.<key>) where the UpdateExpression's value is CONSUMED
  // (parent is not an ExpressionStatement). Such reads can't be satisfied by a
  // functional-updater setter (the setter returns the NEW value, not the
  // postfix pre-increment value), so the setter-based targets (React/Solid/
  // Angular) would otherwise emit uncompilable code. Statement-context
  // `$data.x++` is fine (lowered through the setter by cb341f12) — only the
  // value-consumed form trips this. Detected by semantic/validators/
  // updateExpressionValidator.ts, wired into analyzeAST so it fires once for
  // both compile() and @rozie/unplugin (both route through lowerToIR).
  UPDATE_EXPRESSION_VALUE_CONSUMED: 'ROZ203', // error — expression-context ++/-- on reactive state isn't lowerable
  // Phase 18 (D-07): a write to `$props.<x>` where `x` IS a `model: true` prop.
  // `$props` is read-only universally (SPEC Req 3) — a model prop is written via
  // the new producer-side `$model.<x>` sigil, never `$props.<x>`. Replaces the
  // old `if (decl.isModel) return;` early-return in propWriteValidator. ROZ200
  // (WRITE_TO_NON_MODEL_PROP) stays unchanged for the non-model case — two
  // distinct author mistakes, two distinct messages. The message names
  // `$model.<x>` as the fix; codeframe + related decl pointer (makeRoz200 shape).
  WRITE_TO_MODEL_PROP_VIA_PROPS: 'ROZ204', // error — $props.<modelProp> = … ; use $model.<x>
  // Phase 18 (D-08): `$model.<x>` where `x` IS a declared prop but lacks
  // `model: true`. `$model`'s valid keys are exactly the model-prop subset of
  // <props> (SPEC Req 4). Emitted from unknownRefValidator's `scope === 'model'`
  // branch; hint: add `model: true` to the prop or use `$data`. Names the prop;
  // codeframe; never throws.
  MODEL_ACCESS_NON_MODEL_PROP: 'ROZ205', // error — $model.<nonModelProp>
  // Phase 19 (D-08): a `<listener>` element placed inside `<template>` instead
  // of the `<listeners>` block. `r-if` on a `<listener>` means conditional
  // attach/detach (not conditional render like a `<template>` `r-if`), so the
  // tag is forbidden in `<template>`. Detected by the dedicated
  // `listenerElementValidator` over `walkTemplateElements` (case-folded so both
  // `<listener>` and PascalCase `<Listener>` trip it, never routed to component
  // resolution). Error severity; never throws. Next free code after ROZ205.
  LISTENER_ELEMENT_MISPLACED: 'ROZ206',
  // Spike-012 R8 — an IN-PLACE mutation of NESTED `$data` state (`$data.obj.field
  // = …`, `$data.arr[i] = …`, `$data.arr.push(…)`) is SILENTLY non-reactive on
  // React/Solid/Angular/Lit: the mutation persists but no re-render fires (React
  // mutates the useState value without a setter; Solid/Angular read a signal then
  // mutate its object; Lit skips requestUpdate). Vue/Svelte work (deep
  // reactivity). Rozie's whole promise is one source → six working targets, so a
  // silent 4/6 break is exactly the footgun to catch. The portable fix — a
  // whole-object-replace of the TOP-LEVEL key (`$data.obj = { ...$data.obj, field:
  // … }`) — lowers to a reactive setter on all six. Three shipped components
  // (DataTable, MapLibre, rete) already discovered this and comply. ROZ207 is the
  // next free code after ROZ206. A real cross-target nested-mutation lowering is
  // backlogged (emitter-hardening); until it lands, fail loud here.
  DATA_NESTED_MUTATION_NOT_REACTIVE: 'ROZ207', // error — an in-place mutation of nested `$data` (member/index write, or a mutating array/Map/Set method). Not reactive on React/Solid/Angular/Lit. Replace the whole top-level value instead: `$data.X = { ...$data.X, key: … }`.

  // Spike-012 R9, SCOPED DOWN by quick 260717-uvl — a member-access `$`-sigil
  // inside a `<data>` block INITIALIZER (`data: { el: $refs.box }`). `$props`/
  // `$data` member reads are now sigil-lowered per target (routed through each
  // target's EXISTING rewriteTemplateExpression — the same machinery already
  // used for `$props.X`/`$data.X` in templates/handlers) and no longer flag.
  // `$refs`/`$slots` are NOT meaningful at `<data>`-initializer time (refs are
  // only safe to read inside `$onMount` per project convention — nothing has
  // mounted yet when the initializer runs) and remain a loud error here. Bare
  // whole-object sigils are ROZ978's concern; this is the member-access
  // complement, which ROZ978 does not cover.
  // ROZ208 is the next free code after ROZ207 in the 200 reactive-state cluster.
  DATA_INIT_SIGIL_NOT_LOWERED: 'ROZ208', // error — a `$refs`/`$slots` member access inside a `<data>` initializer. Neither is meaningful at init time (nothing has mounted yet). Seed from `$refs` in `$onMount` instead: `$onMount(() => { $data.x = $refs.y })`.
  // Quick 260803-ibt WR-03 — an `$emit` event name that cannot lower to a
  // valid JS identifier. Emit names flow into a per-target destructure
  // pattern (`const { on<Name>: handler, ...rest } = $props`) and a `void
  // on<Name>;` statement (React's handler-fallthrough skip list). A
  // colon-bearing name (`$emit('update:foo')` — the Vue two-way-binding
  // convention, which Rozie does NOT special-case; two-way binding is
  // `model: true` props, verified against
  // `collectors/collectScriptDecls.ts:344` and `react/emitScript.ts` before
  // this code was added) produces VALID JS that SILENTLY RENAMES
  // (`{ onUpdate:foo }` destructures `onUpdate` into local `foo`); a
  // dot-bearing name (`$emit('a.b')`) produces a SyntaxError. Constrained to
  // `/^[a-zA-Z][a-zA-Z0-9_-]*$/` (kebab-case and snake_case both legal — the
  // charset used by every existing `packages/ui/*` family emit name).
  // ROZ209 confirmed free repo-wide before use (next free code after ROZ208
  // in the 200 reactive-state cluster — a semantic-charset check, not a
  // reactive-state check, but ROZ209..ROZ298 was the first open gap at plan
  // time and this cluster's numbering is sequential-allocation, not
  // topically partitioned beyond the 100/200/300 severity bands).
  EMIT_NAME_INVALID_IDENTIFIER: 'ROZ209', // error — an `$emit` event name that is not `/^[a-zA-Z][a-zA-Z0-9_-]*$/` (e.g. `update:foo`, `a.b`). Cannot lower to a safe destructure/void-statement target on every emit-consuming code path. Use a `model: true` prop for two-way binding instead of Vue's `update:x` convention.

  // ROZ210 confirmed free repo-wide before use (next free code after ROZ209).
  // Quick 260808-iyh (D5) — a `<slot>` whose `name` is the reserved
  // unnamed-slot key. `portalKey()` (ir/types.ts) and every per-target
  // emitter's unnamed-slot member sentinel (`emitSlotDecl.ts`'s
  // `authoredKey`, `collectSlottedReads.ts`) use the literal string
  // `'default'` to address the UNNAMED slot — the same key the D4 `$slotted`
  // member sigil uses. A `<slot name="default">` collides with that
  // sentinel at the emitter layer. Rename the slot, or drop the `name`
  // attribute entirely to author an unnamed slot.
  RESERVED_SLOT_NAME: 'ROZ210', // error — <slot name="default"> collides with the unnamed-slot sentinel key the emitters use; rename the slot or drop the name attribute

  // ---- Warnings (Phase 2 Plan 02) — ROZ300..ROZ399 ----
  RFOR_MISSING_KEY: 'ROZ300', // warning — SEM-03: r-for without :key
  RFOR_KEY_IS_LOOP_VARIABLE: 'ROZ301', // warning — SEM-03: :key="index" / :key="item" (loop var)
  RFOR_KEY_IS_NON_PRIMITIVE: 'ROZ302', // warning — :key="someObj" (Pitfall 6 secondary case)
  /** @deprecated placeholder — accessibility lint warnings deferred per CONTEXT.md A7. */
  RIF_ACCESSIBILITY_PLACEHOLDER: 'ROZ303', // RESERVED — not emitted in Phase 2 (deferred per A7)
  TEMPLATE_FOR_EMPTY_BODY: 'ROZ304', // warning — `<template r-for>` with no children (empty loop body; produces no output, and broke React/Solid emit before the guard)

  // ---- @rozie/unplugin configuration errors (Phase 3 D-52) — ROZ400..ROZ419 ----
  UNPLUGIN_TARGET_REQUIRED: 'ROZ400', // error — D-49: target option missing
  UNPLUGIN_TARGET_UNKNOWN: 'ROZ401', // error — target value not in 'vue'|'react'|'svelte'|'angular'
  UNPLUGIN_TARGET_NOT_YET_SUPPORTED: 'ROZ402', // error — Phase 3 only ships 'vue'; react/svelte/angular ROZ402 until later phases
  UNPLUGIN_PEER_DEP_MISSING: 'ROZ403', // reserved — never emitted; allocated for: @rozie/runtime-vue or @vitejs/plugin-vue not resolvable (Pitfall 8)
  UNPLUGIN_PLUGIN_CHAIN_MISORDER: 'ROZ404', // reserved — never emitted; allocated for: detected vite-plugin-vue lacking; D-25 chain broken
  UNPLUGIN_ANGULAR_OPTIONS_INVALID: 'ROZ405', // error — Phase 23 — malformed `angular` config shape (e.g. angular.cva not boolean); thrown at factory-call time before Vite hooks (T-23-04-OPT)
  UNPLUGIN_SOLID_OPTIONS_INVALID: 'ROZ406', // error — quick 261216-51e — malformed `solid` per-target option (non-object `solid`, or `styleTarget` not 'head' or 'root'); thrown at plugin construction by @rozie/unplugin and @rozie/babel-plugin

  // ---- @rozie/target-vue lowering errors (Phase 3 D-52) — ROZ420..ROZ449 ----
  // (Reserved as safety net per CONTEXT D-52 — none anticipated for v1.)
  TARGET_VUE_RESERVED: 'ROZ420', // error — internal-invariant placeholder; the Vue emitter reports this only on internal-invariant violation
  TARGET_VUE_RHTML_WITH_CHILDREN: 'ROZ421', // error — r-html via v-html cannot coexist with children; mirrors ROZ620/721

  // ---- Phase 3 emitter warnings — ROZ450..ROZ499 (Phase 7 hardening) ----

  // ---- @rozie/unplugin Solid-branch + @rozie/target-solid errors (Phase 06.3 — D-140 amended) — ROZ810..ROZ812 ----
  // NOTE: D-140 originally claimed ROZ800..ROZ829 but ROZ800/ROZ801 are already
  // allocated to Phase 6 compile() errors and ROZ850 is allocated to
  // CLI_INVALID_TARGET. Phase 06.3 codes use the unclaimed sub-range
  // ROZ810..ROZ819 for Solid; ROZ812 reserved for runtime-solid warnings.
  UNPLUGIN_SOLID_PEER_DEP_MISSING: 'ROZ810', // error — vite-plugin-solid not resolvable from cwd (D-139)
  UNPLUGIN_SOLID_DEP_MISSING: 'ROZ811', // error — solid-js (^1.8) not resolvable from cwd (D-139)
  // ---- @rozie/runtime-solid warnings (Phase 06.3) — ROZ812 ----
  RUNTIME_SOLID_CONTROLLABLE_MODE_FLIP: 'ROZ812', // warning — D-135 — createControllableSignal detected parent flipping controlled/uncontrolled mid-lifecycle
  // ---- @rozie/target-solid lowering errors (Phase 07.1) — ROZ813..ROZ819 ----
  TARGET_SOLID_RESERVED: 'ROZ813', // error — internal-invariant placeholder; the Solid emitter raises this when a modifier has no solid() hook (a few reuse sites — r-html-with-children, the $el-listener fallback — emit at warning severity)

  // ---- @rozie/unplugin React-branch configuration errors (Phase 4 D-63) — ROZ500..ROZ519 ----
  UNPLUGIN_REACT_PEER_DEP_MISSING: 'ROZ500', // error — D-59: neither @vitejs/plugin-react nor @vitejs/plugin-react-swc installed (Pitfall 9)
  UNPLUGIN_REACT_DEP_MISSING: 'ROZ501', // error — react peer dep not resolvable
  UNPLUGIN_REACT_PLUGIN_CHAIN_MISORDER: 'ROZ502', // error — detected plugin-react/swc lacking; D-58 chain broken (no enforce: 'pre' on @rozie/unplugin)

  // ---- @rozie/target-react lowering errors (Phase 4 D-63) — ROZ520..ROZ549 ----
  TARGET_REACT_RHTML_WITH_CHILDREN: 'ROZ520', // warning — r-html with children — React's dangerouslySetInnerHTML can't coexist with children, children dropped (Pitfall 10); NOTE: also reused by React emit-path internal-invariant/modifier failures at error severity
  TARGET_REACT_NESTED_STATE_MUTATION: 'ROZ521', // warning — Pitfall 7 — $data.foo.bar = 'x' nested member writes; v1 warns + leaves AST unchanged
  TARGET_REACT_MODULE_LET_AUTO_HOISTED: 'ROZ522', // info — Pitfall 3/8 — module-scoped `let X` referenced from LifecycleHook setup auto-hoisted to useRef
  TARGET_REACT_MODULE_LET_UNHOISTABLE: 'ROZ523', // error — Pitfall 3/8 — module-scoped `let X` referenced too indirectly to safely auto-hoist; user must refactor
  TARGET_REACT_SETTER_NAME_COLLISION: 'ROZ524', // error — Phase 07.7 — user-defined function `set<X>` collides with auto-generated useState/useControllableState setter `setX` for state/model prop X; emits "already declared" + infinite recursion when `$data.X = v` rewrites to `setX(v)` inside the same-named user wrapper

  // ---- @rozie/runtime-react warnings (Phase 4 D-63) — ROZ550..ROZ579 ----
  RUNTIME_REACT_CONTROLLABLE_MODE_FLIP: 'ROZ550', // warning — D-57 — useControllableState detected parent flipping controlled/uncontrolled mid-lifecycle

  // ---- ROZ580..ROZ599 reserved for Phase 7 hardening ----

  // ---- @rozie/unplugin Svelte-branch + @rozie/target-svelte errors (Phase 5) — ROZ600..ROZ649 ----
  UNPLUGIN_SVELTE_PEER_DEP_MISSING: 'ROZ600', // error — @sveltejs/vite-plugin-svelte not resolvable from cwd
  UNPLUGIN_SVELTE_DEP_MISSING: 'ROZ601', // error — svelte itself (^5) not resolvable from cwd
  UNPLUGIN_SVELTE_PLUGIN_CHAIN_MISORDER: 'ROZ602', // RESERVED — enforce:'pre' guarantees this; placeholder for future
  TARGET_SVELTE_RHTML_WITH_CHILDREN: 'ROZ620', // error — r-html with children; mirrors Vue/React Pitfall 10
  TARGET_SVELTE_RESERVED: 'ROZ621', // error — internal-invariant placeholder; mirrors TARGET_VUE_RESERVED (one reuse site — the $el-listener fallback — emits at warning severity)

  // ---- @rozie/runtime-svelte warnings (Phase 5) — ROZ650..ROZ699 (RESERVED for v2 helpers) ----

  // ---- @rozie/unplugin Angular-branch + @rozie/target-angular errors (Phase 5 D-72) — ROZ700..ROZ749 ----
  UNPLUGIN_ANGULAR_PEER_DEP_MISSING: 'ROZ700', // error — @analogjs/vite-plugin-angular not resolvable from cwd (D-72)
  UNPLUGIN_ANGULAR_DEP_MISSING: 'ROZ701', // error — @angular/core (^17) not resolvable
  UNPLUGIN_ANGULAR_VITE_VERSION_TOO_LOW: 'ROZ702', // error — analogjs requires Vite ^6 (RESEARCH OQ6)
  UNPLUGIN_ANGULAR_PLUGIN_CHAIN_MISORDER: 'ROZ703', // reserved — never emitted; enforce:'pre' guarantees this
  TARGET_ANGULAR_RFOR_MISSING_KEY: 'ROZ720', // error — Angular @for REQUIRES track expression (Pitfall 3); upgrades the ROZ300 r-for-missing-:key warning to an error on the Angular target
  TARGET_ANGULAR_RHTML_WITH_CHILDREN: 'ROZ721', // error — r-html via [innerHTML] cannot coexist with children
  TARGET_ANGULAR_RESERVED: 'ROZ722', // error — internal-invariant placeholder (one reuse site — the $el-listener fallback — emits at warning severity)
  TARGET_ANGULAR_LOOP_GUARD_HOIST: 'ROZ723', // error — an early-return event modifier (.self / key-filter) inside an r-for loop references the loop variable — Angular hoists the guard to a class-field arrow that cannot capture loop-scoped bindings
  TARGET_ANGULAR_DUPLICATE_STATIC_SLOT_KEY: 'ROZ724', // error — two static-literal slot fills on one producer tag resolve to the same key (Phase 80 D-08; Angular-emitter-local, not a core IR validation — the object/snippet fill shape used by React/Solid/Svelte/Vue/Lit makes this construct legal and unimplicated on those targets)
  TARGET_ANGULAR_TEMPLATE_SCRIPT_REMOVED: 'ROZ725', // warning — a <script> element written inside the <template>: Angular's template compiler removes every <script> from a component template (a framework security rule), so it is not rendered on the angular target; the other five targets render it

  // ---- @rozie/runtime-angular warnings (Phase 80, opening the band reserved by Phase 5) — ROZ750..ROZ799 ----
  RUNTIME_ANGULAR_DUPLICATE_SLOT_KEY_WARNING: 'ROZ750', // warning — ngDevMode-guarded dev-mode runtime duplicate keyed-fill collision; last fill (in content-query/document order) wins (Phase 80 D-08)

  // ---- Phase 6 (ROZ800..ROZ899) — D-96 sub-ranges =====
  //   ROZ800..ROZ819 — @rozie/core compile() public-API errors
  //   ROZ820..ROZ849 — @rozie/babel-plugin (Plan 06-04)
  //   ROZ850..ROZ879 — @rozie/cli argv + filesystem errors (Plan 06-03)
  //   ROZ880..ROZ899 — .d.ts emission errors (Plan 06-02)
  COMPILE_INVALID_TARGET: 'ROZ800', // error — unknown target token in opts.target
  COMPILE_INVALID_OPT_COMBO: 'ROZ801', // reserved — disallowed opts combination
  // ---- @rozie/babel-plugin (Plan 06-04) — ROZ820..ROZ829 ----
  BABEL_PLUGIN_INVALID_TARGET: 'ROZ820', // error — missing or invalid `target` option (vue|react|svelte|angular required)
  BABEL_PLUGIN_NO_FILENAME: 'ROZ821', // error — cannot resolve relative .rozie path without state.filename / file.opts.filename
  BABEL_PLUGIN_COMPILE_ERROR: 'ROZ822', // compile() returned severity:'error' diagnostics during sibling write
  BABEL_PLUGIN_SIBLING_WRITE_FAIL: 'ROZ823', // error — fs writeFileSync failed when emitting sibling .{ext}/.d.ts/.module.css/.global.css
  BABEL_PLUGIN_UNRESOLVED_SPECIFIER: 'ROZ824', // error — a package .rozie import, or a <components> child the babel plugin compiles, did not resolve and no importer-relative file exists
  BABEL_PLUGIN_NODE_MODULES_SOURCE: 'ROZ825', // error — a .rozie the babel plugin would compile resolves to a real path inside node_modules; it does not write compiled siblings into installed packages
  // ROZ826..ROZ829 reserved for future @rozie/babel-plugin needs (ROZ830..ROZ849 reallocated to Lit per D-LIT-19)
  // ---- @rozie/unplugin Lit-branch + @rozie/target-lit + @rozie/runtime-lit (Phase 06.4 — D-LIT-19 Option A) — ROZ830..ROZ849 ----
  // NOTE: This block sits inside the broader ROZ820..ROZ849 babel-plugin reserved range from Phase 6.
  // Babel-plugin currently uses ROZ820..ROZ825; ROZ826..ROZ829 stay reserved for future babel-plugin needs.
  // ROZ830..ROZ849 is hereby reallocated for Lit. The 850-range CLI block is untouched.
  UNPLUGIN_LIT_PEER_DEP_MISSING: 'ROZ830', // error — lit (^3.2) not resolvable from cwd
  UNPLUGIN_LIT_SIGNALS_PEER_DEP_MISSING: 'ROZ831', // error — @lit-labs/preact-signals (^1) not resolvable from cwd
  // ---- @rozie/target-lit lowering errors (Phase 07.1) — ROZ832..ROZ839 ----
  TARGET_LIT_RESERVED: 'ROZ832', // error — internal-invariant placeholder; the Lit emitter raises this when a modifier has no lit() hook (one reuse site emits at warning severity)
  TARGET_LIT_RHTML_WITH_CHILDREN: 'ROZ833', // error — r-html via unsafeHTML cannot coexist with children; mirrors ROZ620/721
  // ROZ834..ROZ839 reserved for future Lit-emitter diagnostics
  RUNTIME_LIT_CONTROLLABLE_MODE_FLIP: 'ROZ840', // createLitControllableProperty parent-flip warning (D-LIT-10)
  // ROZ841..ROZ849 reserved for future @rozie/runtime-lit warnings
  // ---- @rozie/cli argv parsing + filesystem errors (Plan 06-03) — ROZ850..ROZ879 ----
  CLI_INVALID_TARGET: 'ROZ850', // error — unknown --target token (commander InvalidArgumentError)
  CLI_MISSING_INPUT: 'ROZ851', // error — no .rozie files matched after expandInputs
  CLI_OUT_REQUIRED: 'ROZ852', // error — --out required for multiple inputs or multiple targets
  CLI_NULL_BYTE_INPUT: 'ROZ853', // error — null-byte injection in input arg (carries forward unplugin/transform.ts:235-237)
  CLI_NON_ROZIE_INPUT: 'ROZ854', // error — file input that doesn't end with .rozie
  CLI_REACT_REQUIRES_OUT_DIR: 'ROZ855', // error — target=react with no --out — sidecars (.d.ts/.module.css/.global.css) cannot stream to stdout
  // ROZ856..ROZ879 reserved for future @rozie/cli needs
  // ROZ880..ROZ899 reserved for .d.ts emitter (Plan 06-02)

  // ---- Phase 06.1 source-map composition (D-111) — ROZ900..ROZ919 ----
  // ROZ900..ROZ909: composeMaps errors (malformed child map, mismatched offsets, @ampproject/remapping failures)
  SOURCEMAP_COMPOSE_FAILED: 'ROZ900', // reserved — never emitted; allocated for: composeMaps() threw or returned null
  SOURCEMAP_CHILD_MAP_MALFORMED: 'ROZ901', // reserved — never emitted; allocated for: child map missing required Source Map v3 fields
  SOURCEMAP_OFFSET_OUT_OF_RANGE: 'ROZ902', // reserved — never emitted; allocated for: ChildMap.outputOffset exceeds shellMs output length
  SOURCEMAP_REMAPPING_THREW: 'ROZ903', // reserved — never emitted; allocated for: @ampproject/remapping internal error
  // ROZ910..ROZ919: emit-time position-anchoring failures
  SOURCEMAP_AST_NODE_MISSING_LOC: 'ROZ910', // reserved — never emitted; allocated for: synthesized AST node lacks loc; falls back to nearest segment (D-104/D-106)
  SOURCEMAP_PARSER_OFFSET_INVALID: 'ROZ911', // reserved — never emitted; allocated for: @babel/parser startLine/startColumn validation failed

  // ---- Phase 06.2 component composition (D-123 sub-allocation) — ROZ920..ROZ939 ----
  // D-123 reserves ROZ920..ROZ939 for the <components> block + composition
  // diagnostics. ROZ920..ROZ924 are the 5 core composition codes; ROZ925..928
  // are per-primitive escape-hatch sub-codes resolving Open Question §2 from
  // RESEARCH.md (per-primitive hint messages provide better DX than a flat
  // ROZ920). ROZ929..ROZ939 reserved for future ROZ-COMP needs.
  UNKNOWN_COMPONENT: 'ROZ920', // error — PascalCase tag matches neither outer name nor <components> entry
  NON_ROZIE_IMPORT_PATH: 'ROZ921', // error — <components> entry value is not a `.rozie` string literal
  LOWERCASE_LIKELY_TYPO: 'ROZ922', // warning: <counter> when Counter is declared
  DUPLICATE_COMPONENT_IMPORT_PATH: 'ROZ923', // warning: two <components> entries point at the same .rozie path
  UNUSED_COMPONENT_ENTRY: 'ROZ924', // warning: declared <components> entry never used in template
  // D-124 — per-primitive escape-hatch sub-codes (4 sub-codes, framework-specific hints)
  ESCAPE_HATCH_REACT_SUSPENSE: 'ROZ925', // error — <Suspense> — use React directly
  ESCAPE_HATCH_VUE_TELEPORT: 'ROZ926', // error — <Teleport> — use Vue directly
  ESCAPE_HATCH_NG_CONTAINER: 'ROZ927', // error — <ng-container> — use Angular directly
  ESCAPE_HATCH_SVELTE_FRAGMENT: 'ROZ928', // error — <svelte:fragment> — use Svelte directly
  // ROZ929..ROZ939 reserved for future ROZ-COMP needs

  // ---- Phase 07.2 consumer-side slot fills (D-08 sub-allocation) — ROZ940..ROZ959 ----
  // ROZ940..ROZ947 are the 8 core consumer-side codes per CONTEXT.md D-08.
  // ROZ948..ROZ959 reserved for surface-derived codes that emerge from the
  // Wave-1/Wave-2 per-target emitters or the dogfood gate.
  DUPLICATE_DEFAULT_FILL: 'ROZ940', // error — locked in SPEC.md R3; loose children + explicit <template #default>
  UNKNOWN_SLOT_NAME: 'ROZ941', // warn  — consumer fills a slot the producer doesn't declare (typo catch)
  DUPLICATE_NAMED_FILL: 'ROZ942', // error — two sibling <template #header> directives
  REPROJECTION_UNDECLARED_WRAPPER_SLOT: 'ROZ943', // error — wrapper forwards a slot it doesn't itself declare
  REPROJECTION_UNDECLARED_INNER_SLOT: 'ROZ944', // warn  — wrapper forwards into a slot the inner producer doesn't declare
  CROSS_PACKAGE_LOOKUP_FAILED: 'ROZ945', // error — npm/relative resolution of a <components> importPath returns null
  DYNAMIC_NAME_EXPRESSION_INVALID: 'ROZ946', // error — `<template #[expr]>` bracketed text fails to parse as a JS expression
  SCOPED_PARAM_MISMATCH: 'ROZ947', // error — D-09 — consumer destructures a param the producer SlotDecl.params doesn't declare
  SCOPED_PARAMS_ALL_DROPPED: 'ROZ948', // warn  — scoped-params destructure had properties but none resolved to simple bindings (e.g. spread, computed keys, rename)

  // ---- Phase 07.3 consumer-side two-way binding — ROZ949..ROZ951 ----
  // Per 07.3-SPEC.md §Diagnostic Code Assignments: ROZ949 is the next free
  // code after the 07.2 cleanup that registered ROZ948 (ROADMAP working-list
  // mentioned ROZ950 but predated that cleanup; SPEC.md is authoritative).
  TWO_WAY_PROP_NOT_MODEL: 'ROZ949', // error — r-model:prop= where producer prop lacks model:true (dual-frame: consumer site + producer decl)
  TWO_WAY_ARG_OR_TARGET_INVALID: 'ROZ950', // error — r-model: with empty arg (`r-model:=`), OR applied to non-component HTML tag (`<div r-model:foo=`)
  TWO_WAY_LHS_NOT_WRITABLE: 'ROZ951', // error — RHS not a writable lvalue per 07.3-CONTEXT D-03 permissive rule (literal/ternary/call/$computed)
  TWO_WAY_DIRECTIVE_TYPO: 'ROZ952', // error — colon-form directive `r-<base>:<arg>` whose `<base>` is a Levenshtein near-miss of `model` (e.g. `r-modle:open`); `model` is the only directive taking a colon argument, so the typo'd directive would otherwise be silently dropped. did-you-mean suggests `r-model:<arg>`.

  // ---- Phase 11 r-match construct — ROZ953..ROZ959 ----
  // The switch-style `r-match` / `r-case` / `r-default` trio. Six error
  // conditions + one warning, all detected inline in the lowerTemplate
  // match-grouping pass (D-05) and collected-not-thrown.
  MATCH_EMPTY_DISCRIMINANT: 'ROZ953', // error — r-match host with no value (`<template r-match>` / `<template r-match="">`)
  MATCH_STRAY_CHILD: 'ROZ954', // error — r-match host child that is neither r-case nor r-default
  MATCH_CASE_NO_VALUE: 'ROZ955', // error — valueless r-case (hint: did you mean r-default?)
  MATCH_CASE_WITH_FOR: 'ROZ956', // error — r-case + r-for on the same element
  MATCH_DEFAULT_NOT_LAST: 'ROZ957', // error — r-default is not the last branch of the match
  MATCH_MULTIPLE_DEFAULT: 'ROZ958', // error — more than one r-default in a single r-match
  MATCH_DUPLICATE_CASE: 'ROZ959', // warning — duplicate literal r-case value (first occurrence wins, like `switch`)

  // ---- Phase 12 r-model modifiers — ROZ960..ROZ964 ----
  // The r-model modifier chain: an unknown / misused modifier is a hard
  // error, never a silent drop. All four are detected inline in the
  // lowerTemplate r-model branch (collected-not-thrown), parallel to where
  // event modifiers resolve.
  RMODEL_UNKNOWN_MODIFIER: 'ROZ960', // error — unknown r-model modifier (did-you-mean among model modifiers)
  RMODEL_EVENT_MODIFIER_MISUSED: 'ROZ961', // error — a valid event modifier used on r-model
  DIRECTIVE_TAKES_NO_MODIFIERS: 'ROZ962', // error — modifier on r-if/r-for/r-show/r-html/r-text
  RMODEL_BUILTIN_ON_TWO_WAY: 'ROZ963', // error — built-in r-model modifier on consumer-side r-model:propName
  // CR-01 (12-REVIEW) — a value-transform modifier (.number/.trim/custom) on a
  // checkbox/radio r-model has no effect: the bound value is a boolean
  // `checked` (checkbox) or a fixed `value` string chosen by the input, not a
  // user-typed string the transform could coerce. Phase 12's whole purpose is
  // killing silent drops, so this is a warning emitted at per-target emit
  // time (the React/Solid checkbox/radio branches) rather than a silent
  // discard. `.lazy` is exempt — `change` is already the checkbox/radio
  // commit event, so `.lazy` is a genuine no-op there, not a dropped intent.
  RMODEL_MODIFIER_NOT_APPLICABLE: 'ROZ964', // warning — value-transform modifier on a checkbox/radio r-model

  // ---- Phase 13 $classSelector — ROZ965..ROZ967 ----
  // The `$classSelector('<class>')` compile-time helper lowers a class name to
  // a CSS selector matching the class as it actually renders (literal `.grip`
  // on five targets, runtime `"." + styles.grip` on React). Three validation
  // rules guard the argument; all three are hard errors detected by the
  // IR-level `validateClassSelector` validator (collected-not-thrown), wired
  // into `lowerToIR` so they fire for both `compile()` and `@rozie/unplugin`.
  // `ROZ964` is the verified current highest (Phase 12 RMODEL fix) — these do
  // NOT collide.
  CLASS_SELECTOR_ARG_NOT_LITERAL: 'ROZ965', // error — R3: $classSelector argument is not a string literal
  CLASS_SELECTOR_UNKNOWN_CLASS: 'ROZ966', // error — R4: class not declared in the component's <style> scope; did-you-mean hint
  CLASS_SELECTOR_INVALID_TOKEN: 'ROZ967', // error — R5: multi-token / dotted / combinator / `#` argument (fails the bare-class-token regex)
  // React emit-config error: the React lowering of `$classSelector` emits a
  // runtime `"." + styles.<class>` expression, but `emitReact` only emits the
  // `styles` CSS-Modules import when `opts.source` is supplied (it needs the
  // raw source to slice rule bodies). On the back-compat no-`source` emit path
  // the lowering would reference an unimported `styles`, so emitReact refuses
  // and reports this instead of producing a dangling reference.
  CLASS_SELECTOR_REACT_NO_SOURCE: 'ROZ968', // retired (Phase 25) — formerly fired when $classSelector was used in a React emit without opts.source. React now emits plain attribute-scoped CSS with no `styles` import, so the guard no longer fires; the code is retained (never reused) for public-API stability.

  // ---- Phase 14 attribute fallthrough — ROZ969..ROZ971 ----
  // Cross-framework attribute fallthrough: the `r-bind="<expr>"` bare-spread
  // form, the `$attrs` magic accessor, and `<rozie inherit-attrs>` auto-
  // fallthrough. `ROZ968` (Phase 13 $classSelector) was the highest assigned
  // code when this cluster was added — these do NOT collide. (The registry has
  // since grown past it; e.g. ROZ978 for Phase 26 bare-sigil rejection.)
  R_BIND_COLON_FORM: 'ROZ969', // error — R1: `r-bind:foo="x"` colon form is not supported (use the `:foo` shorthand or the bare-spread `r-bind="obj"`)
  ATTR_FALLTHROUGH_MULTI_ROOT: 'ROZ970', // error — R8: a multi-root template with auto-fallthrough enabled has no single root to receive inherited attributes
  ATTR_DOUBLE_APPLY: 'ROZ971', // warning — R9: `$attrs` referenced (e.g. via `r-bind="$attrs"`) while auto-fallthrough is still on — attributes would be applied twice

  // ---- Phase 15 listener fallthrough — ROZ972..ROZ974 ----
  // Cross-framework listener fallthrough: the `r-on="<expr>"` object-spread
  // form, the `$listeners` magic accessor, and `<rozie inherit-listeners>`
  // auto-fallthrough. `ROZ971` is the verified current highest (Phase 14
  // ATTR_DOUBLE_APPLY) — these do NOT collide. ROZ973/ROZ974 are deliberately
  // SEPARATE codes from their Phase 14 attribute-side analogues (ROZ970 /
  // ROZ971) per SPEC R8/R9: the two checks are INDEPENDENT — a multi-root
  // component with `inherit-attrs="false"` but default `inherit-listeners`
  // produces ROZ973 (not ROZ970), and vice versa.
  R_ON_COLON_FORM: 'ROZ972', // error — R1: `r-on:click="x"` colon form is not supported (use the single-event `@click` syntax or the bare object-spread `r-on="{ click: fn }"`)
  LISTENER_FALLTHROUGH_MULTI_ROOT: 'ROZ973', // error — R8: a multi-root template with auto-listener-fallthrough enabled has no single root to receive inherited listeners (INDEPENDENT of ROZ970)
  LISTENER_DOUBLE_APPLY: 'ROZ974', // warning — R9: `$listeners` referenced (e.g. via `r-on="$listeners"`) while auto-listener-fallthrough is still on — listeners would be applied twice (INDEPENDENT of ROZ971)

  // ---- Phase 16 $restoreFocus — ROZ975..ROZ976 ----
  // The `$restoreFocus(selector, idx)` sigil restores focus to a keyed-list row
  // after a state mutation that reorders the list. The validator (modeled after
  // validateClassSelector) enforces literal-selector + arity rules at compile
  // time, wired into `lowerToIR` so both `compile()` and `@rozie/unplugin`
  // catch errors. SPEC R9/R10.
  RESTORE_FOCUS_NON_LITERAL_SELECTOR: 'ROZ975', // error — SPEC R9: $restoreFocus first arg is not a string literal
  RESTORE_FOCUS_BAD_ARITY: 'ROZ976', // error — SPEC R9: $restoreFocus called with wrong number of arguments

  // ---- compile() empty-code guard — ROZ977 ----
  // Fail-loud sentinel for the "silent compile failure" anti-pattern: if
  // `compile()` is about to return `code: ''` with NO error-level diagnostics
  // already in the bag, emit this code so consumers see an explicit signal
  // instead of an empty string. The trigger surfaced in 260526-uj3: a parser
  // bug silently dropped a required block, downstream emit produced empty
  // output, and the failure was invisible until the docs build crashed with
  // a generic ROZ500. This is the safety net.
  COMPILE_EMPTY_CODE_NO_DIAGNOSTICS: 'ROZ977', // error — internal: compile() emit produced empty code with no error diagnostics (parser/lowerer/emitter internal failure)

  // ---- Phase 26 bare-sigil rejection — ROZ978 ----
  // A bare whole-object `$props`/`$data`/`$refs`/`$slots` identifier (NOT a
  // member access like `$data.columns`, and NOT `$attrs`/`$listeners` whose
  // whole-object fallthrough use is legitimate) has no portable representation
  // in v1. Six targets diverge inconsistently today (Svelte hard build-error,
  // React/Solid/Lit runtime "not defined", Angular empty render, Vue renders).
  // One shared pre-IR semantic validator (always-on, independent of the
  // safeInterpolation flag — D-14) replaces that with a uniform compile error +
  // a member-access hint. SPEC-5, extended by CONTEXT D-04/D-05.
  BARE_OBJECT_SIGIL: 'ROZ978', // error — bare $props/$data/$refs/$slots used as a whole-object value (not a member access). No portable representation in v1.

  // ---- Phase 37 $portals.default — ROZ979 ----
  // A component declares BOTH a DEFAULT portal slot (`<slot portal />`, whose
  // effective portal key is the reserved string `"default"` per `portalKey()`)
  // AND a slot literally `name="default"`. Both would key the SAME `$portals`
  // closure entry (`$portals.default`), so one silently shadows the other — a
  // collision invisible at compile time. `"default"` is RESERVED as the
  // default-portal key, so the literal `name="default"` slot is forbidden when a
  // default portal slot is present. Detected by the IR-level
  // `validateDefaultPortalCollision` validator (collected-not-thrown, D-08),
  // wired into `lowerToIR` so it fires for BOTH `compile()` AND `@rozie/unplugin`.
  // Error severity; dual code-frame (primary at the `name="default"` slot,
  // `related[]` at the default portal slot). Remediation: rename the
  // `name="default"` slot. Mirrors ROZ127 (validateSlotPropCollision). ROZ979 is
  // the next free code after ROZ978.
  DEFAULT_PORTAL_NAME_RESERVED: 'ROZ979', // error — a default portal slot (`<slot portal />`) and a slot `name="default"` both key `$portals.default`; "default" is the reserved default-portal key.

  // NOTE: ROZ980 (RFOR_SLOT_NAME_COLLISION) was RETIRED. The r-for-loop-var ==
  // slot-name collision is now AUTO-FIXED in the Svelte emitter (rename the
  // emitter-generated snippet binding to `<name>$$slot`) rather than warned —
  // see packages/core/src/ir/findRForSlotNameCollisions.ts (the pure detector)
  // and @rozie/target-svelte (emitScript/emitSlotInvocation). ROZ980 is BURNED
  // and never reused (codes never renumber); the next free code is ROZ981.

  // Phase 61 (Half B, SC-1) — a RUNTIME-ONLY public-contract collision in the
  // 970 r-for/slot family: a Svelte case where a public identifier collapses at
  // runtime with NO typecheck net (svelte-check + the leaf dts-emit both pass).
  // The two shapes: (a) a `<template #X>` slot-PARAM that shadows an enclosing
  // `{#each … as X}` loop var (the `#body` slot-param variant that
  // `findRForSlotNameCollisions` does NOT auto-fix), and (b) an emit-name
  // NORMALIZATION collapse — two emits differing only by case/hyphens
  // (`fooBar` + `foo-bar`) both lower to the same `on`-prefixed callback prop in
  // the unified Svelte 5 `$props()` destructure. Both reach production because
  // no Svelte gate body-typechecks. Error severity, did-you-mean. Lives in the
  // 970-cluster (r-for/slot family) alongside the retired ROZ980. ROZ981 is the
  // next free code after the BURNED ROZ980.
  RUNTIME_ONLY_NAME_COLLISION: 'ROZ981', // error — a runtime-only public-contract collision with no typecheck net (Svelte slot-param shadows an r-for loop var, or two emits normalize to one callback prop). Rename one.

  // ---- Phase 71 r-keynav — ROZ982..ROZ987 ----
  // The compiler-owned keyboard-navigation primitive (SPEC.md). Plan 71-02
  // Task 1 (parser/lowerer front-end) claims ROZ982; Task 2
  // (resolveKeynavGroups, the whole-component association pass) claims
  // ROZ983..ROZ987. ROZ982 is the next free code after ROZ981.
  KEYNAV_UNKNOWN_MODIFIER: 'ROZ982', // error — unknown r-keynav modifier (did-you-mean among .vertical/.horizontal/.both/.loop/.typeahead/.skipdisabled/.grid)
  KEYNAV_NO_ITEMS: 'ROZ983', // error — r-keynav root has no associated r-keynav-item in the component
  KEYNAV_ORPHAN_ITEM: 'ROZ984', // error — r-keynav-item with no enclosing r-keynav root (ancestor-containment wording, reworded Phase 77 — see ROZ996)
  KEYNAV_BAD_FOCUS_MODEL: 'ROZ985', // error — missing/unrecognized r-keynav focus-model argument (valid: tabindex, activedescendant)
  // RETIRED Phase 77 (SPEC.md §6/§8, plan 77-02 Task 3) — multiple r-keynav
  // roots per component are now LEGAL (containment-scoped multi-group); this
  // code is never emitted anywhere in packages/core/src. Nested roots (a
  // root inside another root's subtree) are the new error shape and use
  // ROZ996 (KEYNAV_NESTED_ROOTS) instead. Kept per the append-only codes
  // file — the exported constant survives, documented retired.
  KEYNAV_MULTIPLE_ROOTS: 'ROZ986', // RETIRED — was: more than one r-keynav root in one component (v1 = one group per component); superseded by containment-scoped multi-group + ROZ996 (Phase 77)
  KEYNAV_SOURCE_UNRESOLVED: 'ROZ987', // error — r-keynav :source neither provided nor synthesizable from a co-located r-for

  // ---- Phase 75 published-primitive manifest — ROZ988..ROZ989 ----
  // Cross-package published-leaf composition (Option A). `buildManifest`/
  // `parseManifest` validate the schema-versioned `rozie-manifest.json`
  // contract an installed `@rozie-ui`-shaped package ships alongside its
  // compiled leaf. Both codes fail closed (D-04) — parseManifest never
  // silently degrades on a mismatched or malformed manifest. ROZ987 is the
  // verified current highest (Phase 71 r-keynav) — these do NOT collide.
  MANIFEST_SCHEMA_VERSION_MISMATCH: 'ROZ988', // error — installed primitive manifest schemaVersion is not in the compiler's supported manifest schema versions 1–2 (SUPPORTED_MANIFEST_SCHEMA_VERSIONS; D-04). A manifest newer than the compiler means the Rozie toolchain (@rozie/*) must be upgraded; an older/unknown one means the primitive must be reinstalled at a compatible version.
  MALFORMED_MANIFEST: 'ROZ989', // error — manifest JSON is not an object, or is missing/mistyped a required field (props/slots/emits/expose/schemaVersion)

  // ---- command-palette-portal-overlay phase — r-portal element directive — ROZ990..ROZ992 ----
  // `r-portal="<container-expr>"` is a NEW element-level teleport directive on
  // an ORDINARY template element — orthogonal to the pre-existing `<slot
  // portal>` slot-content-INTO-container primitive (ROZ979's DEFAULT_PORTAL_
  // NAME_RESERVED family). ROZ989 (Phase 75 manifest) is the verified current
  // highest; ROZ990 is the next free code.
  PORTAL_DIRECTIVE_ON_SLOT: 'ROZ990', // error — `r-portal="expr"` used on a <slot> element; redirect to the boolean `portal` attribute (slot-content portalling is a distinct, orthogonal primitive)
  PORTAL_DIRECTIVE_ON_COMPONENT: 'ROZ991', // error — `r-portal` used on a <components>-registered child component element; v1 only supports plain/host elements
  PORTAL_DIRECTIVE_EMPTY_VALUE: 'ROZ992', // error — `r-portal` with an empty/missing value; a portal needs a container expression

  // ---- Phase 77 r-keynav grid focus-model + multi-group — ROZ993..ROZ996 ----
  // 77-SPEC.md §3.1 (grid legality) and §6/§8 (multi-group/nested-roots).
  // ROZ992 (command-palette-portal-overlay phase) is the verified current
  // highest; ROZ993 is the next free code.
  KEYNAV_GRID_ORIENTATION_CONFLICT: 'ROZ993', // error — `.grid()` combined with `.vertical`/`.horizontal`/`.both` (grid owns both axes)
  KEYNAV_GRID_LOOP_CONFLICT: 'ROZ994', // error — `.grid()` combined with `.loop` (boundary/@keynav-page events replace wrapping)
  KEYNAV_GRID_BAD_COLUMNS: 'ROZ995', // error — `.grid` missing its argument, or the argument fails to parse as an expression (non-number literal, ref handle, or unparsable $-path)
  KEYNAV_NESTED_ROOTS: 'ROZ996', // error — an r-keynav root found inside another r-keynav root's subtree; roots must be siblings/cousins, never ancestors of one another

  // ---- quick 260812-i67 cross-target event-name contract — ROZ997..ROZ998 ----
  // The last two silent-failure modes in the cross-target event-name contract
  // (both 260811-trz residuals): a DECLARATION whose emit names collapse to one
  // canonical key on some target, and a CONSUMER listener that provably matches
  // nothing its resolved callee declares. ROZ996 (Phase 77 keynav) was the
  // verified highest allocated code; ROZ997/ROZ998 are the next two free.
  // HONEST BAND NOTE: ROZ999 is now the LAST free code in the 9xx band — future
  // allocations should continue in the lower bands (e.g. the 100 semantic-
  // binding cluster's tail, or the reserved ROZ929..ROZ939 gap), never
  // renumber, and never reuse retired codes. (Phase 79 corrected this note:
  // ROZ090..ROZ095 is no longer free — it took those six codes — and Plan
  // 79-06 additionally claimed ROZ096; Phase 81 Plan 03 then claimed ROZ097;
  // Phase 82 claimed the last two, ROZ098 and ROZ099 — the entire
  // ROZ090..ROZ099 block is now fully consumed, and the only reserved gap
  // left in the 9xx neighborhood is ROZ929..ROZ939, earmarked above for
  // `<components>` composition diagnostics. The Phase 07.2/07.3/11 slot-fill/
  // two-way-binding/match block above is likewise fully consumed end to end
  // and should never have been listed here as free.)
  //
  // ROZ997 — two (or more) distinct declared `$emit` spellings collapse to the
  // SAME canonical event key under kebab/camel/snake separator equivalence
  // (`sort-change` / `sortChange` / `sort_change`). Such a component already
  // compiles to BROKEN output today, so rejecting it is a fix, not a
  // tightening: React/Solid synthesize the same `on<Pascal>` callback field
  // TWICE on one props interface (hard TS2300 on every strict-TS consumer, and
  // both `$emit` calls collapse onto invoking ONE callback at runtime); a
  // kebab/camel pair collides the Angular `output()` class-field identifier
  // (duplicate class member — invalid TypeScript) and the Lit kebab
  // CustomEvent dispatch name. Grouping happens in
  // `ir/validateEmitNameCollision.ts`, wired into lowerToIR (the chokepoint
  // compile() AND @rozie/unplugin share). NOTE the deliberate OVERLAP with
  // ROZ981's Svelte-normalization collapse: the two equivalences differ
  // (Svelte's strip-hyphen+lowercase collides case-only pairs this key does
  // not; this key collides snake+camel pairs Svelte's does not) — neither
  // subsumes the other, so both checks coexist and a kebab/camel pair fires
  // both codes.
  EMIT_NAME_CANONICAL_COLLISION: 'ROZ997', // error — a component declares two $emit names that collapse to the same canonical key by kebab/camel/snake equivalence (e.g. 'sort-change' + 'sortChange'); settle on ONE spelling — the pair emits duplicate React/Solid callback fields (TS2300), duplicate Angular output() class fields, and colliding Lit dispatch names.
  //
  // ROZ998 — a listener authored on a composed component tag whose callee
  // RESOLVED and declares emits, where the listener name matches no declared
  // emit (neither exact nor `canonicalEventKey`-canonical), is not a native
  // DOM event (`diagnostics/nativeDomEvents.ts` allowlist — `@click` on
  // `<DataTable>` is common and correct), and is not a Rozie-synthetic
  // runtime event (the `keynav-` prefix family the runtime dispatches
  // itself). Warning, not error, with a did-you-mean hint naming the
  // declared emits. An UNRESOLVED callee (producerEmits absent) stays
  // deliberately silent — the 260811-trz D-06 case-1 decision survives: the
  // check is structurally nested inside threadParamTypes'
  // non-empty-producerEmits branch, so unresolved and zero-emit callees can
  // never reach it.
  UNMATCHED_COMPONENT_LISTENER: 'ROZ998', // warning — a component-tag listener names an event the RESOLVED callee does not declare (neither exact nor canonical) and that is not a native DOM event or a Rozie-synthetic runtime event; the hint carries a did-you-mean suggestion plus the callee's declared emit list.
} as const;

export type RozieErrorCode = (typeof RozieErrorCode)[keyof typeof RozieErrorCode];
