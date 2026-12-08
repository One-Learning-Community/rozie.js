import { describe, expect, it } from 'vitest';
import { indentCode } from '../codegen/indentCode.js';

describe('indentCode — indents code, not template-literal text', () => {
  it('indents plain code lines and keeps blank lines empty', () => {
    expect(indentCode('a;\n\nb;')).toBe('  a;\n\n  b;');
  });

  it('leaves the continuation lines of a multi-line template literal alone', () => {
    expect(indentCode('const s = `a\nb\n  c`;\nrun();')).toBe('  const s = `a\nb\n  c`;\n  run();');
  });

  it('indents code inside a ${} interpolation, not the surrounding template text', () => {
    const code = 'x = `p ${f(\n1)} q\nr`;\ny;';
    expect(indentCode(code)).toBe('  x = `p ${f(\n  1)} q\nr`;\n  y;');
  });

  it('tracks a template literal nested inside an interpolation', () => {
    const code = 'x = `a ${[1].map((i) => `<${i}>\n  ${i}`).join("")}\nz`;\nw;';
    expect(indentCode(code)).toBe('  x = `a ${[1].map((i) => `<${i}>\n  ${i}`).join("")}\nz`;\n  w;');
  });

  it('ignores backticks in strings, comments and regular expressions', () => {
    const code = "const a = '`';\n// `\n/* ` */\nconst r = /`/;\nb;";
    expect(indentCode(code)).toBe("  const a = '`';\n  // `\n  /* ` */\n  const r = /`/;\n  b;");
  });

  it('honours an escaped backtick and an escaped ${ inside template text', () => {
    expect(indentCode('s = `a \\` b\nc \\${d}\ne`;\nf;')).toBe('  s = `a \\` b\nc \\${d}\ne`;\n  f;');
  });

  it('a division is not mistaken for a regular expression', () => {
    expect(indentCode('x = a / b;\ny = `p\nq`;')).toBe('  x = a / b;\n  y = `p\nq`;');
  });
});
