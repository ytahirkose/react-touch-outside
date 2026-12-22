import React, { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDismissableLayer, BRANCH_ATTRIBUTE, type TouchOutsideReason } from 'react-touch-outside'

// AI chat / command palette panel:
// - stays open while a response is streaming (enabled: open && !isStreaming)
// - the model picker renders in a portal but is part of the same layer (BRANCH_ATTRIBUTE)
// - toasts ("Copied!") and the trigger never dismiss it
// - Escape or a click/focus outside closes it; the reason is logged for analytics
export function ChatPanel({ isStreaming }: { isStreaming: boolean }) {
  const [open, setOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const close = (_event: Event, reason: TouchOutsideReason) => {
    console.log('chat panel dismissed by', reason)
    setOpen(false)
  }

  useDismissableLayer(panelRef, close, {
    enabled: open && !isStreaming,
    detectFocusOutside: true,
    ignoreRefs: [triggerRef],
    ignoreSelector: '[data-toast]'
  })

  return (
    <>
      <button ref={triggerRef} onClick={() => setOpen((v) => !v)}>
        Ask AI
      </button>
      {open && (
        <div ref={panelRef} role="dialog" aria-label="AI assistant">
          <textarea placeholder="Ask anything…" />
          <button onClick={() => setPickerOpen((v) => !v)}>Model</button>
          {pickerOpen &&
            createPortal(
              <ul role="listbox" {...{ [BRANCH_ATTRIBUTE]: '' }}>
                <li role="option" aria-selected>Default model</li>
              </ul>,
              document.body
            )}
        </div>
      )}
    </>
  )
}
