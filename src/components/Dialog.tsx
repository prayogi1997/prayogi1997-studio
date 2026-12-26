import { X } from 'lucide-react'
import { type ReactNode, type RefObject, useEffect } from 'react'
import { t } from '../lib/i18n'

interface DialogProps {
  ref: RefObject<HTMLDialogElement | null>
  title: string
  onClose: () => void
  children: ReactNode
}

/** A window over the page. Close it with `ref.current.close()`. */
export function Dialog({ ref, title, onClose, children }: DialogProps) {
  useEffect(() => ref.current?.showModal(), [ref])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) ref.current.close() // the backdrop
      }}
      className="m-auto h-[min(760px,88dvh)] w-[min(1080px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-line bg-desk text-ink backdrop:bg-black/70"
    >
      <div className="flex h-full flex-col">
        <div className="flex shrink-0 items-center justify-between border-b border-line py-3 pr-3 pl-5">
          <h2 className="text-lg font-bold">{title}</h2>
          <button
            type="button"
            aria-label={t('Close')}
            onClick={() => ref.current?.close()}
            className="grid size-9 place-items-center rounded-lg hover:bg-raised pointer-coarse:size-11"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </dialog>
  )
}
