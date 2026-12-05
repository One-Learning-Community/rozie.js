---
"@rozie/core": patch
"@rozie-ui/data-table-react": patch
---

Fix the React emitter's model-prop seed typing. A model prop with an authored `tsType` and an array-literal factory default (for example a `[lng, lat]` tuple with `default: () => [0, 0]`) is now emitted as `useControllableState<T>({...})`, so the seed is contextually typed instead of `number[]` failing against the tuple (TS2322). Components without a `tsType`, or with an object-literal factory default, are byte-identical. In `@rozie-ui/data-table-react` four existing calls (`sorting`, `columnFilters`, `grouping`, `columnOrder`) gain their type argument; there is no runtime change.
