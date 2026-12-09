/**
 * JSX whitespace helpers for the two JSX-emitting targets (React + Solid), for text core has
 * already condensed with Vue's rules (Gate A, ir/lowerers/condenseWhitespace.ts). The old
 * boundary helper (260709-f7q, which restored a `{" "}` where Babel strips a line-broken edge
 * run) is gone: after condensing, ordinary text holds no line break, so JSX keeps it verbatim.
 */

/**
 * Gate A (data-table 0.10.x patch) — text inside `<pre>` / `<textarea>` (IR
 * `preserveWhitespace`). JSX re-flows text children: it trims every line and joins them with one
 * space (React), or collapses every whitespace run (Solid), so `a  b⏎  c` cannot be written as a
 * JSX text child. Emit it as a string-literal expression child instead, which JSX renders
 * verbatim and which no line-based re-indent can reach.
 */
export function jsxPreservedText(text: string): string {
  return `{${JSON.stringify(text)}}`;
}

/**
 * Gate A — a whitespace-only node core marked `formatting` (it renders nothing under Vue's rules).
 * JSX drops a whitespace-only child that holds a line break, so that text is printed as is and
 * keeps the output's line layout; one without a line break would render as a space in JSX, so it
 * is omitted.
 */
export function jsxFormattingText(text: string): string {
  return /[\r\n]/.test(text) ? text : '';
}

/**
 * Ordinary JSX text. A no-break space character is written as `&nbsp;`, which JSX decodes back
 * to U+00A0: Solid's JSX transform treats the bare character as whitespace and rendered an
 * ordinary space, while `&nbsp;` survives on both JSX targets as it does on the other four.
 */
export function jsxText(text: string): string {
  return text.includes('\u00a0') ? text.replace(/\u00a0/g, '&nbsp;') : text;
}
