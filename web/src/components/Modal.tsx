import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { useModalDialog } from './useModalDialog'

export function Modal({
  children,
  label,
  close,
}: {
  children: ReactNode
  label: string
  close: () => void
}) {
  const ref = useModalDialog()
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="modal-body">
        <button className="close" onClick={close} aria-label="Close">
          <X size={20} />
        </button>
        {children}
      </div>
    </dialog>
  )
}
