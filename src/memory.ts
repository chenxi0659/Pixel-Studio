// Device hints are coarse and the JS heap excludes GPU resources. Use them
// for working-set choices only, never for document or source validation.
export function previewPixelBudget() {
  const memory =
    (globalThis.navigator as (Navigator & { deviceMemory?: number }) | undefined)?.deviceMemory ?? 4
  const heap = (
    globalThis.performance as
      (Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }) | undefined
  )?.memory
  const pressure = heap && heap.usedJSHeapSize > heap.jsHeapSizeLimit * 0.7
  return Math.round(Math.max(4, Math.min(24, memory * 3) * (pressure ? 0.5 : 1)) * 1_000_000)
}

export function checkRasterSize(width: number, height: number) {
  // A canvas dimension is an unsigned long. Don't allow silent wraparound.
  if (
    ![width, height].every((n) => Number.isInteger(n) && n > 0 && n <= 0xffffffff) ||
    !Number.isSafeInteger(width * height * 4)
  )
    throw Error('当前绘图环境无法表示该尺寸，请减小输出尺寸')
}

export function needsTiledPng(width: number, height: number) {
  return width * height > previewPixelBudget() * 2 || Math.max(width, height) > 16384
}
