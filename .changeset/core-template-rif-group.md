---
"@rozie/core": patch
---

`<template r-if>`, `<template r-else-if>` and `<template r-else>` group their children without adding an element, as on Vue. Before, React, Svelte, Angular, Solid and Lit rendered a literal `<template>` element, whose content the browser never shows. A `<template>` that carries any other attribute, and an empty `<template r-if>`, is still an element. On Angular, a branch whose content starts or ends with text renders that text without an added space at each end.

A branch whose body is only text (`<template r-if="ok">yes</template>`, and text-only `<template r-else-if>`, `<template r-else>`, `<template r-case>` and `<template r-for>` bodies) now compiles on React and Solid; it used to produce invalid code.

If your app relied on the old output on React, Svelte, Angular, Solid or Lit: content inside a bare `<template r-if>` used to be hidden and now renders, and `querySelector('template')` no longer finds a bare `<template r-if>`, because there is no element any more.
