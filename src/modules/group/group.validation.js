const { z } = require('zod');

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid id');
const message = z.string().trim().max(300).optional();

const requestSchema = z.object({ body: z.object({ ownerId: objectId, message }) });   // player -> owner
const inviteSchema = z.object({ body: z.object({ playerId: objectId, message }) });   // owner  -> player
const idParam = z.object({ params: z.object({ id: objectId }) });
const playerParam = z.object({ params: z.object({ playerId: objectId }) });

module.exports = { requestSchema, inviteSchema, idParam, playerParam };