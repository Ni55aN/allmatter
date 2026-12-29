import { clearReadbackRegistry } from './readback-registry';
import {
  clearLifecycleTracking,
  disposeAllTrackedTextures,
  hasTrackedTextures
} from './texture-lifecycle';
import { markAllPreviewHostsDirty, resetPreviewHosts } from './preview-host-registry';
import { resetMaterialMapsState } from './material-maps-state';
import { textureGateway } from './texture-gateway';

let clearModuleCacheFn: () => void = () => undefined;

/** Inject editor-layer module cache reset to keep `src/gpu/` free of `src/editor/` imports. */
export function configurePipelineSessionModuleReset(fn: () => void): void {
  clearModuleCacheFn = fn;
}

/**
 * Single source of truth for resetting GPU and editor runtime caches
 * across backend switches, texture size changes, imports, device loss, and cold passes.
 */
export const pipelineSession = {
  resetForBackendSwitch(): void {
    clearLifecycleTracking();
    resetPreviewHosts();
    clearModuleCacheFn();
    resetMaterialMapsState();
    clearReadbackRegistry();
  },

  resetForTextureSizeChange(): void {
    resetMaterialMapsState();
    clearReadbackRegistry();
    markAllPreviewHostsDirty();
  },

  resetForProjectImport(): void {
    resetMaterialMapsState();
    clearReadbackRegistry();
    clearModuleCacheFn();
    resetPreviewHosts();
  },

  resetForDeviceLost(): void {
    this.resetForBackendSwitch();
  },

  async runColdCleanup(): Promise<void> {
    if (hasTrackedTextures()) {
      await textureGateway.waitForGpuPresentation?.();
    }
    clearModuleCacheFn();
    resetPreviewHosts();
    disposeAllTrackedTextures();
    textureGateway.flushPendingGpuDestroys?.();
    resetMaterialMapsState();
  }
};
