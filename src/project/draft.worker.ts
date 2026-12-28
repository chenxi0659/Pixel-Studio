import { packProject, type ProjectSnapshot } from './pack'

self.onmessage = async ({ data }: MessageEvent<ProjectSnapshot>) => {
  try {
    const bytes = await packProject(data)
    self.postMessage(new Blob([bytes], { type: 'application/zip' }))
  } catch (error) {
    self.postMessage(error instanceof Error ? error.message : '无法打包项目')
  }
}
