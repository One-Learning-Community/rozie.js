---
"@rozie/unplugin": minor
"@rozie/cli": minor
---

You can now stop Rozie writing `<Name>.d.rozie.ts` type sidecars next to your `.rozie` files. In the bundler plugin pass `Rozie({ target, sidecar: false })`: nothing is written at build start or on Vite hot updates, for any bundler, and sidecars that already exist are left as they are. In the CLI, `rozie build --no-sidecar` and `rozie watch --no-sidecar` skip the `.d.rozie.ts` file for every target while React's `.d.ts` is still written (`--no-types` still drops both). A `sidecar` value that is not a boolean fails at config load with `ROZ405`.

Leaving the option or flag out changes nothing. Angular is unaffected: it never writes a sidecar, and it still removes stale ones even with `sidecar: false`. The `--no-types` help text now says it also skips the `.d.rozie.ts` sidecar.
