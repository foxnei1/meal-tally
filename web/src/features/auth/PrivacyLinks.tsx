import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import privacy from '../../../public/privacy/index.html?raw'
import deletion from '../../../public/delete-account/index.html?raw'
import { useModalDialog } from '../../components/useModalDialog'
import { android } from '../../native/notifications'
import { inDemo } from './reviewMode'

export const downloadPage = () => !android && !inDemo() && /^\/android\/?$/.test(location.pathname)

const pages = { privacy, 'delete-account': deletion }
type Topic = keyof typeof pages
function follow(event: MouseEvent) {
  return event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
}

// Use only the bundled public pages. Opening them as documents would discard
// in-memory edits, including an interrupted cloud save awaiting recovery.
function AccountHelp({
  topic,
  open,
  planner,
}: {
  topic: Topic
  open: (next?: Topic) => void
  planner: () => void
}) {
  const ref = useModalDialog()
  const content = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const page = new DOMParser().parseFromString(pages[topic], 'text/html')
    content.current!.replaceChildren(
      ...page.querySelector('main')!.childNodes,
      ...page.querySelectorAll('footer'),
    )
  }, [topic])
  return createPortal(
    <dialog
      className="account-dialog account-help"
      aria-label={topic === 'privacy' ? 'Privacy policy' : 'Account deletion'}
      ref={ref}
      onCancel={(event) => {
        event.preventDefault()
        event.stopPropagation()
        open()
      }}
      onClick={(event) => {
        if (!follow(event) || !(event.target instanceof Element)) return
        const link = event.target.closest('a')
        if (!link || link.origin !== location.origin) return
        // On the installer there is no planner behind the dialog to return to.
        if (downloadPage() && link.pathname === '/' && !link.search) return
        event.preventDefault()
        if (link.pathname.startsWith('/delete-account/')) open('delete-account')
        else if (link.pathname.startsWith('/privacy/')) open('privacy')
        else if (link.search === '?account=delete') open()
        else planner()
      }}
    >
      <nav>
        <button type="button" className="secondary" onClick={() => open()}>
          Back to account
        </button>
        <a href="/">Open planner</a>
      </nav>
      <div ref={content} />
    </dialog>,
    document.body,
  )
}

export function PrivacyLink({
  topic,
  planner,
  children,
}: {
  topic: Topic
  planner?: () => void
  children: string
}) {
  const [active, open] = useState<Topic>()
  return (
    <>
      <a
        href={'/' + topic + '/' + (android ? 'index.html' : '')}
        onClick={(event) => {
          if (!planner || !follow(event)) return
          event.preventDefault()
          open(topic)
        }}
      >
        {children}
      </a>
      {planner && active && <AccountHelp key={active} topic={active} open={open} planner={planner} />}
    </>
  )
}

export function PrivacyLinks({ planner }: { planner?: () => void }) {
  return (
    <div role="navigation" className="privacy-links" aria-label="App and account links">
      {!android && !inDemo() && !downloadPage() && (
        <a href="/android" target={planner ? '_blank' : undefined} rel="noopener noreferrer">
          Get the Android app
        </a>
      )}
      <PrivacyLink topic="privacy" planner={planner}>
        Privacy policy
      </PrivacyLink>
      <PrivacyLink topic="delete-account" planner={planner}>
        Account deletion
      </PrivacyLink>
    </div>
  )
}
