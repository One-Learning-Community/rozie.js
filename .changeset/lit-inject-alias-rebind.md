---
"@rozie/core": patch
"@rozie-ui/maplibre-lit": patch
---

Lit: a `$inject` module-let alias (`let ctx = null; ctx = injected`) is now re-bound each time the provider publishes a new value. The alias copied the injected object once, so a provider that re-published a new object (for example `$provide('k', { id: $props.id })` after `id` changed) left the alias pointing at the stale one. The consumer's callback now re-assigns the alias before it re-runs any `$watch`. Only aliases whose every write is a top-level `X = <injected local>` statement from one injected value qualify; an alias that is also written in a handler or conditionally is left alone. This makes Lit match React, which already re-published.
