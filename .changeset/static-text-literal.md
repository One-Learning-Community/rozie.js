---
"@rozie/core": patch
---

Static template text renders literally on every target. On React and Solid, `{` in text was read as a JSX expression and a raw `}`, `<` or `>` broke the JSX; on Svelte, `{` opened an expression tag and a raw `<` a tag; on Angular, `{`, `}` and `@` were read as ICU and control-flow syntax and the template did not compile; on Lit, a backtick, `${` or a backslash in text broke or changed the template literal. Each target now writes those characters escaped at its text boundary. Vue was already correct.
