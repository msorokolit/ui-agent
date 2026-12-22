import type { ChatMessage, Question } from '../shared/types.js'
import { Clarification, directAnswers, singleQuestion } from '../shared/clarification.js'

export const questionRules = `When a decision is missing, return only {"question":"one short question?","options":["answer A","answer B"]}.
Ask about ONE unresolved decision per turn. For a multi-step flow, ask which steps exist only if unknown,
then work through the user's steps in order. Ask about fields separately from buttons.
Each button sends its text as the user's entire answer. Offer 2-5 different, concrete alternatives
in the user's language, at most 120 characters each. All must answer the SAME question.
For a field question offer actual field labels or sets of fields. For counts offer numbers.
No questions, instructions to the user, suggestions to specify something, filler, examples,
component class names, or "other" option. A free-text box is always present.
Only if the answer must be an exact user-supplied fact and there are no safe choices, use options: [].
Examples of form only, never use as data:
{"question":"Скільки кроків має бути у формі?","options":["2 кроки","3 кроки","4 кроки"]}
{"question":"Які поля потрібні на кроці «Особиста інформація»?","options":["Ім’я та прізвище","Ім’я, прізвище та email","Тільки ім’я"]}
Never repeat an answered question. Do not ask for a count if a sequence is already known. An old reply asking to list details is not the details themselves.`

export const scopeQuestion: Question = {
  question: 'Який обсяг макета вам підходить?',
  options: ['Лише елементи з підтвердженими даними', 'Повний макет після уточнення відсутніх даних'],
}

// Only a single repair is needed. If the provider repeats the same mistake,
// preserve a focused question and let the user type, without endorsing bad data.
export class Clarifications {
  private fallback?: Question
  private readonly previous?: string
  private readonly sources: string[]

  constructor(messages: ChatMessage[]) {
    const last = messages.at(-2)
    this.previous = last?.role === 'assistant' ? last.question?.question : undefined
    this.sources = messages.filter((m) => m.role === 'user').map((m) => m.text)
  }

  get fallbackQuestion() {
    return this.fallback
  }

  resetRepair() {
    this.fallback = undefined
  }

  check(value: unknown): Question {
    const parsed = Clarification.safeParse(value)
    if (parsed.success && parsed.data.question !== this.previous) return parsed.data
    if (this.fallback) return this.fallback

    const candidate = value as Partial<Question> | null
    const text = typeof candidate?.question === 'string' ? candidate.question.trim() : ''
    if (text && text !== this.previous && singleQuestion(text)) {
      const items = Array.isArray(candidate?.options)
        ? candidate.options.filter((o) => typeof o === 'string').map((o) => o.trim())
        : []
      const safe = directAnswers(text, items).slice(0, 5)
      this.fallback = { question: text, options: safe.length >= 2 ? safe : [] }
    } else if (
      this.sources.some((t) => /багатокроков|багатоетапн/iu.test(t)) &&
      !this.sources.some((t) => /\d|(?:два|три|чотири|п['’]ять)\s+(?:крок|етап)/iu.test(t)) &&
      !this.previous?.match(/скільки|кількість/iu)
    ) {
      this.fallback = {
        question: 'Скільки кроків має бути у формі?',
        options: ['2 кроки', '3 кроки', '4 кроки'],
      }
    } else {
      this.fallback = scopeQuestion
    }
    const reason = parsed.success
      ? 'This was already answered. Ask about the next missing detail.'
      : parsed.error.issues.map((i) => i.message).join(' ')
    throw new Error('Rewrite the clarification. ' + reason + ' Previous question: ' + text.slice(0, 220))
  }
}
