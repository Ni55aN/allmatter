import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test as base } from '@playwright/test';

type RuntimeEnv = { hasWebGl: boolean };

function loadRuntimeEnv(): RuntimeEnv {
  try {
    const raw = readFileSync(join(__dirname, '.runtime-env.json'), 'utf8');
    return JSON.parse(raw) as RuntimeEnv;
  } catch {
    return { hasWebGl: false };
  }
}

const runtime = loadRuntimeEnv();

export const test = base.extend({
  page: async ({ page }, use) => {
    await use(page);
  }
});

export const expect = base.expect;

export function skipWithoutWebGl() {
  test.skip(!runtime.hasWebGl, 'WebGL not available in this environment (required for texture pipeline e2e)');
}