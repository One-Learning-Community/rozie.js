import { defineConfig, devices } from '@playwright/test';

/**
 * Phase 7 Plan 02 — visual-regression Playwright config (D-10 / D-12).
 *
 * Reference topology (D-10): Vue is the visual reference target. The baseline
 * PNGs in `__screenshots__/` are keyed by EXAMPLE ONLY — `snapshotPathTemplate`
 * deliberately omits `{projectName}`/`{arg}`-suffixing so every target's
 * screenshot of `Counter` diffs against the SAME `Counter.png` Vue baseline. A
 * target that "renders wrong but consistently" still gets caught.
 *
 * Deterministic rendering (D-12 / RESEARCH Pitfall 2): `deviceScaleFactor: 1`
 * and a fixed `viewport` pin the raster; `maxDiffPixels: 2` is the ≤2px
 * tolerance; `animations: 'disabled'` freezes transitions at the assertion
 * layer (host/reset.css also kills them at the CSS layer).
 *
 * Port 4180 — demos occupy 4173 (vue) / 4174 (react) / 4175 (svelte) /
 * 4176 (angular) / 4177 (lit-vanilla). `--strictPort` fails fast on collision.
 *
 * Per D-12 the pinned Playwright container is the authoritative screenshot
 * environment; local runs are advisory. CI runs this inside
 * mcr.microsoft.com/playwright:v1.60.0-jammy (see .github/workflows/visual-regression.yml).
 */
export default defineConfig({
  testDir: './specs',
  // Quick 260926 — tiptap-strictmode.spec.ts needs a DEV-mode React server
  // (StrictMode's double-invoke is a no-op against this config's production
  // `vite build` + preview output) — it runs under its own
  // playwright.strictmode.config.ts instead. Excluded here so a plain
  // `playwright test` doesn't pick it up against the wrong server. Quick
  // 261205-9ly: maplibre-strictmode.spec.ts has the same need (React dev server), and so
  // does data-table-strictmode.spec.ts (data-table 0.10.x patch).
  testIgnore: ['tiptap-strictmode.spec.ts', 'maplibre-strictmode.spec.ts', 'portal-strictmode.spec.ts', 'data-table-strictmode.spec.ts'],
  timeout: 30_000,
  // Retry under CI (incl. the pinned Docker container, which exports CI=true):
  // headless Chromium occasionally SIGSEGVs at browser launch under Docker
  // (swiftshader software-GL + dbus-less sandbox), an environmental crash — not a
  // render diff — that intermittently kills an individual cell (seen on the
  // heavier full-page overlay-screenshot captures). A retry self-heals it; a true
  // pixel divergence still fails on every attempt. Local (non-CI) runs keep 0.
  retries: process.env.CI ? 2 : 0,
  // Baseline filename keyed by example ONLY ({arg} is the toHaveScreenshot
  // name arg, e.g. `Counter.png`) — deliberately NOT suffixed with
  // {projectName}/{testFilePath} so all 6 targets diff against the same Vue
  // baseline (D-10). Rooted at the workspace's `__screenshots__/` dir (the
  // path in the plan's file list), not under `specs/`.
  snapshotPathTemplate: '__screenshots__/{arg}{ext}',
  expect: {
    toHaveScreenshot: {
      maxDiffPixels: 2,
      animations: 'disabled',
    },
  },
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:4180',
    deviceScaleFactor: 1,
    viewport: { width: 1280, height: 720 },
    trace: 'on-first-retry',
  },
  webServer: {
    // Serve the already-built `dist/` rather than rebuilding it here. In CI the
    // "Build all packages" step (`turbo run build`) materializes this package's
    // `dist/**` output before `test:visual` runs, so the six per-target Vite
    // sub-builds are already on disk — rebuilding them a second time inside the
    // webServer is pure waste and overran the 240s `timeout` (the VR red streak).
    // The `[ -d dist ]` guard keeps standalone local runs working: if no build
    // exists yet (cold checkout), it builds once; otherwise it goes straight to
    // preview. Run `pnpm build` first to refresh a stale local `dist/`.
    command: '[ -d dist ] || pnpm build; pnpm preview',
    port: 4180,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
