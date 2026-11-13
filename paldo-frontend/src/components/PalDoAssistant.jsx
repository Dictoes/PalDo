import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, FileText, MessageCircle, RotateCcw, Send, X } from 'lucide-react'
import { askPalDo } from '../services/paldo'
import PalDoMascot from './PalDoMascot'
import './PalDoAssistant.css'

const generalSuggestedPrompts = [
  'Explain a topic simply',
  'Help me make a study plan',
  'Quiz me on something',
]
const pdfSuggestedPrompts = [
  'Explain the key concepts in this PDF',
  'Summarize this PDF simply',
  'Quiz me on this PDF',
]

function getRecentMessages(messages, latestMessage) {
  const recent = [...messages, latestMessage].slice(-10)
  if (recent[0]?.role === 'assistant') recent.shift()
  return recent.map(({ role, content }) => ({ role, content }))
}

function normalizeMath(text) {
  return text
    .replace(/\\text\{([^{}]*)\}/g, '$1')
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, (_, numerator, denominator) => (
      numerator === '1' && denominator === '2' ? '½' : `${numerator}/${denominator}`
    ))
    .replace(/\\sqrt\{([^{}]+)\}/g, '√($1)')
    .replace(/\\(?:times|cdot)\b/g, '×')
    .replace(/\\div\b/g, '÷')
    .replace(/\\pi\b/g, 'π')
    .replace(/\\theta\b/g, 'θ')
    .replace(/\\(?:leq|le)\b/g, '≤')
    .replace(/\\(?:geq|ge)\b/g, '≥')
    .replace(/\\(?:neq|ne)\b/g, '≠')
    .replace(/\\approx\b/g, '≈')
    .replace(/\\(?:left|right)\b/g, '')
    .replace(/\\[,;!]/g, ' ')
    .replace(/\\([a-zA-Z]+)/g, '$1')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeInlineMath(text) {
  const looksLikeMath = /\\[a-zA-Z]+|[{}=^_]|[+\-*/×÷]/.test(text)
    || /^[a-zA-Z]$/.test(text.trim())
  return looksLikeMath ? normalizeMath(text) : `$${text}$`
}

function formatAssistantMessage(content) {
  const text = content
    .replace(/\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)/g, (_, displayMath, inlineMath) => (
      normalizeMath(displayMath ?? inlineMath)
    ))
    .replace(/\$\$([\s\S]+?)\$\$|\$([^$\n]+)\$/g, (_, displayMath, inlineMath) => (
      displayMath ? normalizeMath(displayMath) : normalizeInlineMath(inlineMath)
    ))

  return text.split(/(\*\*\*[\s\S]+?\*\*\*|\*\*[\s\S]+?\*\*|___[\s\S]+?___|__[\s\S]+?__)/g)
    .map((part, index) => {
      const markerLength = part.startsWith('***') || part.startsWith('___') ? 3 : 2
      const marker = part.slice(0, markerLength)
      if ((marker !== '***' && marker !== '___' && marker !== '**' && marker !== '__')
        || !part.endsWith(marker)) {
        return part
      }

      const formattedText = part.slice(markerLength, -markerLength)
      return markerLength === 3
        ? <strong key={index}><em>{formattedText}</em></strong>
        : <strong key={index}>{formattedText}</strong>
    })
}

function keepPositionInViewport(position, width, height) {
  return {
    left: Math.max(8, Math.min(position.left, window.innerWidth - width - 8)),
    top: Math.max(8, Math.min(position.top, window.innerHeight - height - 8)),
  }
}

export default function PalDoAssistant({ fullName, materials = [] }) {
  const [isOpen, setIsOpen] = useState(false)
  const [launcherPosition, setLauncherPosition] = useState(null)
  const [panelPosition, setPanelPosition] = useState(null)
  const [selectedMaterialId, setSelectedMaterialId] = useState('')
  const [isDocumentPickerOpen, setIsDocumentPickerOpen] = useState(false)
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const loadingRef = useRef(false)
  const dragRef = useRef(null)
  const suppressLauncherClickUntilRef = useRef(0)
  const wasOpenRef = useRef(false)
  const launcherRef = useRef(null)
  const panelRef = useRef(null)
  const documentPickerRef = useRef(null)
  const documentPickerTriggerRef = useRef(null)
  const inputRef = useRef(null)
  const endOfMessagesRef = useRef(null)
  const processedMaterials = materials.filter((material) => material.status === 'processed')
  const selectedMaterial = processedMaterials.find((material) => String(material.id) === selectedMaterialId)
  const suggestedPrompts = selectedMaterial ? pdfSuggestedPrompts : generalSuggestedPrompts

  function startDragging(event, elementRef, setPosition, ignoreButtons = false) {
    if (event.button !== 0 || !elementRef.current) return
    if (ignoreButtons && event.target instanceof Element && event.target.closest('button')) return

    const bounds = elementRef.current.getBoundingClientRect()
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originLeft: bounds.left,
      originTop: bounds.top,
      width: bounds.width,
      height: bounds.height,
      setPosition,
      isLauncher: !ignoreButtons,
      moved: false,
    }
  }

  useEffect(() => {
    function handlePointerMove(event) {
      const drag = dragRef.current
      if (!drag || drag.pointerId !== event.pointerId) return

      const deltaX = event.clientX - drag.startX
      const deltaY = event.clientY - drag.startY
      if (!drag.moved && Math.hypot(deltaX, deltaY) < 4) return

      drag.moved = true
      if (drag.isLauncher) {
        suppressLauncherClickUntilRef.current = performance.now() + 500
      }
      event.preventDefault()
      drag.setPosition(keepPositionInViewport({
        left: drag.originLeft + deltaX,
        top: drag.originTop + deltaY,
      }, drag.width, drag.height))
    }

    function stopDragging(event) {
      if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', stopDragging)
    window.addEventListener('pointercancel', stopDragging)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', stopDragging)
      window.removeEventListener('pointercancel', stopDragging)
    }
  }, [])

  useEffect(() => {
    function keepWidgetsVisible() {
      const launcherBounds = launcherRef.current?.getBoundingClientRect()
      if (launcherPosition && launcherBounds) {
        setLauncherPosition((position) => position && keepPositionInViewport(
          position,
          launcherBounds.width,
          launcherBounds.height,
        ))
      }

      const panelBounds = panelRef.current?.getBoundingClientRect()
      if (panelPosition && panelBounds) {
        setPanelPosition((position) => position && keepPositionInViewport(
          position,
          panelBounds.width,
          panelBounds.height,
        ))
      }
    }

    window.addEventListener('resize', keepWidgetsVisible)
    return () => window.removeEventListener('resize', keepWidgetsVisible)
  }, [launcherPosition, panelPosition])

  const firstName = fullName?.trim().split(/\s+/)[0]
  const welcomeMessage = firstName
    ? `Hi ${firstName}, I'm PalDo. What are you studying today?`
    : "Hi, I'm PalDo. What are you studying today?"

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus()
    } else if (wasOpenRef.current) {
      launcherRef.current?.focus()
    }
    wasOpenRef.current = isOpen
  }, [isOpen])

  useEffect(() => {
    if (isOpen) endOfMessagesRef.current?.scrollIntoView({ block: 'end' })
  }, [isOpen, messages, isLoading])

  useEffect(() => {
    if (!isOpen) return undefined

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        if (isDocumentPickerOpen) {
          setIsDocumentPickerOpen(false)
          documentPickerTriggerRef.current?.focus()
        } else {
          setIsOpen(false)
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isDocumentPickerOpen])

  useEffect(() => {
    if (!isDocumentPickerOpen) return undefined

    function handleOutsidePointerDown(event) {
      if (!documentPickerRef.current?.contains(event.target)) {
        setIsDocumentPickerOpen(false)
      }
    }

    document.addEventListener('pointerdown', handleOutsidePointerDown)
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown)
  }, [isDocumentPickerOpen])

  async function sendMessage(messageText) {
    const content = messageText.trim()
    if (!content || loadingRef.current) return

    loadingRef.current = true
    setIsLoading(true)
    setError('')
    setInput('')

    const userMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content,
    }
    const requestMessages = getRecentMessages(messages, userMessage)
    setMessages((current) => [...current, userMessage].slice(-20))

    try {
      const reply = await askPalDo(requestMessages, selectedMaterialId || undefined)
      setMessages((current) => [...current, {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: reply,
      }].slice(-20))
    } catch (requestError) {
      setMessages((current) => current.filter((message) => message.id !== userMessage.id))
      setInput(content)
      setError(requestError.message || 'PalDo could not respond. Please try again.')
    } finally {
      loadingRef.current = false
      setIsLoading(false)
    }
  }

  function handleSubmit(event) {
    event.preventDefault()
    void sendMessage(input)
  }

  function startNewConversation() {
    setMessages([])
    setError('')
    setInput('')
  }

  function selectMaterial(materialId) {
    setSelectedMaterialId(materialId)
    setMessages([])
    setError('')
    setIsDocumentPickerOpen(false)
    documentPickerTriggerRef.current?.focus()
  }

  return (
    <>
      {isOpen && (
        <section
          ref={panelRef}
          className="paldo-chat-panel"
          style={panelPosition ? { left: `${panelPosition.left}px`, top: `${panelPosition.top}px`, right: 'auto', bottom: 'auto' } : undefined}
          role="dialog"
          aria-modal="false"
          aria-labelledby="paldo-chat-title"
        >
          <header
            className="paldo-chat-header"
            onPointerDown={(event) => startDragging(event, panelRef, setPanelPosition, true)}
            title="Drag to move the chat"
          >
            <button
              type="button"
              className="paldo-chat-mascot-button"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => setIsOpen(false)}
              aria-label="Close PalDo assistant"
              title="Close PalDo assistant"
            >
              <PalDoMascot className="paldo-chat-mascot" />
            </button>
            <div className="paldo-chat-heading">
              <h2 id="paldo-chat-title">PalDo</h2>
              <p><span className="paldo-chat-status-dot" /> Your study assistant</p>
            </div>
            <button
              type="button"
              className="paldo-chat-icon-button"
              onClick={startNewConversation}
              aria-label="Start a new conversation"
              title="Start a new conversation"
              disabled={!messages.length || isLoading}
            >
              <RotateCcw size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="paldo-chat-icon-button"
              onClick={() => setIsOpen(false)}
              aria-label="Close PalDo assistant"
            >
              <X size={19} aria-hidden="true" />
            </button>
          </header>

          <div className="paldo-chat-document">
            <FileText size={17} aria-hidden="true" />
            <div className="paldo-chat-document-picker" ref={documentPickerRef}>
              <button
                ref={documentPickerTriggerRef}
                type="button"
                className="paldo-chat-document-trigger"
                aria-expanded={isDocumentPickerOpen}
                aria-controls="paldo-chat-document-options"
                aria-label={`Chat source: ${selectedMaterial?.fileName || selectedMaterial?.title || 'General chat (no PDF)'}`}
                disabled={isLoading}
                onClick={() => setIsDocumentPickerOpen((open) => !open)}
              >
                <span className="paldo-chat-document-name">{selectedMaterial?.fileName || selectedMaterial?.title || 'General chat (no PDF)'}</span>
                <ChevronDown size={16} aria-hidden="true" />
              </button>
              <span className="paldo-chat-document-hint">
                {selectedMaterial
                  ? 'Answers use this PDF'
                  : processedMaterials.length
                    ? 'Select a PDF to ask about it'
                    : 'Upload and process a PDF to use it here'}
              </span>
              {isDocumentPickerOpen && (
                <div
                  id="paldo-chat-document-options"
                  className="paldo-chat-document-menu"
                  aria-label="Choose a chat source"
                >
                  <p className="paldo-chat-document-menu-label">CHAT SOURCE</p>
                  <button
                    type="button"
                    className="paldo-chat-document-option"
                    aria-pressed={!selectedMaterialId}
                    onClick={() => selectMaterial('')}
                  >
                    <span className="paldo-chat-document-option-icon"><MessageCircle size={16} aria-hidden="true" /></span>
                    <span className="paldo-chat-document-option-copy">
                      <strong>General chat</strong>
                      <small>Ask PalDo anything</small>
                    </span>
                    {!selectedMaterialId && <Check className="paldo-chat-document-option-check" size={17} aria-hidden="true" />}
                  </button>
                  {processedMaterials.length ? processedMaterials.map((material) => {
                    const materialId = String(material.id)
                    const isSelected = selectedMaterialId === materialId
                    return (
                      <button
                        key={materialId}
                        type="button"
                        className="paldo-chat-document-option"
                        aria-pressed={isSelected}
                        onClick={() => selectMaterial(materialId)}
                      >
                        <span className="paldo-chat-document-option-icon"><FileText size={16} aria-hidden="true" /></span>
                        <span className="paldo-chat-document-option-copy">
                          <strong>{material.fileName || material.title}</strong>
                          <small>{material.pages ? `${material.pages} pages · Ask about this PDF` : 'Ask about this PDF'}</small>
                        </span>
                        {isSelected && <Check className="paldo-chat-document-option-check" size={17} aria-hidden="true" />}
                      </button>
                    )
                  }) : (
                    <p className="paldo-chat-document-empty">No processed PDFs yet. Upload one in My Materials first.</p>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="paldo-chat-messages" aria-live="polite" aria-busy={isLoading}>
            <div className="paldo-chat-message paldo-chat-message-assistant">
              <PalDoMascot />
              <p>{welcomeMessage}</p>
            </div>

            {!messages.length && (
              <div className="paldo-chat-suggestions" aria-label="Suggested questions">
                {suggestedPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    disabled={isLoading}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            {messages.map((message) => (
              <div
                key={message.id}
                className={`paldo-chat-message ${message.role === 'user' ? 'paldo-chat-message-user' : 'paldo-chat-message-assistant'}`}
              >
                {message.role === 'assistant' && <PalDoMascot />}
                <p>{message.role === 'assistant' ? formatAssistantMessage(message.content) : message.content}</p>
              </div>
            ))}

            {isLoading && (
              <div className="paldo-chat-message paldo-chat-message-assistant paldo-chat-thinking" aria-label="PalDo is thinking">
                <PalDoMascot />
                <p><span /><span /><span /></p>
              </div>
            )}

            {error && <p className="paldo-chat-error" role="alert">{error}</p>}
            <div ref={endOfMessagesRef} />
          </div>

          <form className="paldo-chat-form" onSubmit={handleSubmit}>
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask a study question…"
              aria-label="Message PalDo"
              maxLength={1200}
              disabled={isLoading}
            />
            <button
              type="submit"
              className="paldo-chat-send"
              aria-label="Send message"
              disabled={!input.trim() || isLoading}
            >
              <Send size={17} aria-hidden="true" />
            </button>
          </form>
          <p className="paldo-chat-footnote">PalDo can make mistakes. Check important information.</p>
        </section>
      )}

      <button
        ref={launcherRef}
        type="button"
        className="paldo-assistant-launcher"
        style={launcherPosition ? { left: `${launcherPosition.left}px`, top: `${launcherPosition.top}px`, right: 'auto', bottom: 'auto' } : undefined}
        onPointerDown={(event) => startDragging(event, launcherRef, setLauncherPosition)}
        onClick={() => {
          if (performance.now() < suppressLauncherClickUntilRef.current) return
          setIsOpen(true)
        }}
        aria-label="Open PalDo AI assistant"
        aria-expanded={isOpen}
        title="Drag to move PalDo"
        hidden={isOpen}
      >
        <PalDoMascot />
        <span>Ask PalDo</span>
      </button>
    </>
  )
}
