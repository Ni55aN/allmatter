import { debounce } from 'lodash';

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
  private pending: PipelineInvalidation | undefined;
  private queued = false;
  private tail: Promise<void> = Promise.resolve();
  private readonly debouncedFlush: ReturnType<typeof debounce>;

  constructor(
    private readonly runPass: RunPass,
    private readonly log: (message: string, type: 'info' | 'error') => void,
    debounceMs = 500
  ) {
    this.debouncedFlush = debounce(() => this.flush(), debounceMs);
  }

  /** Debounced; pass node id for warm invalidation, omit for cold. */
  schedule(dirtyNodeId?: string) {
    this.pending = dirtyNodeId ?? 'cold';
    this.debouncedFlush();
  }

  /** Run as soon as the current graph snapshot is authoritative (post-layout). */
  commit(dirtyNodeId?: string): Promise<void> {
    this.debouncedFlush.cancel();
    this.pending = dirtyNodeId ?? 'cold';
    this.enqueue();
    return this.drain();
  }

  onTopologyChanged() {
    if (this.holdDepth > 0) return;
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

  /** @internal tests */
  drain(): Promise<void> {
    return this.tail;
  }

  private flush() {
    this.enqueue();
  }

  private enqueue() {
    if (this.queued) return;
    this.queued = true;
    this.tail = this.tail
      .then(async () => {
        try {
          while (this.pending !== undefined) {
            const invalidation = this.pending;
            this.pending = undefined;
            await this.runPass(invalidation);
          }
        } finally {
          this.queued = false;
          if (this.pending !== undefined) {
            this.enqueue();
          }
        }
      })
      .catch((err) => {
        this.queued = false;
        this.log(err instanceof Error ? err.message : String(err), 'error');
      });
  }
}