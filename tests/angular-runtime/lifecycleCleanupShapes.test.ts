// quick 261207-aqa review follow-up — a concise `$onMount(() => () => teardown())` cleanup and an
// early `return` plus a returned cleanup over setup locals both register their cleanup and run it
// on destroy (and an early return that skips the setup registers nothing and does not throw).
import { TestBed } from '@angular/core/testing';
import { ensureTestBedInit } from './testBedInit';
import { LifecycleCleanupShapesProbe } from './fixtures/LifecycleCleanupShapesProbe.rozie';

type G = { __cleanups?: string[]; __skipSetup?: boolean };

function run(skip: boolean): string[] {
  ensureTestBedInit();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ imports: [LifecycleCleanupShapesProbe] });
  const g = globalThis as unknown as G;
  g.__cleanups = [];
  g.__skipSetup = skip;
  const fixture = TestBed.createComponent(LifecycleCleanupShapesProbe);
  fixture.detectChanges();
  expect(g.__cleanups).toEqual([]);
  fixture.destroy();
  return [...(g.__cleanups ?? [])].sort();
}

describe('angular lifecycle — concise and early-return cleanups (quick 261207-aqa review)', () => {
  it('runs the concise cleanup and the early-return-guarded cleanup on destroy', () => {
    expect(run(false)).toEqual(['concise', 'early-return-cleanup']);
  });

  it('an early return that skips the setup registers no cleanup (the concise one still runs)', () => {
    expect(run(true)).toEqual(['concise']);
  });
});
