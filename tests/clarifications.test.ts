import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Clarification, directAnswers } from '../shared/clarification.js'
import { scopeQuestion } from '../server/clarification.js'
import { Workflow } from '../server/workflow.js'

const fields = 'Які поля для введення даних потрібні на кроці «Особиста інформація»?'
const instructions = {
  question: fields,
  options: [
    'Наприклад, ім’я, прізвище, електронна пошта',
    'Які є обов’язкові поля для цього кроку?',
    'Будь ласка, перерахуйте поля для цього кроку',
  ],
}
const badSteps = {
  question: 'Для якого типу реєстрації та які саме кроки мають бути в формі?',
  options: ['Перерахувати кроки та поля для кожного етапу', 'Можемо розпочати з типових кроків'],
}
const make = () =>
  new Workflow([{ role: 'user', text: 'Зроби багатокрокову форму реєстрації' }], () => {})

test('rejects both screenshot failures including instructions, follow-up questions and non-field options', () => {
  for (const option of [
    ...instructions.options,
    ...badSteps.options,
    'Назвіть послідовно кроки та поля для кожного етапу реєстрації',
    'Для кожного кроку, будь ласка, перерахуйте всі необхідні поля та їхні мітки.',
    'Кнопка «Завершити реєстрацію» (Button)',
    'Кнопка «Завершити реєстрацію»',
    'Своя відповідь',
    'Інше',
    'Please list the fields',
    'Which fields?',
  ])
    assert.deepEqual(directAnswers(fields, [option]), [], option)
  for (const q of [
    badSteps.question,
    'Які кроки матиме форма та які поля будуть на кожному кроці?',
    'Які потрібні кроки? Скільки полів?',
  ])
    assert.equal(Clarification.safeParse({ question: q, options: ['A', 'B'] }).success, false)
  assert.equal(
    Clarification.safeParse({ question: fields, options: ['Email', ' email. '] }).success,
    false,
  )
  assert.equal(
    Clarification.safeParse({ question: 'Скільки кроків?', options: ['Email', 'Пароль'] }).success,
    false,
  )
})

test('allows concrete field sets, numeric answers, button choices and free text for exact facts', () => {
  for (const item of [
    scopeQuestion,
    { question: fields, options: ['Ім’я та прізвище', 'Ім’я, прізвище та email'] },
    { question: 'Скільки кроків?', options: ['2 кроки', '3 кроки'] },
    { question: 'Які кнопки потрібні?', options: ['Кнопка «Завершити реєстрацію»', 'Без кнопок'] },
    { question: 'Яка точна адреса компанії?', options: [] },
  ])
    assert.deepEqual(Clarification.parse(item), item)
})

test('sends feedback then accepts a corrected question without leaking suggestions into the UI', () => {
  const run = make()
  run.advance(JSON.stringify(instructions))
  assert.equal(Boolean(run.result), false)
  assert.match(JSON.parse(run.prompt().input).feedback, /direct user answers/)
  const valid = { question: fields, options: ['Ім’я та прізвище', 'Лише ім’я'] }
  run.advance(JSON.stringify(valid))
  assert.deepEqual(run.result?.message.question, valid)
  assert.equal(run.result?.surface, undefined)
})

test('a failed repair cannot bypass clarification, including during generation', () => {
  const run = make()
  run.advance(JSON.stringify(badSteps))
  run.advance(JSON.stringify({ approved: true }))
  assert.deepEqual(run.result?.message.question?.options, ['2 кроки', '3 кроки', '4 кроки'])
  const next = make()
  next.advance(
    JSON.stringify({ intent: 'Реєстрація', design: 'Кроки', steps: ['Форма'], content: ['форму'] }),
  )
  next.advance(JSON.stringify(instructions))
  next.advance(JSON.stringify(instructions))
  assert.deepEqual(next.result?.message.question, { question: fields, options: [] })
  assert.equal(next.result?.surface, undefined)
})

test('a malformed correction preserves usable direct replies and removes instructions', () => {
  const run = make()
  const options = ['Ім’я та прізвище', 'Тільки ім’я']
  run.advance(
    JSON.stringify({
      question: fields,
      options: [...options, 'Які є обов’язкові поля?', '  тільки ім’я.', 'Так'],
    }),
  )
  run.advance('invalid')
  assert.deepEqual(run.result?.message.question, { question: fields, options })
})

test('an answered step question is not repeated on the next turn', () => {
  const question = { question: 'Скільки кроків?', options: ['2 кроки', '3 кроки'] }
  const run = new Workflow(
    [
      { role: 'user', text: 'Багатокрокова форма' },
      { role: 'assistant', text: question.question, question },
      { role: 'user', text: '3 кроки' },
    ],
    () => {},
  )
  run.advance(JSON.stringify(question))
  assert.match(JSON.parse(run.prompt().input).feedback, /already answered/)
  const next = { question: fields, options: ['Ім’я та прізвище', 'Тільки ім’я'] }
  run.advance(JSON.stringify(next))
  assert.deepEqual(run.result?.message.question, next)
})
