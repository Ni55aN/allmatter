import type { MaterialMaps } from './material-maps-state';

const pending: Promise<MaterialMaps>[] = [];

export function trackMaterialMapsUpdate(promise: Promise<MaterialMaps>): void {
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