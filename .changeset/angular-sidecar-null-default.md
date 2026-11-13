---
"@rozie/core": patch
---

CLI/unplugin-emitted Angular `.d.rozie.ts` sidecars: class members for props with `default: null` now include `| null`, matching the component's inputs. Published `@rozie-ui/*-angular` packages ship ngtsc-generated `.d.ts` and are unaffected. Types only.
