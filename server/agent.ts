import { createDeepAgent } from 'deepagents'
import { AIMessage, HumanMessage, SystemMessage } from '@langchain/core/messages'
import { ChatOpenAI } from '@langchain/openai'
import { createMiddleware, tool } from 'langchain'
import { z } from 'zod'
import type { RunAgent } from '../shared/types.js'
import { Workflow } from './workflow.js'

const maxCalls = 9

export const runAgent: RunAgent = async (messages, config, emit, signal) => {
  const workflow = new Workflow(messages, emit)
  const model = new ChatOpenAI({
    model: config.model,
    apiKey: config.apiKey,
    configuration: { baseURL: config.baseURL },
    useResponsesApi: false,
    maxRetries: 1,
    timeout: 120_000,
  })

  const tools = (['plan', 'build', 'review'] as const).map((stage) =>
    tool(
      ({ json }) => {
        if (stage !== workflow.stage) throw new Error('Unexpected stage')
        workflow.advance(json)
        return workflow.result ? 'finished' : workflow.stage
      },
      {
        name: 'ui_' + stage,
        description: 'Check the ' + stage + ' decision',
        schema: z.object({ json: z.string() }),
      },
    ),
  )

  // LM Studio templates vary in their support for native tool calling. Accept JSON from
  // either provider and dispatch exactly one stage-specific tool through Deep Agents.
  // No model-provided tool name, tool call or file operation can pass this boundary.
  let calls = 0
  const protocol = createMiddleware({
    name: 'CanvasProtocol',
    async wrapModelCall(request, handler) {
      signal.throwIfAborted()
      if (workflow.result || calls >= maxCalls) return new AIMessage('Done')
      const { system, input } = workflow.prompt()
      calls++
      const answer = await handler({
        ...request,
        tools: [],
        systemMessage: new SystemMessage(system),
        messages: [new HumanMessage(input)],
      })
      return new AIMessage({
        content: '',
        tool_calls: [
          {
            id: 'step_' + calls,
            name: 'ui_' + workflow.stage,
            args: { json: answer.text },
          },
        ],
      })
    },
  })

  const agent = createDeepAgent({ name: 'canvas', model, tools, middleware: [protocol] })
  try {
    await agent.invoke(
      { messages: [new HumanMessage('Start UI workflow')] },
      { signal, recursionLimit: 150 },
    )
    signal.throwIfAborted()
    emit(
      workflow.result ?? {
        type: 'error',
        text: 'Не вдалося перевірити макет за 9 кроків. Уточніть потрібні елементи й точні написи.',
      },
    )
  } catch (error) {
    if (signal.aborted) throw error
    const status = error instanceof Error && 'status' in error ? error.status : null
    const text =
      status === 401 || status === 403
        ? 'Провайдер відхилив ключ доступу.'
        : status === 429
          ? 'Досягнуто ліміту запитів моделі. Спробуйте пізніше.'
          : status === 400
            ? 'Модель відхилила запит. Перевірте розмір контексту та підтримку Chat Completions.'
            : 'Не вдалося отримати відповідь. Перевірте з’єднання та назву моделі в налаштуваннях.'
    emit({ type: 'error', text })
  }
}
