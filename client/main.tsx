import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowUp,
  ArrowUpRight,
  Box,
  ChartNoAxesCombined,
  ChevronDown,
  ClipboardList,
  Cpu,
  History,
  ListChecks,
  LoaderCircle,
  LogIn,
  MessageCircle,
  Monitor,
  Package,
  PencilLine,
  Settings2,
  Square,
  SquarePen,
  Trash2,
} from 'lucide-react'
import '@fontsource-variable/inter'
import { compileSurface } from '../shared/a2ui.js'
import type { Plan, PublicConfig } from '../shared/types.js'
import { blank, fallback, history, modelTitle, providerNames, send, type Chat } from './chat.js'
import { Canvas } from './Canvas.js'
import { Dialog, Settings } from './Settings.js'
import './style.css'

const starters = [
  {
    title: 'Форма входу',
    icon: LogIn,
    prompt:
      'Створи форму із заголовком «Вхід», полями «Email» і «Пароль», прапорцем «Запам’ятати мене» та кнопкою «Увійти».',
  },
  {
    title: 'Дашборд',
    icon: ChartNoAxesCombined,
    prompt:
      'Створи дашборд «Продажі за місяць». Дві картки в ряд. У першій «Дохід» і «84 000 ₴», у другій «Замовлення» і «126». Значення покажи великим шрифтом.',
  },
  {
    title: 'Картка товару',
    icon: Package,
    prompt:
      'Створи картку товару з назвою «Керамічна чашка», описом «Ручна робота · 350 мл», ціною «480 ₴» та кнопкою «У кошик».',
  },
  {
    title: 'Опитування',
    icon: ClipboardList,
    prompt:
      'Зроби форму «Ваш відгук» із вибором «Оцінка» з варіантами «Чудово», «Добре» і «Погано», багаторядковим полем «Коментар» і кнопкою «Надіслати».',
  },
]

function Star() {
  return (
    <svg className="star" viewBox="0 0 46 44" aria-hidden="true">
      <path
        d="M18.3 6.5Q20 5 21 9Q23 22 34 23Q39 24 34 26Q23 28 21 40Q20 45 18 40Q15 28 4 26Q-1 25 4 23Q16 20 18.3 6.5"
        fill="currentColor"
      />
      <path
        d="M35 1Q36-1 37 2Q38 9 44 10Q47 11 44 12Q38 13 37 20Q36 22 35 19Q34 13 28 12Q25 11 28 10Q34 9 35 1"
        fill="#77A0FF"
      />
    </svg>
  )
}

function PlanDetails({ plan }: { plan: Plan }) {
  return (
    <details>
      <summary>
        <ListChecks />
        План роботи
        <ChevronDown />
      </summary>
      <b>{plan.intent}</b>
      <p>{plan.design}</p>
      <ol>
        {plan.steps.map((step, i) => (
          <li key={i}>{step}</li>
        ))}
      </ol>
    </details>
  )
}

function App() {
  const [chats, setChats] = useState(history)
  const [chat, setChat] = useState<Chat>(() => chats[0] ?? blank())
  const [config, setConfig] = useState<PublicConfig>(fallback)
  const [modal, setModal] = useState<'settings' | 'history'>()
  const [value, setValue] = useState('')
  const [selection, setSelection] = useState<{ multiple: boolean; indices: number[] }>()
  const [progress, setProgress] = useState('')
  const [plan, setPlan] = useState<Plan>()
  const [error, setError] = useState('')
  const [storageError, setStorageError] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [mobileCanvas, setMobileCanvas] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const { provider, messages } = chat
  const busy = !!progress
  const started = !!messages.length || busy
  const last = messages.at(-1)
  const asking = last?.role === 'assistant' ? last.question : undefined
  const multiple = selection?.multiple ?? asking?.multiple ?? false
  const selected = selection?.indices ?? []
  const choices = multiple ? (asking?.options.filter((_, i) => selected.includes(i)) ?? []) : []
  const reply = [...choices, value.trim()].filter(Boolean).join('\n')
  const tooLong = reply.length > 8000
  const previous = messages.findLast((m) => m.role === 'assistant' && m.draft)
  const surface = useMemo(() => {
    if (previous?.role !== 'assistant' || !previous.draft) return
    try {
      return compileSurface(
        previous.draft,
        messages.filter((m) => m.role === 'user').map((m) => m.text),
      )
    } catch {
      return
    }
  }, [previous])

  useEffect(() => {
    fetch('/api/config')
      .then((r) => r.json())
      .then((data) => setConfig(data.providers))
      .catch(() => setError('Сервер недоступний. Оновіть сторінку.'))
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') setExpanded(false)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [])
  useEffect(() => {
    try {
      localStorage.setItem('a2ui.chats.v1', JSON.stringify(chats))
      setStorageError(false)
    } catch {
      setStorageError(true)
    }
  }, [chats])
  useEffect(() => {
    const field = textarea.current!
    field.style.height = 'auto'
    field.style.height = Math.min(field.scrollHeight, 160) + 'px'
  }, [value, started, mobileCanvas, expanded])
  useEffect(() => {
    if (asking) list.current?.lastElementChild?.scrollIntoView({ block: 'start' })
    else if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [messages, progress, plan, error, asking])

  function changeChat(next: Chat) {
    setChat(next)
    setError('')
    setValue('')
    setSelection(undefined)
    setModal(undefined)
    setMobileCanvas(false)
  }
  function save(next: Chat) {
    setChat(next)
    if (next.messages.length)
      setChats((old) => [next, ...old.filter((c) => c.id !== next.id)].slice(0, 20))
  }
  function branch(index: number) {
    const next = { ...blank(provider), messages: messages.slice(0, index + 1) }
    changeChat(next)
    save(next)
    setMobileCanvas(true)
  }
  function fill(text: string) {
    setValue(text)
    textarea.current?.focus()
  }
  function toggleChoice(index: number) {
    setSelection({
      multiple: true,
      indices: selected.includes(index) ? selected.filter((i) => i !== index) : [...selected, index],
    })
  }

  async function submit(text: string) {
    text = text.trim()
    if (!text || controller.current) return
    const run = new AbortController()
    controller.current = run
    const pending: Chat = { ...chat, messages: [...messages, { role: 'user', text }] }
    setChat(pending)
    setValue('')
    setProgress('З’єднуюся з моделлю')
    setError('')
    try {
      await send(pending, run.signal, (event) => {
        switch (event.type) {
          case 'progress':
            setProgress(event.text)
            break
          case 'plan':
            setPlan(event.plan)
            break
          case 'error':
            throw new Error(event.text)
          case 'result':
            setSelection(undefined)
            save({ ...pending, messages: [...pending.messages, event.message] })
            if (event.surface) setMobileCanvas(true)
            break
        }
      })
    } catch (e) {
      setChat(chat)
      setValue(multiple ? value : text)
      if (!run.signal.aborted)
        setError(
          e instanceof Error && !(e instanceof TypeError || e instanceof SyntaxError)
            ? e.message
            : 'З’єднання перервано. Перевірте сервер.',
        )
    } finally {
      controller.current = null
      setProgress('')
      setPlan(undefined)
    }
  }
  const settings = () => setModal('settings')
  const close = () => setModal(undefined)
  return (
    <main className={(expanded ? 'wide ' : '') + (mobileCanvas ? 'show-canvas' : '')}>
      <nav>
        <button aria-pressed={!mobileCanvas} onClick={() => setMobileCanvas(false)}>
          <MessageCircle />
          Чат
        </button>
        <button aria-pressed={mobileCanvas} onClick={() => setMobileCanvas(true)}>
          <Monitor />
          Полотно
        </button>
      </nav>
      <aside>
        <header>
          <div className="brand">
            <img src="/logo.svg" alt="" width="32" height="32" />
            A2UI Canvas
          </div>
          <button title="Історія чатів" disabled={busy} onClick={() => setModal('history')}>
            <History />
          </button>
          <button
            title="Новий чат"
            disabled={busy}
            onClick={() => {
              changeChat(blank(provider))
              textarea.current?.focus()
            }}
          >
            <SquarePen />
          </button>
        </header>
        <div className={'conversation' + (started ? ' active' : '')}>
          {started ? (
            <div className="messages" ref={list} aria-live="polite">
              {messages.map((m, i) =>
                m.role === 'user' ? (
                  <div key={i} className="bubble">
                    {m.text}
                  </div>
                ) : (
                  <div key={i} className="reply">
                    <Star />
                    <div>
                      {m.plan && <PlanDetails plan={m.plan} />}
                      <div>{m.text}</div>
                      {m.draft && m !== previous && (
                        <button disabled={busy} className="branch" onClick={() => branch(i)}>
                          <History />
                          Відкрити версію в новому чаті
                        </button>
                      )}
                      {m === last && asking && (
                        <>
                          {asking.options.length > 1 && (
                            <button
                              className="answer-mode"
                              aria-pressed={multiple}
                              onClick={() => setSelection({ multiple: !multiple, indices: [] })}
                            >
                              Обрати кілька
                            </button>
                          )}
                          <div className="answers" role="group" aria-label={asking.question}>
                            {asking.options.map((option, index) =>
                              multiple ? (
                                <label key={index}>
                                  <input
                                    type="checkbox"
                                    checked={selected.includes(index)}
                                    onChange={() => toggleChoice(index)}
                                  />
                                  <span>{option}</span>
                                </label>
                              ) : (
                                <button key={index} onClick={() => submit(option)}>
                                  {option}
                                  <ArrowUpRight />
                                </button>
                              ),
                            )}
                            <button onClick={() => textarea.current?.focus()}>
                              <PencilLine />
                              Своя відповідь
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                ),
              )}
              {busy && (
                <div className="reply">
                  <Star />
                  <div>
                    {plan && <PlanDetails plan={plan} />}
                    <div className="working">
                      <LoaderCircle className="spin" />
                      {progress}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="welcome">
              <Star />
              <h1>Що створимо сьогодні?</h1>
            </div>
          )}
          <div className="compose-area">
            {tooLong && (
              <div className="warning" role="alert">
                Скоротіть відповідь до 8 000 знаків або зніміть частину позначок.
              </div>
            )}
            {error && (
              <div className="warning" role="alert">
                {error} <button onClick={settings}>Налаштування</button>
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (!tooLong) submit(reply)
              }}
            >
              <textarea
                rows={1}
                maxLength={8000}
                ref={textarea}
                aria-label="Повідомлення"
                placeholder={
                  choices.length
                    ? 'Додайте свій текст за бажанням…'
                    : asking
                      ? 'Напишіть свою відповідь…'
                      : surface
                        ? 'Що змінити в макеті?'
                        : 'Опишіть інтерфейс…'
                }
                value={value}
                disabled={busy}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    e.currentTarget.form?.requestSubmit()
                  }
                }}
              />
              <div className="form-tools">
                <button type="button" disabled={busy} onClick={settings} title="Вибрати модель">
                  <Box />
                  <span>{modelTitle(config[provider].model)}</span>
                  <ChevronDown />
                </button>
                {busy ? (
                  <button
                    type="button"
                    className="send"
                    onClick={() => controller.current?.abort()}
                    aria-label="Зупинити"
                  >
                    <Square size={14} fill="currentColor" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    className={choices.length ? 'send selected' : 'send'}
                    aria-label="Надіслати"
                    disabled={!reply || tooLong}
                  >
                    {choices.length ? `Надіслати (${choices.length})` : <ArrowUp size={21} />}
                  </button>
                )}
              </div>
            </form>
            {!started && (
              <div className="starters">
                {starters.map(({ title, icon: Icon, prompt }) => (
                  <button key={title} onClick={() => fill(prompt)}>
                    <Icon />
                    {title}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        {storageError && (
          <div role="alert" className="warning">
            Не вдалося зберегти історію в браузері.
          </div>
        )}
        <footer>
          <button onClick={settings} disabled={busy}>
            <Settings2 />
            Налаштування
          </button>
          <span>
            <Cpu />
            {providerNames[provider]}
          </span>
        </footer>
      </aside>
      <Canvas
        key={chat.id}
        surface={surface}
        expanded={expanded}
        toggle={() => setExpanded(!expanded)}
        busy={busy}
      />
      {modal === 'settings' && (
        <Settings
          provider={provider}
          config={config}
          close={close}
          select={(provider) => save({ ...chat, provider })}
        />
      )}
      {modal === 'history' && (
        <Dialog title="Історія чатів" close={close}>
          <p>
            {chats.length
              ? 'Останні 20 чатів зберігаються в цьому браузері.'
              : 'Збережених чатів ще немає.'}
          </p>
          {chats.map((c) => (
            <div className="history-row" key={c.id}>
              <button onClick={() => changeChat(c)}>{c.messages[0].text}</button>
              <button
                title="Видалити чат"
                onClick={() => {
                  if (confirm('Видалити цей чат?')) {
                    setChats(chats.filter((item) => item !== c))
                    if (chat.id === c.id) changeChat(blank(provider))
                  }
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </Dialog>
      )}
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
