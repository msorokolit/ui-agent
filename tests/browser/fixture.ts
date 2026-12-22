import express from 'express'
import { runAgent } from '../../server/agent.js'
import { createApp, getSettings } from '../../server/http.js'

function registrationReply(text: string) {
  if (text === '3 кроки') {
    return {
      question: 'Які поля потрібні на першому кроці?',
      options: ['Email і пароль', 'Номер телефону'],
    }
  }
  return { question: 'Скільки кроків має бути у формі?', options: ['2 кроки', '3 кроки', '4 кроки'] }
}

function completeRegistrationReply(system: string) {
  if (system.includes('STAGE: build')) {
    return {
      components: [
        { id: 'root', component: 'Steps', children: ['a', 'b', 'c'] },
        { id: 'a', component: 'TextField', text: 'Ім’я' },
        { id: 'b', component: 'TextField', text: 'Пароль', variant: 'obscured' },
        { id: 'c', component: 'Button', text: 'Завершити реєстрацію' },
      ],
    }
  }
  if (system.includes('STAGE: review')) return { approved: true }
  return {
    intent: 'Багатокрокова форма реєстрації',
    design: 'Три послідовні кроки',
    steps: ['Додати поле імені', 'Додати поле пароля', 'Додати кнопку завершення'],
    content: ['Ім’я', 'Пароль', 'Завершити реєстрацію'],
  }
}

// Only the remote model is simulated. All UI, NDJSON streaming, tools and checks run normally.
const model = express()
model.use(express.json())
model.get('/v1/models', (_, res) => res.json({ data: [{ id: 'test' }] }))
model.post('/v1/chat/completions', (req, res) => {
  const [system, input] = req.body.messages
  const { conversation } = JSON.parse(input.content)
  const text = conversation.at(-1).text
  let result
  if (conversation[0].text.startsWith('Створи багатокрокову форму реєстрації.')) {
    result = completeRegistrationReply(system.content)
  } else if (conversation[0].text === 'Зроби багатокрокову форму реєстрації') {
    result = registrationReply(text)
  } else if (conversation[0].text === 'Форма контактів') {
    result =
      conversation.length === 1
        ? { multiple: true, question: 'Які поля додати?', options: ['Ім’я', 'Телефон', 'Email'] }
        : { question: 'Яку кнопку додати?', options: ['Зберегти', 'Надіслати'] }
  } else if (conversation.length === 1) {
    result = { question: 'Яке поле додати?', options: ['Ім’я', 'Email'] }
  } else if (system.content.includes('STAGE: plan')) {
    result = { intent: 'Форма', design: 'Поле', steps: ['Додати поле'], content: [text] }
  } else if (system.content.includes('STAGE: build')) {
    result = { components: [{ id: 'root', component: 'TextField', text }] }
  } else {
    result = { approved: true }
  }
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
