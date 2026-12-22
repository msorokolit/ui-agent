import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { runAgent } from '../server/agent.js'
import type { AgentEvent, ChatMessage } from '../shared/types.js'

const plan = { intent: 'Форма', design: 'Одне поле', steps: ['Вивести поле'], content: ['Ім’я'] }
const makeDraft = (text: string) => ({
  components: [{ id: 'root', component: 'TextField' as const, text }],
})
const draft = makeDraft('Ім’я')
const question = { question: 'Яке поле потрібно?', options: ['Ім’я', 'Email'] }
const approved = { approved: true }
const input: ChatMessage[] = [{ role: 'user', text: 'Форма з полем «Ім’я»' }]

// Exercise the actual Deep Agents graph over the OpenAI-compatible HTTP boundary.
async function run(replies: unknown[], messages: ChatMessage[] = input) {
  const requests: { messages: { role: string; content: string }[]; tools?: unknown[] }[] = []
  const server = createServer(async (req, res) => {
    let data = ''
    for await (const chunk of req) data += chunk
    const parsed = JSON.parse(data)
    requests.push(parsed)
    if (req.url != '/v1/chat/completions' || !replies.length) {
      res.writeHead(400).end()
      return
    }
    const next = replies.shift()
    const content = typeof next === 'string' ? next : JSON.stringify(next)
    res.setHeader('content-type', 'application/json')
    res.end(
      JSON.stringify({
        id: 'reply-' + requests.length,
        model: parsed.model,
        object: 'chat.completion',
        created: 1,
        choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }],
      }),
    )
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  assert.ok(addr && typeof addr !== 'string')
  const events: AgentEvent[] = []
  try {
    await runAgent(
      messages,
      { model: 'google/gemma-4-e4b', baseURL: 'http://127.0.0.1:' + addr.port + '/v1', apiKey: 'local' },
      (e) => events.push(e),
      AbortSignal.timeout(15000),
    )
  } finally {
    server.closeAllConnections()
    server.close()
  }
  const last = events.at(-1)
  assert.ok(last?.type === 'result', JSON.stringify(events))
  for (const req of requests) {
    assert.equal(req.tools?.length ?? 0, 0)
    assert.equal(req.messages.length, 2)
    assert.match(req.messages[0].content, /STAGE:/)
  }
  assert.equal(replies.length, 0)
  return { requests, last }
}

test('clarifies before building, uses only the selected option on resume', async () => {
  const first: ChatMessage[] = [{ role: 'user', text: 'Форма' }]
  const { last } = await run([question], first)
  assert.deepEqual(last.message.question, question)
  assert.equal(last.surface, undefined)
  const result = await run(
    [{ ...plan, content: ['Email'] }, plan, draft, approved],
    [...first, last.message, { role: 'user', text: 'Ім’я' }],
  )
  assert.deepEqual(result.last.message.draft, draft)
  assert.ok(result.last.surface)
  assert.match(result.requests[1].messages[1].content, /No user source/)
})

test('repairs malformed JSON, fabricated UI, and a negative audit before committing', async () => {
  const { requests, last } = await run(
    [
      'not JSON',
      plan,
      makeDraft('Ціна'),
      draft,
      { approved: false, correction: 'Потрібна картка' },
      { ...plan, design: 'Картка' },
      {
        components: [
          { id: 'root', component: 'Card', children: ['f'] },
          { id: 'f', component: 'TextField' as const, text: 'Ім’я' },
        ],
      },
      approved,
    ],
    [{ role: 'user', text: 'Картка з полем Ім’я' }],
  )
  assert.match(requests[3].messages[1].content, /Ungrounded/)
  assert.match(requests[5].messages[1].content, /Потрібна картка/)
  assert.equal(last.message.draft?.components.length, 2)
})

test('an edit can use a custom answer, keeping the previous draft in context', async () => {
  const { requests } = await run(
    [{ ...plan, content: ['Адреса'] }, makeDraft('Адреса'), approved],
    [
      ...input,
      { role: 'assistant', text: 'OK', draft },
      { role: 'user', text: 'Заміни Ім’я на Адреса' },
    ],
  )
  assert.deepEqual(JSON.parse(requests[0].messages[1].content).current, draft)
})

test('repeated missing sources force a question even when the model does not ask', async () => {
  const wrong = { ...plan, content: ['Вигадане поле'] }
  const { last } = await run([wrong, wrong])
  assert.ok(last.message.question?.options.length)
  assert.equal(last.message.draft, undefined)
  assert.equal(last.surface, undefined)
})
