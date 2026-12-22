import React, { useState } from 'react'
import { useTouchOutside, TouchOutside } from 'react-touch-outside'

// Example 1: Hook Usage
function ModalExample() {
  const [isOpen, setIsOpen] = useState(false)

  const { ref, isOutside } = useTouchOutside(() => {
    setIsOpen(false)
  }, {
    enabled: isOpen
  })

  return (
    <div>
      <button onClick={() => setIsOpen(true)}>
        Open Modal
      </button>
      
      {isOpen && (
        <div className="modal-overlay">
          <div ref={ref} className="modal">
            <h2>Modal Title</h2>
            <p>Click outside to close</p>
            <p>Outside clicked: {isOutside ? 'Yes' : 'No'}</p>
          </div>
        </div>
      )}
    </div>
  )
}

// Example 2: Component Usage
function DropdownExample() {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <div>
      <TouchOutside
        onOutside={() => setIsOpen(false)}
        className="dropdown-container"
      >
        <button onClick={() => setIsOpen(!isOpen)}>
          Toggle Dropdown {isOpen ? '▲' : '▼'}
        </button>
        
        {isOpen && (
          <div className="dropdown-menu">
            <a href="#" onClick={() => setIsOpen(false)}>Option 1</a>
            <a href="#" onClick={() => setIsOpen(false)}>Option 2</a>
            <a href="#" onClick={() => setIsOpen(false)}>Option 3</a>
          </div>
        )}
      </TouchOutside>
    </div>
  )
}

// Example 3: Advanced Usage with Debouncing
function AdvancedExample() {
  const [activeItem, setActiveItem] = useState<string | null>(null)

  const { ref } = useTouchOutside(() => {
    setActiveItem(null)
  }, {
    debounceMs: 100,
    stopPropagation: true
  })

  return (
    <div ref={ref} className="advanced-container">
      <h3>Advanced Example</h3>
      
      {['Item 1', 'Item 2', 'Item 3'].map((item) => (
        <div key={item} className="item-container">
          <button 
            onClick={() => setActiveItem(item)}
            className={activeItem === item ? 'active' : ''}
          >
            {item}
          </button>
          
          {activeItem === item && (
            <div className="item-details">
              <p>Details for {item}</p>
              <p>Click outside to close</p>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

// Example 4: Scrollable popover with pointerdown (v1.7.0)
// - presses on the page/list scrollbar never dismiss (excludeScrollbar defaults to true)
// - ['pointerdown'] with a primary-button filter; on touch devices synthetic mouse events are deduped
function ScrollablePopoverExample() {
  const [isOpen, setIsOpen] = useState(true)
  const { ref } = useTouchOutside<HTMLDivElement>((_event, reason) => {
    console.log('dismissed by', reason)
    setIsOpen(false)
  }, {
    enabled: isOpen,
    eventType: 'pointerdown',
    detectEscapeKey: true,
    ignoreEvents: (event) => 'button' in event && (event as PointerEvent).button !== 0
  })

  if (!isOpen) return <button onClick={() => setIsOpen(true)}>Open</button>
  return (
    <div ref={ref} style={{ maxHeight: 200, overflowY: 'auto' }}>
      {Array.from({ length: 50 }, (_, i) => <div key={i}>Option {i + 1}</div>)}
    </div>
  )
}

// Example 5: SVG layer + a child widget that owns Escape (v1.8.0)
// - any Element works as the monitored element (here an <svg> chart tooltip)
// - only look at defaultPrevented for keydown: router links call preventDefault() on click
//   (needs the child's handler to run first: not with capture: true; order-dependent on React 16)
function SvgTooltipExample({ onClose }: { onClose: () => void }) {
  const { ref } = useTouchOutside<SVGSVGElement>(() => onClose(), {
    detectEscapeKey: true,
    ignoreEvents: (event) => event.type === 'keydown' && event.defaultPrevented
  })
  return (
    <svg ref={ref} width={160} height={80} role="img" aria-label="Chart tooltip">
      <rect width={160} height={80} rx={8} fill="#111827" />
      <text x={12} y={44} fill="white">42 visits</text>
    </svg>
  )
}

export { ModalExample, DropdownExample, AdvancedExample, ScrollablePopoverExample, SvgTooltipExample }
