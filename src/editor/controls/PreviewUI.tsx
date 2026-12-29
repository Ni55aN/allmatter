import { useEffect, useRef } from 'react';
import { Preview } from './preview';
import {
  NODE_PREVIEW_DISPLAY_CSS_PX,
  nodePreviewReadbackSize
} from '../../gpu/preview-readback-size';
import {
  registerPreviewHost,
  releaseOffscreenPreviewHost,
  scheduleOffPassPreviewPresent,
  unregisterPreviewHost
} from '../../gpu/preview-host-registry';
import { readTextureToCanvasElementReadback } from '../../gpu/readback-registry';
import { textureGateway } from '../../gpu/texture-gateway';
import { getAuthoringTextureSize } from '../../store';
import { whenPipelineIdle } from '../pipeline-idle';

export function PreviewUI(props: { data: Preview }) {
  const width = NODE_PREVIEW_DISPLAY_CSS_PX;
  const height = NODE_PREVIEW_DISPLAY_CSS_PX;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const preview = props.data;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const nextVisible = Boolean(entries[0]?.isIntersecting);
        if (nextVisible) {
          const becameVisible = host.visible !== true;
          host.visible = true;
          if (becameVisible && host.control.texture && host.needsPresent) {
            void whenPipelineIdle().then(() => {
              scheduleOffPassPreviewPresent();
            });
          }
        } else {
          releaseOffscreenPreviewHost(host);
        }
      },
      { root: null, threshold: 0.05 }
    );
    const host = registerPreviewHost(preview, canvas, (next, prev) => {
      canvasRef.current = next;
      observer.unobserve(prev);
      observer.observe(next);
    });
    observer.observe(canvas);

    return () => {
      observer.disconnect();
      unregisterPreviewHost(preview.id);
    };
  }, [props.data]);

  return (
    <div
      style={{ width: `${width}px`, height: `${height}px` }}
      onPointerDown={(e) => {
        e.stopPropagation();
        const canvas = canvasRef.current;
        const texture = props.data.texture;
        if (!texture) {
          props.data.onClick({ canvas: document.createElement('canvas'), texture: null });
          return;
        }
        if (textureGateway.getBackendKind() === 'webgpu' && canvas) {
          props.data.onClick({ canvas, texture });
          return;
        }
        if (canvas && canvas.width > 0 && canvas.height > 0) {
          props.data.onClick({ canvas, texture });
          return;
        }
        const size = nodePreviewReadbackSize(getAuthoringTextureSize());
        readTextureToCanvasElementReadback(texture, size, size)
          .then((readbackCanvas) => props.data.onClick({ canvas: readbackCanvas, texture }))
          .catch((err) => console.error('[PreviewUI] texture click canvas failed', err));
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: '100%', height: '100%', display: 'block' }}
      />
    </div>
  );
}
