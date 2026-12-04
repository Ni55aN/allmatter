let pipelinePassDepth = 0;
const idleWaiters: Array<() => void> = [];

export function beginPipelinePass(): void {
  pipelinePassDepth += 1;
}

export function endPipelinePass(): void {
  pipelinePassDepth = Math.max(0, pipelinePassDepth - 1);
  if (pipelinePassDepth === 0) {
    const waiters = idleWaiters.splice(0);
    for (const wake of waiters) wake();
  }
}

export function isPipelinePassActive(): boolean {
  return pipelinePassDepth > 0;
}

export function whenPipelineIdle(): Promise<void> {
  if (pipelinePassDepth === 0) return Promise.resolve();
  return new Promise((resolve) => {
    idleWaiters.push(resolve);
  });
}