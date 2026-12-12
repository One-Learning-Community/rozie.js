/**
 * Fix round 3 (0.11 wave) — the two character-reference decoders, checked against parse5.
 *
 * `decodeAttributeValue` reads a value with HTML attribute rules (a legacy named reference with
 * no `;` before `=` or an alphanumeric stays as written: `&region=eu`), `decodeCharacterReferences`
 * reads text with HTML text rules (`&region=eu` is `®ion=eu`) and must never read a tag out of
 * the text (`a<b` was cut to `a`).
 */
import { parseFragment } from 'parse5';
import { describe, expect, it } from 'vitest';
import { decodeAttributeValue, decodeCharacterReferences } from '../src/emit/jsxBoundaryWhitespace.js';
import { ATTRIBUTE_PROBES, TEXT_PROBES } from './helpers/characterReferenceProbes.js';

function parse5Attribute(value: string): string {
  const frag = parseFragment(`<a t="${value.replace(/"/g, '&quot;')}"></a>`) as any;
  return frag.childNodes[0].attrs[0].value;
}

function parse5Text(text: string): string {
  const frag = parseFragment(`<div>${text.replace(/</g, '&lt;')}</div>`) as any;
  return frag.childNodes[0].childNodes.map((n: any) => n.value).join('');
}

// Extra inputs beyond the shared probe set: text that holds markup-like characters, and the
// places where attribute and text rules differ.
const EXTRA = ['a<b', 'a <b>c</b> d', '&amp<', '&lt<b', 'x&y=1&region=eu&param=1&notify=0&times=2', '&copy x', '&#x110000;', '<!-- c -->', '</p>x', '&#65<i>'];

describe('decodeAttributeValue (HTML attribute rules)', () => {
  for (const [src, expected] of ATTRIBUTE_PROBES) {
    it(`${JSON.stringify(src)} reads as ${JSON.stringify(expected)}, as parse5 reads it`, () => {
      expect(parse5Attribute(src)).toBe(expected);
      expect(decodeAttributeValue(src)).toBe(expected);
    });
  }
  for (const src of EXTRA) {
    it(`${JSON.stringify(src)} matches parse5`, () => {
      expect(decodeAttributeValue(src)).toBe(parse5Attribute(src));
    });
  }
});

describe('decodeCharacterReferences (HTML text rules, tag-safe)', () => {
  for (const [src, expected] of TEXT_PROBES) {
    it(`${JSON.stringify(src)} reads as ${JSON.stringify(expected)}, as parse5 reads it`, () => {
      expect(parse5Text(src)).toBe(expected);
      expect(decodeCharacterReferences(src)).toBe(expected);
    });
  }
  for (const src of [...EXTRA, ...ATTRIBUTE_PROBES.map(([s]) => s)]) {
    it(`${JSON.stringify(src)} matches parse5`, () => {
      expect(decodeCharacterReferences(src)).toBe(parse5Text(src));
    });
  }
});
