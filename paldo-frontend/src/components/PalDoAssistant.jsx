import { useEffect, useRef, useState } from 'react'
import { RotateCcw, Send, X } from 'lucide-react'
import { askPalDo } from '../services/paldo'
import PalDoMascot from './PalDoMascot'
import './PalDoAssistant.css'

const suggestedPrompts = [
  'Explain a topic simply',
  'Help me make a study plan',
  'Quiz me on something',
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

export default function PalDoAssistant({ fullName }) {
  const [isOpen, setIsOpen] = useState(false)
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const loadingRef = useRef(false)
  const wasOpenRef = useRef(false)
  const launcherRef = useRef(null)
  const inputRef = useRef(null)
  const endOfMessagesRef = useRef(null)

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
      if (event.key === 'Escape') setIsOpen(false)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen])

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
      const reply = await askPalDo(requestMessages)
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

  return (
    <>
      {isOpen && (
        <section className="paldo-chat-panel" role="dialog" aria-modal="false" aria-labelledby="paldo-chat-title">
          <header className="paldo-chat-header">
            <PalDoMascot className="paldo-chat-mascot" />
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
        onClick={() => setIsOpen(true)}
        aria-label="Open PalDo AI assistant"
        aria-expanded={isOpen}
        hidden={isOpen}
      >
        <PalDoMascot />
        <span>Ask PalDo</span>
      </button>
    </>
  )
}
