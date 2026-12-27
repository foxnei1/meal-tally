import { createContext, useContext, useLayoutEffect, useRef } from 'react'

export const DialogsPaused = createContext(false)

// Hiding a modal's parent leaves the rest of the document inert. Close the
// native dialog while hidden but keep its React children and form state.
export function useModalDialog(paused = false) {
  const parentPaused = useContext(DialogsPaused)
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    if (paused || parentPaused) return
    const dialog = ref.current!
    if (dialog.showModal) dialog.showModal()
    else dialog.setAttribute('open', '')
    return () => {
      if (dialog.close) dialog.close()
      else dialog.removeAttribute('open')
    }
  }, [paused, parentPaused])
  return ref
}
