import { useRef, useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function Modal({
  children,
  label,
  close,
}: {
  children: ReactNode
  label: string
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    if (dialog.showModal) dialog.showModal()
    else dialog.setAttribute('open', '')
    return () => dialog.close?.()
  }, [])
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
