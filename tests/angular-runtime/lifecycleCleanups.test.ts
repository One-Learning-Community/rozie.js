// quick 261207-aqa follow-up — an inline-return `$onMount` cleanup AND a separate `$onUnmount`
// both run when the component is destroyed. Before the fix the Angular emitter paired the later
// `$onUnmount` with the mount hook, skipped the inline-return peel, and dropped the returned
// cleanup (listener / timer teardown silently never ran).
import { TestBed } from '@angular/core/testing';
import { ensureTestBedInit } from './testBedInit';
import { LifecycleCleanupsProbe } from './fixtures/LifecycleCleanupsProbe.rozie';

describe('angular lifecycle — inline-return cleanup + separate $onUnmount (quick 261207-aqa)', () => {
  it('runs both cleanups on destroy', async () => {
    ensureTestBedInit();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [LifecycleCleanupsProbe] });
    const g = globalThis as unknown as { __cleanups?: string[] };
    g.__cleanups = [];
    const fixture = TestBed.createComponent(LifecycleCleanupsProbe);
    fixture.detectChanges();
    expect(g.__cleanups).toEqual([]);
    fixture.destroy();
    expect([...(g.__cleanups ?? [])].sort()).toEqual(['inline-return', 'separate-unmount']);
  });
});
