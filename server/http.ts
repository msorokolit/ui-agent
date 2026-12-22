import { fileURLToPath } from 'node:url'
import express, { type ErrorRequestHandler, type RequestHandler } from 'express'
import { z } from 'zod'
import { QuestionSchema } from '../shared/clarification.js'
import { compileSurface, DraftSchema } from '../shared/a2ui.js'
import type {
  AgentEvent,
  ChatMessage,
  ModelConfig,
  Provider,
  PublicConfig,
  RunAgent,
} from '../shared/types.js'

type Settings = Record<Provider, ModelConfig>

export function getSettings(env = process.env): Settings {
  return {
    lmstudio: {
      baseURL: (env.LM_STUDIO_BASE_URL?.trim() || 'http://127.0.0.1:1234/v1').replace(/\/+$/, ''),
      model: env.LM_STUDIO_MODEL?.trim() || 'google/gemma-4-e4b',
      apiKey: env.LM_STUDIO_API_KEY?.trim() || 'lm-studio',
    },
    openai: {
      baseURL: 'https://api.openai.com/v1',
      model: env.OPENAI_MODEL?.trim() || 'gpt-4.1-mini',
      apiKey: env.OPENAI_API_KEY?.trim() || '',
    },
  }
}

const providerSchema = z.strictObject({ provider: z.enum(['lmstudio', 'openai']) })
const text = z
  .string()
  .max(8000)
  .refine((value) => !!value.trim())
const chatSchema = providerSchema.extend({
  messages: z
    .array(
      z.discriminatedUnion('role', [
        z.strictObject({ role: z.literal('user'), text }),
        z.strictObject({
          role: z.literal('assistant'),
          text,
          question: QuestionSchema.optional(),
          plan: z.strictObject({ intent: text, design: text, steps: z.array(text).max(20) }).optional(),
          draft: DraftSchema.optional(),
        }),
      ]),
    )
    .min(1)
    .max(40),
})

// A client can restore an old chat from disk. Never trust its draft as a source of new facts.
function validHistory(messages: ChatMessage[]) {
  if (messages[0]?.role !== 'user' || messages.at(-1)?.role !== 'user') return false
  const userTurns: string[] = []
  let size = 0
  for (const entry of messages) {
    if (entry.role === 'user') {
      size += entry.text.length
      if (size > 40000) return false
      userTurns.push(entry.text)
    } else if (entry.draft) {
      try {
        compileSurface(entry.draft, userTurns)
      } catch {
        return false
      }
    }
  }
  return true
}

async function checkModel(config: ModelConfig, signal: AbortSignal) {
  const response = await fetch(`${config.baseURL}/models`, {
    headers: { Authorization: `Bearer ${config.apiKey}` },
    redirect: 'error',
    signal,
  })
  if (!response.ok) {
    await response.body?.cancel()
    return {
      ok: false,
      message: `Сервер моделі повернув HTTP ${response.status}. Перевірте адресу та ключ API.`,
    }
  }
  const models = z.object({ data: z.array(z.object({ id: z.string() })) }).parse(await response.json())
  if (!models.data.some((m) => m.id === config.model)) {
    return {
      ok: false,
      message: `Модель «${config.model}» відсутня у списку. Перевірте її ідентифікатор у .env.`,
    }
  }
  return { ok: true, message: `Модель «${config.model}» доступна.` }
}

const requireLocalOrigin: RequestHandler = (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  const origin = req.get('origin')
  const host = req.get('host')
  if (
    req.get('sec-fetch-site') === 'cross-site' ||
    (origin && origin !== `http://${host}` && origin !== `https://${host}`)
  ) {
    res.status(403).json({ error: 'Запити з інших сайтів заборонені.' })
    return
  }
  next()
}

const noKey = 'Задайте OPENAI_API_KEY у файлі .env і перезапустіть сервер.'

export function createApp({
  settings = getSettings(),
  run,
  timeoutMs = 300_000,
  serveDist = true,
}: {
  settings?: Settings
  run: RunAgent
  timeoutMs?: number
  serveDist?: boolean
}) {
  const app = express()
  app.disable('x-powered-by')
  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff')
    next()
  })
  app.use('/api', requireLocalOrigin, express.json({ limit: '1mb' }))
  app.get('/api/config', (_req, res) => {
    const describe = ({ model, apiKey }: ModelConfig) => ({ model, configured: !!apiKey })
    const providers: PublicConfig = {
      lmstudio: describe(settings.lmstudio),
      openai: describe(settings.openai),
    }
    res.json({ providers })
  })

  let active = 0
  const limit: RequestHandler = (_req, res, next) => {
    if (active >= 3) {
      res.status(429).json({ error: 'Сервер зайнятий. Повторіть запит за хвилину.' })
      return
    }
    active++
    res.once('close', () => {
      active--
    })
    next()
  }

  app.post('/api/check', limit, async (req, res) => {
    const parsed = providerSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({ ok: false, message: 'Невідомий провайдер.' })
      return
    }
    const config = settings[parsed.data.provider]
    if (!config.apiKey) {
      res.json({ ok: false, message: noKey })
      return
    }
    const controller = new AbortController()
    res.once('close', () => controller.abort())
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)])
      res.json(await checkModel(config, signal))
    } catch {
      if (!controller.signal.aborted) {
        res.json({
          ok: false,
          message: 'Не вдалося отримати список моделей. Перевірте підключення та адресу сервера.',
        })
      }
    }
  })

  app.post('/api/chat', limit, async (req, res) => {
    const parsed = chatSchema.safeParse(req.body)
    if (!parsed.success || !validHistory(parsed.data.messages)) {
      res.status(400).json({
        error:
          'Недійсна історія чату або перевищено ліміт. До 40 повідомлень і до 8 000 знаків у кожному. Спробуйте почати новий чат.',
      })
      return
    }
    const { provider, messages } = parsed.data
    const config = settings[provider]
    if (!config.apiKey) {
      res.status(503).json({ error: noKey })
      return
    }

    res.set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Accel-Buffering': 'no' })
    res.flushHeaders()
    const controller = new AbortController()
    const emit = (event: AgentEvent) => {
      if (res.destroyed || res.writableEnded) return
      res.write(JSON.stringify(event) + '\n')
      if (event.type === 'error' || event.type === 'result') res.end()
    }
    const timeout = setTimeout(() => {
      emit({ type: 'error', text: 'Час очікування вичерпано. Спробуйте коротший запит.' })
      controller.abort()
    }, timeoutMs)
    res.once('close', () => {
      if (!res.writableEnded) controller.abort()
    })
    try {
      await run(messages, config, emit, controller.signal)
      if (!res.writableEnded) emit({ type: 'error', text: 'Агент завершив роботу без відповіді.' })
    } catch {
      emit({ type: 'error', text: 'Не вдалося виконати запит. Перевірте підключення до моделі.' })
    } finally {
      clearTimeout(timeout)
    }
  })

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Маршрут не знайдено.' })
  })
  if (serveDist) app.use(express.static(fileURLToPath(new URL('../dist', import.meta.url))))
  const handleError: ErrorRequestHandler = (err, _req, res, next) => {
    if (res.headersSent) return next(err)
    if (err.status === 413) res.status(413).json({ error: 'Розмір запиту перевищує 1 МБ.' })
    else if (err.status >= 400 && err.status < 500) res.status(400).json({ error: 'Некоректний запит.' })
    else res.status(500).json({ error: 'Внутрішня помилка сервера.' })
  }
  app.use(handleError)
  return app
}
