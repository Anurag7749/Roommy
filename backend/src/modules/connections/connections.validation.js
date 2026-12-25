const { z } = require('zod');

const connectionIdParamSchema = z
  .object({
    id: z.string().uuid('Invalid connection ID'),
  })
  .strict();

const createConnectionSchema = z
  .object({
    recipientId: z.string().uuid('Invalid recipient ID'),
  })
  .strict();

const contactConsentSchema = z
  .object({
    fieldType: z.enum(['EMAIL', 'PHONE']),
    consentStatus: z.enum(['GRANTED', 'REVOKED']),
  })
  .strict();

module.exports = {
  connectionIdParamSchema,
  createConnectionSchema,
  contactConsentSchema,
};

