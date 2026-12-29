import { textureGateway } from './texture-gateway';

/**
 * Resolves texturity's shared GPUDevice (same instance as WebGPURenderer must use).
 * Ensures the WebGPU backend is initialized — safe to call repeatedly.
 */
export async function waitForTexturityWebGPUDevice(
  timeoutMs = 60_000,
  isCancelled?: () => boolean
): Promise<GPUDevice> {
  await Promise.resolve(textureGateway.init('webgpu'));

  const started = performance.now();
  while (performance.now() - started < timeoutMs) {
    if (isCancelled?.()) {
      throw new Error('[allmatter] WebGPU device wait cancelled');
    }
    const device = textureGateway.getWebGPUDevice?.();
    if (device) return device;
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 16);
    });
  }
  throw new Error(
    '[allmatter] Timed out waiting for texturity WebGPU device — is the node editor finished loading?'
  );
}