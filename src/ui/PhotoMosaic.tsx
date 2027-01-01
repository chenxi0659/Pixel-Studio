import { useEffect, useRef, useState } from 'react'
import { Dialog } from 'radix-ui'
import { Download, Grid3X3, ImagePlus, Images, ScanEye, Trash2, X } from 'lucide-react'
import { renderMosaic, type MosaicOptions } from '../mosaic/render'
import { pickImages, saveImage } from '../native'
import { Button } from './primitives'
import './photoMosaic.css'

const fields = [
  ['columns', '密度', 4, 128, '列'],
  ['strength', '颜色匹配', 0, 100, '%'],
  ['maxUses', '每张使用上限', 0, 128 * 128, '次'],
  ['opacity', '不透明度', 0, 100, '%'],
  ['size', '输出长边', 256, 0x7fffffff, 'px'],
] as const

const defaults: MosaicOptions = {
  shape: 'rect',
  columns: 64,
  strength: 100,
  maxUses: 0,
  opacity: 100,
  size: 2048,
}
type Job = 'target' | 'photos' | 'preview' | 'export'

export function PhotoMosaic() {
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!saving) setOpen(next)
      }}
    >
      <Dialog.Trigger asChild>
        <Button size="small" variant="outline" className="ps-mosaic-trigger">
          <Grid3X3 />
          照片马赛克
        </Button>
      </Dialog.Trigger>
      {open && (
        <Dialog.Portal>
          <Dialog.Overlay className="ps-overlay" />
          <Dialog.Content
            className="ps-mosaic"
            onInteractOutside={(event) => event.preventDefault()}
          >
            <Generator saving={saving} setSaving={setSaving} />
          </Dialog.Content>
        </Dialog.Portal>
      )}
    </Dialog.Root>
  )
}

function Generator({
  saving,
  setSaving,
}: {
  saving: boolean
  setSaving: (value: boolean) => void
}) {
  const [target, setTarget] = useState<File>()
  const [photos, setPhotos] = useState<File[]>([])
  const [options, setOptions] = useState(defaults)
  const [preview, setPreview] = useState('')
  const [job, setJob] = useState<Job | null>(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const controller = useRef<AbortController | null>(null)
  const objectUrl = useRef('')
  const photoBytes = photos.reduce((n, file) => n + file.size, 0)
  const invalid = fields.find(
    ([key, , min, max]) =>
      !Number.isInteger(options[key]) || options[key] < min || options[key] > max,
  )
  const busy = job !== null

  useEffect(
    () => () => {
      controller.current?.abort()
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
    },
    [],
  )

  function replacePreview(blob?: Blob) {
    const next = blob ? URL.createObjectURL(blob) : ''
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
    objectUrl.current = next
    setPreview(next)
  }

  function invalidate() {
    replacePreview()
    setStatus('')
    setError('')
  }

  async function run(action: Job) {
    if (controller.current) return
    const task = new AbortController()
    controller.current = task
    const { signal } = task
    const report = (message: string) => {
      if (!signal.aborted) setStatus(message)
    }
    setJob(action)
    setError('')
    try {
      if (action === 'target' || action === 'photos') {
        report('正在选择图片…')
        const files = await pickImages(
          (count) => {
            report(action === 'photos' ? '正在读取 ' + count + ' 张照片…' : '正在读取目标图片…')
            if (action === 'target' && count !== 1) throw Error('请只选择一张目标图片。')
            if (action === 'photos' && photos.length + count > 500)
              throw Error('照片总数不能超过 500 张。')
          },
          signal,
          action === 'photos'
            ? (bytes) => {
                if (photoBytes + bytes > 512 * 1024 * 1024)
                  throw Error('照片合计不能超过 512 MiB。')
              }
            : undefined,
        )
        if (signal.aborted || !files.length) {
          report('')
          return
        }
        if (action === 'target') setTarget(files[0])
        else setPhotos([...photos, ...files])
        invalidate()
        return
      }
      if (!target || !photos.length || invalid || (action === 'export' && !preview)) return
      report('正在准备照片…')
      const blob = await renderMosaic(target, photos, options, action === 'preview', signal, report)
      if (signal.aborted) return
      if (action === 'preview') {
        replacePreview(blob)
        report('预览已生成，长边最多 768 px。')
      } else {
        setSaving(true)
        report('正在保存 PNG…')
        try {
          const saved = await saveImage(blob, 'png')
          report(
            saved === 'download' ? '已发起 PNG 下载。' : saved ? '已保存 PNG。' : '已取消保存。',
          )
        } finally {
          setSaving(false)
        }
      }
    } catch (err) {
      if (!signal.aborted) {
        setError(err instanceof Error ? err.message : String(err))
        setStatus('')
      }
    } finally {
      controller.current = null
      if (signal.aborted)
        setStatus(action === 'preview' || action === 'export' ? '已取消生成。' : '已取消导入。')
      setJob(null)
    }
  }

  return (
    <>
      <header>
        <Dialog.Title>
          <Grid3X3 />
          照片马赛克
        </Dialog.Title>
        <Dialog.Description>
          本地处理，独立导出 PNG。素材不写入项目，关闭后清空。
        </Dialog.Description>
        <Dialog.Close asChild>
          <Button aria-label="关闭" disabled={saving}>
            <X />
          </Button>
        </Dialog.Close>
      </header>
      <div className="ps-mosaic-body">
        <section className="ps-mosaic-view">
          {preview ? (
            <img alt="照片马赛克预览" src={preview} />
          ) : (
            <div>
              <Grid3X3 />
              <strong>
                {!target
                  ? '选择一张目标图片'
                  : !photos.length
                    ? '导入用于拼图的照片'
                    : '点击「生成预览」查看效果'}
              </strong>
              <p>目标图仅用于配色和透明蒙版，形状外透明。</p>
            </div>
          )}
        </section>
        <fieldset disabled={busy}>
          <div className="ps-mosaic-row">
            <Button size="small" variant="outline" onClick={() => run('target')}>
              <ImagePlus />
              选择目标图片
            </Button>
            <span title={target?.name}>{target?.name ?? '未选择'}</span>
          </div>
          <div className="ps-mosaic-row">
            <Button size="small" variant="outline" onClick={() => run('photos')}>
              <Images />
              导入照片
            </Button>
            <span>已导入 {photos.length} 张</span>
            <Button
              disabled={!photos.length}
              aria-label="清空照片"
              title="清空照片"
              onClick={() => {
                setPhotos([])
                invalidate()
              }}
            >
              <Trash2 />
            </Button>
          </div>
          <small>可追加至 500 张，合计 512 MiB。</small>
          <label>
            目标形状
            <select
              aria-label="目标形状"
              value={options.shape}
              onChange={(event) => {
                setOptions({ ...options, shape: event.target.value as MosaicOptions['shape'] })
                invalidate()
              }}
            >
              <option value="rect">矩形</option>
              <option value="heart">爱心</option>
              <option value="star">星形</option>
              <option value="circle">圆形</option>
            </select>
          </label>
          {fields.map(([key, label, min, max, unit]) => (
            <label key={key}>
              {label}
              <input
                aria-label={label}
                type="number"
                min={min}
                max={max}
                required
                value={Number.isNaN(options[key]) ? '' : options[key]}
                onChange={(event) => {
                  setOptions({ ...options, [key]: event.target.valueAsNumber })
                  invalidate()
                }}
              />
              <small>{unit}</small>
            </label>
          ))}
          <small>
            匹配值越高，颜色越接近目标。上限 0 表示不限次数，最多 128
            行。大图分块导出，按内存调整单格清晰度。
          </small>
        </fieldset>
      </div>
      <footer>
        {invalid || error ? (
          <span role="alert">
            {invalid ? invalid[1] + '需为 ' + invalid[2] + '–' + invalid[3] + ' 的整数。' : error}
          </span>
        ) : (
          <span role="status">{status}</span>
        )}
        {busy && !saving && (
          <Button
            size="default"
            onClick={() => {
              controller.current?.abort()
              setStatus('正在取消…')
            }}
          >
            取消
          </Button>
        )}
        <Button
          size="default"
          variant="outline"
          disabled={busy || !target || !photos.length || !!invalid}
          onClick={() => run('preview')}
        >
          <ScanEye />
          生成预览
        </Button>
        <Button
          size="default"
          variant="default"
          disabled={busy || !preview}
          onClick={() => run('export')}
        >
          <Download />
          导出 PNG
        </Button>
      </footer>
    </>
  )
}
