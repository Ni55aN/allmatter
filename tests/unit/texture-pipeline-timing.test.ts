import { afterEach, describe, expect, it } from 'vitest';
import {
  beginTexturePipelinePass,
  endTexturePipelinePass,
  recordTexturePipelinePhase,
  texturePipelineTimingActive
} from '../../src/editor/texture-pipeline-timing';

describe('texture-pipeline-timing', () => {
  afterEach(() => {
    delete window.__allmatterPipelineLast;
    delete window.__allmatterPipelineLog;
  });

  it('is active under vitest (import.meta.env.DEV)', () => {
    expect(texturePipelineTimingActive()).toBe(true);
  });

  it('records pass snapshot on window when a pass ends', () => {
    beginTexturePipelinePass('webgl2');
    recordTexturePipelinePhase('dataflow', 12.5);
    endTexturePipelinePass();

    expect(window.__allmatterPipelineLast).toBeDefined();
    expect(window.__allmatterPipelineLast?.backend).toBe('webgl2');
    expect(window.__allmatterPipelineLast?.phases.dataflow).toBe(12.5);
    expect(window.__allmatterPipelineLast?.totalMs).toBeGreaterThanOrEqual(0);
    expect(window.__allmatterPipelineLog?.length).toBe(1);
  });
});