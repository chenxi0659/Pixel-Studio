import { expect, it } from 'vitest'
import { createTextLayer } from '../text'
import { packProject } from './pack'
import { decodeArchive } from './archive'
import { parseManifest } from './manifest'

it('round-trips over 10,000 layers and a manifest larger than 4 MiB on a large board', async () => {
  const text = createTextLayer(0, 100, 100)
  const layers = Array.from({ length: 10001 }, (_, i) => ({
    ...text,
    id: 'layer-' + i,
    name: 'x'.repeat(450),
  }))
  const project = { version: 2 as const, width: 100000, height: 40000, layers }
  const bytes = await packProject({ project, files: [] })
  const json = decodeArchive(bytes).get('project.json')!
  expect(json.byteLength).toBeGreaterThan(4194304)
  const loaded = parseManifest(json).project
  expect(loaded.layers).toHaveLength(10001)
  expect(loaded.width).toBe(100000)
  expect(loaded.layers.at(-1)).toEqual(layers.at(-1))
})
