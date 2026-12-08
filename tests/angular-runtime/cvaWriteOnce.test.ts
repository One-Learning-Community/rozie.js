// quick 261207-aqa follow-up — the Angular auto-CVA write site evaluates the right-hand side ONCE
// and reports the value the model holds after the write to the form control, for every write
// shape (script assignment / compound / update / side-effecting RHS, template handler,
// `<listeners>` handler). Before the fix each reported a doubled value, and a side-effecting RHS
// ran twice. Mounted against a real NgZone with a `[formControl]` consumer.
import { Component } from '@angular/core';
import { ComponentFixtureAutoDetect, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ensureTestBedInit } from './testBedInit';
import { CvaWriteOnceProbe } from './fixtures/CvaWriteOnceProbe.rozie';

interface ProbeApi {
  bump(): void;
  compound(): void;
  increment(): void;
  effectful(): void;
  callCount(): number;
}

@Component({
  selector: 'cva-write-once-host',
  standalone: true,
  imports: [CvaWriteOnceProbe, ReactiveFormsModule],
  template: `<rozie-cva-write-once-probe [formControl]="control" /><p id="v">{{ control.value }}</p>`,
})
class CvaWriteOnceHost {
  control = new FormControl<number>(0, { nonNullable: true });
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe('angular auto-CVA — a model write reports the written value once (quick 261207-aqa)', () => {
  it('script writes: `= $props.value + 1`, `+= 2`, `++`, and a side-effecting right-hand side', async () => {
    ensureTestBedInit();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [CvaWriteOnceHost],
      providers: [{ provide: ComponentFixtureAutoDetect, useValue: true }],
    });
    const fixture = TestBed.createComponent(CvaWriteOnceHost);
    await fixture.whenStable();
    const probe = fixture.debugElement.children[0]!.componentInstance as ProbeApi;
    const control = fixture.componentInstance.control;

    probe.bump();
    expect(control.value, '`$model.value = $props.value + 1` from 0').toBe(1);
    probe.compound();
    expect(control.value, '`$model.value += 2` from 1').toBe(3);
    probe.increment();
    expect(control.value, '`$model.value++` from 3').toBe(4);
    probe.effectful();
    expect(probe.callCount(), 'the right-hand side runs once').toBe(1);
    expect(control.value, '`$model.value = next()`').toBe(41);
  });

  it('template handler and <listeners> handler compound writes', async () => {
    ensureTestBedInit();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [CvaWriteOnceHost],
      providers: [{ provide: ComponentFixtureAutoDetect, useValue: true }],
    });
    const fixture = TestBed.createComponent(CvaWriteOnceHost);
    await fixture.whenStable();
    const control = fixture.componentInstance.control;

    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('button.t')!.click();
    await sleep(20);
    expect(control.value, 'template `$model.value += 3` from 0').toBe(3);

    document.dispatchEvent(new Event('keydown'));
    await sleep(20);
    expect(control.value, '<listeners> `$model.value += 5` from 3').toBe(8);

    // a write nested in a larger template expression (`cond && ($model.value = 9)`): the comma
    // form this used to emit is not Angular template syntax, so the component did not compile
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('button.n')!.click();
    await sleep(20);
    expect(control.value, 'template `cond && ($model.value = 9)`').toBe(9);
  });
});
