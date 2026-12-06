---
"@rozie/core": patch
"@rozie-ui/rete-lit": patch
---

A nested `$inject` consumer now sees a provider's changed value on React and Lit. Vue, Svelte, Angular and Solid already did.

React: a helper, `$computed` or `$watch` getter that read an injected value (`const ctx = $inject('k')`) did not list it as a dependency, so `useCallback(() => ctx.id, [])` kept the first render's context object. The provider re-evaluates its value every render and its live getters close over that render, so the consumer kept reading the old one. The same happened when the value was aliased through a module-scope `let ctx = null; ctx = injected`, which compiles to a ref the dependency analysis could not see through. Reads of an injected binding, and of an alias that only ever holds one, are now dependencies. A `$watch` whose getter reaches an injected value compares the watched value, not the helper's identity, so it fires when the value changes and not on every provider render.

Lit: a provided value that read only `$props` (`{ get id() { return $props.id } }`) was published once and never again, because a `@property` is not a signal. The provider now re-publishes from `updated()` when a prop its value reads changes. On the consumer side, an effect-route `$watch` (one over a getter that reads the injected value, directly, through a helper or through the `let` alias) tracked no signal and never re-ran. A component with an `$inject` and such a watch now bumps a version signal from each consumer's callback; the watch touches it and fires when the watched value changed.

**Who is affected:** `@rozie-ui/rete-lit`: `<NodeType>` re-publishes its provided value to its `<Port>` children when `type` changes. No API change.
