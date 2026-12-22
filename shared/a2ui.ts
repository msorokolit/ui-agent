import { z } from 'zod'
import { MessageProcessor, NodeResolver } from '@a2ui/web_core'
import { basicCatalog } from '@a2ui/web_core/v0_9/basic_catalog'
import type {
  CreateSurfaceMessage,
  UpdateComponentsMessage,
  UpdateDataModelMessage,
} from '@a2ui/web_core/v0_9'

// Keep the language model's vocabulary small. Only the compiler can create
// bindings, choose a catalog, or assign button action names.
const id = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,47}$/)
const text = z.string().trim().min(1).max(1200)
const children = z.array(id).min(1).max(79)
const Component = z.discriminatedUnion('component', [
  z.strictObject({
    id: z.literal('root'),
    component: z.literal('Steps'),
    children: children.min(2),
    nextLabel: text.optional(),
    backLabel: text.optional(),
    navigation: z.enum(['default', 'tabs', 'forward']).optional(),
  }),
  z.strictObject({ id, component: z.literal('Column'), children }),
  z.strictObject({ id, component: z.literal('Row'), children }),
  z.strictObject({ id, component: z.literal('Card'), children: children.length(1) }),
  z.strictObject({ id, component: z.literal('Divider') }),
  z.strictObject({
    id,
    component: z.literal('Text'),
    text,
    variant: z.enum(['h1', 'h2', 'h3', 'body', 'caption']).optional(),
  }),
  z.strictObject({
    id,
    component: z.literal('Button'),
    text,
    variant: z.enum(['primary', 'default', 'borderless']).optional(),
  }),
  z.strictObject({
    id,
    component: z.literal('TextField'),
    text,
    variant: z.enum(['shortText', 'longText', 'number', 'obscured', 'date', 'time']).optional(),
  }),
  z.strictObject({ id, component: z.literal('CheckBox'), text }),
  z.strictObject({
    id,
    component: z.literal('ChoicePicker'),
    text,
    options: z.array(text).min(1).max(30),
  }),
])
export const DraftSchema = z.strictObject({ components: z.array(Component).min(1).max(80) })
export type Draft = z.infer<typeof DraftSchema>
export type StepControls = Pick<
  Extract<Draft['components'][number], { component: 'Steps' }>,
  'navigation' | 'backLabel' | 'nextLabel'
>
export type SurfaceMessages = [CreateSurfaceMessage, UpdateComponentsMessage, UpdateDataModelMessage]

export const DRAFT_PROMPT = `Return {"components":[...]} as a flat tree of 1-80 objects. Each has a unique "id" (ASCII letter then up to 47 letters, digits, - or _) and "component". Root id "root". Max depth 12. No orphan or reused nodes.
Column and Row require "children" (nonempty array of child IDs in order). Card requires "children" with exactly one ID. Divider has no other keys.
For a multi-step form use {"id":"root","component":"Steps","children":["step1","step2"]} with one child ID per step (at least two). Navigation is built in. Never ask for or emit its buttons. Only if explicitly requested, set "nextLabel" or "backLabel" to exact user text. Optional "navigation": "default" (Next/Back), "forward" (no Back), "tabs" (numbers only). Omit unused labels.
Text, Button, TextField, CheckBox and ChoicePicker require "text" (literal label or content from user, case-sensitive). ChoicePicker also requires "options" (1-30 distinct literal strings from user).
Optional "variant" only on Text (h1|h2|h3|body|caption), Button (primary|default|borderless) or TextField (shortText|longText|number|obscured|date|time). No other keys. Never add examples, actions, defaults, filler or unrequested components.`

// Match an entire quoted phrase within one user turn. In particular, do not
// treat part of another word or a truncated numeric value as evidence.
export function isGrounded(text: string, userTurns: readonly string[]): boolean {
  const value = text.trim().normalize()
  if (!value) return false
  const literal = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const left = /^[\p{L}\p{M}\p{N}_]/u.test(value) ? String.raw`(?<![\p{L}\p{M}\p{N}_])` : ''
  const right = /[\p{L}\p{M}\p{N}_]$/u.test(value) ? String.raw`(?![\p{L}\p{M}\p{N}_])` : ''
  const start = /^\p{N}/u.test(value) ? String.raw`(?<![+−\p{Sc}-]|\p{N}[.,:/\p{Zs}])` : ''
  const end = /\p{N}$/u.test(value) ? String.raw`(?![.,:/\p{Zs}]\p{N}|\p{Zs}?[%‰\p{Sc}])` : ''
  const pattern = new RegExp(left + start + literal + end + right, 'u')
  return userTurns.some((turn) => pattern.test(turn.normalize()))
}

export class MissingSourceError extends Error {}

function validateTree({ components }: Draft, userTurns: readonly string[]) {
  const nodes = new Map(components.map((node) => [node.id, node]))
  if (nodes.size !== components.length) throw new Error('Duplicate component IDs')
  const seen = new Set<string>()
  function visit(id: string, depth: number) {
    const node = nodes.get(id)
    if (!node) throw new Error(`Missing component: ${id}`)
    if (seen.has(id)) throw new Error(`Cycle or reused component: ${id}`)
    if (depth > 12) throw new Error('Tree depth exceeds 12')
    seen.add(id)
    if ('children' in node) node.children.forEach((child) => visit(child, depth + 1))
    if (node.component === 'Steps') {
      if (
        (node.navigation === 'tabs' && (node.nextLabel || node.backLabel)) ||
        (node.navigation === 'forward' && node.backLabel)
      ) {
        throw new Error('Remove unused navigation labels')
      }
      for (const label of [node.nextLabel, node.backLabel]) {
        if (label && !isGrounded(label, userTurns)) {
          throw new MissingSourceError(
            'Ungrounded navigation label. Omit it to use the built-in control.',
          )
        }
      }
    }
    if ('text' in node && !isGrounded(node.text, userTurns)) {
      throw new MissingSourceError(`Ungrounded text at ${id}. Copy exact user text or ask for it.`)
    }
    if ('options' in node) {
      if (new Set(node.options).size !== node.options.length)
        throw new Error(`Duplicate options at ${id}`)
      if (node.options.some((option) => !isGrounded(option, userTurns))) {
        throw new MissingSourceError(`Ungrounded option at ${id}. Ask for the exact options.`)
      }
    }
  }
  visit('root', 1)
  if (seen.size !== nodes.size) throw new Error('Every component must be reachable from root')
}

export function compileSurface(input: unknown, userTurns: readonly string[]): SurfaceMessages {
  const draft = DraftSchema.parse(input)
  validateTree(draft, userTurns)
  const surfaceId = 'canvas'
  const fields: Record<string, string | boolean | string[]> = {}
  const value: { fields: typeof fields; steps?: StepControls } = { fields }
  const components: UpdateComponentsMessage['updateComponents']['components'] = []
  for (const node of draft.components) {
    const { component, id } = node
    switch (node.component) {
      case 'Steps': {
        const { id, component, children, ...controls } = node
        value.steps = controls
        const tabs = children.map((child, index) => ({ title: String(index + 1), child }))
        components.push({ id, component: 'Tabs', tabs })
        break
      }
      case 'Card':
        components.push({ id, component, child: node.children[0] })
        break
      case 'Button': {
        // Generated IDs use a leading underscore, outside the draft namespace.
        const child = `_label_${id}`
        components.push(
          {
            id,
            component,
            child,
            variant: node.variant ?? 'primary',
            action: { event: { name: 'preview' } },
          },
          { id: child, component: 'Text', text: node.text },
        )
        break
      }
      case 'CheckBox':
      case 'ChoicePicker':
      case 'TextField': {
        const key = `field_${id}`
        const common = { id, component, label: node.text, value: { path: `/fields/${key}` } }
        if (node.component === 'CheckBox') {
          fields[key] = false
          components.push(common)
        } else if (node.component === 'ChoicePicker') {
          fields[key] = []
          const options = node.options.map((label, i) => ({ label, value: String(i) }))
          components.push({ ...common, options, variant: 'mutuallyExclusive' })
        } else {
          fields[key] = ''
          const variant = node.variant ?? 'shortText'
          if (variant === 'date' || variant === 'time') {
            components.push({
              ...common,
              component: 'DateTimeInput',
              enableDate: variant === 'date',
              enableTime: variant === 'time',
            })
          } else {
            components.push({ ...common, variant })
          }
        }
        break
      }
      default:
        components.push(node)
    }
  }
  const messages: SurfaceMessages = [
    { version: 'v0.9', createSurface: { surfaceId, catalogId: basicCatalog.id } },
    { version: 'v0.9', updateComponents: { surfaceId, components } },
    { version: 'v0.9', updateDataModel: { surfaceId, path: '/', value } },
  ]
  // Run the same protocol processor on the server before accepting a revision.
  const processor = new MessageProcessor([basicCatalog])
  try {
    processor.processMessages(messages)
    const surface = processor.model.surfacesMap.get(surfaceId)
    if (!surface) throw new Error('A2UI renderer could not create the surface')
    const resolver = new NodeResolver(surface)
    try {
      if (resolver.activeNodeCount !== components.length) {
        throw new Error('A2UI renderer could not resolve every component')
      }
    } finally {
      resolver.dispose()
    }
  } finally {
    processor.dispose()
  }
  return messages
}
