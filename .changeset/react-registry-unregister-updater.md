---
"@rozie/core": patch
"@rozie-ui/data-table-react": patch
"@rozie-ui/rete-react": patch
---

Fix a React bug where removing two children of a context-registry parent in one render lost one of the removals. A parent that publishes a registry with `$provide` and drops an entry with the copy, `delete`, assign shape (`const n = { ...$data.reg }; delete n[id]; $data.reg = n`) was compiled to `setReg(n)` over a copy of the render-time registry. When two children unmounted in the same commit, each wrote back a copy of the same stale registry and the last write won, so one removed child stayed registered. The shape now compiles to a functional updater, `setReg(prev => { const n = { ...prev }; delete n[id]; return n; })`, so both removals land.

**Who is affected:** React consumers of `@rozie-ui/data-table-react` (removing two declarative `<Column>`s together left one header on screen) and `@rozie-ui/rete-react` (removing two `<NodeType>`s together left one registered). Other targets already handled this. No API change.
