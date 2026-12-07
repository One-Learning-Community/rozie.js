import { Component, DestroyRef, NgZone, ViewEncapsulation, effect, inject } from '@angular/core';
import { rozieToken } from '@rozie/runtime-angular';

// registerList installs the list node-transforms + insert/remove list command
// handlers (INSERT_UNORDERED_LIST_COMMAND / INSERT_ORDERED_LIST_COMMAND /
// REMOVE_LIST_COMMAND). Ordinary named import — not a `$`-API.
import { registerList } from '@lexical/list';

// The shared editor context object provided by the shell. `$inject` binds to a
// `const` (ROZ132), then aliases through a null-`let` (typeNeutralize) so `.instance`
// type-checks on the strict bundled leaves; TOP-LEVEL scope so the hoisted Solid
// teardown can reach it (see RichTextPlugin header for the full rationale).

@Component({
  selector: 'rozie-list-plugin',
  standalone: true,
  template: `

  `,
  styles: [`
    :host(rozie-list-plugin) { display: contents; }
  `],
})
export class ListPlugin {
  private __rozieNgZone = inject(NgZone);
  editorCtx = inject(rozieToken('rozie-lexical-editor'));
  private __rozieDestroyRef = inject(DestroyRef);

  constructor() {
    this.ctx = this.editorCtx;
  }

  ngAfterViewInit() {
    this.__rozieNgZone.runOutsideAngular(() => {
      // Defer one microtask so the parent shell's $onMount has created the editor —
      // child mount hooks fire before the parent's on React/Vue/Solid (see RichTextPlugin
      // header for the full ordering note).
      queueMicrotask(this.activate);
      this.__rozieDestroyRef.onDestroy(() => {
        this.disposed = true;
        if (this.teardown) {
          this.teardown();
          this.teardown = null;
        }
      });
    });
  }

  ctx: any = null;
  teardown: any = null;
  disposed = false;
  activate = () => {
    if (this.teardown || this.disposed) return;
    const editor = this.ctx && this.ctx.instance;
    if (!editor) return;
    // NODE-TRANSFORM mechanism: registerList returns the merged cleanup for its
    // ListNode/ListItemNode transforms + list command registrations.
    this.teardown = registerList(editor);
  };
}

export default ListPlugin;
