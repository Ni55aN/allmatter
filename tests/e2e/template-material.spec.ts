import {
  materialPreviewHasContent,
  openTemplate,
  setGpuBackend,
  waitForMaterialPipeline,
  waitForGuideModules
} from './helpers/pipeline';
import { expect, skipWithoutWebGl, test } from './gpu-fixture';

test.describe('Built-in templates → 3D material preview', () => {
  test.beforeEach(async ({ page }) => {
    skipWithoutWebGl();
    await page.addInitScript(() => {
      localStorage.removeItem('allmatter.workspace');
    });
    await setGpuBackend(page, 'webgl2');
    await page.goto('/');
    await waitForGuideModules(page);
  });

  test('Guide material shows textured viewport after open from template', async ({ page }) => {
    await openTemplate(page, 'Guide material');
    await expect(page.getByRole('button', { name: /^colored texture$/ })).toBeVisible({
      timeout: 60_000
    });
    const snapshot = await waitForMaterialPipeline(page);
    expect(snapshot.phases.dataflow).toBeGreaterThan(0);
    await materialPreviewHasContent(page);
  });

  test('Stress test template shows textured viewport', async ({ page }) => {
    test.setTimeout(240_000);
    await openTemplate(page, 'Stress test');
    await expect(page.getByRole('button', { name: /^stress-lane$/ })).toBeVisible({
      timeout: 60_000
    });
    await waitForMaterialPipeline(page, { minTotalMs: 20, timeoutMs: 180_000 });
    await materialPreviewHasContent(page, 400);
  });
});

test.describe('Built-in templates (WebGPU)', () => {
  test.beforeEach(async ({ page }) => {
    skipWithoutWebGl();
    await page.addInitScript(() => {
      localStorage.removeItem('allmatter.workspace');
    });
    await setGpuBackend(page, 'webgpu');
    await page.goto('/');
  });

  test('Guide material preview on WebGPU', async ({ page }) => {
    const hasWebGpu = await page.evaluate(async () => {
      if (!navigator.gpu) return false;
      return Boolean(await navigator.gpu.requestAdapter());
    });
    test.skip(!hasWebGpu, 'WebGPU adapter not available');

    await waitForGuideModules(page);
    await openTemplate(page, 'Guide material');
    await waitForMaterialPipeline(page, { timeoutMs: 180_000 });
    await materialPreviewHasContent(page);
  });
});