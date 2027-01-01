// Browser preview uses a user-picked directory. Desktop writes only through Rust.
type Picker = (options: { mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>
function stem(name: string) {
  const clean =
    Array.from(
      name
        .trim()
        .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069<>:"/\\|?*]/gu, '_')
        .replace(/\.(png|jpe?g|bmp|webp)$/i, ''),
    )
      .slice(0, 54)
      .join('')
      .replace(/^[. ]+|[. ]+$/g, '') || '图层'
  return /^(con|prn|aux|nul|clock\$|con(in|out)\$|com[0-9¹²³]|lpt[0-9¹²³])\s*(\.|$)/i.test(clean)
    ? '_' + clean
    : clean
}

async function unused(parent: FileSystemDirectoryHandle, name: string) {
  try {
    await parent.getFileHandle(name)
    return false
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return true
    if (error instanceof DOMException && error.name === 'TypeMismatchError') return false
    throw error
  }
}
function numbered(name: string, index: number) {
  return index === 1 ? name : name + ' (' + index + ')'
}
export async function saveBrowserLayers(
  names: readonly string[],
  render: (index: number) => Promise<Blob>,
  signal?: AbortSignal,
) {
  const host = window as Window & { showDirectoryPicker?: Picker }
  if (!host.showDirectoryPicker) throw Error('当前浏览器不支持选择文件夹，请使用桌面版或 Edge。')
  let parent: FileSystemDirectoryHandle
  try {
    parent = await host.showDirectoryPicker({ mode: 'readwrite' })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null
    throw error
  }
  // File System Access provides no exclusive create. Serialize competing tabs
  // after the picker (which needs user activation) and before checking names.
  return navigator.locks.request('pixel-studio:layer-export', () =>
    writeBatch(parent, names, render, signal),
  )
}

async function writeBatch(
  parent: FileSystemDirectoryHandle,
  names: readonly string[],
  render: (index: number) => Promise<Blob>,
  signal?: AbortSignal,
) {
  let folder: FileSystemDirectoryHandle | undefined
  for (let n = 1; n <= 10000; n++) {
    const name = numbered('Pixel Studio 图层', n)
    if (await unused(parent, name)) {
      folder = await parent.getDirectoryHandle(name, { create: true })
      break
    }
  }
  if (!folder) throw Error('同名文件夹过多，请更换保存位置')
  const counters = new Map<string, number>()
  let completed = 0
  try {
    for (const name of names) {
      const blob = await render(completed)
      const base = stem(name),
        key = base.toLowerCase()
      let n = counters.get(key) ?? 1
      const first = n
      while (!(await unused(folder, numbered(base, n) + '.png'))) {
        if (++n - first > 10000) throw Error('同名文件过多')
      }
      counters.set(key, n + 1)
      const file = await folder.getFileHandle(numbered(base, n) + '.png', { create: true })
      if ((await file.getFile()).size) throw Error('目标文件已存在')
      const stream = await file.createWritable({
        mode: 'exclusive',
      } as FileSystemCreateWritableOptions)
      try {
        await stream.write(blob)
        await stream.close()
      } catch (error) {
        await stream.abort().catch(() => {})
        throw error
      }
      completed++
    }
    return folder.name
  } catch (error) {
    if (signal?.aborted && error === signal.reason)
      throw Error(`已取消，已保存 ${completed}/${names.length} 张至 ${folder.name}。`)
    throw Error(
      '第 ' +
        (completed + 1) +
        ' 张导出失败，已保存 ' +
        completed +
        '/' +
        names.length +
        ' 张至 ' +
        folder.name +
        '。' +
        String(error),
    )
  }
}
