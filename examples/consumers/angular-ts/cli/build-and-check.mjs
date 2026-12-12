// Angular CLI regression guard for engine CSS shipped by an Angular leaf.
//
// The Angular CLI application builder (`@angular/build:application`) bundles a
// `.css` imported from TypeScript into a `main-*.css` that it never links, so a
// leaf that left `import 'fullcalendar/skeleton.css'` in its JS rendered unstyled
// there, while Vite/analogjs (the VR harness's Angular build) applied it fine.
// The Angular emitter now ships such sheets as component styles. This builds
// ./src (which renders @rozie-ui/fullcalendar-angular and sets up no CSS of its
// own) through the real builder, the same Architect path `ng build` takes, and
// asserts FullCalendar's skeleton and classic-theme rules are DELIVERED: present
// in the JS (component styles) or in a stylesheet index.html links. A rule that
// only sits in an unlinked `.css` file does not count.
//
// The selectors checked are read from the installed fullcalendar's own sheets,
// so a FullCalendar update that rehashes its class names doesn't break the guard.
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Architect } from '@angular-devkit/architect';
import { WorkspaceNodeModulesArchitectHost } from '@angular-devkit/architect/node/index.js';
import { logging, schema, workspaces } from '@angular-devkit/core';
import { NodeJsSyncHost } from '@angular-devkit/core/node/index.js';

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, 'dist');
rmSync(dist, { recursive: true, force: true });

// ---- build (what `ng build` runs; @angular/cli itself is not needed) ----
const { workspace } = await workspaces.readWorkspace(
  root,
  workspaces.createWorkspaceHost(new NodeJsSyncHost()),
);
const registry = new schema.CoreSchemaRegistry();
registry.addPostTransform(schema.transforms.addUndefinedDefaults);
registry.useXDeprecatedProvider((msg) => console.warn(msg));
const architect = new Architect(new WorkspaceNodeModulesArchitectHost(workspace, root), registry);
const logger = new logging.IndentLogger('ng');
logger.subscribe((e) => console.log(e.message));
const run = await architect.scheduleTarget({ project: 'app', target: 'build' }, {}, { logger });
const out = await run.lastOutput;
await run.stop();
if (!out.success) {
  console.error('FAIL: the Angular CLI build failed');
  process.exit(1);
}

// ---- what the page actually delivers ----
const browser = join(dist, 'browser');
const files = readdirSync(browser);
const html = readFileSync(join(browser, 'index.html'), 'utf8');
const linked = files.filter((f) => f.endsWith('.css') && html.includes(f));
const unlinked = files.filter((f) => f.endsWith('.css') && !html.includes(f));
const delivered = [
  ...files.filter((f) => f.endsWith('.js')),
  ...linked,
].map((f) => readFileSync(join(browser, f), 'utf8'));

// ---- the rules that must be delivered, from the installed sheets ----
// Read from the fullcalendar this app installs (the leaf's peer).
const leafRequire = createRequire(join(root, '..', 'package.json'));
// A rule whose selector is a single class (`.fc-5r {`), so the needle is a CSS
// rule, not the bare class name the engine's own JS also contains.
const ruleFor = (spec, prefix) => {
  const css = readFileSync(leafRequire.resolve(spec), 'utf8');
  const m = css.match(new RegExp(`(?:^|\\n)\\.(${prefix}[A-Za-z0-9_-]+)\\s*\\{`));
  if (!m) throw new Error(`no single-class .${prefix}* rule in ${spec}`);
  return { label: `.${m[1]} {`, re: new RegExp(`\\.${m[1]}\\s*\\{`) };
};
const checks = [
  ['fullcalendar/skeleton.css', ruleFor('fullcalendar/skeleton.css', 'fc-')],
  ['fullcalendar/themes/classic/theme.css', ruleFor('fullcalendar/themes/classic/theme.css', 'fc-classic-')],
  ['fullcalendar/themes/classic/palette.css', { label: '--fc-classic-button: #…', re: /--fc-classic-button\s*:\s*#/ }],
];

let failed = false;
for (const [sheet, { label, re }] of checks) {
  const hit = delivered.some((text) => re.test(text));
  console.log(`${hit ? 'ok  ' : 'FAIL'} ${sheet}: \`${label}\` ${hit ? 'delivered' : 'NOT delivered'}`);
  if (!hit) failed = true;
}
// The leaf ships its imported sheets `::ng-deep`-prefixed; the consumer's Angular
// linker must compile that away (a browser drops a rule it can't parse).
const ngDeep = delivered.some((text) => text.includes('::ng-deep'));
console.log(`${ngDeep ? 'FAIL' : 'ok  '} no raw \`::ng-deep\` reaches the browser`);
if (ngDeep) failed = true;
if (failed) {
  if (unlinked.length > 0) {
    console.error(`(unlinked stylesheets in the output, which the page never loads: ${unlinked.join(', ')})`);
  }
  process.exit(1);
}
console.log('Angular CLI build delivers the FullCalendar leaf CSS.');
