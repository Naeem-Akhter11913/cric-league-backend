// const { z } = require('zod');
// const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid id');

// const base = z
//   .object({
//     name: z.string().trim().min(2).max(100),
//     logo: z.string().trim().optional(),
//     format: z.enum(['T20', 'T15', 'T10', 'SORT-BOUNDARY']),
//     formatType: z.enum(['Knockout', 'Round Robin', 'League + Playoffs', 'Double Elimination']),
//     startDate: z.coerce.date(),
//     endDate: z.coerce.date(),
//     registrationDeadline: z.coerce.date(),
//     venues: z.array(objectId).max(50),
//     rules: z.string().trim().max(5000),
//     winnerPrice: z.coerce.number().min(0),
//     runnerPrice: z.coerce.number().min(0),
//     maxTeams: z.coerce.number().int().min(2).max(64),
//     minSquadSize: z.coerce.number().int().min(11).max(25),
//     maxSquadSize: z.coerce.number().int().min(11).max(25),
//     status: z.enum(['draft', 'registration_open', 'upcoming', 'ongoing', 'completed']),
//   });

// const datesOk = (b) =>
//   (!b.registrationDeadline || !b.startDate || b.registrationDeadline <= b.startDate) &&
//   (!b.startDate || !b.endDate || b.startDate <= b.endDate) &&
//   (!b.minSquadSize || !b.maxSquadSize || b.minSquadSize <= b.maxSquadSize);
// const datesMsg = { message: 'registrationDeadline <= startDate <= endDate and minSquadSize <= maxSquadSize' };

// // status is NOT accepted on create: a new tournament always starts as "draft"
// const createTournamentSchema = z.object({
//   body: base.omit({ status: true }).partial({ logo: true, venues: true, rules: true, winnerPrice: true, runnerPrice: true, maxTeams: true, minSquadSize: true, maxSquadSize: true, formatType: true, format: true }).refine(datesOk, datesMsg),
// });
// const updateTournamentSchema = z.object({
//   body: base.partial().extend({ id: objectId.optional() }).refine(datesOk, datesMsg),
// });

// const registerTeamSchema = z.object({
//   params: z.object({ id: objectId }),
//   body: z.object({ players: z.array(objectId).min(1) }).strict(),
// });
// const reviewSchema = z.object({
//   params: z.object({ id: objectId, entryId: objectId }),
//   body: z.object({ action: z.enum(['approve', 'reject']), reason: z.string().trim().max(300).optional() }).strict(),
// });
// const idParam = z.object({ params: z.object({ id: objectId }) });

// module.exports = { createTournamentSchema, updateTournamentSchema, registerTeamSchema, reviewSchema, idParam };

const { z } = require('zod');
const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid id');

const base = z
  .object({
    name: z.string().trim().min(2).max(100),
    logo: z.string().trim().optional(),
    format: z.enum(['T20', 'T15', 'T10', 'SORT-BOUNDARY']),
    formatType: z.enum(['Knockout', 'Round Robin', 'League + Playoffs', 'Double Elimination']),
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
    registrationDeadline: z.coerce.date(),
    venues: z.array(objectId).max(50),
    rules: z.string().trim().max(5000),
    winnerPrice: z.coerce.number().min(0),
    runnerPrice: z.coerce.number().min(0),
    maxTeams: z.coerce.number().int().min(2).max(64),
    minSquadSize: z.coerce.number().int().min(11).max(25),
    maxSquadSize: z.coerce.number().int().min(11).max(25),
    status: z.enum(['draft', 'registration_open', 'upcoming', 'ongoing', 'completed']),
  });

const datesOk = (b) =>
  (!b.registrationDeadline || !b.startDate || b.registrationDeadline <= b.startDate) &&
  (!b.startDate || !b.endDate || b.startDate <= b.endDate) &&
  (!b.minSquadSize || !b.maxSquadSize || b.minSquadSize <= b.maxSquadSize);
const datesMsg = { message: 'registrationDeadline <= startDate <= endDate and minSquadSize <= maxSquadSize' };

// status is NOT accepted on create: a new tournament always starts as "draft"
const createTournamentSchema = z.object({
  body: base.extend({ status: z.preprocess((v) => (typeof v === 'string' ? v.trim().toLowerCase().replace(/\s+/g, '_') : v), z.enum(['draft', 'registration_open'])).optional() }).partial({ logo: true, venues: true, rules: true, winnerPrice: true, runnerPrice: true, maxTeams: true, minSquadSize: true, maxSquadSize: true, formatType: true, format: true }).refine(datesOk, datesMsg),
});
const updateTournamentSchema = z.object({
  body: base.partial().extend({ id: objectId.optional() }).refine(datesOk, datesMsg),
});

const registerTeamSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({ players: z.array(objectId).min(1) }).strict(),
});
const reviewSchema = z.object({
  params: z.object({ id: objectId, entryId: objectId }),
  body: z.object({ action: z.enum(['approve', 'reject']), reason: z.string().trim().max(300).optional() }).strict(),
});
const idParam = z.object({ params: z.object({ id: objectId }) });

module.exports = { createTournamentSchema, updateTournamentSchema, registerTeamSchema, reviewSchema, idParam };
