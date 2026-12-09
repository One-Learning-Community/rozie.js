---
"@rozie/core": patch
---

`<template r-if>`, `<template r-else-if>` and `<template r-else>` group their children without adding an element, as on Vue. Before, React, Svelte, Angular, Solid and Lit rendered a literal `<template>` element, whose content the browser never shows. A `<template>` that carries any other attribute is still an element. On Angular, a branch whose content starts or ends with text renders that text without an added space at each end.
