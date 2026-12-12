/*
 * Phase 7 Plan 02 — React cell entry.
 *
 * `import.meta.glob` gives Vite a static import map for all 8 reference
 * `.rozie` files; `@rozie/unplugin` (target: react) + `@vitejs/plugin-react`
 * compile each to a `.tsx` component. The runtime mount is `createRoot`.
 *
 * NOTE: NOT wrapped in `<StrictMode>` by default — the visual-regression host
 * renders the production-shaped output for pixel comparison; QA-03
 * (examples/consumers/react-vite) is the standing dev-mode stress harness.
 * Quick 260926 added a narrow, OPT-IN escape hatch: `&strict=1` wraps the
 * mounted element in `<StrictMode>`. This is a no-op against this package's
 * normal `vite build` output (StrictMode's double-invoke is dev-only), so it
 * is meaningless for every existing pixel-comparison cell, which never passes
 * the flag; it is meaningful ONLY when this same vite.config.ts is run as a
 * DEV server (see playwright.strictmode.config.ts), which tiptap-strictmode.spec.ts
 * uses to reproduce the async-construction double-Editor regression that only
 * React's real StrictMode double-invoke can trigger.
 */
import { createElement, createRef, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  parseQuery,
  mountWrapper,
  DEFAULT_PROPS,
  toUncontrolledProps,
  appendExternalCallerButton,
} from './main';

// Two glob roots: `examples/*.rozie` is the canonical reference set;
// `examples/demos/*.rozie` provides per-example wrappers that override the
// canonical for visual-regression purposes (e.g. demos/Dropdown.rozie fills
// the default panel slot so the screenshot captures menu items instead of
// an empty 1×18 box). When both globs match, the demos/ entry wins.
const baseModules = import.meta.glob('../../../examples/{Counter,SearchInput,Dropdown,TodoList,Modal,TreeNode,Card,CardHeader,ModalConsumer,WrapperModal,PortalList,PortalListStyled,ThemedButton,ThemedButtonManual,ThemedButtonListenersManual,ThemedButtonAllManual,ThemedButtonConsumer,ROnProbe,PartCard,PartCardConsumer,ExposeProbe,RHtml,AttrNullishDrop}.rozie');
const demoModules = import.meta.glob('../../../examples/demos/*.rozie');

async function main(): Promise<void> {
  // Fix round 1 (F3): the data-table docs' spread recipe, hand-written in React (typed-spread/).
  if (new URLSearchParams(location.search).get('example') === 'TypedTextSpread') {
    const { mountSpread } = await import('./typed-spread/react');
    mountSpread(mountWrapper());
    return;
  }
  const { example, strict } = parseQuery();
  const demoKey = `../../../examples/demos/${example}Demo.rozie`;
  const baseKey = `../../../examples/${example}.rozie`;
  const isDemo = demoKey in demoModules;
  const loader = demoModules[demoKey] ?? baseModules[baseKey];
  if (!loader)
    throw new Error(
      `visual-regression host: no module for ${example} (checked ${demoKey} and ${baseKey})`,
    );
  const mod = (await loader()) as {
    default: Parameters<typeof createElement>[0];
  };

  // Phase 21 D-07 — ExposeProbe external-caller harness. ExposeProbe is a
  // forwardRef component; pass a ref to grab the imperative handle, then wire a
  // "reset via handle" button (appended OUTSIDE rozie-mount by the shared
  // helper) that calls handle.reset() so the spec can click it and assert the
  // input clears. The button lives outside the screenshot-clipped mount so the
  // matrix cell stays byte-identical across targets (see appendExternalCallerButton).
  if (example === 'ExposeProbe') {
    const handleRef = createRef<{ reset: () => void; focus: () => void }>();
    createRoot(mountWrapper()).render(
      createElement(mod.default, { ref: handleRef }),
    );
    appendExternalCallerButton(() => handleRef.current?.reset());
    return;
  }

  // `createElement(component, props)` — passing DEFAULT_PROPS[example]
  // drives the component into a visible state for the screenshot. See
  // DEFAULT_PROPS in main.ts. Demo wrappers hardcode their state inline
  // (e.g. `<Dropdown :open="true">…</Dropdown>` in demos/DropdownDemo.rozie),
  // so DEFAULT_PROPS is skipped — passing them would trip React's "unknown
  // prop on a component" warning since the wrapper has no matching props.
  //
  // `toUncontrolledProps` remaps `model: true` props to React's `default<Key>`
  // seed prop so the component owns its state — without it, React's strict
  // `useControllableState` freezes the value (the host wires no listener) and
  // every interaction in the compare.html 6-up is inert. See main.ts.
  const element = createElement(
    mod.default,
    isDemo
      ? null
      : toUncontrolledProps(
          example,
          DEFAULT_PROPS[example] as Record<string, unknown>,
        ),
  );
  createRoot(mountWrapper()).render(
    strict ? createElement(StrictMode, null, element) : element,
  );
}

void main();
