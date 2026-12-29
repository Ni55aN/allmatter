/**
 * Node preview readback matches authoring resolution (`legacyStore.textureSize`).
 * @see docs/quality/node-preview-readback.md
 */

/** CSS size of the preview control in `PreviewUI` (display only; readback uses full textureSize). */
export const NODE_PREVIEW_DISPLAY_CSS_PX = 140;

/** Same pixels as Texture size setting and GPU graph processing. */
export function authoringReadbackSize(textureSize: number): number {
  return textureSize;
}

/** Node previews — full authoring resolution (alias). */
export function nodePreviewReadbackSize(textureSize: number): number {
  return authoringReadbackSize(textureSize);
}