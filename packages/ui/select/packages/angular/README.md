# @rozie-ui/select-angular

Idiomatic **angular** `Select` — a headless, fully-accessible (WAI-ARIA) select (single + multi-select, groups, clearable, type-ahead, full keyboard navigation) compiled from one [Rozie](https://github.com/One-Learning-Community/rozie.js) source. No third-party engine; every value is a CSS custom property, so it re-skins to any design system. This package is generated; do not edit `src/` by hand.

## Install

```bash
npm i @rozie-ui/select-angular
```

Peer dependencies: `@angular/core + @angular/common + @angular/forms`. Install them alongside this package.

**Required peers** — beyond the framework peer above, this package requires these non-optional peers to actually render:

- `@rozie-ui/popover-angular` `^0.2.0 || ^0.3.0 || ^0.4.0` — required by `@rozie-ui/select-angular`
- `@tanstack/virtual-core` `^3` — required by `@rozie-ui/select-angular`
- `@floating-ui/dom` `^1.7.2` — required by `@rozie-ui/popover-angular`

Install the whole chain in one line:

```bash
npm i @rozie-ui/select-angular @rozie-ui/popover-angular @tanstack/virtual-core @floating-ui/dom
```

Also installed: `@rozie/runtime-angular` — Rozie's small, tree-shaken runtime helper package (controllable state, keyboard navigation, event modifiers, and safe interpolation). It arrives as a regular dependency, so npm pulls it for you. Your bundler keeps only the helpers this component actually uses — typically a few hundred bytes to a few KB, minified and gzipped. [What's in it and what it costs](https://github.com/One-Learning-Community/rozie.js/blob/main/docs/guide/output-and-runtime.md).

## Usage

```ts
import { Component } from '@angular/core';
import { Select } from '@rozie-ui/select-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [Select],
  template: `
    <rozie-select [(value)]="value" [options]="options" [groups]="groups" [clearable]="true" placeholder="Pick a fruit…">
      <ng-template #option let-option="option" let-selected="selected">
        <span [class.selected]="selected">{{ option.label }}</span>
      </ng-template>
    </rozie-select>
  `,
})
export class DemoComponent {
  value: string | null = null;
  options = [
    { label: 'Apple', value: 'apple', group: 'fruit' },
    { label: 'Banana', value: 'banana', group: 'fruit' },
    { label: 'Carrot', value: 'carrot', group: 'veg' },
  ];
  groups = [
    { id: 'fruit', label: 'Fruit' },
    { id: 'veg', label: 'Vegetables' },
  ];
}
```

## Theming

Every visual value is a `--rozie-select-*` CSS custom property — override any of them at any ancestor scope. Ready-made design-system bridges ship in the package:

```ts
import '@rozie-ui/select-angular/themes/shadcn.css';    // or material.css, bootstrap.css, base.css
```

## Angular forms

The generated class implements `ControlValueAccessor` — the `value` model prop is the control value — so it binds to template-driven and reactive forms directives directly, with no wrapper directive:

```ts
import { Component } from '@angular/core';
import { ReactiveFormsModule, FormControl } from '@angular/forms';
import { Select } from '@rozie-ui/select-angular';

@Component({
  selector: 'app-pick-form',
  standalone: true,
  imports: [Select, ReactiveFormsModule],
  template: `
    <!-- The chosen value IS the form control value -->
    <rozie-select [formControl]="fruit" [options]="options" />
  `,
})
export class PickFormComponent {
  fruit = new FormControl<string | null>(null);
  options = [
    { label: 'Apple', value: 'apple', group: 'fruit' },
    { label: 'Banana', value: 'banana', group: 'fruit' },
    { label: 'Carrot', value: 'carrot', group: 'veg' },
  ];
}

// Template-driven forms work the same way:
//   <rozie-select [(ngModel)]="fruit" name="fruit" [options]="options" />
```

## Props

| Name | Type | Default | Two-way (model) | Required |
| --- | --- | --- | :---: | :---: |
| `options` | `Array` | `[]` |  |  |
| `value` | `unknown` | `null` | ✓ |  |
| `multiple` | `Boolean` | `false` |  |  |
| `inline` | `Boolean` | `false` |  |  |
| `disabled` | `Boolean` | `false` |  |  |
| `placeholder` | `String` | `''` |  |  |
| `closeOnSelect` | `Boolean` | `true` |  |  |
| `optionLabel` | `Function` | `null` |  |  |
| `optionValue` | `Function` | `null` |  |  |
| `optionDisabled` | `Function` | `null` |  |  |
| `idBase` | `String` | `''` |  |  |
| `hideEmpty` | `Boolean` | `false` |  |  |
| `selectOnTab` | `Boolean` | `false` |  |  |
| `clearable` | `Boolean` | `false` |  |  |
| `clearLabel` | `String` | `"Clear"` |  |  |
| `nativePicker` | `Boolean` | `false` |  |  |
| `placement` | `String` | `"bottom-start"` |  |  |
| `offset` | `Number` | `4` |  |  |
| `disableFlip` | `Boolean` | `false` |  |  |
| `disableShift` | `Boolean` | `false` |  |  |
| `block` | `Boolean` | `false` |  |  |
| `groups` | `Array` | `[]` |  |  |
| `ariaLabel` | `String` | `null` |  |  |
| `virtual` | `Boolean` | `false` |  |  |
| `estimateRowHeight` | `Number` | `36` |  |  |
| `maxHeight` | `String` | `''` |  |  |

## Events

| Event | Description |
| --- | --- |
| `open-change` | Fired whenever the popup opens or closes. Payload `{ open: boolean }`. |
| `change` | Fired after the selection changes. Payload `{ value, option }` — `value` is the new selected value (an array in multi-select), `option` is the toggled option (`null` when cleared). |

## Imperative handle

Beyond props, the component exposes imperative methods (declared once in the Rozie source via `$expose`). Grab a handle with the native ref mechanism and call them directly:

| Method | Description |
| --- | --- |
| `open` | Open the popup (no-op when disabled or already open). |
| `close` | Close the popup. |
| `toggle` | Toggle the popup open/closed. |
| `clear` | Clear the selection (`null`, or `[]` in multi-select). |
| `focusControl` | Move DOM focus to the control (the select trigger). |

```ts
@Component({ /* ... */ })
export class DemoComponent {
  @ViewChild(Select) lb!: Select;   // or the viewChild() signal
  openIt() { this.lb.open(); }
  clearIt() { this.lb.clear(); }
}
```

## Slots

| Slot | Params |
| --- | --- |
| chip | option, remove, index |
| selected | selected, value |
| option | option, index, active, selected, disabled |
| empty | query |
| groupHeading | group |
