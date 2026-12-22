import assert from 'node:assert/strict'
import { test } from 'node:test'
import { requestedLayout, routineDecision } from '../shared/interaction.js'
import { Workflow } from '../server/workflow.js'

const user = 'Створи багатокрокову форму з двома полями на окремих кроках. Ім’я і Пошта.'
const flow = (text = user) => new Workflow([{ role: 'user', text }], () => {})
const nav = { question: 'Чи потрібні кнопки «Назад» і «Далі»?', options: ['Так', 'Ні'] }
const plan = {
  intent: 'Форма',
  design: 'Два кроки',
  steps: ['Зібрати макет'],
  content: ['Ім’я', 'Пошта'],
}
const draft = {
  components: [
    { id: 'root', component: 'Steps', children: ['a', 'b'] },
    { id: 'a', component: 'TextField', text: 'Ім’я' },
    { id: 'b', component: 'TextField', text: 'Пошта' },
  ],
}

test('recognizes implicit controls only in the right context', () => {
  assert.equal(requestedLayout(['Форма', '3 кроки']), 'steps')
  assert.equal(requestedLayout(['Multi-step form', 'All steps on one page']), 'single')
  assert.equal(requestedLayout([user, 'Всі кроки на одній сторінці']), 'single')
  assert.equal(routineDecision(nav.question, 'unspecified'), undefined)
  assert.equal(routineDecision('Should I add a Next button?', 'steps'), 'navigation')
  assert.equal(routineDecision('Чи можна почати створення макета?', 'single'), 'proceed')
  assert.equal(routineDecision('Чи потрібно зробити форму адаптивною?', 'single'), 'responsive')
})

test('routine prompts in any stage neither reach the user nor supply copy', () => {
  const run = flow()
  const advance = (data: unknown) => run.advance(JSON.stringify(data))
  for (const [stage, data] of [
    ['plan', { ...plan, content: [...plan.content, 'Далі', 'Назад'] }],
    ['build', draft],
    ['review', { approved: true }],
  ] as const) {
    advance(nav)
    assert.equal(Boolean(run.result), false)
    const prompt = run.prompt()
    assert.ok(prompt.system.includes('STAGE: ' + stage))
    const input = JSON.parse(prompt.input)
    assert.match(input.feedback, /built-in navigation/)
    assert.deepEqual(input.conversation, [{ role: 'user', text: user }])
    if (stage === 'build') assert.deepEqual(input.content, plan.content)
    advance(data)
  }
  assert.ok(run.result?.surface)
  assert.equal(run.result?.message.question, undefined)
  assert.deepEqual(run.result?.message.draft, draft)
})

test('still asks for data, exceptional transitions and business rules', () => {
  for (const question of [
    'Які поля потрібні на першому кроці?',
    'Чи перевіряти пошту перед переходом між кроками?',
    'Чи потрібна кнопка «Пропустити» між кроками?',
    'Як підтверджувати акаунт?',
    'Чи зберігати дані після натискання «Далі»?',
    'Як підписати кінцеву кнопку реєстрації?',
    'Should we send a verification code when the Next button is pressed?',
  ]) {
    const run = flow()
    run.advance(JSON.stringify(nav))
    run.advance(JSON.stringify({ question, options: [] }))
    assert.equal(run.result?.message.question?.question, question)
  }
})

test('a custom navigation caption is still grounded in a user turn', () => {
  const run = flow(user + ' Назви кнопку «Перейти».')
  run.advance(JSON.stringify({ ...plan, content: [...plan.content, 'Перейти'] }))
  run.advance(
    JSON.stringify({
      components: [{ ...draft.components[0], nextLabel: 'Перейти' }, ...draft.components.slice(1)],
    }),
  )
  run.advance(JSON.stringify({ approved: true }))
  assert.deepEqual(run.result?.surface?.[2].updateDataModel.value.steps, { nextLabel: 'Перейти' })
})

test('an obsolete question cannot trap an agent in the clarification repair stage', () => {
  const run = flow()
  run.advance(
    JSON.stringify({ question: 'Які поля потрібні?', options: ['Назвіть поля', 'Ваші поля?'] }),
  )
  assert.match(run.prompt().system, /STAGE: clarify/)
  run.advance(JSON.stringify(nav))
  assert.match(run.prompt().system, /STAGE: plan/)
  run.advance(JSON.stringify(plan))
  assert.equal(run.stage, 'build')
})
