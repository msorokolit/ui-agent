import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compileSurface, isGrounded } from '../shared/a2ui.js'

test('requires literal, correctly delimited copy from one user turn', () => {
  const turns = ['Форма оплати, «Ім’я», «Телефон», +380, ціна 178.39, знижка −16%, назва C++', 'Адреса']
  for (const valid of ['Форма оплати', 'Ім’я', 'Телефон', '178.39', '−16%', '+380', 'C++', 'Адреса']) {
    assert.ok(isGrounded(valid, turns), valid)
  }
  for (const invalid of ['телефон', 'ефон', '178', '39', '16%', '−16', '380', 'C++ Адреса', '.*', '']) {
    assert.ok(!isGrounded(invalid, turns), invalid)
  }
  for (const formatted of ['1 200 ₴', '09:30', '$42', '3,14']) {
    assert.ok(isGrounded(formatted, [formatted]))
    for (const part of formatted.match(/\d+/g)!) assert.ok(!isGrounded(part, [formatted]))
  }
})

test('compiles only declarative A2UI and initializes empty fields', () => {
  const messages = compileSurface(
    {
      components: [
        { component: 'Card', id: 'root', children: ['layout'] },
        {
          component: 'Column',
          id: 'layout',
          children: ['title', 'line', 'fields', 'pick', 'ok', 'save'],
        },
        { component: 'Text', id: 'title', text: 'Подія', variant: 'h1' },
        { component: 'Divider', id: 'line' },
        { component: 'Row', id: 'fields', children: ['name', 'when'] },
        { component: 'TextField', id: 'name', text: 'Назва' },
        { component: 'TextField', id: 'when', text: 'Дата', variant: 'date' },
        { component: 'ChoicePicker', id: 'pick', text: 'Формат', options: ['Очно', 'Онлайн'] },
        { component: 'CheckBox', id: 'ok', text: 'Згоден' },
        { component: 'Button', id: 'save', text: 'Зберегти' },
      ],
    },
    ['Подія. Назва, Дата, Формат (Очно, Онлайн)', 'Згоден, Зберегти'],
  )
  const [create, update, data] = messages
  assert.ok(messages.every((message) => message.version === 'v0.9'))
  assert.equal(
    create.createSurface.catalogId,
    'https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json',
  )
  const components: Record<string, unknown>[] = update.updateComponents.components
  const nodes = new Map(components.map((node) => [node.id, node]))
  assert.equal(nodes.get('root')?.child, 'layout')
  assert.equal(nodes.get('when')?.component, 'DateTimeInput')
  assert.deepEqual(nodes.get('save')?.action, { event: { name: 'preview' } })
  assert.equal(nodes.get(nodes.get('save')?.child)?.text, 'Зберегти')
  assert.deepEqual(data.updateDataModel.value, {
    fields: {
      field_name: '',
      field_when: '',
      field_pick: [],
      field_ok: false,
    },
  })
})

test('rejects action overrides, external content, invalid IDs and default values', () => {
  const invalid = [
    { component: 'Button', text: 'OK', action: { event: { name: 'submit' } } },
    { component: 'Image', url: 'https://example.org/' },
    { component: 'TextField', text: 'OK', value: 'OK' },
    { component: 'Text', text: 'OK', id: '../url' },
    { component: 'Card', children: ['a', 'b'] },
  ]
  for (const node of invalid) {
    assert.throws(() => compileSurface({ components: [{ id: 'root', ...node }] }, ['OK']))
  }
})

test('rejects unverified content, including an unselected option', () => {
  const pick = { id: 'root', component: 'ChoicePicker', text: 'Колір', options: ['Синій', 'Сірий'] }
  assert.throws(() => compileSurface({ components: [pick] }, ['Колір Синій']), /Ungrounded option/)
  assert.throws(() => compileSurface({ components: [pick] }, ['Синій Сірий']), /Ungrounded text/)
})

test('rejects disconnected, cyclic, incomplete, repeated and excessively deep trees', () => {
  const root = { id: 'root', component: 'Column', children: ['child'] }
  const child = { id: 'child', component: 'Divider' }
  const bad = (components: unknown[]) => () => compileSurface({ components }, [])
  assert.throws(bad([child]), /Missing component: root/)
  assert.throws(bad([root]), /Missing component: child/)
  assert.throws(bad([root, child, child]), /Duplicate/)
  assert.throws(bad([root, child, { ...child, id: 'extra' }]), /reachable/)
  assert.throws(bad([root, { ...root, id: 'child', children: ['root'] }]), /Cycle/)
  assert.throws(bad([{ ...root, children: ['child', 'child'] }, child]), /reused/)
  assert.throws(
    bad(
      Array.from({ length: 13 }, (_, i) => ({
        id: i === 0 ? 'root' : 'x' + i,
        component: 'Card',
        children: ['x' + (i + 1)],
      })),
    ),
    /depth/,
  )
})

test('compiles multi-step navigation into A2UI Tabs and preserves field bindings', () => {
  const build = (controls = {}) =>
    compileSurface(
      {
        components: [
          { id: 'root', component: 'Steps', children: ['name', 'mail'], ...controls },
          { id: 'name', component: 'TextField', text: 'Ім’я' },
          { id: 'mail', component: 'TextField', text: 'Пошта' },
        ],
      },
      ['Два кроки. Ім’я і Пошта.', 'Перейти', 'Повернутись'],
    )
  const [, update, data] = build()
  assert.deepEqual(update.updateComponents.components[0], {
    id: 'root',
    component: 'Tabs',
    tabs: [
      { title: '1', child: 'name' },
      { title: '2', child: 'mail' },
    ],
  })
  assert.deepEqual(data.updateDataModel.value, { fields: { field_name: '', field_mail: '' }, steps: {} })
  for (const controls of [
    { nextLabel: 'Перейти', backLabel: 'Повернутись' },
    { navigation: 'tabs' },
    { navigation: 'forward', nextLabel: 'Перейти' },
  ]) {
    assert.deepEqual(build(controls)[2].updateDataModel.value.steps, controls)
  }
  assert.throws(() => build({ nextLabel: 'Інше' }), /Ungrounded/)
  assert.throws(() => build({ navigation: 'tabs', nextLabel: 'Перейти' }), /unused/)
  assert.throws(() => build({ navigation: 'forward', backLabel: 'Повернутись' }), /unused/)
  assert.throws(() => build({ children: ['name'] }))
  assert.throws(() => build({ id: 'nested' }))
})
