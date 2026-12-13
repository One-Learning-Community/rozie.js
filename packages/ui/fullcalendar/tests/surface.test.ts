/**
 * surface.test.ts — the FullCalendar.rozie surface gate as a vitest test (so it
 * runs under `turbo run test`, mirroring the cropper/pdf house pattern).
 *
 * Re-asserts:
 *   1. lowerToIR() emits ZERO error-severity diagnostics.
 *   2. The IR surface (name / props / model props / emits / slots / expose)
 *      matches the SPEC contract exactly.
 *   3. compile()×6 emits ZERO error-severity diagnostics + non-empty code
 *      (ROZ127 slot==prop, ROZ121 expose-verb==event, ROZ524 React model-setter,
 *      Lit reserved-lifecycle all surface here as compile() errors).
 *
 * FullCalendar is the slot-heavy family (11 portal slots, named for
 * FullCalendar 7's content hooks) — unlike cropper,
 * "declares no slots" becomes a positive slot-name assertion, and we keep an
 * explicit ROZ127 guard (no slot name may collide with a prop name).
 *
 * Pure GLUE over the @rozie/core public API — no compiler/emitter/IR change.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, createDefaultRegistry, lowerToIR, parse, printTSType } from '@rozie/core';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, '..', 'src', 'FullCalendar.rozie');
const FILENAME = 'FullCalendar.rozie';
const source = readFileSync(SRC, 'utf8');

const EXPECT = {
  name: 'FullCalendar',
  props: [
    'events', 'view', 'weekends', 'editable', 'selectable', 'height',
    'defaultColor', 'locale', 'firstDay', 'slotDuration', 'nowIndicator',
    'headerToolbar', 'options',
  ],
  models: ['view'],
  emits: [
    'eventClick', 'dateClick', 'eventDrop', 'select', 'eventResize',
    'datesSet', 'eventMouseEnter', 'eventMouseLeave', 'unselect', 'loading',
    'eventsSet',
  ],
  slots: [
    'event', 'dayCellTop', 'dayHeader', 'slotHeader', 'inlineWeekNumber',
    'weekNumberHeader', 'nowIndicatorHeader', 'nowIndicatorLine', 'moreLink',
    'allDayHeader', 'noEventsContent',
  ],
  expose: [
    'getApi', 'changeView', 'addEvent', 'removeEvent', 'today', 'prev',
    'next', 'gotoDate', 'getDate', 'getEvents', 'scrollToTime', 'updateSize',
    'prevYear', 'nextYear', 'selectRange', 'clearSelection',
  ],
} as const;

const sorted = (a: readonly string[]) => [...a].sort();

describe('FullCalendar.rozie surface gate', () => {
  const { ast } = parse(source, { filename: FILENAME });
  const { ir, diagnostics: lowerDiags = [] } = lowerToIR(ast, {
    modifierRegistry: createDefaultRegistry(),
  });

  it('lowerToIR emits zero error diagnostics', () => {
    const errs = lowerDiags.filter((d) => d.severity === 'error');
    expect(errs).toEqual([]);
  });

  it('component name matches', () => {
    expect(ir.name).toBe(EXPECT.name);
  });

  it('props surface matches (13 props)', () => {
    const propNames = ir.props.map((p: { name: string }) => p.name);
    expect(sorted(propNames)).toEqual(sorted(EXPECT.props));
  });

  it('model:true props match (view)', () => {
    const modelNames = ir.props
      .filter((p: { isModel?: boolean }) => p.isModel)
      .map((p: { name: string }) => p.name);
    expect(sorted(modelNames)).toEqual(sorted(EXPECT.models));
  });

  it('emits surface matches (11 emits)', () => {
    expect(sorted(ir.emits)).toEqual(sorted(EXPECT.emits));
  });

  it('slots surface matches (11 portal slots, no slotLaneContent)', () => {
    const slotNames = ir.slots.map((s: { name: string }) => s.name);
    expect(sorted(slotNames)).toEqual(sorted(EXPECT.slots));
    expect(slotNames).not.toContain('slotLaneContent');
  });

  it('expose surface matches (16 verbs)', () => {
    const exposeNames = ir.expose.map((e: { name: string }) => e.name);
    expect(sorted(exposeNames)).toEqual(sorted(EXPECT.expose));
  });

  it('no expose-verb collides with an emit (ROZ121) or the React data-model setter (ROZ524)', () => {
    const exposeNames = ir.expose.map((e: { name: string }) => e.name);
    const emitSet = new Set(ir.emits);
    expect(exposeNames.filter((v: string) => emitSet.has(v))).toEqual([]);
    const modelNames = ir.props
      .filter((p: { isModel?: boolean }) => p.isModel)
      .map((p: { name: string }) => p.name);
    const setters = new Set(modelNames.map((m: string) => `set${m[0].toUpperCase()}${m.slice(1)}`));
    expect(exposeNames.filter((v: string) => setters.has(v))).toEqual([]);
  });

  it('no slot name collides with a prop name (ROZ127)', () => {
    const slotNames = new Set(ir.slots.map((s: { name: string }) => s.name));
    const propNames = ir.props.map((p: { name: string }) => p.name);
    expect(propNames.filter((p: string) => slotNames.has(p))).toEqual([]);
  });

  const TARGETS = ['react', 'vue', 'svelte', 'angular', 'solid', 'lit'] as const;
  it.each(TARGETS)('compile(%s) emits zero error diagnostics + non-empty code', (target) => {
    const r = compile(source, { target, filename: FILENAME });
    const errs = r.diagnostics.filter((d) => d.severity === 'error');
    expect(errs).toEqual([]);
    expect(r.code.length).toBeGreaterThan(0);
  });
});

describe('FullCalendar.rozie consumer-feedback contract (260929-lya)', () => {
  const { ast } = parse(source, { filename: FILENAME });
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  const TARGETS = ['react', 'vue', 'svelte', 'angular', 'solid', 'lit'] as const;
  const compileFor = (target: (typeof TARGETS)[number]) =>
    compile(source, {
      target,
      filename: FILENAME,
      ...(target === 'angular' ? { angular: { cva: false } } : {}),
    }).code;

  it('height is a Number+String union (member order is irrelevant — 260930-814)', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const height = (ir.props as any[]).find((p) => p.name === 'height');
    expect(height.typeAnnotation.kind).toBe('union');
    expect(height.typeAnnotation.members.map((m: { name: string }) => m.name).sort()).toEqual([
      'Number',
      'String',
    ]);
  });

  it.each(TARGETS)('compile(%s) forwards el on eventClick/eventMouseEnter/eventMouseLeave (3x)', (target) => {
    const code = compileFor(target);
    expect((code.match(/\bel:\s*info\.el\b/g) ?? []).length).toBe(3);
  });

  it.each(TARGETS)('compile(%s) untitled-event fallback is an empty string, not id-derived', (target) => {
    const code = compileFor(target);
    expect(code).toMatch(/title:\s*e\.title\s*\|\|\s*(''|"")/);
    expect(code).not.toContain('Event ${');
  });

  it('compile(lit) height uses the Number+String union attribute converter (260930-814)', () => {
    const code = compileFor('lit');
    expect(code).toMatch(
      /@property\(\{\s*converter:\s*\{\s*fromAttribute:\s*rozieNumberOrStringAttr\s*\}\s*\}\)\s*height\b/,
    );
    const runtimeImport = code.split('\n').find((l) => l.includes("from '@rozie/runtime-lit'")) ?? '';
    expect(runtimeImport).toMatch(/\brozieNumberOrStringAttr\b/);
  });

  it.each(TARGETS)('compile(%s) wires normalizeHeight', (target) => {
    expect(compileFor(target)).toContain('normalizeHeight');
  });
});

describe('FullCalendar.rozie runs on FullCalendar 7 (single `fullcalendar` package)', () => {
  const TARGETS = ['react', 'vue', 'svelte', 'angular', 'solid', 'lit'] as const;
  const compileFor = (target: (typeof TARGETS)[number]) =>
    compile(source, {
      target,
      filename: FILENAME,
      ...(target === 'angular' ? { angular: { cva: false } } : {}),
    }).code;

  it.each(TARGETS)('compile(%s) imports the engine from fullcalendar, never @fullcalendar/*', (target) => {
    const code = compileFor(target);
    expect(code).toMatch(/from ['"]fullcalendar['"]/);
    expect(code).not.toContain('@fullcalendar/');
  });

  // The generated leaves (what codegen.mjs writes and the packages ship): five keep
  // the three bare CSS imports (drop-in), the Angular leaf carries none, because
  // Angular's webpack builders can't compile a `.css` imported from a library.
  // Angular apps add the sheets to their global styles (owner decision, stage 2).
  const LEAF_FILE = {
    react: 'react/src/FullCalendar.tsx',
    vue: 'vue/src/FullCalendar.vue',
    svelte: 'svelte/src/FullCalendar.svelte',
    angular: 'angular/src/FullCalendar.ts',
    solid: 'solid/src/FullCalendar.tsx',
    lit: 'lit/src/FullCalendar.ts',
  } as const;
  const CSS = [
    'fullcalendar/skeleton.css',
    'fullcalendar/themes/classic/theme.css',
    'fullcalendar/themes/classic/palette.css',
  ];
  const leaf = (target: (typeof TARGETS)[number]) =>
    readFileSync(resolve(HERE, '..', 'packages', LEAF_FILE[target]), 'utf8');

  it.each(TARGETS.filter((t) => t !== 'angular'))(
    'the %s leaf keeps the three v7 CSS side-effect imports',
    (target) => {
      const code = leaf(target);
      for (const css of CSS) {
        expect(code).toMatch(new RegExp(`^import ['"]${css.replace(/[./]/g, '\\$&')}['"];?$`, 'm'));
      }
    },
  );

  it('the angular leaf carries no CSS imports at all', () => {
    const code = leaf('angular');
    expect(code).not.toMatch(/^import\s[^\n]*\.css['"]/m);
    for (const css of CSS) expect(code).not.toContain(css);
    // ...and the engine imports are still there.
    expect(code).toMatch(/import classicTheme from ['"]fullcalendar\/themes\/classic['"]/);
  });

  it.each(TARGETS)('compile(%s) registers the classic theme plugin by default', (target) => {
    const code = compileFor(target);
    expect(code).toMatch(/import classicTheme from ['"]fullcalendar\/themes\/classic['"]/);
    expect(code).toContain("startsWith('theme-')");
  });

  // Each slot feeds its v7 content hook and is torn down by its v7 unmount hook.
  // v7 ignores the v6 names (dayCellContent, slotLabelContent, …), so a slot
  // wired to one renders nothing. dayCellTop has no unmount hook of its own:
  // the cell's dayCellWillUnmount ends it.
  const PAIRS: Array<[slot: string, content: string, unmount: string]> = [
    ['event', 'eventContent', 'eventWillUnmount'],
    ['dayCellTop', 'dayCellTopContent', 'dayCellWillUnmount'],
    ['dayHeader', 'dayHeaderContent', 'dayHeaderWillUnmount'],
    ['slotHeader', 'slotHeaderContent', 'slotHeaderWillUnmount'],
    ['inlineWeekNumber', 'inlineWeekNumberContent', 'inlineWeekNumberWillUnmount'],
    ['weekNumberHeader', 'weekNumberHeaderContent', 'weekNumberHeaderWillUnmount'],
    ['nowIndicatorHeader', 'nowIndicatorHeaderContent', 'nowIndicatorHeaderWillUnmount'],
    ['nowIndicatorLine', 'nowIndicatorLineContent', 'nowIndicatorLineWillUnmount'],
    ['moreLink', 'moreLinkContent', 'moreLinkWillUnmount'],
    ['allDayHeader', 'allDayHeaderContent', 'allDayHeaderWillUnmount'],
    ['noEventsContent', 'noEventsContent', 'noEventsWillUnmount'],
  ];
  it.each(PAIRS)('slot %s feeds %s and is disposed by %s', (slot, content, unmount) => {
    const esc = (s: string) => s.replace(/[$.]/g, '\\$&');
    expect(source).toMatch(new RegExp(
      `curated\\.${content} = \\(arg\\) => mountPortal\\('${slot}', \\(node\\) => ${esc('$portals')}\\.${slot}\\(node, \\{ arg \\}\\)\\)`,
    ));
    expect(source).toMatch(new RegExp(`curated\\.${unmount} = unmountHook\\('${slot}', '${unmount}'\\)`));
  });

  // Each slot's `arg` is typed with the v7 `*Info` that its content hook
  // receives. Pinned per slot, so swapping two split-slot types (say
  // inlineWeekNumber ↔ weekNumberHeader) fails here.
  const SLOT_ARG_TYPES: Record<string, string> = {
    event: 'EventDisplayInfo',
    dayCellTop: 'DayCellInfo',
    dayHeader: 'DayHeaderInfo',
    slotHeader: 'SlotHeaderInfo',
    inlineWeekNumber: 'InlineWeekNumberInfo',
    weekNumberHeader: 'WeekNumberHeaderInfo',
    nowIndicatorHeader: 'NowIndicatorHeaderInfo',
    nowIndicatorLine: 'NowIndicatorLineInfo',
    moreLink: 'MoreLinkInfo',
    allDayHeader: 'AllDayHeaderInfo',
    noEventsContent: 'NoEventsInfo',
  };
  it('every slot types its arg with its own v7 *Info (11 slots)', () => {
    const { ast } = parse(source, { filename: FILENAME });
    const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
    const actual = Object.fromEntries(
      (ir.slots as Array<{ name: string; params: Array<{ name: string }>; paramTypes?: unknown[] }>).map((s) => {
        const i = s.params.findIndex((p) => p.name === 'arg');
        const ty = i >= 0 ? s.paramTypes?.[i] : undefined;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return [s.name, ty ? printTSType(ty as any) : null];
      }),
    );
    expect(actual).toEqual(SLOT_ARG_TYPES);
  });

  it('wires no v6-only content hook that v7 ignores', () => {
    for (const v6 of ['dayCellContent', 'slotLabelContent', 'weekNumberContent', 'nowIndicatorContent', 'allDayContent', 'slotLaneContent']) {
      expect(source).not.toMatch(new RegExp(`curated\\.${v6}\\b`));
    }
  });
});

describe('FullCalendar.rozie event ref carries allDay (261008-mmw)', () => {
  const TARGETS = ['react', 'vue', 'svelte', 'angular', 'solid', 'lit'] as const;
  const compileResult = (target: (typeof TARGETS)[number]) =>
    compile(source, {
      target,
      filename: FILENAME,
      ...(target === 'angular' ? { angular: { cva: false } } : {}),
    });
  const IFACE_ALLDAY = /interface FullCalendarEventRef\s*\{[^}]*\ballDay:\s*boolean\b[^}]*\}/;

  it.each(TARGETS)('compile(%s) FullCalendarEventRef declares allDay: boolean', (target) => {
    expect(compileResult(target).code).toMatch(IFACE_ALLDAY);
  });

  it('compile(react) .d.ts sidecar declares allDay: boolean on FullCalendarEventRef', () => {
    expect(compileResult('react').types).toMatch(IFACE_ALLDAY);
  });

  it.each(TARGETS)('compile(%s) the one shared eventRef builder sets allDay: e.allDay', (target) => {
    const code = compileResult(target).code;
    expect((code.match(/\ballDay:\s*e\.allDay\b/g) ?? []).length).toBe(1);
  });

  // Pins that every event-ref payload site goes through the one builder (7 direct
  // calls plus the eventsSet map), which is what makes the field consistent across events.
  it.each(TARGETS)('compile(%s) routes all 8 event-ref payload sites through eventRef', (target) => {
    const code = compileResult(target).code;
    expect((code.match(/\beventRef\(info\.(?:event|oldEvent)\)/g) ?? []).length).toBe(7);
    expect((code.match(/events\.map\((?:this\.)?eventRef\)/g) ?? []).length).toBe(1);
  });
});

describe('FullCalendar.rozie event ref carries url and extendedProps (261212-v8e)', () => {
  const TARGETS = ['react', 'vue', 'svelte', 'angular', 'solid', 'lit'] as const;
  const compileResult = (target: (typeof TARGETS)[number]) =>
    compile(source, {
      target,
      filename: FILENAME,
      ...(target === 'angular' ? { angular: { cva: false } } : {}),
    });
  const IFACE = /interface FullCalendarEventRef\s*\{([^}]*)\}/;
  const memberNames = (code: string): string[] => {
    const body = code.match(IFACE)?.[1] ?? '';
    return body
      .split(/[;\n]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => s.split(':')[0]!.trim());
  };
  const checkIface = (code: string) => {
    expect(memberNames(code)).toEqual(['id', 'title', 'start', 'end', 'allDay', 'url', 'extendedProps']);
    const body = code.match(IFACE)?.[1] ?? '';
    expect(body).toMatch(/\burl:\s*string\b/);
    expect(body).toMatch(/\bextendedProps:\s*Record<string,\s*unknown>/);
    expect((code.match(/treat it as read-only/g) ?? []).length).toBe(1);
  };

  it.each(TARGETS)('compile(%s) FullCalendarEventRef is exactly the seven members with the locked types', (target) => {
    checkIface(compileResult(target).code);
  });

  it('compile(react) .d.ts sidecar declares the same seven members', () => {
    const types = compileResult('react').types ?? '';
    expect((types.match(/treat it as read-only/g) ?? []).length).toBe(1);
    expect(memberNames(types)).toEqual(['id', 'title', 'start', 'end', 'allDay', 'url', 'extendedProps']);
    expect(types).toMatch(/\burl:\s*string\b/);
    expect(types).toMatch(/\bextendedProps:\s*Record<string,\s*unknown>/);
  });

  // D-02: the ref hands over FullCalendar's own object, never a copy.
  it.each(TARGETS)('compile(%s) the builder passes url and FullCalendar\'s own extendedProps once, no copy', (target) => {
    const code = compileResult(target).code;
    expect((code.match(/\burl:\s*e\.url\b/g) ?? []).length).toBe(1);
    expect((code.match(/\bextendedProps:\s*e\.extendedProps\b/g) ?? []).length).toBe(1);
    expect(
      (code.match(/\.\.\.\s*e\.extendedProps|structuredClone\(\s*e\.extendedProps|Object\.assign\(\s*\{\s*\}\s*,\s*e\.extendedProps/g) ?? []).length,
    ).toBe(0);
  });

  it('the .rozie builder line is exactly the seven-key form', () => {
    expect(source).toMatch(
      /const eventRef = \(e\) => \(\{ id: e\.id, title: e\.title, start: e\.start, end: e\.end, allDay: e\.allDay, url: e\.url, extendedProps: e\.extendedProps \}\)/,
    );
  });
});
