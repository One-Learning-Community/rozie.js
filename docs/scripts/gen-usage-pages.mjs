/**
 * gen-usage-pages.mjs — generate one "Usage examples" page per @rozie-ui
 * component, with a code-group tab per target.
 *
 * Single source of truth: the per-component `scripts/readme.mjs` already holds
 * the idiomatic per-framework consumption snippets (`USAGE`) and the
 * imperative-handle snippets (`HANDLE_USAGE`) used to render the published
 * per-leaf READMEs. This script imports those exact objects and emits a
 * VitePress page from them, so the docs can never drift from the READMEs.
 *
 * The emitted pages (`docs/components/<slug>-usage.md`) are generated artifacts
 * — do NOT edit them by hand; edit the component's `readme.mjs` and re-run.
 * Wired into `docs` `dev`/`build` so the site always regenerates them.
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { COMPONENTS_DIR, UI_DIR, displayNameFor } from './display-name.mjs';
import { TARGET_LABELS, isPartialDebut, publishedTargets } from './publish-status.mjs';

// Emit order + tab labels. Lit's `lang` comes through as `ts` from USAGE.
const TARGETS = [
  ['react', 'React'],
  ['vue', 'Vue'],
  ['svelte', 'Svelte'],
  ['angular', 'Angular'],
  ['solid', 'Solid'],
  ['lit', 'Lit'],
];

/** A `::: code-group` block from a `{ target: { lang, code } }` map. Only
 * targets present (with non-empty code) are emitted, in TARGETS order. */
/** Normalize a target's entry to a list of `{ title, lang, code }` example sets.
 * Accepts either the single-snippet shape `{ lang, code }` (most components) or
 * an aligned list of sets `[{ title, lang, code }, …]` (e.g. data-table). */
function setsFor(snippets, target) {
  const v = snippets?.[target];
  if (!v) return [];
  if (Array.isArray(v)) return v;
  return [{ title: null, lang: v.lang, code: v.code }];
}

/** The number of aligned example sets across targets. */
function setCount(snippets) {
  let n = 0;
  for (const [target] of TARGETS) n = Math.max(n, setsFor(snippets, target).length);
  return n;
}

/** The title for set `i` (first target that declares one), or null. */
function setTitle(snippets, i) {
  for (const [target] of TARGETS) {
    const s = setsFor(snippets, target)[i];
    if (s?.title) return s.title;
  }
  return null;
}

/** Leading-comment syntax per snippet `lang`, used to prepend the
 * not-yet-published caveat directly into an unpublished target's tab. */
const LINE_COMMENT_LANGS = new Set(['ts', 'tsx']);
const HTML_COMMENT_LANGS = new Set(['vue', 'svelte']);

/** Prefix `code` with a one-line "not yet published" caveat, in whatever
 * comment syntax its language supports at the top of the file. */
function withUnpublishedCaveat(code, lang, pkgName) {
  const text = `${pkgName} is not yet published to npm — this shows the workspace build, for review only.`;
  if (LINE_COMMENT_LANGS.has(lang)) return `// ${text}\n${code}`;
  if (HTML_COMMENT_LANGS.has(lang)) return `<!-- ${text} -->\n${code}`;
  // Unknown lang: still safe to skip rather than risk breaking the snippet.
  return code;
}

/** A `::: code-group` for set `i` — one tab per target that has that set.
 * When `slug` is a partial debut, every tab for a not-yet-published target
 * gets a leading caveat comment (see `withUnpublishedCaveat`). */
function codeGroup(snippets, i = 0, slug = null) {
  const published = slug ? new Set(publishedTargets(slug)) : null;
  const tabs = [];
  for (const [target, label] of TARGETS) {
    const snip = setsFor(snippets, target)[i];
    if (!snip?.code) continue;
    const code =
      published && !published.has(target)
        ? withUnpublishedCaveat(snip.code, snip.lang, `@rozie-ui/${slug}-${target}`)
        : snip.code;
    tabs.push(`\`\`\`${snip.lang} [${label}]\n${code}\n\`\`\``);
  }
  if (tabs.length === 0) return null;
  return `::: code-group\n\n${tabs.join('\n\n')}\n\n:::`;
}

/** Whether `<slug>.md` documents an `## Accessibility` section — checked so
 * the "showcase & API" link's promise below is never false. Verified (Task 6,
 * 260802-tmo): only 13 of the ~40 component docs pages actually carry this
 * heading (combobox, command-palette, data-table-grid-mode, dialog, select,
 * number-field, otp, popover, resizable, slider, switch, tags, toast). */
function hasAccessibilitySection(slug) {
  const page = resolve(COMPONENTS_DIR, `${slug}.md`);
  if (!existsSync(page)) return false;
  return /^##\s+Accessibility\b/m.test(readFileSync(page, 'utf8'));
}

/** Whether the family documents theming anywhere a reader can reach: a dedicated
 * `<slug>-theming.md` page, or a `## Theming` / `### Theming` heading inside
 * `<slug>.md`. Checked so the "showcase & API" link never promises a theming
 * section that does not exist (twelve families — captcha, chartjs, codemirror,
 * cropper, fullcalendar, lexical, maplibre, pdf, sortable-list, tiptap,
 * wavesurfer — have neither). */
function hasThemingDocs(slug) {
  if (existsSync(resolve(COMPONENTS_DIR, `${slug}-theming.md`))) return true;
  const page = resolve(COMPONENTS_DIR, `${slug}.md`);
  if (!existsSync(page)) return false;
  return /^#{2,3}\s+Theming\b/m.test(readFileSync(page, 'utf8'));
}

const OVERVIEW_PLUS_API = new Set(['data-table']);

function relatedLinks(slug, name) {
  const extras = [];
  if (hasThemingDocs(slug)) extras.push('theming');
  if (hasAccessibilitySection(slug)) extras.push('accessibility');
  const tail =
    extras.length === 0
      ? ''
      : extras.length === 1
        ? `, and ${extras[0]}`
        : `, ${extras[0]}, and ${extras[1]}`;
  // data-table's `<slug>` page is an overview and its reference lives on `<slug>-api` (P-17). Other
  // families with an `-api` page still keep reference tables on `<slug>`, so they keep one link.
  // The API page of an overview + API family carries no theming section: theming has its own
  // `<slug>-theming` link below, so its tail names accessibility only.
  const apiExtras = extras.filter((e) => e !== 'theming');
  const apiTail = apiExtras.length === 0 ? '' : `, and ${apiExtras.join(', and ')}`;
  const links = OVERVIEW_PLUS_API.has(slug)
    ? [
        `- [${name} overview](/components/${slug}) — what the component does and where each feature is documented.`,
        `- [${name} API reference](/components/${slug}-api) — the full prop / event / slot / handle reference${apiTail}.`,
      ]
    : [`- [${name} — showcase & API](/components/${slug}) — the full prop / event / slot / handle reference${tail}.`];
  if (existsSync(resolve(COMPONENTS_DIR, `${slug}-theming.md`))) {
    links.push(`- [${name} theming](/components/${slug}-theming) — the complete customizable-token table.`);
  }
  if (existsSync(resolve(COMPONENTS_DIR, `${slug}-comparison.md`))) {
    links.push(`- [${name} comparison](/components/${slug}-comparison) — how it stacks up against the per-framework libraries.`);
  }
  if (existsSync(resolve(COMPONENTS_DIR, `${slug}-demo.md`))) {
    links.push(`- [${name} — live demo](/components/${slug}-demo) — the real package running in the page, plus the one \`.rozie\` source and all six generated outputs.`);
  }
  return links.join('\n');
}

function renderPage(slug, name, usage, handle, extraSections = []) {
  const nUsage = setCount(usage);
  if (nUsage === 0) throw new Error(`gen-usage-pages: no USAGE snippets for "${slug}"`);
  const partial = isPartialDebut(slug);
  const published = publishedTargets(slug);
  const handleGroup = codeGroup(handle, 0, slug);

  const parts = [];
  parts.push('---');
  parts.push(`title: ${name} — usage examples`);
  // Surface the per-demo `### ` sub-sections (e.g. data-table's 11 usage sets)
  // in the "On this page" outline — VitePress defaults to level 2 only, which
  // hides them. Single-snippet pages have no H3s, so this is a no-op for them.
  parts.push('outline: [2, 3]');
  if (partial) {
    // Consumed by <PublishedTargetsNotice /> below — see publish-status.mjs.
    parts.push(`family: ${slug}`);
    parts.push(`publishedTargets: [${published.map((t) => `'${t}'`).join(', ')}]`);
  }
  parts.push('---');
  parts.push('');
  parts.push(`<!-- GENERATED by docs/scripts/gen-usage-pages.mjs from packages/ui/${slug}/scripts/readme.mjs — do not edit by hand. -->`);
  parts.push('');
  parts.push(`# ${name} — usage examples`);
  parts.push('');
  if (partial) {
    parts.push('<PublishedTargetsNotice />');
    parts.push('');
    const publishedLabels = published.map((t) => TARGET_LABELS[t]).join('/');
    parts.push(
      published.length === 0
        ? `\`${name}\` is designed to ship as six pre-compiled, per-framework packages from a single \`.rozie\` source, but none has published to npm yet. The snippets below show the idiomatic consumption code for each target's workspace build — for review, not yet installable.`
        : `\`${name}\` is designed to ship as six pre-compiled, per-framework packages from a single \`.rozie\` source. Today only the ${publishedLabels} package is on npm — install that one for real use. The other tabs below show the same idiomatic consumption code against each target's workspace build, for review ahead of their own debut.`,
    );
  } else {
    parts.push(
      `\`${name}\` ships as six pre-compiled, per-framework packages from a single \`.rozie\` source — install only the one for your framework (no Rozie toolchain, no build-time compile step). Each carries its engine + framework peers as **peer dependencies**, so you control their versions. The snippets below are the same idiomatic consumption code shown in each package's README; switch the tab to your framework.`,
    );
  }
  parts.push('');
  parts.push('## Usage');
  parts.push('');
  for (let i = 0; i < nUsage; i++) {
    const group = codeGroup(usage, i, slug);
    if (!group) continue;
    const title = setTitle(usage, i);
    if (title) {
      parts.push(`### ${title}`);
      parts.push('');
    }
    parts.push(group);
    parts.push('');
  }
  if (handleGroup) {
    parts.push('## Imperative handle');
    parts.push('');
    parts.push(
      `Beyond props and events, \`${name}\` exposes imperative methods (declared once in the \`.rozie\` source via \`$expose\`). Grab a handle through your framework's native ref mechanism and call them directly:`,
    );
    parts.push('');
    parts.push(handleGroup);
    parts.push('');
  }
  // Optional family prose (e.g. fullcalendar's styles / themes / migration
  // sections): markdown strings exported as `USAGE_PAGE_SECTIONS` by the same
  // readme.mjs that renders them into the leaf READMEs.
  for (const section of extraSections) {
    parts.push(section.trimEnd());
    parts.push('');
  }
  parts.push('## See also');
  parts.push('');
  parts.push(relatedLinks(slug, name));
  parts.push('');
  return parts.join('\n');
}

async function main() {
  const slugs = readdirSync(UI_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(resolve(UI_DIR, d.name, 'scripts', 'readme.mjs')))
    .map((d) => d.name)
    .sort();

  const written = [];
  for (const slug of slugs) {
    const mod = pathToFileURL(resolve(UI_DIR, slug, 'scripts', 'readme.mjs')).href;
    const { USAGE, HANDLE_USAGE, USAGE_PAGE_SECTIONS } = await import(mod);
    if (!USAGE) {
      throw new Error(`gen-usage-pages: ${slug}/scripts/readme.mjs does not export USAGE`);
    }
    const name = displayNameFor(slug);
    const page = renderPage(slug, name, USAGE, HANDLE_USAGE, USAGE_PAGE_SECTIONS ?? []);
    const out = resolve(COMPONENTS_DIR, `${slug}-usage.md`);
    writeFileSync(out, page);
    written.push(`${slug} → ${name}`);
  }

  console.log(`[gen-usage-pages] wrote ${written.length} usage pages:`);
  for (const w of written) console.log(`  - ${w}`);
}

await main();
