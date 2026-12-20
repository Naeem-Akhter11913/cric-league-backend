const { z } = require('zod');
const { SELF_REGISTER_ROLES } = require('../../utils/constants');

const registerSchema = z.object({
  body: z
    .object({
      name: z.string().trim().min(2),
      email: z.string().trim().toLowerCase().email(),
      password: z.string().min(6),
      phone: z.string().trim().optional(),
      // only these three can be chosen by the person; anything else is rejected
      role: z.enum(SELF_REGISTER_ROLES, { errorMap: () => ({ message: 'role must be player, team or organizer' }) }),
    })
   // unknown keys (status, refreshTokens ...) are dropped by zod; validate() replaces req.body with the clean copy
});

const loginSchema = z.object({
  body: z.object({
    email: z.string().trim().toLowerCase().email(),
    password: z.string().min(1),
  }),
});

module.exports = { registerSchema, loginSchema };
