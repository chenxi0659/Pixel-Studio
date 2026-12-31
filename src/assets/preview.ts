// The list displays 28 × 25 CSS pixels. Never decode the original URL into a
// second <img>, or retain a preview per duplicate in a long, scrolled list.
interface Preview {
  users: Set<HTMLImageElement>
  url?: string
}
const active = new WeakMap<HTMLImageElement, Preview>()
const sources = new WeakMap<HTMLImageElement, HTMLImageElement>()
let observer: IntersectionObserver | undefined

async function encode(source: HTMLImageElement) {
  const { naturalWidth: w, naturalHeight: h } = source
  const scale = Math.min(1, 72 / Math.max(w, h))
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(w * scale)),
    Math.max(1, Math.round(h * scale)),
  )
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
    if (!ctx.isContextLost()) return await canvas.convertToBlob({ type: 'image/png' })
  } finally {
    canvas.width = canvas.height = 0
  }
}

export function releaseThumbnail(source: HTMLImageElement) {
  const entry = active.get(source)
  if (!entry) return
  active.delete(source)
  for (const target of entry.users) target.removeAttribute('src')
  if (entry.url) URL.revokeObjectURL(entry.url)
}

function hide(source: HTMLImageElement, target: HTMLImageElement) {
  const entry = active.get(source)
  if (!entry?.users.delete(target)) return
  target.removeAttribute('src')
  if (!entry.users.size) releaseThumbnail(source)
}

function show(source: HTMLImageElement, target: HTMLImageElement) {
  const existing = active.get(source)
  if (existing) {
    existing.users.add(target)
    if (existing.url) target.src = existing.url
    return
  }
  const entry: Preview = { users: new Set([target]) }
  active.set(source, entry)
  void encode(source)
    .then((blob) => {
      // Dropped, replaced or protected while the encoder was running.
      if (!blob || active.get(source) !== entry) return
      entry.url = URL.createObjectURL(blob)
      for (const img of entry.users) img.src = entry.url
    })
    .catch(() => {
      // A preview failure must not discard the asset or fall back to its full URL.
      if (active.get(source) === entry) releaseThumbnail(source)
    })
}

/** Call only for unprotected image rows. The asset is never read by the observer
 * after React has replaced that row with a shield or another image. */
export function observeThumbnail(source: HTMLImageElement, target: HTMLImageElement) {
  observer ??= new IntersectionObserver((events) => {
    for (const event of events) {
      const img = event.target as HTMLImageElement
      const image = sources.get(img)
      if (!image) continue
      if (event.isIntersecting) show(image, img)
      else hide(image, img)
    }
  })
  sources.set(target, source)
  observer.observe(target)
  return () => {
    observer?.unobserve(target)
    sources.delete(target)
    hide(source, target)
  }
}
