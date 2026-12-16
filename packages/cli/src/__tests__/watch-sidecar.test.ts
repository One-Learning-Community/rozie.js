// `rozie watch --no-sidecar` (261216-51f). The first runWatch test in the repo: drives the
// initial build only (the chokidar watcher arms, then the AbortSignal closes it).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runWatch, type WatchOptions } from '../commands/watch.js';

const COUNTER_PATH = resolve(__dirname, '../../../../examples/Counter.rozie');

describe('runWatch — --no-sidecar (261216-51f)', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  /** Run the initial build, wait for the `watching` line, then shut the watcher down. */
  async function initialBuild(extra: Partial<WatchOptions>): Promise<string> {
    const srcDir = mkdtempSync(join(tmpdir(), 'rozie-watch-src-'));
    const out = mkdtempSync(join(tmpdir(), 'rozie-watch-out-'));
    dirs.push(srcDir, out);
    const copy = join(srcDir, 'Counter.rozie');
    copyFileSync(COUNTER_PATH, copy);

    let stdout = '';
    const controller = new AbortController();
    const done = runWatch(
      [copy],
      { target: ['react'], out, root: srcDir, ...extra },
      {
        exit: 'throw',
        stdoutWrite: (s) => {
          stdout += s;
        },
        stderrWrite: () => {},
        signal: controller.signal,
      },
    );
    try {
      await vi.waitFor(() => expect(stdout).toContain('watching'), { timeout: 60_000 });
    } finally {
      controller.abort();
      await done;
    }
    return out;
  }

  it('W1: sidecar:false keeps .tsx + .d.ts but writes no .d.rozie.ts', async () => {
    const out = await initialBuild({ sidecar: false });
    expect(existsSync(join(out, 'react', 'Counter.tsx'))).toBe(true);
    expect(existsSync(join(out, 'react', 'Counter.d.ts'))).toBe(true);
    expect(existsSync(join(out, 'react', 'Counter.d.rozie.ts'))).toBe(false);
  }, 90_000);

  it('W2: omitting the option writes the .d.rozie.ts sidecar', async () => {
    const out = await initialBuild({});
    expect(existsSync(join(out, 'react', 'Counter.tsx'))).toBe(true);
    expect(existsSync(join(out, 'react', 'Counter.d.rozie.ts'))).toBe(true);
  }, 90_000);
});
