// Local navigation is a property of a step layout. These decisions must never
// be added to the conversation as user turns or treated as evidence for copy.
export type Layout = 'steps' | 'single' | 'unspecified'

const singlePage =
  /однокроков|(?:усі|всі) (?:кроки|етапи) на одн|без (?:поділу на )?кроків|single[- ]?step|all steps on one/iu
const stepFlow =
  /багато(?:кроков|етапн)|покроков\p{L}* (?:форм|реєстрац)|multi[- ]?(?:step|stage)|\bwizard\b/iu
const numbered =
  /(?:крок|етап|step)\s*№?\s*[2-9]|(?:[2-9]|два|три|чотири|п['’]ять|two|three|four)[- ]*(?:крок|етап|step)/iu

export function requestedLayout(userTurns: readonly string[]): Layout {
  for (const turn of userTurns.toReversed()) {
    if (singlePage.test(turn)) return 'single'
    if (stepFlow.test(turn) || numbered.test(turn)) return 'steps'
  }
  return 'unspecified'
}

export const navigationLabel =
  /^(?:далі|назад|вперед|наступний|попередній|next|back|previous)(?: крок| step)?$/iu

const proceed =
  /^(?:чи (?:можна|можу|потрібно|варто) )?(?:приступити до|почати|розпочати|продовжити) (?:створення|побудову|генерацію|роботу над) (?:макета|макету|макетом|форми|формою|інтерфейсу|інтерфейсом)\s*\??$|^(?:should|shall|can) i (?:start|continue) (?:building|generating) (?:the )?(?:form|ui|layout)\??$/u
const responsive =
  /^(?:чи (?:потрібно |варто )?)?(?:зробити|адаптувати) (?:форму|інтерфейс|макет) (?:адаптивн|для мобільн)|^should (?:the )?(?:form|ui|layout) be responsive/u
const conditional =
  /умов|залеж|обов['’]яз|перевір|валідац|збер[еі]|збереж|надсил|відправ|пропус|дозвол|блокува|оплат|код підтвердження|після натис|якщо|skip|validat|send|submit|save|payment|condition|\bif\b/u
const direction = /(?:наступний|попередній|далі|назад|вперед|\bnext\b|\bback\b|previous)/u
const between = /(?:між (?:кроками|етапами)|between (?:the )?(?:steps|stages))/u

// Only skip low-risk presentation decisions. A conditional transition, optional
// branch, validation rule or side effect requires actual requirements.
export function routineDecision(question: string, layout: Layout) {
  const q = question.trim().toLowerCase()
  if (proceed.test(q)) return 'proceed'
  if (responsive.test(q)) return 'responsive'
  if (layout !== 'steps' || conditional.test(q)) return
  if (
    (/кноп|button/u.test(q) && (direction.test(q) || between.test(q))) ||
    (/навігац|переход|перехід|navigation|navigate/u.test(q) && between.test(q))
  )
    return 'navigation'
}
