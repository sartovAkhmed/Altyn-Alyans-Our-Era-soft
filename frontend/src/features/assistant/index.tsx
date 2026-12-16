// AI assistant «always at hand»: a round button in the corner of every screen opens a chat.
// The conversation lives in sessionStorage (per user), so it survives navigation but not closing the tab.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'
import { ApiError } from '@/api/client'
import { LogoMark } from '@/brand/components'
import { useAuth } from '@/app/auth'
import { useAssistantChat, useAssistantEnabled, type ChatMessage } from './api'
import { formatReply } from './format'
import './assistant.css'

const key = (user: number | string) => `vakhta.assistant.${user}`

function load(user: number | string): ChatMessage[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(key(user)) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

export function Assistant({ variant }: { variant: 'admin' | 'worker' }) {
  const { t, i18n } = useTranslation('assistant')
  const { me } = useAuth()
  const { pathname } = useLocation()
  const enabled = useAssistantEnabled()
  const chat = useAssistantChat()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>(() => (me ? load(me.id) : []))
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (me) sessionStorage.setItem(key(me.id), JSON.stringify(messages.slice(-40)))
  }, [messages, me])
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' })
  }, [messages, chat.isPending, open])
  useEffect(() => {
    if (!open) return
    input.current?.focus()
    const esc = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open])

  if (!me || !enabled.data?.enabled) return null

  const role = me.role === 'worker' || me.role === 'guest' ? 'worker' : me.role === 'instructor' || me.role === 'sport_admin' ? 'sport' : 'admin'
  const suggestions = t(`suggest.${role}`, { returnObjects: true }) as string[]

  const send = (q: string) => {
    const question = q.trim()
    if (!question || chat.isPending) return
    const next: ChatMessage[] = [...messages, { role: 'user', text: question }]
    setMessages(next)
    setText('')
    chat.mutate(
      { messages: next, page: pathname, lang: i18n.language },
      { onSuccess: (r) => setMessages((m) => [...m, { role: 'assistant', text: r.reply }]) },
    )
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    send(text)
  }
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send(text)
    }
  }
  const error = chat.error instanceof ApiError && chat.error.status === 429 ? t('tooMany') : chat.error ? t('error') : null

  return (
    <div className={`asst asst-${variant} ${open ? 'open' : ''}`}>
      {open && (
        <section className="asst-panel" role="dialog" aria-label={t('title')}>
          <header className="asst-head">
            <LogoMark size={variant === 'worker' ? 40 : 32} />
            <div className="grow">
              <div className="asst-title">{t('title')}</div>
              <div className="asst-sub">{t('subtitle')}</div>
            </div>
            {messages.length > 0 && (
              <button type="button" className="asst-icon" onClick={() => { setMessages([]); chat.reset() }} title={t('clear')} aria-label={t('clear')}>
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>
              </button>
            )}
            <button type="button" className="asst-icon" onClick={() => setOpen(false)} title={t('close')} aria-label={t('close')}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </header>

          <div className="asst-list" ref={list} aria-live="polite">
            {messages.length === 0 && (
              <div className="asst-empty">
                <p>{t('hello')}</p>
                <div className="asst-chips">
                  {suggestions.map((s) => (
                    <button key={s} type="button" className="asst-chip" onClick={() => send(s)}>{s}</button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={`asst-msg ${m.role}`}>{m.role === 'assistant' ? formatReply(m.text) : m.text}</div>
            ))}
            {chat.isPending && (
              <div className="asst-msg assistant asst-typing" aria-label={t('thinking')}><i /><i /><i /></div>
            )}
            {error && (
              <div className="asst-error">
                {error}{' '}
                <button type="button" onClick={() => { const last = messages[messages.length - 1]; if (last?.role === 'user') { setMessages(messages.slice(0, -1)); send(last.text) } }}>
                  {t('retry')}
                </button>
              </div>
            )}
          </div>

          <form className="asst-form" onSubmit={submit}>
            <textarea ref={input} rows={1} value={text} maxLength={2000} placeholder={t('placeholder')} aria-label={t('placeholder')}
              onChange={(e) => setText(e.target.value)} onKeyDown={onKey} />
            <button type="submit" className="asst-send" disabled={!text.trim() || chat.isPending} aria-label={t('send')}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </button>
          </form>
          <div className="asst-note">{t('note')}</div>
        </section>
      )}
      <button type="button" className="asst-fab" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={open ? t('close') : t('open')} title={t('open')}>
        {open ? (
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
        ) : (
          <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
          </svg>
        )}
      </button>
    </div>
  )
}
