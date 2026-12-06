---
"@rozie-ui/rete-react": patch
"@rozie-ui/rete-vue": patch
"@rozie-ui/rete-svelte": patch
"@rozie-ui/rete-angular": patch
"@rozie-ui/rete-solid": patch
"@rozie-ui/rete-lit": patch
---

A `<NodeType>` registers its type again when its mount is replayed. Under React StrictMode (development) the component mounts, cleans up and mounts again; the cleanup unregistered the type but a once-only latch stopped the replayed mount from registering it, so the canvas fell back to its default node chrome and the `#body` slot of every node of that type never rendered. The same happened on a Lit disconnect and reconnect. The cleanup now resets the latch, so the replay registers the type and the body renders. Production builds, which do not replay the mount, were unaffected.
