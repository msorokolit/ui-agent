import { test, expect } from '@playwright/test'

test('interactive A2UI sample, export, device controls and model check', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await page.getByText('Відкрити приклад').click()
  await page.getByLabel('Ім’я').fill('Ольга')
  await page.getByLabel('Оберіть час').selectOption('14:00')
  await page.getByText('Нагадати мені про подію').click()
  await page.getByRole('button', { name: 'Зареєструватися' }).click()
  await expect(page.getByRole('status')).toBeVisible()
  await page.getByText('Код', { exact: true }).click()
  await expect(page.locator('pre')).toContainText('createSurface')
  await expect(page.locator('pre')).not.toContainText('Ольга')
  const file = page.waitForEvent('download')
  await page.getByTitle('Завантажити A2UI JSON').click()
  expect((await file).suggestedFilename()).toBe('canvas.a2ui.json')
  await page.getByText('Перегляд', { exact: true }).click()
  await page.getByTitle('Телефон').click()
  await expect(page.getByLabel('Ім’я')).toHaveValue('Ольга')
  await page.getByText('Налаштування', { exact: true }).click()
  await page.getByText('Перевірити зв’язок').click()
  await expect(page.getByText(/Модель «test» доступна/)).toBeVisible()
  expect(errors).toEqual([])
})

test('repairs instruction-like answers and advances one registration decision at a time', async ({
  page,
}) => {
  await page.goto('/')
  const field = page.getByLabel('Повідомлення')
  await field.fill('Зроби багатокрокову форму реєстрації')
  await field.press('Enter')

  const replies = page.locator('.answers').getByRole('button')
  await expect(page.getByText('Скільки кроків має бути у формі?')).toBeVisible()
  await expect(replies).toHaveText(['2 кроки', '3 кроки', '4 кроки', 'Своя відповідь'])

  const next = page.waitForRequest('**/api/chat')
  await page.getByRole('button', { name: '3 кроки', exact: true }).click()
  expect((await next).postDataJSON().messages.at(-1)).toEqual({ role: 'user', text: '3 кроки' })
  await expect(page.getByText('Які поля потрібні на першому кроці?')).toBeVisible()
  await expect(replies).toHaveText(['Email і пароль', 'Номер телефону', 'Своя відповідь'])
  await page.getByRole('button', { name: 'Своя відповідь' }).click()
  await expect(field).toBeFocused()
})

test('uses local navigation without asking for step buttons on a fully specified form', async ({
  page,
}) => {
  let requests = 0
  page.on('request', (request) => {
    if (request.url().endsWith('/api/chat')) requests++
  })
  await page.goto('/')
  const field = page.getByLabel('Повідомлення')
  await field.fill(
    'Створи багатокрокову форму реєстрації. Крок 1 — поле «Ім’я». Крок 2 — поле «Пароль». Крок 3 — кнопка «Завершити реєстрацію».',
  )
  await field.press('Enter')

  const name = page.getByLabel('Ім’я', { exact: true })
  const password = page.getByLabel('Пароль', { exact: true })
  const next = page.getByRole('button', { name: 'Далі', exact: true })
  const back = page.getByRole('button', { name: 'Назад', exact: true })
  const finish = page.getByRole('button', { name: 'Завершити реєстрацію', exact: true })

  await expect(name).toBeVisible({ timeout: 15000 })
  await expect(page.locator('.answers')).toHaveCount(0)
  await expect(page.getByText(/чи потрібно додати кнопки/)).toHaveCount(0)
  await expect(password).toBeHidden()
  await expect(finish).toBeHidden()
  await name.fill('Ольга')
  await next.click()
  await expect(name).toBeHidden()
  await password.fill('test-password')
  await next.click()
  await expect(password).toBeHidden()
  await expect(finish).toBeVisible()
  await back.click()
  await expect(password).toHaveValue('test-password')
  await back.click()
  await expect(name).toHaveValue('Ольга')
  expect(requests).toBe(1)
})

for (const mobile of [false, true]) {
  test('clarify, render, restore chat ' + (mobile ? 'mobile' : 'desktop'), async ({ page }) => {
    if (mobile) await page.setViewportSize({ width: 375, height: 730 })
    await page.goto('/')
    const field = page.getByLabel('Повідомлення')
    await field.fill('Форма')
    await field.press('Enter')
    await expect(page.getByText('Яке поле додати?')).toBeVisible()
    if (mobile) {
      await page.getByText('Своя відповідь').click()
      await expect(field).toBeFocused()
      await field.fill('Телефон')
      await field.press('Enter')
    } else await page.getByText('Email', { exact: true }).click()
    const control = page.getByLabel(mobile ? 'Телефон' : 'Email', { exact: true })
    await expect(control).toBeVisible()
    if (mobile) await page.getByText('Чат', { exact: true }).click()
    else {
      await field.fill('Адреса')
      await field.press('Enter')
      await expect(page.getByLabel('Адреса')).toBeVisible()
      await page.getByText('Відкрити версію в новому чаті').click()
      await expect(control).toBeVisible()
    }
    await page.getByTitle('Новий чат').click()
    await page.getByTitle('Історія чатів').click()
    await page.getByText('Форма', { exact: true }).first().click()
    if (mobile) await page.getByText('Полотно', { exact: true }).click()
    await expect(control).toBeVisible()
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
  })
}

test('a restored legacy question can be regenerated without submitting instructions', async ({
  page,
}) => {
  const original = { role: 'user', text: 'Зроби багатокрокову форму реєстрації' }
  const question = {
    question: 'Які кроки потрібні?',
    options: ['Перерахуйте кроки', 'Які є обов’язковими?'],
  }
  await page.addInitScript(
    ({ original, question }) => {
      localStorage.setItem(
        'a2ui.chats.v1',
        JSON.stringify([
          {
            id: 'old',
            provider: 'lmstudio',
            messages: [original, { role: 'assistant', text: question.question, question }],
          },
        ]),
      )
    },
    { original, question },
  )
  await page.goto('/')
  await expect(page.getByText('Перерахуйте кроки')).toHaveCount(0)
  const next = page.waitForRequest('**/api/chat')
  await page.getByText('Оновити варіанти відповідей').click()
  expect((await next).postDataJSON().messages).toEqual([original])
  await expect(page.getByRole('button', { name: '3 кроки', exact: true })).toBeVisible()
  await expect(page.getByText(original.text)).toHaveCount(1)
})

test('a saved redundant prompt can resume without sending a simulated answer', async ({ page }) => {
  const original = {
    role: 'user',
    text: 'Створи багатокрокову форму реєстрації. Поля «Ім’я», «Пароль», кнопка «Завершити реєстрацію».',
  }
  const question = { question: 'Чи додати кнопку «Далі»?', options: ['Так', 'Ні'] }
  await page.addInitScript(
    ({ original, question }) => {
      localStorage.setItem(
        'a2ui.chats.v1',
        JSON.stringify([
          {
            id: 'old',
            provider: 'lmstudio',
            messages: [original, { role: 'assistant', text: question.question, question }],
          },
        ]),
      )
    },
    { original, question },
  )
  await page.goto('/')
  await expect(page.getByText(question.question)).toHaveCount(0)
  const next = page.waitForRequest('**/api/chat')
  await page.getByText('Продовжити створення макета').click()
  expect((await next).postDataJSON().messages).toEqual([original])
  await expect(page.getByRole('button', { name: 'Далі', exact: true })).toBeVisible({ timeout: 15000 })
})
