import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Workflow } from '../server/workflow.js'

const prompt = { role: 'user', text: 'Багатокрокова форма. Поля «Ім’я» і «Email».' } as const
const question = { question: 'Чи потрібні кнопки «Назад» і «Далі»?', options: ['Так', 'Ні'] }
const plan = {
  intent: 'Форма',
  design: 'Два кроки',
  steps: ['Зібрати форму'],
  content: ['Ім’я', 'Email'],
}
const draft = {
  components: [
    { id: 'root', component: 'Steps', children: ['a', 'b'] },
    { id: 'a', component: 'TextField', text: 'Ім’я' },
    { id: 'b', component: 'TextField', text: 'Email' },
  ],
}

test('questions pass through unchanged at every stage, even if previously asked', () => {
  for (const prior of [[], [plan], [plan, draft]]) {
    const flow = new Workflow(
      [
        prompt,
        { role: 'assistant', text: question.question, question },
        { role: 'user', text: 'Поясни ще раз' },
      ],
      () => {},
    )
    for (const value of prior) flow.advance(JSON.stringify(value))
    flow.advance(JSON.stringify(question))
    assert.equal(flow.result?.message.text, question.question)
    assert.deepEqual(flow.result?.message.question, question)
    assert.equal(flow.result?.surface, undefined)
  }
})

test('the agent supplies the options, including free-form requests', () => {
  for (const options of [[], ['Інше'], ['Так', 'Ні', 'Які є варіанти?']]) {
    const flow = new Workflow([prompt], () => {})
    const reply = { question: 'Які поля потрібні?', options }
    flow.advance(JSON.stringify(reply))
    assert.deepEqual(flow.result?.message.question, reply)
  }
})

test('the model controls selection mode and only submitted choices supply UI copy', () => {
  for (const multiple of [true, false]) {
    const flow = new Workflow([prompt], () => {})
    const reply = { question: 'Які поля додати?', options: ['Ім’я', 'Телефон', 'Email'], multiple }
    flow.advance(JSON.stringify(reply))
    assert.deepEqual(flow.result?.message.question, reply)
  }
  const question = {
    question: 'Які поля додати?',
    options: ['Ім’я', 'Телефон', 'Email'],
    multiple: true,
  }
  const flow = new Workflow(
    [
      { role: 'user', text: 'Форма з двома кроками' },
      { role: 'assistant', text: question.question, question },
      { role: 'user', text: 'Ім’я\nEmail' },
    ],
    () => {},
  )
  flow.advance(JSON.stringify({ ...plan, content: question.options }))
  assert.match(JSON.parse(flow.prompt().input).feedback, /Телефон/)
  flow.advance(JSON.stringify(plan))
  flow.advance(JSON.stringify(draft))
  flow.advance(JSON.stringify({ approved: true }))
  assert.ok(flow.result?.surface)
})

test('invalid wire data results in format feedback, never a synthetic question', () => {
  const flow = new Workflow([prompt], () => {})
  flow.advance(JSON.stringify({ question: 'Яке поле?', options: [{}] }))
  assert.equal(flow.result, undefined)
  assert.ok(JSON.parse(flow.prompt().input).feedback)
})

test('the model can complete a multi-step draft with grounded custom captions', () => {
  const flow = new Workflow([prompt, { role: 'user', text: 'Назви кнопку «Перейти».' }], () => {})
  flow.advance(JSON.stringify({ ...plan, content: [...plan.content, 'Перейти'] }))
  flow.advance(
    JSON.stringify({
      components: [{ ...draft.components[0], nextLabel: 'Перейти' }, ...draft.components.slice(1)],
    }),
  )
  flow.advance(JSON.stringify({ approved: true }))
  assert.deepEqual(flow.result?.surface?.[2].updateDataModel.value.steps, { nextLabel: 'Перейти' })
})
