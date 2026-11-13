---
"@rozie/core": patch
---

Angular: an inline template `$refs.X.method()` call now reads the component's ref instead of the template variable. It emits `this.X()!` (DOM refs: `this.X()!.nativeElement`).

**Why:** every `ref="X"` is emitted both as a `#X` template variable and as an `X = viewChild(...)` class member. Inside an Angular template the variable shadows the member, so `X()` called the child instance or the DOM element and threw `X is not a function`.

**Who is affected:** Angular components with a `$refs.X.method()` call in a template expression (an event handler, a binding, an `r-if`) where `#X` is in scope. `<script>` reads were already correct, and the other five targets are unchanged.

Before: `(click)="api().pinColumn('amount', 'end')"` threw at click time.

After: `(click)="this.api()!.pinColumn('amount', 'end')"` calls the component's `viewChild`.
