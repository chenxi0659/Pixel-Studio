export function validAssetName(name: unknown): name is string {
  return (
    typeof name === 'string' &&
    name.length > 0 &&
    name.length <= 1024 &&
    !name.includes('\0') &&
    !/[\\/]/.test(name)
  )
}

export function validAssetMime(mime: unknown): mime is string {
  return typeof mime === 'string' && mime.length <= 120
}
