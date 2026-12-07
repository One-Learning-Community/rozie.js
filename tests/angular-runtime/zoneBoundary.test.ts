// quick 261207-aqa — Angular zone boundary, proven against a REAL NgZone (zone.js loaded by
// the analogjs vitest setup) and a real ngtsc AOT compile of the fixtures.
//
// The contract (locked owner decision "Universal", planner decisions Z-1..Z-9):
//   - engine work a Rozie component registers from `$onMount` / `$watch` runs OUTSIDE the
//     Angular zone, so an engine frame (DOM listener, timer, rAF chain) adds zero
//     change-detection ticks;
//   - everything that crosses back to consumer code RE-ENTERS the zone: script `$emit`,
//     model-prop writes (their `<name>Change` output and the CVA callback), and the
//     consumer's template listeners inside a portal view;
//   - a zoneless app (NoopNgZone) is a pass-through.
//
// Every consumer binding in `hosts/ZoneHosts.ts` is a PLAIN field, so it re-renders only when
// a change detection pass actually runs.
import { ApplicationRef, NgZone, provideExperimentalZonelessChangeDetection, type Type } from '@angular/core';
import { ComponentFixtureAutoDetect, TestBed, type ComponentFixture } from '@angular/core/testing';
import { ensureTestBedInit } from './testBedInit';
import { ZoneHostCva, ZoneHostPlain, ZoneHostPortal } from './hosts/ZoneHosts';

interface ProbeApi {
  readLog(): { kind: string; zone: boolean }[];
  clearLog(): void;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const text = (fixture: ComponentFixture<unknown>, sel: string): string =>
  (fixture.nativeElement as HTMLElement).querySelector(sel)?.textContent?.trim() ?? '';

interface Mounted<T> {
  fixture: ComponentFixture<T>;
  zone: NgZone;
  ticks: () => number;
  emissions: () => number;
  /** Fire an engine-style DOM event at `.zone-engine-probe` / `.zone-portal-probe`. */
  fire: (cls: string, type: string, times?: number) => void;
}

async function mount<T>(cmp: Type<T>, opts: { zoneless?: boolean } = {}): Promise<Mounted<T>> {
  ensureTestBedInit();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [cmp],
    providers: opts.zoneless
      ? [provideExperimentalZonelessChangeDetection()]
      : [{ provide: ComponentFixtureAutoDetect, useValue: true }],
  });
  const zone = TestBed.inject(NgZone);
  let emissions = 0;
  zone.onMicrotaskEmpty.subscribe(() => {
    emissions++;
  });
  let ticks = 0;
  const appRef = TestBed.inject(ApplicationRef) as unknown as { _tick?: () => void; tick: () => void };
  const wrap = (name: '_tick' | 'tick'): void => {
    const orig = appRef[name];
    if (typeof orig !== 'function') return;
    appRef[name] = function (this: unknown): void {
      ticks++;
      orig.call(appRef);
    };
  };
  wrap('_tick');
  const fixture = TestBed.createComponent(cmp);
  await fixture.whenStable();
  return {
    fixture,
    zone,
    ticks: () => ticks,
    emissions: () => emissions,
    fire: (cls, type, times = 1) => {
      const el = (fixture.nativeElement as HTMLElement).querySelector(cls) as HTMLElement;
      for (let i = 0; i < times; i++) el.dispatchEvent(new Event(type));
    },
  };
}

function probeOf(m: Mounted<ZoneHostPlain>): ProbeApi {
  const el = (m.fixture.nativeElement as HTMLElement).querySelector('rozie-zone-engine-probe') as unknown as ProbeApi;
  // `$expose` verbs are public class members; reach them through the component instance.
  const dbg = m.fixture.debugElement.children[0]!;
  return dbg.componentInstance as ProbeApi ?? el;
}

describe('angular zone boundary (quick 261207-aqa)', () => {
  it('0. premise: the harness runs under a REAL NgZone, not NoopNgZone', async () => {
    const m = await mount(ZoneHostPlain);
    expect(m.zone.run(() => NgZone.isInAngularZone())).toBe(true);
  });

  it('a. engine frames (DOM listener + timer chain from $onMount) run outside the zone and add zero ticks', async () => {
    const m = await mount(ZoneHostPlain);
    const probe = probeOf(m);
    probe.clearLog();
    const emissions0 = m.emissions();
    const ticks0 = m.ticks();
    m.fire('.zone-engine-probe', 'engine-frame', 10);
    m.fire('.zone-engine-probe', 'engine-go');
    await sleep(80);
    const log = probe.readLog();
    expect(log.filter((l) => l.kind === 'frame')).toHaveLength(10);
    expect(log.filter((l) => l.kind === 'timer')).toHaveLength(5);
    expect(m.emissions() - emissions0, 'onMicrotaskEmpty emissions per engine frame').toBe(0);
    expect(m.ticks() - ticks0, 'ApplicationRef ticks per engine frame').toBe(0);
    expect(log.every((l) => l.zone === false), JSON.stringify(log)).toBe(true);
  });

  it('b. a $data write from outside-zone engine code still updates the component template', async () => {
    const m = await mount(ZoneHostPlain);
    m.fire('.zone-engine-probe', 'engine-write', 3);
    await m.fixture.whenStable();
    await sleep(30);
    expect(text(m.fixture, '.count')).toBe('3');
  });

  it('c. a script $emit from outside-zone engine code reaches a consumer (output) handler that mutates a plain field', async () => {
    const m = await mount(ZoneHostPlain);
    expect(text(m.fixture, '#frames')).toBe('0');
    m.fire('.zone-engine-probe', 'engine-emit');
    await m.fixture.whenStable();
    await sleep(30);
    expect(text(m.fixture, '#frames')).toBe('7');
  });

  it('d1. a model-prop write from outside-zone engine code reaches [(x)] on a plain field', async () => {
    const plain = await mount(ZoneHostPlain);
    plain.fire('.zone-engine-probe', 'engine-model');
    await plain.fixture.whenStable();
    await sleep(30);
    expect(text(plain.fixture, '#model')).toBe('5');
  });

  it('d2. a model-prop write from outside-zone engine code reaches a [formControl] consumer', async () => {
    const cva = await mount(ZoneHostCva);
    cva.fire('.zone-engine-probe', 'engine-model');
    await cva.fixture.whenStable();
    await sleep(30);
    expect(cva.fixture.componentInstance.control.value).toBe(5);
    expect(text(cva.fixture, '#control')).toBe('5');
    // a forms subscriber writing a PLAIN field renders only if the CVA callback re-entered the zone
    expect(text(cva.fixture, '#seen')).toBe('5');
  });

  it('e. consumer portal content rendered from outside-zone engine code keeps in-zone listeners', async () => {
    const m = await mount(ZoneHostPortal);
    m.fire('.zone-portal-probe', 'portal-go');
    await m.fixture.whenStable();
    const btn = (m.fixture.nativeElement as HTMLElement).querySelector('#portal-btn') as HTMLElement | null;
    expect(btn, 'portal content mounted').not.toBeNull();
    expect(text(m.fixture, '#clicks')).toBe('0');
    btn!.click();
    await m.fixture.whenStable();
    await sleep(30);
    expect(text(m.fixture, '#clicks')).toBe('1');
  });

  it('f. a listener started from a $watch callback runs outside the zone and adds zero ticks', async () => {
    const m = await mount(ZoneHostPlain);
    const probe = probeOf(m);
    m.fixture.componentInstance.watched = 1;
    m.fixture.detectChanges();
    await m.fixture.whenStable();
    await sleep(30);
    probe.clearLog();
    const emissions0 = m.emissions();
    const ticks0 = m.ticks();
    for (let i = 0; i < 5; i++) document.dispatchEvent(new Event('zone-probe-watch'));
    await sleep(30);
    const log = probe.readLog();
    expect(log.filter((l) => l.kind === 'watch')).toHaveLength(5);
    expect(m.emissions() - emissions0, 'onMicrotaskEmpty emissions per watch-started frame').toBe(0);
    expect(m.ticks() - ticks0, 'ApplicationRef ticks per watch-started frame').toBe(0);
    expect(log.every((l) => l.zone === false), JSON.stringify(log)).toBe(true);
  });

  it('g. zoneless control (NoopNgZone): mount, signal update and output behave as before', async () => {
    const m = await mount(ZoneHostPlain, { zoneless: true });
    expect(m.zone.run(() => NgZone.isInAngularZone()), 'NoopNgZone has no angular zone').toBe(false);
    m.fire('.zone-engine-probe', 'engine-write', 2);
    m.fire('.zone-engine-probe', 'engine-emit');
    m.fire('.zone-engine-probe', 'engine-model');
    await m.fixture.whenStable();
    await sleep(30);
    expect(text(m.fixture, '.count')).toBe('2');
    expect(text(m.fixture, '#frames')).toBe('7');
    expect(text(m.fixture, '#model')).toBe('5');
  });

  it('h. Z-9 measurement: a consumer callback prop invoked by outside-zone engine code runs outside the zone', async () => {
    const m = await mount(ZoneHostPlain);
    m.fire('.zone-engine-probe', 'engine-cb');
    await sleep(30);
    const host = m.fixture.componentInstance;
    expect(host.cbCalls).toBe(1);
    // RECORDED (Z-9): the callback is NOT wrapped. It runs wherever the engine runs.
    expect(host.cbZone).toBe(false);
  });
});
