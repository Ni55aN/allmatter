import type { MaterialViewportUpdate } from './material-viewport';

const pending: Promise<MaterialViewportUpdate>[] = [];

export function trackMaterialViewportUpdate(promise: Promise<MaterialViewportUpdate>): void {
  pending.push(promise);
}

export async function drainMaterialMapsUpdates(): Promise<void> {
  const batch = pending.splice(0);
  if (!batch.length) return;
  await Promise.all(batch);
}

export function resetMaterialMapsPendingForTests(): void {
  pending.length = 0;
}