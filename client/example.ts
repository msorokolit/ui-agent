import { compileSurface, type Draft } from '../shared/a2ui.js'

// Standalone sample. Never pass it to the model or insert it into conversation history.
const sample: Draft = {
  components: [
    {
      id: 'root',
      component: 'Column',
      children: ['title', 'subtitle', 'names', 'email', 'time', 'updates', 'submit'],
    },
    { id: 'title', component: 'Text', variant: 'h1', text: 'Реєстрація на воркшоп' },
    { id: 'subtitle', component: 'Text', text: 'Основи дизайну інтерфейсів' },
    { id: 'names', component: 'Row', children: ['first', 'last'] },
    { id: 'first', component: 'TextField', text: 'Ім’я' },
    { id: 'last', component: 'TextField', text: 'Прізвище' },
    { id: 'email', component: 'TextField', text: 'Електронна пошта' },
    { id: 'time', component: 'ChoicePicker', text: 'Оберіть час', options: ['10:00', '14:00', '18:00'] },
    { id: 'updates', component: 'CheckBox', text: 'Нагадати мені про подію' },
    { id: 'submit', component: 'Button', text: 'Зареєструватися' },
  ],
}
export const demo = compileSurface(sample, [
  'Реєстрація на воркшоп. Основи дизайну інтерфейсів. Ім’я, Прізвище, Електронна пошта. Оберіть час (10:00, 14:00, 18:00). Нагадати мені про подію. Зареєструватися.',
])
