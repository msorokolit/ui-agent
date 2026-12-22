import type { AgentEvent, ChatMessage, Provider, PublicConfig } from '../shared/types.js'

export type Chat = { id: string; messages: ChatMessage[]; provider: Provider }
export const blank = (provider: Provider = 'lmstudio'): Chat => ({
  id: crypto.randomUUID(),
  messages: [],
  provider,
})

export const fallback: PublicConfig = {
  lmstudio: { model: 'google/gemma-4-e4b', configured: true },
  openai: { model: 'gpt-4.1-mini', configured: false },
}
export const providerNames = { lmstudio: 'LM Studio', openai: 'OpenAI' }
export function modelTitle(name: string) {
  return /^(google\/)?gemma-4-e4b$/i.test(name) ? 'Gemma 4 E4B' : name
}
export function history(): Chat[] {
  try {
    return JSON.parse(localStorage.getItem('a2ui.chats.v1') || '[]')
  } catch {
    return []
  }
}

export async function send(chat: Chat, signal: AbortSignal, onEvent: (e: AgentEvent) => void) {
  const response = await fetch('/api/chat', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: chat.provider, messages: chat.messages }),
  })
  if (!response.ok) throw new Error((await response.json()).error)
  if (!response.body) throw new Error('Сервер не надіслав відповідь.')
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let pending = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) throw new Error('З’єднання перервано до завершення відповіді.')
      const lines = (pending + value).split('\n')
      pending = lines.pop()!
      for (const line of lines) {
        if (!line.trim()) continue
        const event: AgentEvent = JSON.parse(line)
        onEvent(event)
        if (event.type === 'result' || event.type === 'error') return
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}
