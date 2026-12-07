// quick 261207-aqa — consumer hosts for the Angular zone-boundary probe. Every consumer
// binding here is a PLAIN field (not a signal), so it only re-renders when a change
// detection pass runs — i.e. only when the emitted component re-enters the zone for
// outputs, model writes, CVA callbacks and portal template listeners.
import { Component } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ZoneEngineProbe } from '../fixtures/ZoneEngineProbe.rozie';
import { ZonePortalProbe } from '../fixtures/ZonePortalProbe.rozie';

@Component({
  selector: 'zone-host-plain',
  standalone: true,
  imports: [ZoneEngineProbe],
  template: `
    <rozie-zone-engine-probe
      #probe
      [(value)]="model"
      [watched]="watched"
      [cb]="cb"
      (frame)="onFrame($event)"
    />
    <p id="frames">{{ frames }}</p>
    <p id="model">{{ model }}</p>
    <p id="cbs">{{ cbCalls }}</p>
  `,
})
export class ZoneHostPlain {
  frames = 0;
  model = 0;
  watched = 0;
  cbCalls = 0;
  cbZone: boolean | null = null;
  cb = (): void => {
    this.cbCalls++;
    this.cbZone = (globalThis as unknown as { Zone: { current: { get(k: string): unknown } } }).Zone.current.get('isAngularZone') === true;
  };
  onFrame(n: number): void {
    this.frames = n;
  }
}

@Component({
  selector: 'zone-host-cva',
  standalone: true,
  imports: [ZoneEngineProbe, ReactiveFormsModule],
  template: `
    <rozie-zone-engine-probe [formControl]="control" />
    <p id="control">{{ control.value }}</p>
    <p id="seen">{{ seen }}</p>
  `,
})
export class ZoneHostCva {
  control = new FormControl<number>(0, { nonNullable: true });
  /** A plain field fed by a forms subscriber — renders only if the CVA callback re-enters the zone. */
  seen = 0;
  constructor() {
    this.control.valueChanges.subscribe((v) => {
      this.seen = v;
    });
  }
}

@Component({
  selector: 'zone-host-portal',
  standalone: true,
  imports: [ZonePortalProbe],
  template: `
    <rozie-zone-portal-probe>
      <ng-template #item let-label="label">
        <button id="portal-btn" (click)="clicks = clicks + 1">{{ label }}</button>
      </ng-template>
    </rozie-zone-portal-probe>
    <p id="clicks">{{ clicks }}</p>
  `,
})
export class ZoneHostPortal {
  clicks = 0;
}
