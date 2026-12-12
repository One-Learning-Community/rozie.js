/**
 * Fix round 3 (0.11 wave) — the character-reference probe set every target suite runs.
 *
 * A static attribute value in a `.rozie` template (and each static part of a value with a
 * `{{ }}`) means what an HTML parser reads from that attribute; static text means what an HTML
 * parser reads from that text. The expected values below are what parse5 (the WHATWG reference
 * parser) produces; `characterReferences.test.ts` in core re-checks every one against parse5.
 */

/** [source as written in the attribute, value an HTML parser reads] */
export const ATTRIBUTE_PROBES: ReadonlyArray<readonly [string, string]> = [
  ['a &amp; b', 'a & b'],
  ['a & b', 'a & b'],
  ['&amp;amp;', '&amp;'],
  ['&nbsp;', ' '],
  ['&copy;', '©'],
  ['&hellip;', '…'],
  ['&apos;', "'"],
  ['&check;', '✓'],
  ['&lbrace;x&rbrace;', '{x}'],
  ['&#x1F600;', '\u{1F600}'],
  ['&#0;', '�'],
  ['&#xD800;', '�'],
  ['&#x110000;', '�'],
  ['&amp b', '& b'],
  ['&ampx', '&ampx'],
  ['&copy x', '© x'],
  ['&copy=2', '&copy=2'],
  ['&#65', 'A'],
  ['&#x41', 'A'],
  ['x&y=1&region=eu&param=1&notify=0&times=2', 'x&y=1&region=eu&param=1&notify=0&times=2'],
  ['AT&T; Verizon', 'AT&T; Verizon'],
  ['&foo;', '&foo;'],
  ['say "hi"', 'say "hi"'],
  ["it's", "it's"],
  ['a<b', 'a<b'],
  ['a &lt; b', 'a < b'],
  ['&amp;lt;', '&lt;'],
  ['&#96;', '`'],
  ['&#36;{x}', '${x}'],
  ['&#92;', '\\'],
  ['&#123;x&#125;', '{x}'],
  ['&#123;&#123; x &#125;&#125;', '{{ x }}'],
  ['&#10;', '\n'],
  ['&lt;/script&gt;', '</script>'],
];

/** [source as written in text, text an HTML parser reads] */
export const TEXT_PROBES: ReadonlyArray<readonly [string, string]> = [
  ['a &amp; b', 'a & b'],
  ['&region=eu', '®ion=eu'],
  ['&lt;b&gt;', '<b>'],
  ['&#123;&#123; x &#125;&#125;', '{{ x }}'],
  ['a { b }', 'a { b }'],
];

/** The attribute quote that can hold `value` as written. */
function quoted(value: string): string {
  return value.includes('"') ? `'${value}'` : `"${value}"`;
}

export interface ProbeCase {
  /** `plain:N`, `interpolated:N` or `text:N` plus the source, for test names. */
  label: string;
  kind: 'plain' | 'interpolated' | 'text';
  /** A one-element component: `<span class="probe" title="…">` or `<p class="probe">…</p>`. */
  source: string;
  /** What an HTML parser reads: the title value (for `interpolated`, its static part), or the text. */
  expected: string;
}

/**
 * One component per probe, so a probe that breaks the output fails alone: the plain static
 * value `title="PROBE"`, the static part of an interpolated value `title="PROBE{{ $data.e }}"`
 * (`e` is the empty string), and static text `<p>PROBE</p>`.
 */
export const PROBE_CASES: readonly ProbeCase[] = [
  ...ATTRIBUTE_PROBES.map(([src, expected], i): ProbeCase => ({
    label: `plain:${i} ${JSON.stringify(src)}`,
    kind: 'plain',
    source: component(`<span class="probe" title=${quoted(src)}></span>`),
    expected,
  })),
  ...ATTRIBUTE_PROBES.map(([src, expected], i): ProbeCase => ({
    label: `interpolated:${i} ${JSON.stringify(src)}`,
    kind: 'interpolated',
    source: component(`<span class="probe" title=${quoted(`${src}{{ $data.e }}`)}></span>`),
    expected,
  })),
  ...TEXT_PROBES.map(([src, expected], i): ProbeCase => ({
    label: `text:${i} ${JSON.stringify(src)}`,
    kind: 'text',
    source: component(`<p class="probe">${src}</p>`),
    expected,
  })),
];

function component(body: string): string {
  return `<rozie name="CharRefProbe">\n<data>{ e: '' }</data>\n<template>\n<div>\n  ${body}\n</div>\n</template>\n</rozie>`;
}
