import { z } from 'zod'

// The wire format is shared by new responses and saved chats.
// The agent alone decides when to ask and what the options mean.
const text = z
  .string()
  .max(8000)
  .refine((value) => !!value.trim())
export const QuestionSchema = z.strictObject({
  question: text,
  options: z.array(text).max(12),
  multiple: z.boolean().optional(),
})
export type Question = z.infer<typeof QuestionSchema>
