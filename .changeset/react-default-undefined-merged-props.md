---
"@rozie/core": patch
"@rozie-ui/chartjs-react": patch
"@rozie-ui/cropper-react": patch
"@rozie-ui/maplibre-react": patch
"@rozie-ui/pdf-react": patch
"@rozie-ui/rete-react": patch
"@rozie-ui/wavesurfer-react": patch
---

React: the internal merged `props` type of a component now includes `| undefined` for a non-model prop declared `default: undefined` (as `default: null` already included `| null`). Under a strict compile the merge line `x: _props.x ?? undefined` produced a TS2322 for every such prop (a `tsType` prop such as a map `paint` or `layout`). This is an internal body type: the public prop types and the `.d.ts` are unchanged.
