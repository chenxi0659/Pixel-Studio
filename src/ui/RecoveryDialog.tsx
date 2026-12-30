import { useRef, useState } from 'react'
import { Dialog } from 'radix-ui'
import { FileClock } from 'lucide-react'
import { Button } from './primitives'

interface RecoveryDialogProps {
  name: string | null
  savedAt: number | null
  error: string | null
  unverified: boolean
  busy: boolean
  onRecover: () => void
  onDiscard: () => void
  onSkip: () => void
}

export function RecoveryDialog({
  name,
  savedAt,
  error,
  unverified,
  busy,
  onRecover,
  onDiscard,
  onSkip,
}: RecoveryDialogProps) {
  const [confirming, setConfirming] = useState(false)
  const keepButton = useRef<HTMLButtonElement>(null)
  const saved = savedAt === null ? null : new Date(savedAt)

  return (
    <Dialog.Root open>
      <Dialog.Portal>
        <Dialog.Overlay className="ps-overlay" />
        <Dialog.Content
          className="ps-recovery"
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            keepButton.current?.focus()
          }}
          onInteractOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => {
            event.preventDefault()
            if (busy || event.repeat) return
            if (confirming) setConfirming(false)
            else onSkip()
          }}
        >
          <Dialog.Title>{saved ? '恢复本地草稿' : '无法恢复本地草稿'}</Dialog.Title>
          <Dialog.Description asChild>
            <div className="ps-recovery-details">
              {saved && (
                <div className="ps-recovery-file">
                  <FileClock aria-hidden="true" />
                  <bdi>{name || '未命名项目'}</bdi>
                  <time dateTime={saved.toISOString()}>
                    自动保存于 {saved.toLocaleString('zh-CN')}
                  </time>
                </div>
              )}
              {error && <p role="alert">{error}</p>}
              {unverified ? (
                <p role="alert">
                  无法确认本地草稿是否已删除。
                  {saved && '仍可尝试恢复内存中的副本，请及时手动保存。'}
                </p>
              ) : (
                <p>草稿保存在本机，包含打码前的原图。</p>
              )}
              <p aria-live="polite">
                {busy ? (
                  '正在处理草稿…'
                ) : confirming ? (
                  <strong>丢弃后将永久删除这份草稿，此操作无法撤销。</strong>
                ) : unverified ? (
                  '跳过恢复将丢弃内存中的副本，本次编辑将暂停自动保存。'
                ) : (
                  <>{saved && '恢复后请手动保存项目。'}选择保留草稿，本次编辑将暂停自动保存。</>
                )}
              </p>
            </div>
          </Dialog.Description>
          <div className="ps-recovery-actions" aria-busy={busy}>
            <Button
              className={confirming ? undefined : 'ps-discard'}
              size="default"
              disabled={busy}
              onClick={() => setConfirming(!confirming)}
            >
              {confirming ? '取消丢弃' : '丢弃草稿'}
            </Button>
            <Button
              ref={keepButton}
              size="default"
              variant="outline"
              disabled={busy}
              onClick={onSkip}
            >
              {unverified ? '跳过恢复' : '保留草稿'}
            </Button>
            {confirming ? (
              <Button
                className="ps-confirm-discard"
                size="default"
                disabled={busy}
                onClick={() => {
                  setConfirming(false)
                  onDiscard()
                }}
              >
                确认丢弃
              </Button>
            ) : (
              <Button
                size="default"
                variant="default"
                disabled={busy || !saved}
                onClick={onRecover}
              >
                恢复草稿
              </Button>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
