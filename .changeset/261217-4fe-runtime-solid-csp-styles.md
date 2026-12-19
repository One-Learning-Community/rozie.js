---
"@rozie/runtime-solid": patch
---

Component CSS on Solid no longer needs `'unsafe-inline'` in a page's Content Security Policy.

Before, each component's CSS was written into a `<style data-rozie-style>` element, which a policy with `style-src` and no `'unsafe-inline'` refuses, leaving the component unstyled. Now the CSS goes into a constructable stylesheet adopted by the document (`document.adoptedStyleSheets`), which `style-src` does not govern. Registration order is kept, so the cascade is unchanged. A `<style>` element is still used where constructable stylesheets are missing or adoption throws. No change to how you use a Solid package; it takes effect when the runtime is upgraded.
