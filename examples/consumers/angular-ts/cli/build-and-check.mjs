// Angular CLI regression guard for the FullCalendar leaf's documented setup.
//
// The leaf keeps FullCalendar's CSS as bare `import 'fullcalendar/…css'` side
// effects, so the CSS always matches the consumer's installed `fullcalendar`
// (its `.fc-*` class names are content hashes that change between releases).
// Vite/analogjs and webpack deliver those imports. The Angular CLI application
// builder (`@angular/build:application`) does not: it bundles a `.css` imported
// from TypeScript into a `main-*.css` it never links. So the documented Angular
// CLI setup adds the three sheets to angular.json `styles`.
//
// This builds ./src (renders @rozie-ui/fullcalendar-angular) through the real
// builder, the same Architect path `ng build` takes, twice:
//
//   1. `production` (with the `styles` entries): the page must DELIVER the
//      skeleton, classic-theme and palette rules (in a stylesheet index.html links,
//      or in the JS; a rule only in an unlinked `.css` file does not count), and
//      the rendered calendar must be themed (toolbar button = the palette colour).
//   2. `unstyled` (`styles: []`): the same checks must FAIL, which is why the
//      setup step exists. If this ever starts passing, the builder links TS-imported
//      CSS and the documented step can go.
//
// Selectors and the colour are read from the installed fullcalendar sheets, so a
// FullCalendar update that rehashes its classes doesn't break the guard.
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Architect } from '@angular-devkit/architect';
import { WorkspaceNodeModulesArchitectHost } from '@angular-devkit/architect/node/index.js';
import { logging, schema, workspaces } from '@angular-devkit/core';
import { NodeJsSyncHost } from '@angular-devkit/core/node/index.js';
import { chromium } from '@playwright/test';

const root = dirname(fileURLToPath(import.meta.url));
const requireFromApp = createRequire(join(root, '..', 'package.json'));

// ---- what must be delivered, from the installed sheets ----
const sheet = (spec) => readFileSync(requireFromApp.resolve(spec), 'utf8');
// A rule whose selector is a single class (`.fc-5r {`): a CSS rule, not the bare
// class name the engine's own JS also contains.
const ruleFor = (spec, prefix) => {
  const m = sheet(spec).match(new RegExp(`(?:^|\\n)\\.(${prefix}[A-Za-z0-9_-]+)\\s*\\{`));
  if (!m) throw new Error(`no single-class .${prefix}* rule in ${spec}`);
  return { label: `.${m[1]} {`, re: new RegExp(`\\.${m[1]}\\s*\\{`) };
};
const checks = [
  ['fullcalendar/skeleton.css', ruleFor('fullcalendar/skeleton.css', 'fc-')],
  ['fullcalendar/themes/classic/theme.css', ruleFor('fullcalendar/themes/classic/theme.css', 'fc-classic-')],
  ['fullcalendar/themes/classic/palette.css', { label: '--fc-classic-button: #…', re: /--fc-classic-button\s*:\s*#/ }],
];
const hex = sheet('fullcalendar/themes/classic/palette.css').match(/--fc-classic-button\s*:\s*#([0-9a-f]{6})\b/i);
if (!hex) throw new Error('no --fc-classic-button hex in palette.css');
const themedButton = `rgb(${[0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).join(', ')})`;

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
logger.subscribe((e) => {
  if (e.level === 'error' || e.level === 'fatal') console.error(e.message);
});

async function build(configuration, outDir) {
  rmSync(join(root, outDir), { recursive: true, force: true });
  const run = await architect.scheduleTarget(
    { project: 'app', target: 'build', configuration },
    {},
    { logger },
  );
  const out = await run.lastOutput;
  await run.stop();
  if (!out.success) throw new Error(`the Angular CLI build (${configuration}) failed`);
  return join(root, outDir, 'browser');
}

function delivered(browserDir) {
  const files = readdirSync(browserDir);
  const html = readFileSync(join(browserDir, 'index.html'), 'utf8');
  const texts = files
    .filter((f) => f.endsWith('.js') || (f.endsWith('.css') && html.includes(f)))
    .map((f) => readFileSync(join(browserDir, f), 'utf8'));
  return checks.map(([name, { label, re }]) => ({ name, label, hit: texts.some((t) => re.test(t)) }));
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
async function renderedButtonColor(browserDir) {
  const server = createServer((req, res) => {
    let p = join(browserDir, decodeURIComponent((req.url ?? '/').split('?')[0]));
    if (p.endsWith('/') || !existsSync(p)) p = join(browserDir, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' });
    res.end(readFileSync(p));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const next = page.getByRole('button', { name: /^Next / });
    await next.waitFor({ timeout: 15_000 });
    if (errors.length > 0) throw new Error(`page errors: ${errors.join('; ')}`);
    return await next.evaluate((el) => getComputedStyle(el).backgroundColor);
  } finally {
    await browser.close();
    server.close();
  }
}

let failed = false;
const report = (ok, msg) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`);
  if (!ok) failed = true;
};

// 1. Documented setup: delivered and themed.
const styled = await build('production', 'dist');
for (const { name, label, hit } of delivered(styled)) {
  report(hit, `[with angular.json styles] ${name}: \`${label}\` ${hit ? 'delivered' : 'NOT delivered'}`);
}
const styledColor = await renderedButtonColor(styled);
report(styledColor === themedButton, `[with angular.json styles] toolbar button ${styledColor} (themed = ${themedButton})`);

// 2. Without the step: not delivered and not themed (why the step exists).
const unstyled = await build('unstyled', 'dist-unstyled');
const missing = delivered(unstyled).filter((c) => !c.hit);
report(
  missing.length === checks.length,
  `[without styles] the leaf's CSS imports are not delivered by the builder (${missing.length}/${checks.length} missing)`,
);
const unstyledColor = await renderedButtonColor(unstyled);
report(unstyledColor !== themedButton, `[without styles] toolbar button ${unstyledColor} (unthemed)`);

if (failed) process.exit(1);
console.log('Angular CLI: the documented angular.json `styles` setup delivers the FullCalendar CSS.');
