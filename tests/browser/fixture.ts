import express from 'express'
import { runAgent } from '../../server/agent.js'
import { createApp, getSettings } from '../../server/http.js'

function registrationReply(text: string, feedback?: string) {
  if (text === '3 кроки') {
    return {
      question: 'Які поля потрібні на першому кроці?',
      options: ['Email і пароль', 'Номер телефону'],
    }
  }
  if (feedback) {
    return { question: 'Скільки кроків має бути у формі?', options: ['2 кроки', '3 кроки', '4 кроки'] }
  }
  // Reproduce a model returning instructions to the user instead of selectable answers.
  return {
    question:
      'Для якого типу реєстрації (наприклад, для сайту, для облікового запису тощо) та які саме кроки мають бути в формі?',
    options: [
      'Назвіть послідовно кроки та поля для кожного етапу реєстрації (Крок 1: поля, Крок 2: поля і т.д.).',
      'Можемо розпочати з типових кроків: 1. Особиста інформація, 2. Пароль та дані входу, 3. Підтвердження акаунта.',
      'Для кожного кроку, будь ласка, перерахуйте всі необхідні поля та їхні мітки.',
    ],
  }
}

// Only the remote model is simulated. All UI, NDJSON streaming, tools and checks run normally.
const model = express()
model.use(express.json())
model.get('/v1/models', (_, res) => res.json({ data: [{ id: 'test' }] }))
model.post('/v1/chat/completions', (req, res) => {
  const [system, input] = req.body.messages
  const { conversation, feedback } = JSON.parse(input.content)
  const text = conversation.at(-1).text
  const result =
    conversation[0].text === 'Зроби багатокрокову форму реєстрації'
      ? registrationReply(text, feedback)
      : conversation.length === 1
        ? { question: 'Яке поле додати?', options: ['Ім’я', 'Email'] }
        : system.content.includes('STAGE: plan')
          ? { intent: 'Форма', design: 'Поле', steps: ['Додати поле'], content: [text] }
          : system.content.includes('STAGE: build')
            ? { components: [{ id: 'root', component: 'TextField', text }] }
            : { approved: true }
  res.json({
    id: 'chat',
    object: 'chat.completion',
    model: 'test',
    created: 1,
    choices: [
      {
        index: 0,
        finish_reason: 'stop',
        message: { role: 'assistant', content: JSON.stringify(result) },
      },
    ],
  })
})
const stub = model.listen(0, '127.0.0.1', () => {
  const addr = stub.address()
  if (!addr || typeof addr === 'string') throw Error('Stub failed to listen')
  const settings = getSettings({
    LM_STUDIO_MODEL: 'test',
    LM_STUDIO_BASE_URL: 'http://127.0.0.1:' + addr.port + '/v1',
  })
  createApp({ settings, run: runAgent }).listen(3417, '127.0.0.1')
})
