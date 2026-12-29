import { flushDebouncedProcess, setGpuBackend, waitForGuideModules } from './helpers/pipeline';
import { expect, skipWithoutWebGl, test } from './gpu-fixture';

test.describe('Allmatter smoke (WebGL2)', () => {
  test.beforeEach(async ({ page }) => {
    skipWithoutWebGl();
    await setGpuBackend(page, 'webgl2');
    await page.goto('/');
  });

  test('loads shell and guide modules', async ({ page }) => {
    await expect(page.getByText('Project', { exact: true })).toBeVisible();
    await waitForGuideModules(page);
    await expect(page.getByRole('button', { name: /^colored texture$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^index$/ })).toBeVisible();
  });

  test('shows material and node editor regions', async ({ page }) => {
    await waitForGuideModules(page);
    await flushDebouncedProcess(page);
    await expect(page.locator('.material-preview canvas').first()).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('[data-tour="node-editor"]').first()).toBeVisible();
  });
});