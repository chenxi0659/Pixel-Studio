import { useId, useRef, useState } from 'react'
import { Dialog } from 'radix-ui'
import type { Actions, DraftStatus } from '../model'
import { Button } from './primitives'

const modes = [
  ['off', '关闭自动保存', '关闭不会删除已有草稿。请按 Ctrl+S 手动保存项目。'],
  ['draft', '仅保存恢复数据', '默认方式。修改存为本地草稿，项目文件需手动保存。'],
  [
    'both',
    '恢复数据和项目文件',
    '桌面版自动更新已授权的 V2 或 V3 文件。切换版本、首次添加或移除全部艺术相框和胶带时，Ctrl+S 会提示另存为。新建、打开 V1 或恢复草稿后请先手动保存。浏览器只写草稿。',
  ],
] as const

export function AutosaveDialog({
  autosaveMode,
  setAutosaveMode,
  projectWritable,
  projectConflict,
  projectName,
  draftStatus,
  disabled,
  close,
  focusMenu,
}: Pick<
  Actions,
  'autosaveMode' | 'setAutosaveMode' | 'projectWritable' | 'projectConflict' | 'projectName'
> & {
  draftStatus: DraftStatus
  disabled: boolean
  close: () => void
  focusMenu: () => void
}) {
  const [mode, setMode] = useState(autosaveMode)
  const group = useId()
  const selected = useRef<HTMLInputElement>(null)
  const paused = draftStatus.kind === 'error' && draftStatus.paused
  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="ps-overlay" />
        <Dialog.Content
          className="ps-autosave"
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            selected.current?.focus()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            focusMenu()
          }}
        >
          <Dialog.Title>自动保存设置</Dialog.Title>
          <div className="ps-autosave-body">
            <Dialog.Description>
              同一配置下的所有项目共用此设置，重启后仍生效。草稿和项目文件都包含打码前的原图。
            </Dialog.Description>
            <div role="radiogroup" aria-label="自动保存方式">
              {modes.map(([value, label, detail]) => (
                <label key={value}>
                  <input
                    ref={mode === value ? selected : undefined}
                    type="radio"
                    name={group}
                    value={value}
                    aria-label={label}
                    aria-describedby={group + value}
                    checked={mode === value}
                    tabIndex={mode === value ? 0 : -1}
                    onChange={() => setMode(value)}
                  />
                  <span>
                    {label}
                    <small id={group + value}>{detail}</small>
                  </span>
                </label>
              ))}
            </div>
            {projectConflict && (
              <p role="status">原文件已变更或移走。请按 Ctrl+Shift+S 另存为新项目。</p>
            )}
            {!paused &&
              !projectConflict &&
              mode === 'both' &&
              (projectWritable || draftStatus.kind !== 'error') && (
                <p role="status">
                  {projectWritable ? (
                    <>
                      自动写入目标：<bdi>{projectName}</bdi>
                    </>
                  ) : (
                    '当前项目未获写入授权，仅保存草稿。'
                  )}
                </p>
              )}
            <p>
              {paused
                ? '本次自动保存已暂停。更改将在下次可以自动保存时生效。'
                : '更改设置不会撤回已发出的写入。'}
            </p>
          </div>
          {draftStatus.kind === 'writing' && <p role="status">正在写入项目文件…</p>}
          {draftStatus.kind === 'error' && <p role="alert">{draftStatus.message}</p>}
          <div className="ps-autosave-actions">
            <Button size="default" variant="outline" onClick={close}>
              取消
            </Button>
            <Button
              size="default"
              variant="default"
              disabled={disabled}
              onClick={() => {
                setAutosaveMode(mode)
                close()
              }}
            >
              应用
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
