// @rozie/runtime-keynav-core — Phase 71 Plan 03 deliverable.
//
// The framework-neutral heart of `r-keynav`: the pure keydown state machine
// (SPEC §4 + §6), the class-token normalizer (SPEC §9, Landmine 4
// anti-drift), and the `KeynavWindower` contract (SPEC §10, design-only).
// Every per-target controller (React/Vue/Svelte/Solid/Lit hooks + the
// Angular inline controller) imports from this barrel.
//
// Tree-shakable named exports — no default export.
//
export type {
  KeynavFocusModel,
  KeynavOrientation,
  KeynavConfig,
  KeynavItemMeta,
  KeynavKeyboardEvent,
  KeynavKeydownContext,
  KeynavHost,
  KeynavPageDetail,
} from './types.js';

export type { KeynavWindower, SourceArrayFallback } from './windower.js';
export { sourceArrayFallback } from './windower.js';

export type { KeynavStateMachine } from './stateMachine.js';
export { createKeynavStateMachine } from './stateMachine.js';

export type { ClassValue } from './normalizeClassTokens.js';
export { normalizeClassTokens } from './normalizeClassTokens.js';

export type { FocusScope } from './focusGuard.js';
export {
  composedActiveElement,
  composedContains,
  documentHasRealFocus,
  focusIsWithinScope,
} from './focusGuard.js';

export { isNativeEnterActivation, isNestedControlTarget, leaveEnterToBrowser } from './nativeActivation.js';

export type { KeynavClickTracker } from './clickTracker.js';
export { createClickTracker } from './clickTracker.js';
