---
"@rozie-ui/tiptap-react": patch
"@rozie-ui/tiptap-vue": patch
"@rozie-ui/tiptap-svelte": patch
"@rozie-ui/tiptap-angular": patch
"@rozie-ui/tiptap-solid": patch
"@rozie-ui/tiptap-lit": patch
---

TipTap editors keep their base styling under a strict Content Security Policy.

TipTap injects its own `<style data-tiptap-style>` element at runtime, which a policy with `style-src` and no `'unsafe-inline'` refuses, so the editor lost its base rules (the ProseMirror layout and whitespace rules). The component now creates the editor with `injectCSS: false` and ships the same rules in its own stylesheet, through each target's normal CSS path. The rules are checked against the installed `@tiptap/core` in the component's tests. No API change.
