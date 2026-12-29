import { describe, expect, it, vi } from 'vitest';
import { TexturePipelineScheduler } from '../../src/editor/texture-pipeline-scheduler';

describe('TexturePipelineScheduler', () => {
  it('does not run during editGraph when topology changes', async () => {
    const runPass = vi.fn(async () => undefined);
    const scheduler = new TexturePipelineScheduler(runPass, () => undefined, 10_000);

    await scheduler.editGraph(async () => {
      scheduler.onTopologyChanged();
      scheduler.onTopologyChanged();
    });

    await scheduler.drain();
    expect(runPass).not.toHaveBeenCalled();
  });

  it('commit runs exactly one pass', async () => {
    const runPass = vi.fn(async () => undefined);
    const scheduler = new TexturePipelineScheduler(runPass, () => undefined, 10_000);

    scheduler.commit();
    await scheduler.drain();

    expect(runPass).toHaveBeenCalledTimes(1);
    expect(runPass).toHaveBeenCalledWith('cold');
  });

  it('onTopologyChanged schedules a cold pass after editGraph ends', async () => {
    vi.useFakeTimers();
    const runPass = vi.fn(async () => undefined);
    const scheduler = new TexturePipelineScheduler(runPass, () => undefined, 100);

    await scheduler.editGraph(async () => {
      scheduler.onTopologyChanged();
    });

    scheduler.onTopologyChanged();
    vi.advanceTimersByTime(150);
    await scheduler.drain();

    expect(runPass).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});