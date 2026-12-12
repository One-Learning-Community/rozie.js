/**
 * Template whitespace, decided once for every target (Gate A, data-table 0.10.x patch).
 *
 * Each emitter used to apply its own rule to the raw text nodes, and they drifted: Lit, Svelte,
 * React and Solid dropped the line break between `{{ n }}` and `<b>items</b>` ("3items") where
 * Vue renders "3 items"; Angular dropped a same-line space between two elements; React, Solid
 * and Angular re-indented `<pre>` content. Vue's `condense` mode is the reference, so the rule
 * lives here and every emitter receives the same text nodes:
 *
 *   - Adjacent text nodes are merged first (the parser drops comments, which can leave two).
 *   - A whitespace-only node renders NOTHING when it is the first or last child of an element (or
 *     of the template root), or when it sits between two elements and contains a line break. It
 *     stays in the tree, verbatim, marked `formatting`: it is the emitted output's line layout.
 *     An emitter prints it only where its own framework is certain to drop it, otherwise omits it.
 *   - Any other whitespace-only node (next to text or an interpolation, or between two elements on
 *     one line) renders as one space: its text becomes ' '.
 *   - Any other text node has each whitespace run condensed to one space.
 *   - Inside <pre> / <textarea> nothing is condensed. A newline right after the opening tag is
 *     dropped (HTML and Vue both do), and every text node is marked `preserveWhitespace` so an
 *     emitter that re-indents or re-flows text can emit it verbatim.
 *
 * Returns a new tree; the input AST is not mutated (the language server reads it too).
 */
import type { TemplateAST, TemplateNode } from '../../ast/blocks/TemplateAST.js';

const WS_ONLY = /^[\t\r\n\f ]*$/;
const WS_RUN = /[\t\r\n\f ]+/g;
const LINE_BREAK = /[\r\n]/;
const PRESERVE_TAGS = new Set(['pre', 'textarea']);
// HTML raw-text elements: their content is not markup. Text in one is kept verbatim and marked
// `rawText` (fix round 1, F9), so no emitter escapes it as ordinary text.
const RAW_TEXT_TAGS = new Set(['style', 'script']);

export function condenseTemplateWhitespace(template: TemplateAST): TemplateAST {
  return { ...template, children: condenseChildren(template.children, false) };
}

function mergeAdjacentText(nodes: readonly TemplateNode[]): TemplateNode[] {
  const out: TemplateNode[] = [];
  for (const node of nodes) {
    const last = out[out.length - 1];
    if (node.type === 'TemplateText' && last && last.type === 'TemplateText') {
      out[out.length - 1] = {
        ...last,
        text: last.text + node.text,
        loc: { start: last.loc.start, end: node.loc.end },
      };
    } else {
      out.push(node);
    }
  }
  return out;
}

function condenseChildren(nodes: readonly TemplateNode[], inPre: boolean): TemplateNode[] {
  const merged = mergeAdjacentText(nodes);
  const out: TemplateNode[] = [];
  for (let i = 0; i < merged.length; i++) {
    const node = merged[i]!;
    if (node.type === 'TemplateElement' && RAW_TEXT_TAGS.has(node.tagName.toLowerCase())) {
      const children = mergeAdjacentText(node.children).map((c) =>
        c.type === 'TemplateText' ? { ...c, rawText: true as const } : c,
      );
      out.push({ ...node, children });
      continue;
    }
    if (node.type === 'TemplateElement') {
      const preserves = PRESERVE_TAGS.has(node.tagName.toLowerCase());
      const childPre = inPre || preserves;
      let children = condenseChildren(node.children, childPre);
      if (preserves) children = markLeadingNewline(children);
      out.push({ ...node, children });
      continue;
    }
    if (node.type !== 'TemplateText') {
      out.push(node);
      continue;
    }
    if (inPre) {
      out.push({ ...node, preserveWhitespace: true });
      continue;
    }
    if (WS_ONLY.test(node.text)) {
      const prev = merged[i - 1];
      const next = merged[i + 1];
      const rendersNothing =
        !prev ||
        !next ||
        (prev.type === 'TemplateElement' && next.type === 'TemplateElement' && LINE_BREAK.test(node.text));
      out.push(rendersNothing ? { ...node, formatting: true } : { ...node, text: ' ' });
      continue;
    }
    out.push({ ...node, text: node.text.replace(WS_RUN, ' ') });
  }
  return out;
}

/**
 * HTML drops one line break right after `<pre>` / `<textarea>`, and so does Vue. The text keeps it
 * and is marked instead: Vue, Svelte and Lit hand it to an HTML parser that drops it, while the
 * JSX and Angular emitters drop it themselves (Angular writes line breaks as `&#10;`, which its
 * parser does not drop). Dropping it here as well lost a second, authored blank line.
 */
function markLeadingNewline(children: TemplateNode[]): TemplateNode[] {
  const first = children[0];
  if (!first || first.type !== 'TemplateText' || !/^\r?\n/.test(first.text)) return children;
  return [{ ...first, preLeadingNewline: true }, ...children.slice(1)];
}
