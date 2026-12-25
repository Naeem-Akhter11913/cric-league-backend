const { z } = require('zod');
const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid id');

const createTeamSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(60),
    logoUrl: z.string().trim().url().optional(),
    players: z.array(objectId).max(25).optional(), // optional starting squad (must be group members)
  }),
});
const updateTeamSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({
    name: z.string().trim().min(2).max(60).optional(),
    logoUrl: z.string().trim().url().optional(),
    status: z.enum(['active', 'inactive']).optional(),
  }),
});
const setPlayersSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({ players: z.array(objectId).max(25) }),
});
const idParam = z.object({ params: z.object({ id: objectId }) });

module.exports = { createTeamSchema, updateTeamSchema, setPlayersSchema, idParam };