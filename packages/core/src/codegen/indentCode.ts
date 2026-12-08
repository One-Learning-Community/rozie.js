/**
 * indentCode — indent generated code WITHOUT touching template-literal contents.
 *
 * Emitters nest generated code by prefixing each line with spaces (a class body, a hook wrapper).
 * Prefixing EVERY line also prefixes the lines inside a multi-line template literal, which changes
 * the string's runtime value (`\`a\nb\`` became `\`a\n  b\``). This indents code lines only: a line
 * that begins inside the TEXT part of a template literal is left exactly as it is. Code inside a
 * `${ ... }` interpolation is code again and indents normally (a nested template literal there is
 * tracked the same way).
 *
 * A small scanner, not a parser: it tracks line/block comments, single- and double-quoted strings,
 * regular-expression literals (decided by the previous significant character, the usual heuristic),
 * template-literal text, and `${}` nesting. The input is generated JS/TS, so this is enough; if a
 * pathological input fools it the result is the old behaviour (indent everything), never lost text.
 *
 * @experimental — shape may change before v1.0
 */

type Frame = { kind: 'tpl' } | { kind: 'expr'; depth: number };

/** True for each line (index) that STARTS inside the text of a template literal. */
export function linesStartingInsideTemplateText(code: string): boolean[] {
  const inside: boolean[] = [false];
  const stack: Frame[] = [];
  let inBlockComment = false;
  let prevSignificant = ''; // previous non-space char outside strings / comments
  const n = code.length;
  for (let i = 0; i < n; i++) {
    const c = code[i]!;
    const next = code[i + 1];
    if (c === '\n') {
      const top = stack[stack.length - 1];
      inside.push(top !== undefined && top.kind === 'tpl');
      continue;
    }
    if (inBlockComment) {
      if (c === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    const top = stack[stack.length - 1];
    if (top !== undefined && top.kind === 'tpl') {
      if (c === '\\') {
        // an escaped char (including an escaped newline) never ends or opens anything
        if (next === '\n') inside.push(true);
        i++;
        continue;
      }
      if (c === '`') {
        stack.pop();
        prevSignificant = '`';
      } else if (c === '$' && next === '{') {
        stack.push({ kind: 'expr', depth: 0 });
        i++;
        prevSignificant = '{';
      }
      continue;
    }
    // ---- code mode (top level or inside a `${}` interpolation) ----
    if (c === '/' && next === '/') {
      while (i < n && code[i] !== '\n') i++;
      i--; // let the loop see the newline
      continue;
    }
    if (c === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }
    if (c === "'" || c === '"') {
      i++;
      while (i < n && code[i] !== c && code[i] !== '\n') {
        if (code[i] === '\\') i++;
        i++;
      }
      prevSignificant = c;
      continue;
    }
    if (c === '`') {
      stack.push({ kind: 'tpl' });
      continue;
    }
    if (c === '/' && '(,=:[!&|?{};'.includes(prevSignificant || ';')) {
      // regular-expression literal
      i++;
      let inClass = false;
      while (i < n && code[i] !== '\n') {
        if (code[i] === '\\') {
          i++;
        } else if (code[i] === '[') {
          inClass = true;
        } else if (code[i] === ']') {
          inClass = false;
        } else if (code[i] === '/' && !inClass) {
          break;
        }
        i++;
      }
      prevSignificant = '/';
      continue;
    }
    if (c === '{' && top !== undefined && top.kind === 'expr') top.depth++;
    if (c === '}' && top !== undefined && top.kind === 'expr') {
      if (top.depth === 0) {
        stack.pop(); // back to the template text
        continue;
      }
      top.depth--;
    }
    if (c !== ' ' && c !== '\t' && c !== '\r') prevSignificant = c;
  }
  return inside;
}

/**
 * Prefix every non-empty line of `code` with `prefix`, except lines that begin inside the text of a
 * template literal (their content is part of the string).
 */
export function indentCode(code: string, prefix = '  '): string {
  const inside = linesStartingInsideTemplateText(code);
  return code
    .split('\n')
    .map((line, idx) => (line.length > 0 && inside[idx] !== true ? prefix + line : line))
    .join('\n');
}
