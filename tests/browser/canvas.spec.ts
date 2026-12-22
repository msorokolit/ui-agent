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
