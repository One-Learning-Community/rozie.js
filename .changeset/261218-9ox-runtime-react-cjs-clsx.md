---
"@rozie/runtime-react": patch
---

Fix `clsx` under CommonJS `require`.

- **The bug.** `require("@rozie/runtime-react").clsx` was `undefined`: the CommonJS build read `clsx.default`, which the `clsx` CommonJS build does not have. Any compiled component that composes classes therefore threw on render when its package was loaded with `require`. The ESM build was not affected.
- **The fix.** `@rozie/runtime-react` now re-exports the named `clsx` export, which exists in both builds of `clsx` 2.

No change to the runtime API.
