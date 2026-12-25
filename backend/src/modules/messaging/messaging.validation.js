const { z } = require('zod');

const conversationIdParamSchema = z
  .object({
    id: z.string().uuid('Invalid conversation ID'),
  })
  .strict();

const messagesQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

const sendMessageSchema = z
  .object({
    body: z
      .string({ required_error: 'Message body is required' })
      .trim()
      .min(1, 'Message cannot be empty')
      .max(2000, 'Message must be at most 2000 characters'),
  })
  .strict();

module.exports = {
  conversationIdParamSchema,
  messagesQuerySchema,
  sendMessageSchema,
};

