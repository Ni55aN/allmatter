import type { Page } from '@playwright/test';

export type PipelineSnapshot = {
  passId: number;
  backend: string;
  incremental?: boolean;
  totalMs: number;
  phases: Record<string, number>;
};

export async function setGpuBackend(page: Page, backend: 'webgl2' | 'webgpu') {
  await page.addInitScript((b) => {
    localStorage.setItem('allmatter.gpuBackend', b);
  }, backend);
}

export async function waitForGuideModules(page: Page) {
  await page.getByRole('button', { name: /^index$/ }).waitFor({ state: 'visible', timeout: 120_000 });
}

export async function openModule(page: Page, name: string) {
  await page.getByRole('button', { name: new RegExp(`^${name}$`) }).click();
}

export async function waitForMaterialPipeline(
  page: Page,
  options?: { minTotalMs?: number; minPassId?: number; timeoutMs?: number }
) {
  const minTotalMs = options?.minTotalMs ?? 40;
  const minPassId = options?.minPassId ?? 0;
  const timeoutMs = options?.timeoutMs ?? 120_000;

  await page.waitForFunction(
    ([min, minPass]) => {
      const p = (window as Window & { __allmatterPipelineLast?: PipelineSnapshot }).__allmatterPipelineLast;
      if (!p) return false;
      return p.passId >= minPass && p.totalMs >= min && p.phases.dataflow > 0;
    },
    [minTotalMs, minPassId] as const,
    { timeout: timeoutMs }
  );

  return page.evaluate(() => {
    const p = (window as Window & { __allmatterPipelineLast?: PipelineSnapshot }).__allmatterPipelineLast;
    if (!p) throw new Error('missing __allmatterPipelineLast');
    return p;
  });
}

export async function flushDebouncedProcess(page: Page) {
  await page.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 900));
  });
}

export async function openTemplate(page: Page, title: string) {
  await page.getByText('Project', { exact: true }).click();
  await page.getByRole('menuitem', { name: 'Open from template' }).click();
  const row = page.locator('.ant-list-item').filter({ hasText: title });
  await row.getByRole('button', { name: 'Open' }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden', timeout: 60_000 }).catch(() => undefined);
  await page.waitForTimeout(500);
}

/** True when the Three.js material preview has visible non-background pixels. */
export async function materialPreviewHasContent(page: Page, minVariance = 800) {
  return page.waitForFunction(
    (minVar) => {
      const canvas = document.querySelector('.material-preview canvas') as HTMLCanvasElement | null;
      if (!canvas || canvas.width < 8) return false;
      const w = canvas.width;
      const h = canvas.height;
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      let pixels: Uint8Array;
      if (gl) {
        pixels = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      } else {
        const scratch = document.createElement('canvas');
        scratch.width = w;
        scratch.height = h;
        const sctx = scratch.getContext('2d');
        if (!sctx) return false;
        sctx.drawImage(canvas, 0, 0);
        pixels = sctx.getImageData(0, 0, w, h).data;
      }
      let sum = 0;
      let sumSq = 0;
      let lit = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const a = pixels[i + 3];
        if (a < 8) continue;
        const lum = pixels[i] + pixels[i + 1] + pixels[i + 2];
        sum += lum;
        sumSq += lum * lum;
        if (lum > 40) lit += 1;
      }
      const n = Math.max(1, lit);
      const mean = sum / n;
      const variance = sumSq / n - mean * mean;
      return lit > 200 && variance >= minVar;
    },
    minVariance,
    { timeout: 120_000 }
  );
}