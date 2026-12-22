import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  CodeXml,
  Copy,
  Download,
  Eye,
  Maximize,
  Minimize,
  Minus,
  Monitor,
  Plus,
  Scan,
  Smartphone,
  X,
} from 'lucide-react'
import type { SurfaceMessages } from '../shared/a2ui.js'
import { Surface } from './Surface.js'
import { demo } from './example.js'

function save(json: string) {
  const href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = href
  link.download = 'canvas.a2ui.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

export function Canvas({
  surface,
  expanded,
  toggle,
  busy,
}: {
  surface?: SurfaceMessages
  expanded: boolean
  toggle: () => void
  busy: boolean
}) {
  const [mode, setMode] = useState<'preview' | 'code'>('preview')
  const [sample, setSample] = useState(false)
  const [phone, setPhone] = useState(false)
  const [scale, setScale] = useState(100)
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  const visible = surface ?? (sample ? demo : undefined)
  const json = JSON.stringify(visible ?? [], null, 2)
  const code = mode === 'code'
  useEffect(() => {
    if (busy) setSample(false)
  }, [busy])
  useEffect(() => {
    setMode('preview')
    setScale(100)
  }, [surface])
  async function copy() {
    try {
      await navigator.clipboard.writeText(json)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      setFailed(true)
      setTimeout(() => setFailed(false), 3000)
    }
  }
  return (
    <section className="canvas">
      <header>
        <div className="modes">
          <button aria-pressed={!code} onClick={() => setMode('preview')}>
            <Eye />
            Перегляд
          </button>
          <button aria-pressed={code} onClick={() => setMode('code')}>
            <CodeXml />
            Код
          </button>
        </div>
        <div className="tools">
          <button
            title="Комп’ютер"
            aria-pressed={!phone}
            disabled={code}
            onClick={() => setPhone(false)}
          >
            <Monitor />
          </button>
          <button title="Телефон" aria-pressed={phone} disabled={code} onClick={() => setPhone(true)}>
            <Smartphone />
          </button>
        </div>
        <div className="right-tools">
          <button title="Завантажити A2UI JSON" disabled={!visible} onClick={() => save(json)}>
            <Download />
          </button>
          <button title={expanded ? 'Згорнути' : 'Розгорнути'} className="expand" onClick={toggle}>
            {expanded ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </header>
      <div className={'board' + (code ? ' code' : '')}>
        {sample && !surface && (
          <button
            className="sample"
            onClick={() => {
              setSample(false)
              setMode('preview')
            }}
          >
            Закрити приклад
            <X />
          </button>
        )}
        <div className="viewport" hidden={code}>
          {visible ? (
            <div className="frame" style={{ width: phone ? 370 : 680, zoom: scale / 100 }}>
              <Surface messages={visible} />
            </div>
          ) : (
            <div className={'empty' + (phone ? ' phone' : '')} style={{ zoom: scale / 100 }}>
              <img width="236" height="163" src="/canvas.svg" alt="" />
              <h2>Полотно поки порожнє</h2>
              <p>
                Опишіть інтерфейс у чаті, і агент
                <br />
                створить його тут за допомогою A2UI.
              </p>
              <button disabled={busy} onClick={() => setSample(true)}>
                Відкрити приклад <ArrowUpRight />
              </button>
            </div>
          )}
        </div>
        {code ? (
          <div className="source">
            <div>
              <strong>A2UI · JSON</strong>
              <button onClick={copy}>
                {copied ? <Check /> : <Copy />}
                {copied ? 'Скопійовано' : failed ? 'Виділіть код вручну' : 'Копіювати'}
              </button>
            </div>
            <pre>{json}</pre>
          </div>
        ) : (
          <div className="zoom">
            <button title="Зменшити" disabled={scale <= 50} onClick={() => setScale(scale - 10)}>
              <Minus />
            </button>
            <button className="percent" title="Скинути масштаб" onClick={() => setScale(100)}>
              {scale}%
            </button>
            <button title="Збільшити" disabled={scale >= 160} onClick={() => setScale(scale + 10)}>
              <Plus />
            </button>
            <span />
            <button
              title="Умістити на екрані"
              onClick={() => {
                setScale(100)
                setPhone(false)
              }}
            >
              <Scan />
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
