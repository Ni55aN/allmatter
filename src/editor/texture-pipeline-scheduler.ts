import { debounce, type DebouncedFn } from '../utils/debounce';

/** `cold` = dispose GPU caches and full dataflow reset; otherwise incremental from node id. */
export type PipelineInvalidation = 'cold' | string;

type RunPass = (invalidation: PipelineInvalidation) => Promise<void>;

/**
 * When the texture pipeline runs:
 *
 * - **Graph document** (import, module switch): mutations run inside `editGraph()` so
 *   topology events do not schedule work; the shell calls `commit()` once after layout.
 * - **Interactive edits** (controls, sliders): `schedule()` debounces invalidation.
 * - **Live topology** (user connects/disconnects): `onTopologyChanged()` → debounced cold pass.
 */
export class TexturePipelineScheduler {
  private holdDepth = 0;
  private disposed = false;
  private pendingCold = false;
  private readonly pendingDirtyNodes = new Set<string>();
  private queued = false;
  private tail: Promise<void> = Promise.resolve();
  private readonly debouncedFlush: DebouncedFn<[]>;

  constructor(
    private readonly runPass: RunPass,
    private readonly log: (message: string, type: 'info' | 'error') => void,
    debounceMs = 500
  ) {
    this.debouncedFlush = debounce(() => this.flush(), debounceMs);
  }

  private hasPending(): boolean {
    return this.pendingCold || this.pendingDirtyNodes.size > 0;
  }

  private markPending(dirtyNodeId?: string) {
    if (!dirtyNodeId) {
      this.pendingCold = true;
      this.pendingDirtyNodes.clear();
      return;
    }
    if (!this.pendingCold) {
      this.pendingDirtyNodes.add(dirtyNodeId);
    }
  }

  private takeNext(): PipelineInvalidation | undefined {
    if (this.pendingCold) {
      this.pendingCold = false;
      this.pendingDirtyNodes.clear();
      return 'cold';
    }
    const next = this.pendingDirtyNodes.values().next();
    if (next.done) return undefined;
    this.pendingDirtyNodes.delete(next.value);
    return next.value;
  }

  /** Debounced; pass node id for warm invalidation, omit for cold. */
  schedule(dirtyNodeId?: string) {
    if (this.disposed) return;
    this.markPending(dirtyNodeId);
    this.debouncedFlush();
  }

  /** Run as soon as the current graph snapshot is authoritative (post-layout). */
  commit(dirtyNodeId?: string): Promise<void> {
    if (this.disposed) return Promise.resolve();
    this.debouncedFlush.cancel();
    this.markPending(dirtyNodeId);
    this.enqueue();
    return this.drain();
  }

  onTopologyChanged() {
    if (this.disposed || this.holdDepth > 0) return;
    this.schedule();
  }

  /** Load or replace the graph without intermediate pipeline passes. */
  async editGraph<T>(fn: () => Promise<T>): Promise<T> {
    this.holdDepth += 1;
    try {
      return await fn();
    } finally {
      this.holdDepth -= 1;
    }
  }

  /** Cancel any pending debounced flush and prevent future runs after unmount. */
  dispose() {
    this.disposed = true;
    this.debouncedFlush.cancel();
    this.pendingCold = false;
    this.pendingDirtyNodes.clear();
  }

  /** @internal tests */
  drain(): Promise<void> {
    return this.tail;
  }

  private flush() {
    this.enqueue();
  }

  private enqueue() {
    if (this.disposed || this.queued) return;
    this.queued = true;
    this.tail = this.tail
      .then(async () => {
        try {
          let invalidation = this.takeNext();
          while (!this.disposed && invalidation !== undefined) {
            await this.runPass(invalidation);
            invalidation = this.takeNext();
          }
        } finally {
          this.queued = false;
          if (!this.disposed && this.hasPending()) {
            this.enqueue();
          }
        }
      })
      .catch((err) => {
        this.queued = false;
        if (!this.disposed) {
          this.log(err instanceof Error ? err.message : String(err), 'error');
        }
      });
  }
}
