const { z } = require('zod');

// Only these fields can be edited by the player. verified / status / currentTeam / userId
// are NOT here, so a player can no longer promote or move themselves.
const updateProfileSchema = z.object({
  body: z
    .object({
      personalInfo: z
        .object({
          dob: z.coerce.date().optional(),
          gender: z.string().trim().max(20).optional(),
          city: z.string().trim().max(60).optional(),
          country: z.string().trim().max(60).optional(),
        })
        .strict()
        .optional(),
      battingStyle: z.enum(['right_hand', 'left_hand']).optional(),
      bowlingStyle: z.string().trim().max(60).optional(),
      playerType: z.enum(['batter', 'bowler', 'all_rounder', 'wicket_keeper']).optional(),
      isWicketKeeper: z.boolean().optional(),
      availability: z.enum(['Available', 'Injured', 'Unavailable', 'Rested', 'Retired']).optional(),
    })
    .strict(),
});

module.exports = { updateProfileSchema };
