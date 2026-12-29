import { saveAs } from 'file-saver'

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png')
  })
}

export function useMapsSaver<T extends Record<string, HTMLCanvasElement>>(filename: string) {
  return [
    async (data: T) => {
      // D14: Encode and save maps sequentially to avoid peak multi-4K buffer spikes.
      for (const [name, map] of Object.entries(data)) {
        const blob = await canvasToBlob(map)
        if (blob) {
          saveAs(blob, filename.replace('[name]', name))
        }
      }
    }
  ]
}
