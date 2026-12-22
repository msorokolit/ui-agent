import type { Draft, SurfaceMessages } from './a2ui.js'
import type { Question } from './clarification.js'

export type Provider = 'lmstudio' | 'openai'
export type ModelConfig = { model: string; baseURL: string; apiKey: string }
export type PublicConfig = Record<Provider, { model: string; configured: boolean }>
export type { Question }
export type Plan = { intent: string; design: string; steps: string[] }
export type ChatMessage =
  | { role: 'user'; text: string }
  | { role: 'assistant'; text: string; question?: Question; plan?: Plan; draft?: Draft }
export type AgentEvent =
  | { type: 'progress'; text: string }
  | { type: 'plan'; plan: Plan }
  | { type: 'result'; message: Extract<ChatMessage, { role: 'assistant' }>; surface?: SurfaceMessages }
  | { type: 'error'; text: string }
export type RunAgent = (
  messages: ChatMessage[],
  config: ModelConfig,
  emit: (event: AgentEvent) => void,
  signal: AbortSignal,
) => Promise<void>
