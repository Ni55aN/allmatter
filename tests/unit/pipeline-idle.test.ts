import { describe, expect, it } from 'vitest';
import {
  beginPipelinePass,
  endPipelinePass,
  isPipelinePassActive,
  whenPipelineIdle
} from '../../src/editor/pipeline-idle';

describe('pipeline-idle', () => {
  it('defers until pass ends', async () => {
    beginPipelinePass();
    expect(isPipelinePassActive()).toBe(true);
    const idle = whenPipelineIdle();
    let done = false;
    idle.then(() => {
      done = true;
    });
    await Promise.resolve();
    expect(done).toBe(false);
    endPipelinePass();
    await idle;
    expect(done).toBe(true);
    expect(isPipelinePassActive()).toBe(false);
  });
});