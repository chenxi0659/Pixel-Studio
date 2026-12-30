import { beforeEach, describe, expect, it, vi } from 'vitest'
import { saveLayerPngs } from './layerExport'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('@tauri-apps/api/core', () => ({ invoke }))

const grant = ['session', 'D:/图层']
const png = new Blob([Uint8Array.of(1, 2)], { type: 'image/png' })

beforeEach(() => invoke.mockReset().mockResolvedValue(undefined))

describe('desktop layer export', () => {
  it('does not render or write after cancellation', async () => {
    invoke.mockResolvedValueOnce(null)
    const render = vi.fn()
    await expect(saveLayerPngs(['a'], render)).resolves.toBeNull()
    expect(render).not.toHaveBeenCalled()
    expect(invoke).toHaveBeenCalledExactlyOnceWith('begin_layer_export', { count: 1 })
  })

  it('waits for each write and sends only the token, encoded name and binary data', async () => {
    const events: string[] = []
    invoke.mockResolvedValueOnce(grant).mockImplementation(async () => {
      await Promise.resolve()
      events.push('saved')
    })
    const names = ['雪 🌙+%20.jpg', 'a/b']
    const result = await saveLayerPngs(names, async (index) => {
      events.push(String(index))
      return png
    })
    expect(result).toBe(grant[1])
    expect(events).toEqual(['0', 'saved', '1', 'saved'])
    expect(invoke.mock.calls).toEqual([
      ['begin_layer_export', { count: 2 }],
      ...names.map((name) => [
        'write_layer_png',
        Uint8Array.of(1, 2),
        { headers: { 'x-export-token': grant[0], 'x-layer-name': encodeURIComponent(name) } },
      ]),
    ])
  })

  it('reports partial progress and revokes the grant on an interrupted write', async () => {
    invoke
      .mockResolvedValueOnce(grant)
      .mockResolvedValueOnce('a.png')
      .mockRejectedValueOnce('磁盘已满')
    const render = vi.fn().mockResolvedValue(png)
    await expect(saveLayerPngs(['a', 'b', 'c'], render)).rejects.toThrow(/第 2 张.*1\/3.*磁盘已满/)
    expect(render).toHaveBeenCalledTimes(2)
    expect(invoke).toHaveBeenLastCalledWith('end_layer_export', { token: grant[0] })
  })

  it('does not write a mismatched encoding and preserves the error if cleanup fails', async () => {
    invoke.mockResolvedValueOnce(grant).mockRejectedValueOnce('连接断开')
    const render = async () => new Blob(['wrong'], { type: 'image/jpeg' })
    await expect(saveLayerPngs(['a'], render)).rejects.toThrow(/不是 PNG.*重启/)
    expect(invoke).toHaveBeenCalledTimes(2)
    expect(invoke).toHaveBeenLastCalledWith('end_layer_export', { token: grant[0] })
  })
})
