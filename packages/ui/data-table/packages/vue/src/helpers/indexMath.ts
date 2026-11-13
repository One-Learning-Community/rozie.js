// indexMath.ts — pure index-math + DOM-query helpers extracted from gridFocusNav.rzts /
// writeFunnels.rzts (D-22, Phase 87 plan 87-01). Sigil-free, self-contained: no
// $props/$data/$emit/$computed/$onMount/$refs/$el/$expose/$watch, and no cross-partial
// host-symbol calls. Moved verbatim (bodies + explanatory comments intact) —
// behavior-neutral extraction, proven by dist-parity zero drift + the data-table VR gate.
// `focusables(cellEl)` reads the DOM but receives its element as a parameter and touches
// no sigil and no component ref, so it is framework-agnostic and belongs here alongside
// `clamp` — its querySelectorAll selector string and its `!n.disabled` filter are kept
// byte-identical to the pre-extraction body.

const clamp = (v: any, lo: any, hi: any) => (v < lo ? lo : (v > hi ? hi : v))

// The focusable descendants of a cell (non-disabled), in DOM order. Pure DOM — uniform ×6.
const focusables = (cellEl: any) => {
  if (!cellEl || !cellEl.querySelectorAll) return []
  const list = Array.prototype.slice.call(
    cellEl.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')
  )
  return list.filter((n) => !n.disabled)
}

// applyUpdater: resolve a table-core updater against the slice's current value. The write
// funnels promise a FRESH value per write (writeFunnels.rzts), and some paths rely on a write
// landing even when nothing changed (openEditorAtAbs re-asserting its page with setPage). table-core
// 9's setStateSlice returns the identical `current` object for an update that changes nothing
// (v8 built a new one), which the host frameworks see as no change at all — so an object or
// array handed back unchanged is shallow-copied, as v8 effectively did.
const applyUpdater = (updater: any, current: any) => {
  const next = typeof updater === 'function' ? updater(current) : updater
  if (next !== current || next == null || typeof next !== 'object') return next
  return Array.isArray(next) ? next.slice() : { ...next }
}

export { clamp, focusables, applyUpdater }
