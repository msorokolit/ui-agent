import { z } from 'zod'

// Each option is sent verbatim as the user's next turn. Keep the same checks
// for newly generated replies and for older questions restored from storage.
const compound =
  /(?:\s(?:та|і|й|а|and|also)\s+|[,;]\s*)(?:як(?:і|ій|ий|а|е|ого|ою|их|ому|им|у)?|скільки|що|де|коли|чи|what|which|how|where|when|should)(?=\s|[?,])/iu
const request =
  /(?:^|[\s,])(?:будь ласка|назвіть|уточніть|перерахуйте|перелічіть|зазначте|вкажіть|укажіть|опишіть|введіть|надайте|напишіть|підкажіть|оберіть|виберіть|скажіть|уточнити|перерахувати|перелічити|назвати|вказати|описати|зазначити|please|specify|clarify|provide|enumerate|describe)(?=$|[\s,:.!])/iu
const preamble =
  /^(?:наприклад|можемо|давайте|пропоную|які|який|яка|яке|якого|скільки|чи потрібно|for example|e\.g\.|let['’]s|we can|can you|list the|enter the|what|which|how many)(?:\s|[,.:]|$)/iu
const custom =
  /^(?:інше|інший варіант|своя відповідь|власна відповідь|other|custom answer|something else)$/iu
const componentName = /\((?:Button|TextField|CheckBox|ChoicePicker|Text|Card|Column|Row|Divider)\)/i

function key(text: string) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/[.,!?:;…]+$/u, '')
    .trim()
}

export function singleQuestion(text: string) {
  return text.length <= 220 && !compound.test(text) && !/\?\s*\S/u.test(text)
}

export function directAnswers(question: string, options: string[]) {
  const fields =
    /(?:які|яке|яких|перелік|назви)\s+(?:саме\s+)?пол[яеі]|(?:what|which)\s+(?:input\s+)?fields?/iu.test(
      question,
    )
  const open = /^(?:як(?:і|ий|а|е|ого|ою|их|ому|им|у)|що|what|which)\s/iu.test(question)
  const count = /^(?:скільки|яка кількість|how many)\s/iu.test(question)
  const seen = new Set([key(question)])
  return options.filter((option) => {
    const normalized = key(option)
    if (
      !normalized ||
      seen.has(normalized) ||
      option.length > 120 ||
      /[?？\n]|\.\.\.|…/.test(option) ||
      request.test(normalized) ||
      preamble.test(normalized) ||
      custom.test(normalized) ||
      componentName.test(option)
    )
      return false
    if (open && /^(?:так|ні|yes|no)$/iu.test(normalized)) return false
    if (fields && /(?:^|\s)(?:кнопк[ауи]|кнопок|button|buttons)(?=\s|$)/iu.test(normalized)) return false
    if (
      count &&
      !/(?:\d|^(?:один|одна|два|дві|три|чотири|п'ять|шість|сім|вісім|дев'ять|десять|one|two|three|four|five|six|seven|eight|nine|ten)(?:\s|$))/iu.test(
        normalized,
      )
    )
      return false
    seen.add(normalized)
    return true
  })
}

export const Clarification = z
  .strictObject({
    question: z.string().trim().min(1),
    options: z.array(z.string().trim().min(1)).max(5),
  })
  .superRefine(({ question, options }, ctx) => {
    if (!singleQuestion(question))
      ctx.addIssue({ code: 'custom', message: 'Split into one short question about one decision.' })
    if (options.length === 1 || directAnswers(question, options).length !== options.length)
      ctx.addIssue({
        code: 'custom',
        message:
          'Give 2-5 distinct direct user answers of the requested kind. Remove questions, instructions, examples, placeholders and component type names.',
      })
  })
