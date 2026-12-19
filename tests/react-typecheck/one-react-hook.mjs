// Node resolve hook for the React leaf SSR probes (quick task 261218-9ox). Not a test file.
//
// This workspace holds two React copies: @rozie/runtime-react resolves its own devDependency
// (react 18.3.1) while a leaf resolves its React (19.2.6). Rendering a leaf in plain Node
// then fails with "Invalid hook call" (measured), because the runtime's hooks run against a
// different React than the renderer. An installed app has exactly one React. This hook
// reproduces that: every `react` / `react-dom` specifier (bare or with a subpath) is resolved
// as if imported from process.cwd()/package.json, which is the leaf directory the probe runs in.
//
// It must never touch a `.css` specifier or any other specifier: these probes exist to catch
// a leaf that imports CSS from JavaScript, and a hook that rewrote or swallowed those would
// hide exactly the bug under test.
//
// Used with `node --import <file URL of this file>`; registerHooks covers import and require.
import { createRequire, registerHooks } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const fromLeaf = pathToFileURL(join(process.cwd(), 'package.json')).href;
const leafRequire = createRequire(fromLeaf);
let resolving = false;
const isReact = (s) => s === 'react' || s.startsWith('react/') || s === 'react-dom' || s.startsWith('react-dom/');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!resolving && isReact(specifier)) {
      // require(): Node's CommonJS loader resolves against the real parent module and ignores
      // context.parentURL, so answer with the leaf's own resolution directly.
      if (context.conditions?.includes('require')) {
        resolving = true;
        try {
          return { url: pathToFileURL(leafRequire.resolve(specifier)).href, format: 'commonjs', shortCircuit: true };
        } finally {
          resolving = false;
        }
      }
      return nextResolve(specifier, { ...context, parentURL: fromLeaf });
    }
    return nextResolve(specifier, context);
  },
});
