/**
 * The top-level `<script>` renames `reactTopLevelRenames` computed for a component, recorded per IR
 * so the few emit sites that name a script binding by its AUTHORED name can ask for its final
 * name. The `$expose` handle is the case: a verb named like a generated setter (`$expose({
 * setOpen })`) keeps `setOpen` as the PUBLIC key, while the author's function is `setOpen$local`
 * inside the component. Quick 261213-97y.
 *
 * Keyed by IR identity (a WeakMap, the `injectAliasTracking` pattern) so no signature chain has to
 * thread the map; `emitReact` records it before anything reads it.
 */
import type { IRComponent } from '@rozie/core';

const renamesByIr = new WeakMap<IRComponent, ReadonlyMap<string, string>>();

export function recordTopLevelRenames(ir: IRComponent, renames: ReadonlyMap<string, string>): void {
  renamesByIr.set(ir, renames);
}

/** The in-component binding name of the top-level `<script>` binding authored as `name`. */
export function internalBindingName(ir: IRComponent, name: string): string {
  return renamesByIr.get(ir)?.get(name) ?? name;
}
