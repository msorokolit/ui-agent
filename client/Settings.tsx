import { useState, useRef, useEffect, type ReactNode } from 'react'
import { Check, Cpu, Cloud, LoaderCircle, X } from 'lucide-react'
import type { Provider, PublicConfig } from '../shared/types.js'
import { providerNames } from './chat.js'

export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      aria-label={title}
    >
      <section>
        <div className="dialog-head">
          <h2>{title}</h2>
          <button aria-label="Закрити" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  )
}

export function Settings({
  provider,
  config,
  select,
  close,
}: {
  provider: Provider
  config: PublicConfig
  select: (p: Provider) => void
  close: () => void
}) {
  const [current, setCurrent] = useState(provider)
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; message: string }>()
  async function check() {
    setPending(true)
    setResult(undefined)
    try {
      const response = await fetch('/api/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: current }),
      })
      const data = await response.json()
      setResult({ ok: data.ok, message: data.message || data.error })
    } catch {
      setResult({ ok: false, message: 'Не вдалося підключитися до застосунку.' })
    } finally {
      setPending(false)
    }
  }
  return (
    <Dialog title="Налаштування моделі" close={close}>
      {(['lmstudio', 'openai'] as const).map((p) => (
        <button
          className="provider"
          aria-pressed={p === current}
          disabled={pending}
          key={p}
          onClick={() => {
            setCurrent(p)
            setResult(undefined)
          }}
        >
          {p === 'lmstudio' ? <Cpu /> : <Cloud />}
          <span>
            {providerNames[p]}
            <small>{config[p].model}</small>
          </span>
          {p === current && <Check />}
        </button>
      ))}
      <p>
        {current === 'lmstudio' ? (
          <>
            Завантажте модель у LM Studio та запустіть локальний сервер. Задайте адресу й точний ID
            моделі в <code>.env</code> та перезапустіть застосунок.
          </>
        ) : (
          <>
            Під час надсилання вся історія цього чату й макет передаються до OpenAI.{' '}
            {config.openai.configured ? (
              'Ключ API налаштовано.'
            ) : (
              <>
                Додайте <code>OPENAI_API_KEY</code> у <code>.env</code> та перезапустіть сервер.
              </>
            )}
          </>
        )}
      </p>
      {result && (
        <p role="status" className={result.ok ? 'success' : 'err'}>
          {result.message}
        </p>
      )}
      <div className="dialog-actions">
        <button className="outline" disabled={pending} onClick={check}>
          {pending && <LoaderCircle className="spin" />}Перевірити зв’язок
        </button>
        <button
          className="primary"
          disabled={pending || !config[current].configured}
          onClick={() => {
            select(current)
            close()
          }}
        >
          Застосувати
        </button>
      </div>
    </Dialog>
  )
}
