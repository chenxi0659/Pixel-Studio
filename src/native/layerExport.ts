import { invoke } from '@tauri-apps/api/core'

// Keep IPC headers bounded even for imported projects with exceptionally long names.
// The UTF-8 round trip replaces lone surrogates before URI encoding.
function encodeName(name: string) {
  const bytes = new TextEncoder().encode(name.trim().slice(0, 512))
  return encodeURIComponent(new TextDecoder().decode(bytes) || '图层')
}

export async function saveLayerPngs(
  names: readonly string[],
  render: (index: number) => Promise<Blob>,
  signal?: AbortSignal,
): Promise<string | null> {
  const grant = await invoke<[string, string] | null>('begin_layer_export', { count: names.length })
  if (!grant) return null
  const [token, folder] = grant
  let completed = 0
  try {
    for (const name of names) {
      const image = await render(completed)
      if (!image.size || image.type !== 'image/png') throw new Error('导出数据不是 PNG')
      await invoke('write_layer_png', new Uint8Array(await image.arrayBuffer()), {
        headers: { 'x-export-token': token, 'x-layer-name': encodeName(name) },
      })
      completed++
    }
    return folder
  } catch (error) {
    const cancelled = signal?.aborted && error === signal.reason
    const reason = error instanceof Error ? error.message : String(error)
    // Rust automatically revokes a fully consumed grant. Preserve the primary
    // failure if revoking a partially used grant also fails.
    const cleanup = await invoke<void>('end_layer_export', { token }).then(
      () => '',
      () => '。无法确认导出授权已释放，请重启应用后重试。',
    )
    throw new Error(
      cancelled
        ? `已取消，已保存 ${completed}/${names.length} 张至 ${folder}。${cleanup}`
        : `第 ${completed + 1} 张导出失败，已保存 ${completed}/${names.length} 张至 ${folder}。${reason}${cleanup}`,
    )
  }
}
