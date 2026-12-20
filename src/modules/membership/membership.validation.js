const { z } = require('zod');

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid id');

const createRequestSchema = z.object({
  body: z.object({ teamId: objectId, message: z.string().trim().max(300).optional() }).strict(),
});
const idParamSchema = z.object({ params: z.object({ id: objectId }) });
const playerParamSchema = z.object({ params: z.object({ playerId: objectId }) });

module.exports = { createRequestSchema, idParamSchema, playerParamSchema };
