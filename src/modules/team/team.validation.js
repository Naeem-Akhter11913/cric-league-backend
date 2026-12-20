const { z } = require('zod');
const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid id');

const createTeamSchema = z.object({
  body: z
    .object({
      name: z.string().trim().min(2).max(60),
      logoUrl: z.string().trim().url().optional(),
      homeVenue: objectId.nullable().optional(),
    })
    .strict(), // managerId / players / status can NOT be sent by the client
});
const updateTeamSchema = z.object({ body: createTeamSchema.shape.body.partial().strict() });

module.exports = { createTeamSchema, updateTeamSchema };
