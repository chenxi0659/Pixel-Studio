import { useId, useRef, useState } from 'react'
import { ArrowRight, ChevronRight, FileImage, FolderOpen, Plus, TriangleAlert } from 'lucide-react'
import { sizeError } from '../core/size'
import { Button } from './primitives'
import { resolutions } from './resolutions'
import './start.css'

type StartProps = {
  busy: boolean
  warning?: string
  onFree: () => void
  onQuick: () => void
  onNew: (width: number, height: number) => void
  onOpen: () => void
  onRecent: (id: string) => void
  recent: { id: string; name: string }[] | 'browser' | 'loading' | 'error'
}

const [, defaultWidth, defaultHeight] = resolutions[0]
const presets = [...resolutions, ['方形', 1080, 1080], ['竖屏', 1080, 1920]] as const

function CollageArt() {
  const panes = useId()
  return (
    <svg aria-hidden viewBox="0 0 232 150">
      <clipPath id={panes}>
        <rect x="21" y="21" width="110" height="108" rx="5" />
        <rect x="137" y="21" width="74" height="51" rx="5" />
        <rect x="137" y="78" width="74" height="51" rx="5" />
      </clipPath>
      <g clipPath={`url(#${panes})`}>
        <path fill="#beb8ff" d="M21 21h110v108H21z" />
        <circle fill="#fff2c5" cx="91" cy="54" r="21" />
        <path fill="#8c7ef0" d="M21 92 69 47l62 57v25H21z" />
        <path fill="#6554ce" d="M21 112 97 71l34 23v35H21z" />
        <path fill="#403786" d="M21 82q48 1 110 47H21z" />
        <path fill="#ffc095" d="M137 21h74v51h-74z" />
        <circle fill="#ff816d" cx="163" cy="57" r="23" />
        <path fill="#934c80" d="M137 72q50-33 74-24v24z" />
        <path fill="#89e0da" d="M137 78h74v51h-74z" />
        <path fill="#4ca9c7" d="M137 84q39 26 74 7v38h-74z" />
        <path fill="#3869ad" d="M137 92q32 29 74 9v28h-74z" />
        <path fill="#293d7c" d="M137 104q33 27 74 6v19h-74z" />
      </g>
    </svg>
  )
}

function CanvasArt() {
  const grid = useId()
  return (
    <svg aria-hidden viewBox="0 0 232 150">
      <pattern id={grid} width="14" height="14" patternUnits="userSpaceOnUse">
        <path fill="#ebedff" d="M0 0h14v14H0z" />
        <path fill="#d6d9f6" d="M0 0h7v7H0zM7 7h7v7H7z" />
      </pattern>
      <rect
        x="39"
        y="27"
        width="149"
        height="96"
        rx="5"
        fill="#7664ef"
        transform="rotate(-11 114 75)"
      />
      <rect x="39" y="27" width="149" height="96" fill={`url(#${grid})`} />
      <circle fill="#fe9877" cx="135" cy="62" r="19" />
      <path fill="#6253cf" d="M71 100a40 40 0 0 1 80 0z" />
      <path fill="#66cfcf" d="M111 60a40 40 0 0 1 40 40h-40z" />
      <g stroke="#9083ff" strokeWidth="2" fill="#fff">
        <rect x="39" y="27" width="149" height="96" fill="none" />
        <path d="M35 23h8v8h-8zM184 23h8v8h-8zM35 119h8v8h-8zM184 119h8v8h-8z" />
      </g>
      <path
        fill="#292542"
        stroke="white"
        strokeWidth="2.5"
        strokeLinejoin="round"
        d="m170 87 34 21-15 3-7 14z"
      />
    </svg>
  )
}

function NewCanvas({
  busy,
  onNew,
  cancel,
}: Pick<StartProps, 'busy' | 'onNew'> & { cancel: () => void }) {
  const [width, setWidth] = useState(String(defaultWidth))
  const [height, setHeight] = useState(String(defaultHeight))
  const w = Number(width)
  const h = Number(height)
  const error = sizeError(w, h)
  const scale = error ? 0 : Math.min(188 / w, 132 / h)
  const dimension = {
    type: 'number',
    required: true,
    min: 1,
    max: 8192,
    'aria-invalid': !!error,
    'aria-describedby': error ? 'ps-start-size-error' : undefined,
  }
  return (
    <form
      className="ps-start-form"
      aria-label="画布尺寸"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        if (!busy && !error) onNew(w, h)
      }}
    >
      <div className="ps-start-preview" aria-hidden>
        {!error && <span style={{ width: w * scale, height: h * scale }} />}
      </div>
      <fieldset disabled={busy}>
        <legend>画布尺寸</legend>
        <div className="ps-start-fields">
          <label>
            宽度
            <input
              {...dimension}
              aria-label="宽度"
              autoFocus
              value={width}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setWidth(e.target.value)}
            />
            px
          </label>
          <span aria-hidden>×</span>
          <label>
            高度
            <input
              {...dimension}
              aria-label="高度"
              value={height}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setHeight(e.target.value)}
            />
            px
          </label>
        </div>
        <div className="ps-start-presets">
          常用尺寸
          {presets.map(([label, x, y]) => (
            <Button
              key={label}
              size="small"
              variant="outline"
              title={`${x} × ${y} px`}
              aria-pressed={x === w && y === h}
              onClick={() => {
                setWidth(String(x))
                setHeight(String(y))
              }}
            >
              {label}
            </Button>
          ))}
        </div>
        <div className="ps-start-confirm">
          {error && (
            <p id="ps-start-size-error" role="alert">
              {error}
            </p>
          )}
          <Button size="default" onClick={cancel}>
            取消
          </Button>
          <Button size="default" type="submit" variant="default" disabled={!!error}>
            创建画布
          </Button>
        </div>
      </fieldset>
    </form>
  )
}

const recentMessage = {
  browser: '仅桌面版记录最近项目。请通过「打开项目」选择 .pixproj 文件。',
  loading: '正在读取最近项目…',
  error: '无法读取最近项目，请通过「打开项目」选择文件。',
}

function RecentProjects({
  recent,
  busy,
  onRecent,
}: Pick<StartProps, 'recent' | 'busy' | 'onRecent'>) {
  if (!Array.isArray(recent) || !recent.length) {
    return (
      <p aria-live="polite">{Array.isArray(recent) ? '暂无最近项目' : recentMessage[recent]}</p>
    )
  }

  const counts = new Map<string, number>()
  for (const { name } of recent) {
    const key = name.toLowerCase()
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return (
    <>
      {counts.size < recent.length && (
        <p id="ps-recent-hint">
          同名项目可按最近使用顺序区分。若不确定，请通过「打开项目」按路径选择文件。
        </p>
      )}
      <ul>
        {recent.map(({ id, name }, index) => {
          const order = counts.get(name.toLowerCase()) === 1 ? '' : `最近第 ${index + 1} 项`
          const label = order ? `${name}，${order}` : name
          return (
            <li key={id}>
              <button
                type="button"
                aria-label={label}
                aria-describedby={order ? 'ps-recent-hint' : undefined}
                title={label}
                disabled={busy}
                onClick={() => onRecent(id)}
              >
                <FileImage />
                <bdi>{name}</bdi>
                {order && <span>{order}</span>}
                <ChevronRight />
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}

export function StartScreen({
  busy,
  warning,
  onFree,
  onQuick,
  onNew,
  onOpen,
  onRecent,
  recent,
}: StartProps) {
  const [creating, setCreating] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  function cancel() {
    setCreating(false)
    trigger.current?.focus()
  }
  return (
    <main
      className="ps-start"
      aria-label="启动选择"
      aria-busy={busy}
      onKeyDown={(event) => {
        if (creating && !busy && event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault()
          cancel()
        }
      }}
    >
      <div className="ps-start-body">
        <header>
          <h1>
            <svg viewBox="4 3 8 10" width="24" height="30" aria-hidden>
              <path fill="var(--on)" fillRule="evenodd" d="M4 3h7v1h1v5h-1v1H6v3H4zm2 2v3h4V5z" />
              <path fill="#7755ec" d="M9 11h2v2H9z" />
            </svg>
            Pixel Studio
          </h1>
          <Button
            ref={trigger}
            size="default"
            variant="outline"
            disabled={busy}
            aria-expanded={creating}
            onClick={() => setCreating(!creating)}
          >
            <Plus />
            新建项目
          </Button>
          <Button size="default" variant="outline" disabled={busy} onClick={() => onOpen()}>
            <FolderOpen />
            打开项目
          </Button>
        </header>
        {warning && (
          <p className="ps-start-warning" role="alert">
            <TriangleAlert />
            {warning}
          </p>
        )}
        {creating ? (
          <NewCanvas busy={busy} onNew={onNew} cancel={cancel} />
        ) : (
          <div className="ps-start-choices">
            <button
              type="button"
              aria-label="快速拼图"
              aria-describedby="ps-quick-hint"
              disabled={busy}
              onClick={() => onQuick()}
            >
              <CollageArt />
              <strong>快速拼图</strong>
              <span id="ps-quick-hint">选择 2–100 张图片，再挑选布局</span>
              <ArrowRight />
            </button>
            <button
              type="button"
              aria-label="自由画布"
              aria-describedby="ps-free-hint"
              disabled={busy}
              onClick={() => onFree()}
            >
              <CanvasArt />
              <strong>自由画布</strong>
              <span id="ps-free-hint">
                从 {defaultWidth} × {defaultHeight} px 透明画布开始
              </span>
              <ArrowRight />
            </button>
          </div>
        )}
        <section className="ps-start-recent">
          <h2>最近项目</h2>
          <RecentProjects recent={recent} busy={busy} onRecent={onRecent} />
        </section>
      </div>
    </main>
  )
}
