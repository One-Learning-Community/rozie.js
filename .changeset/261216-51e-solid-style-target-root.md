---
"@rozie/core": minor
"@rozie/unplugin": minor
"@rozie/cli": minor
"@rozie/babel-plugin": minor
"@rozie/runtime-solid": patch
---

Solid components can opt into `solid: { styleTarget: 'root' }`, which puts each component's styles in the root node its elements render in. By default a Solid component's CSS goes into `document.head`, so a component mounted inside a shadow root is unstyled and its rules leak onto the host page. In root mode a shadow root gets an adopted stylesheet shared by every shadow root the component appears in (or a `<style>` inside the shadow root where constructable stylesheets are missing), and the light DOM keeps the usual head `<style>`. Components keep the same cascade order between them as in head mode, the styles are attached before the component's own `$onMount`, flat `:root { }` rules still go to `document.head`, and `r-portal` elements and slot content rendered elsewhere are styled where they land. A component whose template renders no HTML element of its own keeps head injection.

The option is available on `compile()` (`solid: { styleTarget }`), `@rozie/unplugin` and `@rozie/babel-plugin` (`solid: { styleTarget }`), and the CLI (`--solid-style-target head|root` on `build` and `watch`). A malformed value in the plugins fails at construction with `ROZ406`. `@rozie/runtime-solid` gains the `__rozieRegisterStyle` and `__rozieStyleSink` helpers the compiler emits in root mode.

Output without the option, or with `'head'`, is unchanged.
