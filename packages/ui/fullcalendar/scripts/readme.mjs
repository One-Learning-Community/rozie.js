/**
 * README rendering + docs-table validation for @rozie-ui/fullcalendar.
 *
 * Everything structural is derived from a SINGLE parse of FullCalendar.rozie
 * (`ir.props` / `ir.slots` / `ir.emitDecls` / `ir.expose`) so the per-leaf READMEs
 * cannot drift from the compiled output. The events table (name, payload type,
 * prose) comes from the `<emits>` block (`ir.emitDecls`); only the handle prose
 * comes from the hand-kept handle manifest.
 *
 * Pure glue over the `@rozie/core` public IR — NO compiler/emitter surface.
 * (Mirror of packages/ui/flatpickr/scripts/readme.mjs, retargeted to the
 * calendar/scheduler surface: events-bound usage snippets, a live `event`
 * portal-slot, CSS the component imports itself (Angular: the global-styles
 * `styles` step), and NO Angular forms-accessor (CVA) section — a calendar
 * `view` name is not a form value, see the gating note.)
 *
 * `STYLES_SECTION`, `THEMES_SECTION` and `MIGRATION_SECTION` are also exported
 * as `USAGE_PAGE_SECTIONS`, which docs/scripts/gen-usage-pages.mjs appends to
 * the generated docs usage page, so the README and the docs say the same thing.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { printTSType } from '@rozie/core';
import { litEventName, litEventNamesDiverge, LIT_EVENT_NOTE } from '../../lit-event-name.mjs';
import { typeCodeCell } from '../../readme-type-cell.mjs';
import { runtimeDepNote } from '../../runtime-dep-note.mjs';

// ---------------------------------------------------------------------------
// IR-derivation helpers (shared by README rendering AND the docs validator).
// ---------------------------------------------------------------------------

export function renderPropType(typeAnnotation) {
  if (!typeAnnotation) return 'unknown';
  if (typeAnnotation.kind === 'identifier') return typeAnnotation.name;
  // A `type: [String, Number]` array decl lowers to a union — render each member
  // and join with ` | ` (e.g. `String | Number` for `height`).
  if (typeAnnotation.kind === 'union' && Array.isArray(typeAnnotation.members)) {
    return typeAnnotation.members.map(renderPropType).join(' | ');
  }
  if (typeAnnotation.kind === 'literal') return String(typeAnnotation.value);
  if (typeAnnotation.name) return typeAnnotation.name;
  if (typeAnnotation.value !== undefined) return String(typeAnnotation.value);
  return 'unknown';
}

export function renderPropDefault(defaultValue) {
  if (defaultValue == null) return '—';
  const node = defaultValue;
  switch (node.type) {
    case 'NullLiteral':
      return 'null';
    case 'BooleanLiteral':
      return String(node.value);
    case 'NumericLiteral':
      return String(node.value);
    case 'StringLiteral':
      return JSON.stringify(node.value);
    case 'ArrayExpression':
      return node.elements && node.elements.length ? '[…]' : '[]';
    case 'ObjectExpression':
      return node.properties && node.properties.length ? '{…}' : '{}';
    case 'ArrowFunctionExpression': {
      const body = node.body;
      if (body && body.type === 'ArrayExpression') {
        return body.elements && body.elements.length ? '[…]' : '[]';
      }
      if (body && body.type === 'ObjectExpression') {
        return body.properties && body.properties.length ? '{…}' : '{}';
      }
      return '() => …';
    }
    case 'Identifier':
      return node.name;
    default:
      return String(node.type);
  }
}

function renderSlotName(name) {
  return name === '' ? '(default)' : name;
}

function slotParams(slot) {
  return (slot.params || []).map((p) => p.name).join(', ');
}

// How a consumer binds a slot on each target (release-0.8.0 audit C2: the bare
// slot name is NOT the binding on React/Solid, and a wrong name is silently
// ignored, so the table spells out the real form per target).
const SLOT_BINDING = {
  react: (n) => `\`render${n[0].toUpperCase()}${n.slice(1)}={({ arg }) => …}\``,
  vue: (n) => `\`<template #${n}="{ arg }">\``,
  svelte: (n) => `\`{#snippet ${n}({ arg })}\``,
  angular: (n) => `\`<ng-template #${n} let-arg="arg">\``,
  solid: (n) => `\`${n}Slot={({ arg }) => …}\``,
  lit: (n) => '`` el.' + n + ' = ({ arg }) => html`…` ``',
};

// ---------------------------------------------------------------------------
// Per-framework consumer usage snippets (idiomatic; short + correct).
//
// The two-way model prop is `view` (the active view name STRING). Events are
// bound via `:events`; `@eventClick` surfaces the structured payload
// `{ event, jsEvent, el }` (there is NO `view` key — see `<emits>`). The
// component imports FullCalendar 7's CSS itself, so the snippets carry no
// stylesheet import (Angular CLI apps add it to angular.json; see
// STYLES_SECTION).
// ---------------------------------------------------------------------------

export const USAGE = {
  react: {
    lang: 'tsx',
    code: `import { useState } from 'react';
import { FullCalendar } from '@rozie-ui/fullcalendar-react';

export function Demo() {
  const [view, setView] = useState('dayGridMonth');
  const [events] = useState([{ id: '1', title: 'Kickoff', start: '2026-06-04' }]);
  return (
    <FullCalendar
      view={view}
      onViewChange={setView}
      events={events}
      onEventClick={(e) => console.log(e.event, e.el)}
    />
  );
}`,
  },
  vue: {
    lang: 'vue',
    code: `<script setup lang="ts">
import { ref } from 'vue';
import FullCalendar from '@rozie-ui/fullcalendar-vue';

const view = ref('dayGridMonth');
const events = ref([{ id: '1', title: 'Kickoff', start: '2026-06-04' }]);
</script>

<template>
  <FullCalendar v-model:view="view" :events="events" @eventClick="(e) => console.log(e.event, e.el)" />
</template>`,
  },
  svelte: {
    lang: 'svelte',
    code: `<script lang="ts">
  import FullCalendar from '@rozie-ui/fullcalendar-svelte';

  let view = $state('dayGridMonth');
  let events = $state([{ id: '1', title: 'Kickoff', start: '2026-06-04' }]);
</script>

<FullCalendar bind:view {events} oneventclick={(e) => console.log(e.event, e.el)} />`,
  },
  angular: {
    lang: 'ts',
    code: `import { Component } from '@angular/core';
import { FullCalendar } from '@rozie-ui/fullcalendar-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [FullCalendar],
  template: \`
    <rozie-full-calendar [(view)]="view" [events]="events" (eventClick)="onEventClick($event)" />
  \`,
})
export class DemoComponent {
  view = 'dayGridMonth';
  events = [{ id: '1', title: 'Kickoff', start: '2026-06-04' }];
  onEventClick(e: { event: unknown; el: HTMLElement }) {
    console.log(e.event, e.el);
  }
}`,
  },
  solid: {
    lang: 'tsx',
    code: `import { createSignal } from 'solid-js';
import { FullCalendar } from '@rozie-ui/fullcalendar-solid';

export function Demo() {
  const [view, setView] = createSignal('dayGridMonth');
  const [events] = createSignal([{ id: '1', title: 'Kickoff', start: '2026-06-04' }]);
  return (
    <FullCalendar
      view={view()}
      onViewChange={setView}
      events={events()}
      onEventClick={(e) => console.log(e.event, e.el)}
    />
  );
}`,
  },
  lit: {
    lang: 'ts',
    code: `import '@rozie-ui/fullcalendar-lit';

// <rozie-full-calendar> is a custom element. Bind \`view\`/\`events\` as
// properties and listen for the \`event-click\` event.
const el = document.querySelector('rozie-full-calendar');
el.view = 'dayGridMonth';
el.events = [{ id: '1', title: 'Kickoff', start: '2026-06-04' }];
el.addEventListener('view-change', (e) => {
  el.view = e.detail;
});
el.addEventListener('event-click', (e) => {
  console.log(e.detail.event, e.detail.el);
});`,
  },
};

// Per-target idiomatic `options` binding for the Gotchas snippets. Each takes an
// object-literal string and yields the target's binding form.
export const OPTIONS_BINDING = {
  react: (obj) => `options={${obj}}`,
  solid: (obj) => `options={${obj}}`,
  svelte: (obj) => `options={${obj}}`,
  vue: (obj) => `:options="${obj}"`,
  angular: (obj) => `[options]="${obj}"`,
  lit: (obj) => `el.options = ${obj};`,
};

// ---------------------------------------------------------------------------
// Shared prose sections (README + docs usage page). Each takes the target, or
// null for the docs page, which covers every target at once.
// ---------------------------------------------------------------------------

const CSS_FILES = [
  'node_modules/fullcalendar/skeleton.css',
  'node_modules/fullcalendar/themes/classic/theme.css',
  'node_modules/fullcalendar/themes/classic/palette.css',
];

// React and Vue (D-C, 261218-9ox): the engine stylesheets live in the bundler entry only.
const DUAL_ENTRY_STYLES =
  'FullCalendar 7 injects no CSS of its own. The package\'s bundler entry (the `module` export ' +
  'condition, which Next.js, Nuxt, Vite, webpack, esbuild and Rollup use) imports ' +
  '`fullcalendar/skeleton.css` and the classic theme\'s `theme.css` and `palette.css` from your ' +
  'own `fullcalendar` install, so your bundler ships them with no setup and they always match ' +
  'your FullCalendar version. Plain Node and SSR loaders that do not bundle `node_modules` take ' +
  'the Node entry, which imports no CSS.';
const DUAL_ENTRY_NO_BUNDLER =
  'Without a bundler, link the three stylesheets from the same `fullcalendar` version as the ' +
  'JavaScript. FullCalendar 7\'s class names are generated per release, which is why the ' +
  'package does not embed them.';

const JEST_ADVICE =
  'Jest needs two things: a `moduleNameMapper` that maps `.css` to a stub, ' +
  'and, because `fullcalendar` 7 and its dependencies ship only ES modules, a ' +
  '`transformIgnorePatterns` that lets Babel transform them:';
const JEST_CODE = [
  '```js',
  '// jest.config.js (with babel-jest and @babel/preset-env)',
  "moduleNameMapper: { '\\\\.css$': '<rootDir>/test/style-stub.js' },",
  "transformIgnorePatterns: ['/node_modules/(?!(fullcalendar|@fullcalendar|@full-ui|preact|temporal-polyfill|temporal-utils)/)'],",
  '```',
].join('\n');
const JEST_PNPM =
  'With pnpm, packages sit under `node_modules/.pnpm/`, so adapt the pattern as the Jest docs ' +
  'describe for pnpm.';

/** The styles section: bundled classic CSS, the Angular global-styles step, SSR/tests. */
export function stylesSection(target) {
  const lines = [];
  lines.push('## Styles');
  lines.push('');
  if (target === null) {
    lines.push(
      'FullCalendar 7 injects no CSS of its own. The component registers the classic theme plugin, ' +
        'and its stylesheets are `fullcalendar/skeleton.css` plus the classic theme\'s `theme.css` ' +
        'and `palette.css`.',
    );
    lines.push('');
    lines.push(DUAL_ENTRY_STYLES.replace(/^FullCalendar 7 injects no CSS of its own\. The package/, '**React and Vue:** the package'));
    lines.push('');
    lines.push(DUAL_ENTRY_NO_BUNDLER);
    lines.push('');
    lines.push(
      '**Svelte, Solid and Lit:** the component imports the three sheets itself, as bare ' +
        'side-effect imports. They are left external in the published package, so your bundler ' +
        'resolves them from your own `fullcalendar` install and the CSS always matches it. Vite and ' +
        'webpack client builds ship them with no setup: there is no stylesheet import to add.',
    );
    lines.push('');
  } else if (target === 'react' || target === 'vue') {
    lines.push(DUAL_ENTRY_STYLES);
    lines.push('');
    lines.push(DUAL_ENTRY_NO_BUNDLER);
    lines.push('');
  } else if (target !== 'angular') {
    lines.push(
      'FullCalendar 7 injects no CSS of its own. The component imports `fullcalendar/skeleton.css` ' +
        'and the classic theme\'s `theme.css` and `palette.css` as bare side-effect imports, and ' +
        'registers the classic theme plugin. The imports are left external in the published package, ' +
        'so your bundler resolves them from your own `fullcalendar` install and the CSS always ' +
        'matches it. Vite and webpack client builds ship them with no setup: there is no stylesheet ' +
        'import to add.',
    );
    lines.push('');
  }
  if (target === null || target === 'angular') {
    lines.push(
      (target === null ? '**Angular:** the Angular package carries no CSS imports. ' : 'FullCalendar 7 injects no CSS of its own, and this package carries no CSS imports. ') +
        'Every Angular app adds FullCalendar\'s three stylesheets (`skeleton.css` and the classic ' +
        'theme\'s `theme.css` and `palette.css`) to its global styles; the component registers the ' +
        'classic theme plugin. Without this step the calendar renders unstyled. (Angular\'s webpack ' +
        'builders, which Karma uses, can\'t compile a `.css` imported from a library, and the ' +
        'application builder doesn\'t link one, so the package leaves the sheets to your app.) ' +
        'With the Angular CLI, list them in `angular.json`:',
    );
    lines.push('');
    lines.push('```json');
    lines.push('"styles": [');
    lines.push(CSS_FILES.map((f) => `  "${f}",`).join('\n'));
    lines.push('  "src/styles.css"');
    lines.push(']');
    lines.push('```');
    lines.push('');
    lines.push(
      'This goes in `projects.<app>.architect.build.options.styles`, and in the `test` target\'s ' +
        '`styles` too if your component tests render the calendar. With analogjs or another Vite ' +
        'setup, import the three sheets from a global stylesheet instead (for example at the top ' +
        'of `src/styles.css`):',
    );
    lines.push('');
    lines.push('```css');
    lines.push(CSS_FILES.map((f) => `@import '${f.replace(/^node_modules\//, '')}';`).join('\n'));
    lines.push('```');
    lines.push('');
    lines.push('If you swap the theme (see Themes and dark mode), add that theme\'s CSS the same way.');
    lines.push('');
  }
  if (target === null || target === 'lit') {
    lines.push(
      '**Lit:** the custom element renders in a shadow root and adopts the page\'s stylesheets, ' +
        'so the bundled CSS reaches it. A stylesheet added after the element mounts (a lazily ' +
        'loaded chunk\'s CSS, a theme loaded on demand) is adopted too, without a remount.',
    );
    lines.push('');
  }
  if (target === 'react' || target === 'vue') {
    lines.push(
      '**Server-side rendering.** Nothing to configure. A server that loads the package from ' +
        '`node_modules` unbundled (Vite\'s default SSR externalization, plain Node) takes the Node ' +
        'entry, and your client bundle takes the bundler entry with the stylesheets. Next.js and ' +
        'Nuxt bundle the package, so the server-rendered page links the stylesheets.',
    );
    lines.push('');
    lines.push(
      '**Tests.** Vitest loads the Node entry, so it needs no setting (the engine stylesheets are ' +
        'not loaded there). ' + JEST_ADVICE,
    );
    lines.push('');
    lines.push(JEST_CODE);
    lines.push('');
    lines.push(JEST_PNPM);
    lines.push('');
  } else if (target !== 'angular') {
    const pkg = target ? `\`@rozie-ui/fullcalendar-${target}\`` : 'the package';
    if (target === null) {
      lines.push(
        '**Server-side rendering.** On React and Vue there is nothing to configure. A server that loads ' +
          'the package from `node_modules` unbundled (Vite\'s default SSR externalization, plain ' +
          'Node) takes the Node entry, and your client bundle takes the bundler entry with the ' +
          'stylesheets. Next.js and Nuxt bundle the package, so the server-rendered page links the ' +
          'stylesheets.',
      );
      lines.push('');
    }
    lines.push(
      (target === null ? 'On Svelte, Solid and Lit, ' : '**Server-side rendering.** ') +
        'Node cannot import `.css` files, so a server build that loads ' +
        `${pkg} from \`node_modules\` without bundling it fails on the CSS imports ` +
        '(`ERR_UNKNOWN_FILE_EXTENSION`), even if the calendar only renders on the client. With Vite ' +
        (target === null
          ? `SSR (SvelteKit, SolidStart), add ${pkg} `
          : `SSR (SvelteKit, SolidStart, Vite-based Vue and React setups), add ${pkg} `) +
        'to `ssr.noExternal` so Vite bundles it and handles the CSS; in Nuxt, add it to ' +
        '`build.transpile`. Or import the component dynamically on the client only, so the server ' +
        'never loads it.',
    );
    lines.push('');
    lines.push(
      (target === null
        ? '**Tests.** On React and Vue, Vitest loads the Node entry, so it needs no setting. On Svelte, Solid and Lit, add the package to `test.server.deps.inline` in Vitest so Vite handles the CSS (the simplest route). '
        : '**Tests.** In Vitest, add the package to `test.server.deps.inline` so Vite handles the CSS (the simplest route). ') +
        JEST_ADVICE,
    );
    lines.push('');
    lines.push(JEST_CODE);
    lines.push('');
    lines.push(JEST_PNPM);
    lines.push('');
  } else {
    lines.push(
      '**Server-side rendering and tests.** The package imports no CSS, so Angular SSR and Karma ' +
        'or Jest load it without CSS mocks. For Karma, list the three sheets in the `test` ' +
        'target\'s `styles` if you need the calendar styled. Jest needs a `transformIgnorePatterns` ' +
        'that lets `fullcalendar` 7 and its ES-module-only dependencies (`@fullcalendar/*`, ' +
        '`@full-ui/*`, `preact`, `temporal-polyfill`, `temporal-utils`) be transformed.',
    );
    lines.push('');
  }
  return lines.join('\n');
}

// Per-target way to remount a component (a theme switch applies at mount only).
const REMOUNT = {
  vue: { lang: 'vue', code: '<FullCalendar :key="themeKey" :options="{ plugins: [theme] }" />', note: 'change its `key`' },
  react: { lang: 'tsx', code: '<FullCalendar key={themeKey} options={{ plugins: [theme] }} />', note: 'change its `key`' },
  svelte: {
    lang: 'svelte',
    code: '{#key themeKey}\n  <FullCalendar options={{ plugins: [theme] }} />\n{/key}',
    note: 'wrap it in a `{#key}` block',
  },
  solid: {
    lang: 'tsx',
    code: '<For each={[themeKey()]}>\n  {() => <FullCalendar options={{ plugins: [theme()] }} />}\n</For>',
    note: 'render it in a `<For>` over a one-item array holding the key (unlike a keyed `<Show>`, this still renders when the key is falsy, such as `0`)',
  },
  angular: {
    lang: 'html',
    code: '@for (k of [themeKey]; track k) {\n  <rozie-full-calendar [options]="{ plugins: [theme] }" />\n}',
    note: 'render it in a one-item `@for` tracked by a key',
  },
  lit: {
    lang: 'ts',
    code: "import { keyed } from 'lit/directives/keyed.js';\n\n// in render():\nkeyed(this.themeKey, html`<rozie-full-calendar .options=${{ plugins: [this.theme] }}></rozie-full-calendar>`)",
    note: 'recreate the element (in a Lit template, the `keyed` directive)',
  },
};

/** Theme swap (mount-only) and dark mode. */
export function themesSection(target) {
  const bind = target ? OPTIONS_BINDING[target] : OPTIONS_BINDING.vue;
  const lines = [];
  lines.push('## Themes and dark mode');
  lines.push('');
  lines.push(
    '**Dark mode.** The classic palette switches to dark colors under any ancestor with ' +
      '`data-color-scheme="dark"`, so set it on `<html>` to follow your app\'s theme. To make ' +
      'one calendar dark on its own, pass `colorScheme`: `' +
      bind("{ colorScheme: 'dark' }") + '`.',
  );
  lines.push('');
  lines.push(
    '**Another theme.** FullCalendar 7 ships five themes (classic, monarch, forma, breezy, pulse). ' +
      'To use one other than classic, import its plugin and CSS and pass the plugin through ' +
      '`options.plugins`' + (target === null ? ' (on Angular, add its CSS to your global styles instead)' : '') +
      '. A theme plugin there replaces the default classic plugin, so the two ' +
      'never compete. The classic CSS still loads, but its classes no longer match anything.',
  );
  lines.push('');
  lines.push('```ts');
  lines.push("import monarchTheme from 'fullcalendar/themes/monarch';");
  if (target === 'angular') {
    lines.push('// Add its CSS to your global styles, like the classic sheets (see Styles):');
    lines.push('// fullcalendar/themes/monarch/theme.css and fullcalendar/themes/monarch/palettes/purple.css');
  } else {
    lines.push("import 'fullcalendar/themes/monarch/theme.css';");
    lines.push("import 'fullcalendar/themes/monarch/palettes/purple.css';");
  }
  lines.push('');
  lines.push(`// ${bind('{ plugins: [monarchTheme] }')}`);
  lines.push('```');
  lines.push('');
  const remounts = target ? [[target, REMOUNT[target]]] : Object.entries(REMOUNT);
  lines.push(
    'The theme applies at mount only: `plugins` is read when the calendar is created, and a later ' +
      'change is ignored. To switch themes at runtime, remount the calendar' +
      (target ? `: ${REMOUNT[target].note}.` : ', the way your framework recreates a component:'),
  );
  lines.push('');
  if (target) {
    lines.push('```' + REMOUNT[target].lang);
    lines.push(REMOUNT[target].code);
    lines.push('```');
  } else {
    lines.push('::: code-group');
    lines.push('');
    for (const [t, r] of remounts) {
      lines.push('```' + r.lang + ` [${TARGET_LABEL[t]}]`);
      lines.push(r.code);
      lines.push('```');
      lines.push('');
    }
    lines.push(':::');
  }
  lines.push('');
  lines.push(
    'A theme registered globally through its `global.js` script bypasses this detection, so ' +
      'classic is registered as well; pass the theme through `options.plugins` instead.',
  );
  lines.push('');
  return lines.join('\n');
}

const TARGET_LABEL = { react: 'React', vue: 'Vue', svelte: 'Svelte', angular: 'Angular', solid: 'Solid', lit: 'Lit' };

// The v6 → v7 slot renames (old name, new name(s), FullCalendar hook).
const SLOT_RENAMES = [
  ['event', '`event` (unchanged)', '`eventContent`'],
  ['dayCell', '`dayCellTop`', '`dayCellTopContent`'],
  ['dayHeader', '`dayHeader` (unchanged)', '`dayHeaderContent`'],
  ['slotLabel', '`slotHeader`', '`slotHeaderContent`'],
  ['weekNumber', '`inlineWeekNumber` (day grid) and `weekNumberHeader` (time grid)', '`inlineWeekNumberContent`, `weekNumberHeaderContent`'],
  ['nowIndicatorContent', '`nowIndicatorHeader` (axis) and `nowIndicatorLine` (line)', '`nowIndicatorHeaderContent`, `nowIndicatorLineContent`'],
  ['moreLink', '`moreLink` (unchanged)', '`moreLinkContent`'],
  ['allDayContent', '`allDayHeader`', '`allDayHeaderContent`'],
  ['slotLaneContent', 'removed (FullCalendar 7 has no lane content hook)', '—'],
  ['noEventsContent', '`noEventsContent` (unchanged)', '`noEventsContent`'],
];

const TYPE_RENAMES = [
  ['EventContentArg', 'EventDisplayInfo'],
  ['DayCellContentArg', 'DayCellInfo'],
  ['DayHeaderContentArg', 'DayHeaderInfo'],
  ['SlotLabelContentArg', 'SlotHeaderInfo'],
  ['WeekNumberContentArg', 'InlineWeekNumberInfo, WeekNumberHeaderInfo'],
  ['NowIndicatorContentArg', 'NowIndicatorHeaderInfo, NowIndicatorLineInfo'],
  ['MoreLinkContentArg', 'MoreLinkInfo'],
  ['AllDayContentArg', 'AllDayHeaderInfo'],
  ['SlotLaneContentArg', '(removed)'],
  ['FullCalendarNoEventsContentArg', 'NoEventsInfo'],
];

/** Migrating from the FullCalendar 6 line of this package. */
export function migrationSection(target) {
  const pkg = target ? `@rozie-ui/fullcalendar-${target}` : '@rozie-ui/fullcalendar-*';
  const lines = [];
  lines.push('## Migrating from FullCalendar 6');
  lines.push('');
  lines.push(
    `This release line of \`${pkg}\` runs on FullCalendar 7 only. To stay on FullCalendar 6, ` +
      'keep the previous release line. To move up:',
  );
  lines.push('');
  lines.push(
    '1. **Packages.** Remove `@fullcalendar/core`, `@fullcalendar/daygrid`, `@fullcalendar/timegrid` ' +
      'and `@fullcalendar/interaction`, then install `fullcalendar` and `temporal-polyfill`. The ' +
      'list and multi-month views moved into the `fullcalendar` package: import ' +
      '`fullcalendar/list` instead of `@fullcalendar/list`, and `fullcalendar/multimonth` ' +
      'instead of `@fullcalendar/multimonth`. Add-ons that are still separate packages ' +
      '(`@fullcalendar/rrule`, `@fullcalendar/google-calendar`, …) need their 7.x versions.',
  );
  lines.push(
    '2. **CSS.** FullCalendar 7 no longer injects CSS; the component imports the classic theme ' +
      'for you on React, Vue, Svelte, Solid and Lit (see Styles). The Angular package imports no ' +
      'CSS: Angular apps add the three sheets to their global styles (`angular.json` `styles`, or ' +
      'a global stylesheet for analogjs/Vite). ' +
      'FullCalendar 7 renders with hashed class names and renamed custom properties ' +
      '(`--fc-classic-*`), so CSS that targeted v6 `.fc-*` classes or `--fc-*` variables needs ' +
      'rewriting.',
  );
  lines.push(
    '3. **Slots** follow FullCalendar 7\'s hook names. Rename your slot fills (the per-framework ' +
      'binding changes with the name, e.g. React `renderDayCell` becomes `renderDayCellTop`):',
  );
  lines.push('');
  lines.push('   | Old slot | New slot | FullCalendar 7 hook |');
  lines.push('   | --- | --- | --- |');
  for (const [from, to, hook] of SLOT_RENAMES) lines.push(`   | \`${from}\` | ${to} | ${hook} |`);
  lines.push('');
  lines.push(
    '4. **Types.** The re-exported slot argument types follow FullCalendar 7\'s `*Arg` → `*Info` ' +
      'rename. The old names are not aliased, because the shapes changed:',
  );
  lines.push('');
  lines.push('   | Old type | New type |');
  lines.push('   | --- | --- |');
  for (const [from, to] of TYPE_RENAMES) {
    const cell = to.startsWith('(') ? to : to.split(', ').map((t) => `\`${t}\``).join(', ');
    lines.push(`   | \`${from}\` | ${cell} |`);
  }
  lines.push('');
  lines.push(
    '   The emitted event payloads (`FullCalendarEventClick`, `FullCalendarDateClick`, …) keep ' +
      'their shapes.',
  );
  lines.push(
    '5. **`updateSize()`** is a deprecated no-op: FullCalendar 7 resizes itself when its ' +
      'container changes size. It stays on the handle so existing code still compiles, and will ' +
      'be removed later. Drop your calls.',
  );
  lines.push(
    '6. **Background events.** The `event` slot no longer renders background events ' +
      '(`display: \'background\'`): FullCalendar 7 routes them through `backgroundEventContent`, ' +
      'which you can pass through `options`.',
  );
  lines.push('');
  return lines.join('\n');
}

export const USAGE_PAGE_SECTIONS = [stylesSection(null), themesSection(null), migrationSection(null)];

// The framework's own packages, which an app already has; every other peer goes
// in the install command.
const FRAMEWORK_CORE = {
  react: ['react', 'react-dom'],
  vue: ['vue'],
  svelte: ['svelte'],
  angular: ['@angular/core', '@angular/common'],
  solid: ['solid-js'],
  lit: ['lit'],
};
const ENGINE_PEERS = ['fullcalendar', 'temporal-polyfill'];

/** The leaf's real peerDependencies (package.json is the source of truth). */
function leafPeers(target) {
  const pkgPath = resolve(import.meta.dirname, '..', 'packages', target, 'package.json');
  return Object.keys(JSON.parse(readFileSync(pkgPath, 'utf8')).peerDependencies ?? {});
}

// ---------------------------------------------------------------------------
// Per-framework "how to obtain the imperative handle" snippets (Phase 21
// `$expose`). Each shows the framework's NATIVE ref mechanism — there is no
// Rozie-level consumer directive for calling a child's method.
// ---------------------------------------------------------------------------

export const HANDLE_USAGE = {
  react: {
    lang: 'tsx',
    code: `import { useRef } from 'react';
import { FullCalendar, type FullCalendarHandle } from '@rozie-ui/fullcalendar-react';

const cal = useRef<FullCalendarHandle>(null);
// <FullCalendar ref={cal} ... />
cal.current?.next();
const api = cal.current?.getApi();`,
  },
  vue: {
    lang: 'vue',
    code: `<script setup>
import { ref } from 'vue';
const cal = ref();          // template ref
</script>

<template>
  <FullCalendar ref="cal" />
  <button @click="cal.next()">Next</button>
</template>`,
  },
  svelte: {
    lang: 'svelte',
    code: `<script>
  let cal;                  // component instance via bind:this
</script>

<FullCalendar bind:this={cal} />
<button onclick={() => cal.next()}>Next</button>`,
  },
  angular: {
    lang: 'ts',
    code: `@Component({ /* ... */ })
export class DemoComponent {
  @ViewChild(FullCalendar) cal!: FullCalendar;  // or the viewChild() signal
  advance() { this.cal.next(); }
  api() { return this.cal.getApi(); }
}`,
  },
  solid: {
    lang: 'tsx',
    code: `import { FullCalendar, type FullCalendarHandle } from '@rozie-ui/fullcalendar-solid';

let handle: FullCalendarHandle | undefined;
// The ref callback receives the HANDLE object (not the DOM node).
<FullCalendar ref={(h) => (handle = h)} />;
handle?.next();
const api = handle?.getApi();`,
  },
  lit: {
    lang: 'ts',
    code: `// The custom element IS the handle — its exposed methods are public
// element methods.
const el = document.querySelector('rozie-full-calendar');
el.next();
const api = el.getApi();`,
  },
};

// ---------------------------------------------------------------------------
// README rendering.
// ---------------------------------------------------------------------------

export function renderReadme(target, ir, pkgName, handleManifest = {}) {
  if (ir.emitDecls === null) {
    throw new Error('renderReadme: FullCalendar.rozie has no <emits> block — the events table is generated from it');
  }
  const usage = USAGE[target];
  if (!usage) throw new Error(`renderReadme: no usage snippet for target "${target}"`);

  const lines = [];
  lines.push(`# ${pkgName}`);
  lines.push('');
  lines.push(
    `Idiomatic **${target}** \`FullCalendar\` — a cross-framework calendar/scheduler ` +
      `compiled from one [Rozie](https://github.com/One-Learning-Community/rozie.js) source wrapping ` +
      `[FullCalendar](https://fullcalendar.io/). This package is generated; do ` +
      `not edit \`src/\` by hand.`,
  );
  lines.push('');

  // Install
  lines.push('## Install');
  lines.push('');
  lines.push('```bash');
  lines.push(`npm i ${pkgName}`);
  lines.push('```');
  lines.push('');
  const peers = leafPeers(target);
  const frameworkPeers = peers.filter((p) => !ENGINE_PEERS.includes(p));
  const toInstall = peers.filter((p) => !FRAMEWORK_CORE[target].includes(p));
  lines.push(
    'Peer dependencies: `fullcalendar` (`^7.1`) and `temporal-polyfill` (`^1.0.7`) + ' +
      frameworkPeers.map((p) => `\`${p}\``).join(' + ') +
      '. Install the peers your app doesn\'t already have alongside this package:',
  );
  lines.push('');
  lines.push('```bash');
  lines.push(`npm i ${pkgName} ${toInstall.join(' ')}`);
  lines.push('```');
  lines.push('');
  lines.push(
    target === 'angular'
      ? 'Add FullCalendar\'s three stylesheets to your app\'s global styles (`angular.json` ' +
          '`styles`, or a global stylesheet for analogjs/Vite); see [Styles](#styles).'
      : 'The component imports FullCalendar\'s CSS itself, so there is no stylesheet import ' +
          'to add; see [Styles](#styles).',
  );
  lines.push('');

  // Disclose the @rozie/runtime-* dependency this leaf actually carries.
  // Derived from its package.json — null when the leaf imports none.
  const runtimeNote = runtimeDepNote(pkgName);
  if (runtimeNote) {
    lines.push(runtimeNote);
    lines.push('');
  }

  // Usage
  lines.push('## Usage');
  lines.push('');
  lines.push('```' + usage.lang);
  lines.push(usage.code);
  lines.push('```');
  lines.push('');

  lines.push(stylesSection(target));
  lines.push(themesSection(target));

  // NOTE: no Angular forms-accessor (CVA) section. flatpickr auto-renders one
  // for any single `model: true` prop, but FullCalendar's lone model prop is
  // `view` (the active view name) — a calendar view name is not a form value,
  // so the forms-accessor section is intentionally gated OUT for this component.

  // Props
  lines.push('## Props');
  lines.push('');
  lines.push('| Name | Type | Default | Two-way (model) | Required |');
  lines.push('| --- | --- | --- | :---: | :---: |');
  for (const p of ir.props) {
    // Escape pipes for the GFM table cell — a union type (`String | Number`)
    // carries a literal `|` that must be `\|` so it is not parsed as a column
    // delimiter (matches the docs/components/fullcalendar.md convention).
    const type = renderPropType(p.typeAnnotation).replace(/\|/g, '\\|');
    const def = renderPropDefault(p.defaultValue);
    const model = p.isModel ? '✓' : '';
    const required = p.required ? '✓' : '';
    lines.push(`| \`${p.name}\` | \`${type}\` | \`${def}\` | ${model} | ${required} |`);
  }
  lines.push('');

  // Events
  lines.push('## Events');
  lines.push('');
  if (target === 'lit' && litEventNamesDiverge(ir.emitDecls.map((d) => d.name))) {
    lines.push(LIT_EVENT_NOTE);
    lines.push('');
  }
  lines.push('| Event | Payload | Description |');
  lines.push('| --- | --- | --- |');
  for (const d of ir.emitDecls) {
    const eventCol = target === 'lit' ? litEventName(d.name) : d.name;
    const payload = d.payload ? typeCodeCell(printTSType(d.payload)) : '—';
    lines.push(`| \`${eventCol}\` | ${payload} | ${d.docs?.description ?? ''} |`);
  }
  lines.push('');

  // Event refs (261212-v8e). The key list is derived from the `<types>` block so the
  // paragraph cannot drift from the interface the consumer's types come from.
  const refDecl = (ir.types?.statements ?? [])
    .map((st) => (st.type === 'ExportNamedDeclaration' ? st.declaration : null))
    .find((decl) => decl?.type === 'TSInterfaceDeclaration' && decl.id.name === 'FullCalendarEventRef');
  if (!refDecl) {
    throw new Error('renderReadme: FullCalendarEventRef not found in the <types> block');
  }
  const refKeys = refDecl.body.body.map((m) => m.key.name);
  const clickEvent = target === 'lit' ? litEventName('eventClick') : 'eventClick';
  lines.push(
    `**Event refs.** The \`event\` and \`oldEvent\` fields, and each entry of \`events\`, are plain refs ` +
      `\`{ ${refKeys.join(', ')} }\`. \`url\` is an empty string when the event has none; FullCalendar ` +
      `renders an event that has a \`url\` as a link the browser follows on click, unless the \`${clickEvent}\` ` +
      `handler calls \`jsEvent.preventDefault()\`. \`extendedProps\` is FullCalendar's own object for the ` +
      `event, not a copy, so treat it as read-only. For anything else on the live event (\`setProp\`, ` +
      `\`setExtendedProp\`, \`remove\`, ...), look it up through the imperative handle with ` +
      `\`getApi()?.getEventById(event.id)\`.`,
  );
  lines.push('');
  if (target === 'vue') {
    lines.push(
      '**Wrapping the calendar in your own Vue component.** If the wrapper re-emits the calendar\'s ' +
        'events under the same names, declare them with `defineEmits` (or the `emits` option). Otherwise ' +
        'Vue treats the parent\'s listener (for example `@event-click`) as a fallthrough attribute and ' +
        'also hands it to the calendar, the wrapper\'s root, so it runs twice: once with the wrapper\'s ' +
        'payload and a second time with the calendar\'s own payload, the bare event ref. This is ' +
        'standard Vue attribute fallthrough, not a Rozie bug.',
    );
    lines.push('');
  }

  // Imperative handle — driven by ir.expose (Phase 21 `$expose`); emit the
  // section only if the source exposes methods.
  if (ir.expose && ir.expose.length > 0) {
    const handleUsage = HANDLE_USAGE[target];
    if (!handleUsage) {
      throw new Error(`renderReadme: no handle-usage snippet for target "${target}"`);
    }
    lines.push('## Imperative handle');
    lines.push('');
    lines.push(
      'Beyond props/events, the component exposes imperative methods (declared once in the ' +
        'Rozie source via `$expose`). Grab a handle with the native ref mechanism and call ' +
        'them directly:',
    );
    lines.push('');
    lines.push('```' + handleUsage.lang);
    lines.push(handleUsage.code);
    lines.push('```');
    lines.push('');
    lines.push('| Method | Description |');
    lines.push('| --- | --- |');
    for (const m of ir.expose) {
      const desc = handleManifest[m.name];
      if (!desc) {
        throw new Error(`renderReadme: exposed method "${m.name}" missing from handle-manifest`);
      }
      lines.push(`| \`${m.name}\` | ${desc} |`);
    }
    lines.push('');
  }

  // Slots — FullCalendar exposes the `event` portal-slot (custom event content).
  // Emit the section only if the source declares any slots.
  if (ir.slots && ir.slots.length > 0) {
    lines.push('## Slots');
    lines.push('');
    const bindSlot = SLOT_BINDING[target];
    if (!bindSlot) throw new Error(`renderReadme: no slot binding for target "${target}"`);
    lines.push('| Slot | Params | Bind as |');
    lines.push('| --- | --- | --- |');
    const seenSlotNames = new Set();
    for (const s of ir.slots) {
      if (seenSlotNames.has(s.name)) continue;
      seenSlotNames.add(s.name);
      lines.push(`| ${renderSlotName(s.name)} | ${slotParams(s)} | ${bindSlot(s.name)} |`);
    }
    lines.push('');
  }

  // Gotchas — three engine behaviors consumers trip over (260929-lya).
  const bind = OPTIONS_BINDING[target];
  if (!bind) throw new Error(`renderReadme: no options binding for target "${target}"`);
  lines.push('## Gotchas');
  lines.push('');
  lines.push(
    '**Events are keyboard-focusable.** Whenever an `eventClick` handler is registered, ' +
      'FullCalendar makes every event interactive (`tabindex="0"`, Enter/Space activation). ' +
      'This wrapper always registers one, because it powers the `eventClick` event. ' +
      'FullCalendar checks the `eventInteractive` option before it checks for handlers, so ' +
      'opt out with `' + bind('{ eventInteractive: false }') + '`. ' +
      'A per-event `interactive: false` also works when the global option is unset.',
  );
  lines.push('');
  lines.push(
    '**`loading` fires only for fetched sources.** It reflects event sources FullCalendar ' +
      'fetches itself (a URL/JSON feed or a function source). The `events` prop is always an ' +
      'in-memory array reconciled synchronously, so with `events` alone `loading` never fires; ' +
      'track your own fetch state instead. For FullCalendar-managed fetching, pass sources ' +
      "through `options` as `eventSources`: `" +
      bind("{ eventSources: [{ url: '/api/events' }] }") + '`.',
  );
  lines.push('');
  lines.push(
    '**`noEventsContent` needs a list view.** The slot renders only in list views, and the ' +
      'baked-in daygrid/timegrid/interaction plugins provide none. Recipe: ' +
      "`import listPlugin from 'fullcalendar/list'` (part of the `fullcalendar` package), pass `" +
      bind('{ plugins: [listPlugin] }') +
      '` (the `plugins` key merges with the baked-in defaults), and set `view` to `listWeek`, ' +
      '`listDay` or `listMonth`. The slot then renders when the list is empty.',
  );
  lines.push('');
  lines.push(
    '**`updateSize` does nothing.** It is deprecated: FullCalendar 7 resizes itself when its ' +
      'container changes size, so the method is a no-op kept for compatibility and will be removed.',
  );
  lines.push('');
  lines.push(
    '**Background events skip the `event` slot.** FullCalendar 7 renders background events ' +
      "(`display: 'background'`) through `backgroundEventContent`, not `eventContent`. " +
      'Pass `backgroundEventContent` through `options` to customize them.',
  );
  lines.push('');

  lines.push(migrationSection(target));

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Docs props-table validator (VALIDATE-NOT-OVERWRITE).
//
// Identical contract to the sortable-list/flatpickr validator. codegen.mjs
// invokes this against docs/components/fullcalendar.md (REQ-27-6 ships a real
// "### Props" table) — ENFORCING: it throws on drift of the IR-derivable
// structural columns (name/type/default).
// ---------------------------------------------------------------------------

export function validateDocsPropsTable(ir, docsMarkdown) {
  const errors = [];

  const propsHeadingIdx = docsMarkdown.indexOf('### Props');
  if (propsHeadingIdx === -1) {
    return { ok: false, errors: ['docs: "### Props" heading not found'], checkedRows: 0 };
  }
  const afterHeading = docsMarkdown.slice(propsHeadingIdx + '### Props'.length);
  const nextHeadingIdx = afterHeading.search(/\n#{1,3}\s/);
  const section = nextHeadingIdx === -1 ? afterHeading : afterHeading.slice(0, nextHeadingIdx);

  const docRows = new Map();
  for (const rawLine of section.split('\n')) {
    const line = rawLine.trim();
    if (!line.startsWith('|')) continue;
    const cells = line
      .split(/(?<!\\)\|/)
      .slice(1, -1)
      .map((c) => c.replace(/\\\|/g, '|').trim());
    if (cells.length < 3) continue;
    const nameMatch = cells[0].match(/^`([^`]+)`$/);
    if (!nameMatch) continue;
    const name = nameMatch[1];
    docRows.set(name, { type: cells[1], def: cells[2] });
  }

  const irNames = new Set(ir.props.map((p) => p.name));
  const docNames = new Set(docRows.keys());
  for (const n of irNames) {
    if (!docNames.has(n)) errors.push(`docs missing prop row: "${n}" (present in source)`);
  }
  for (const n of docNames) {
    if (!irNames.has(n)) errors.push(`docs has stale prop row: "${n}" (absent from source)`);
  }

  const stripCode = (s) => s.replace(/`/g, '').trim();
  for (const p of ir.props) {
    const doc = docRows.get(p.name);
    if (!doc) continue;
    const irType = renderPropType(p.typeAnnotation);
    const docType = stripCode(doc.type);
    const docTypeTokens = docType.split('|').map((t) => t.trim());
    // The IR type may itself be a union (`String | Number`) — every source member
    // must be present in the docs cell (subset check).
    const irTypeTokens = irType.split('|').map((t) => t.trim());
    if (!irTypeTokens.every((t) => docTypeTokens.includes(t))) {
      errors.push(`prop "${p.name}": type drift — source \`${irType}\`, docs \`${docType}\``);
    }
    const irDef = renderPropDefault(p.defaultValue);
    const docDef = stripCode(doc.def);
    if (irDef !== '—' && docDef !== irDef) {
      errors.push(`prop "${p.name}": default drift — source \`${irDef}\`, docs \`${docDef}\``);
    }
  }

  return { ok: errors.length === 0, errors, checkedRows: docRows.size };
}
