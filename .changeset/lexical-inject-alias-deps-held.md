---
"@rozie-ui/lexical-react": patch
---

Regenerated with the React `$inject` dependency fix. A helper that reads the injected editor context (`ctx.current.instance` through the `let ctx = null; ctx = editorCtx` alias) now lists the context as a dependency of its `useCallback`, so the Toolbar's `formatBold` / `formatItalic` / `insertList` / `toggleLink` and the plugins' `activate` re-create when the shell re-provides. The plugins' mount hook calls `activate` through a stable wrapper, so it still runs once. No API change.
