import type { ExportFormat } from '../model'

export const defaultQuality = 90
export const formats = ['png', 'jpeg', 'webp'] as const
export const exportFormats = {
  png: { name: 'PNG', mime: 'image/png', extension: 'png' },
  jpeg: { name: 'JPEG', mime: 'image/jpeg', extension: 'jpg' },
  webp: { name: 'WebP', mime: 'image/webp', extension: 'webp' },
} as const satisfies Record<ExportFormat, { name: string; mime: string; extension: string }>
