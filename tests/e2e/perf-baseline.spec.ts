import {
  openModule,
  setGpuBackend,
  waitForGuideModules,
  waitForMaterialPipeline,
  flushDebouncedProcess
} from './helpers/pipeline';
import { expect, skipWithoutWebGl, test } from './gpu-fixture';

/**
 * Baseline performance gates for regression tracking (cold pass after module open).
 * Thresholds are loose vs local dev (~330ms) to tolerate CI SwiftShader variance.
 */
const COLD_PASS_CEILING_MS = 900;

for (const backend of ['webgl2', 'webgpu'] as const) {
  test.describe(`Perf baseline (${backend})`, () => {
    test(`cold index pass under ${COLD_PASS_CEILING_MS}ms`, async ({ page }) => {
      skipWithoutWebGl();
      await setGpuBackend(page, backend);
      await page.goto('/');

      if (backend === 'webgpu') {
        const hasWebGpu = await page.evaluate(async () => {
          if (!navigator.gpu) return false;
          return Boolean(await navigator.gpu.requestAdapter());
        });
        test.skip(!hasWebGpu, 'WebGPU adapter not available');
      }

      await waitForGuideModules(page);
      await openModule(page, 'index');
      await flushDebouncedProcess(page);
      const snapshot = await waitForMaterialPipeline(page);

      expect(snapshot.totalMs).toBeLessThan(COLD_PASS_CEILING_MS);
      expect(snapshot.phases.dataflow).toBeGreaterThan(0);

      await test.info().attach(`pipeline-${backend}.json`, {
        body: JSON.stringify(snapshot, null, 2),
        contentType: 'application/json'
      });
    });
  });
}