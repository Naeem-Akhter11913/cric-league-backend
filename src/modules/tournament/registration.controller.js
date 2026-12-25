// Team entries: the owner (captain / organizer) enters ONE OF THEIR TEAMS, the organizer approves or rejects.
const { Tournament, TournamentSquad, Team, Match } = require('../../models');
const catchAsync = require('../../utils/catchAsync');
const apiResponse = require('../../utils/apiResponse');
const ApiError = require('../../utils/apiError');
const { ROLES } = require('../../utils/constants');

const approvedCount = (tournamentId) => TournamentSquad.countDocuments({ tournamentId, approvalStatus: 'approved' });

const myTeamOrThrow = async (userId, teamId) => {
  const team = await Team.findOne({ _id: teamId, managerId: userId });
  if (!team) throw new ApiError(404, 'Team not found');
  return team;
};

/* --------------------- OWNER (captain or organizer) --------------------- */

// POST /tournaments/:id/register   { teamId, players: [playerId, ...] }
//  captain   : any tournament that is open for registration -> waits for the organizer's approval
//  organizer : ONLY their own tournaments -> approved at once
const registerMyTeam = catchAsync(async (req, res) => {
  const tournament = await Tournament.findById(req.params.id);
  if (!tournament) throw new ApiError(404, 'Tournament not found');

  const isOrganizer = req.user.role === ROLES.ORGANIZER;
  if (isOrganizer) {
    if (String(tournament.organizerId) !== String(req.user.id)) {
      throw new ApiError(403, 'Organizers can only enter their own teams in their own tournaments');
    }
    if (!['draft', 'registration_open', 'upcoming'].includes(tournament.status)) {
      throw new ApiError(409, 'This tournament has already started');
    }
  } else {
    if (tournament.status !== 'registration_open') throw new ApiError(409, 'Registration is not open for this tournament');
    if (tournament.registrationDeadline && tournament.registrationDeadline < new Date()) {
      throw new ApiError(409, 'The registration deadline has passed');
    }
  }

  const team = await myTeamOrThrow(req.user.id, req.body.teamId);
  if (team.status !== 'active') throw new ApiError(403, 'This team is not active');

  const picked = [...new Set(req.body.players)];
  const roster = new Set(team.players.map(String));
  if (!picked.every((id) => roster.has(id))) throw new ApiError(400, 'Every selected player must be in this team');
  if (picked.length < tournament.minSquadSize || picked.length > tournament.maxSquadSize) {
    throw new ApiError(400, `Squad must have ${tournament.minSquadSize} to ${tournament.maxSquadSize} players`);
  }

  const existing = await TournamentSquad.findOne({ tournamentId: tournament._id, teamId: team._id });
  if (existing && ['pending', 'approved'].includes(existing.approvalStatus)) {
    throw new ApiError(409, `This team is already ${existing.approvalStatus} for this tournament`);
  }
  if (isOrganizer && (await approvedCount(tournament._id)) >= tournament.maxTeams) {
    throw new ApiError(409, `This tournament already has ${tournament.maxTeams} approved teams`);
  }

  const entry = existing || new TournamentSquad({ tournamentId: tournament._id, teamId: team._id });
  entry.set({
    players: picked,
    registeredBy: req.user.id,
    approvalStatus: isOrganizer ? 'approved' : 'pending',
    reviewedBy: isOrganizer ? req.user.id : undefined,
    reviewedAt: isOrganizer ? new Date() : undefined,
    rejectionReason: undefined,
  });
  await entry.save();
  apiResponse(res, 201, isOrganizer ? 'Team added to your tournament' : 'Registration submitted. Waiting for the organizer.', entry);
});

// DELETE /tournaments/:id/register?teamId=...   (withdraw)
const withdrawMyTeam = catchAsync(async (req, res) => {
  const team = await myTeamOrThrow(req.user.id, req.query.teamId);
  const tournament = await Tournament.findById(req.params.id).select('status');
  if (!tournament) throw new ApiError(404, 'Tournament not found');
  if (['ongoing', 'completed'].includes(tournament.status)) throw new ApiError(409, 'You cannot withdraw from a tournament that has started');

  const hasMatch = await Match.exists({
    tournamentId: tournament._id,
    $or: [{ teamA: team._id }, { teamB: team._id }],
    status: { $nin: ['cancelled', 'abandoned'] },
  });
  if (hasMatch) throw new ApiError(409, 'Matches are already scheduled for this team. Ask the organizer to cancel them first.');

  const entry = await TournamentSquad.findOneAndUpdate(
    { tournamentId: tournament._id, teamId: team._id, approvalStatus: { $in: ['pending', 'approved'] } },
    { $set: { approvalStatus: 'withdrawn' } },
    { new: true }
  );
  if (!entry) throw new ApiError(404, 'No active registration found for this team');
  apiResponse(res, 200, 'Registration withdrawn', entry);
});

// GET /tournaments/my-registrations   -> entries of ALL my teams
const myRegistrations = catchAsync(async (req, res) => {
  const teamIds = await Team.find({ managerId: req.user.id }).distinct('_id');
  const items = await TournamentSquad.find({ teamId: { $in: teamIds } })
    .populate('tournamentId', 'name logo status startDate registrationDeadline')
    .populate('teamId', 'name logoUrl')
    .sort({ createdAt: -1 })
    .lean();
  apiResponse(res, 200, 'My registrations', items);
});

/* ----------------------------- ORGANIZER ----------------------------- */

const ownTournament = async (id, organizerId) => {
  const t = await Tournament.findOne({ _id: id, organizerId });
  if (!t) throw new ApiError(404, 'Tournament not found');
  return t;
};

// GET /tournaments/:id/registrations?status=pending
const listRegistrations = catchAsync(async (req, res) => {
  const t = await ownTournament(req.params.id, req.user.id);
  const filter = { tournamentId: t._id };
  if (req.query.status) filter.approvalStatus = req.query.status;
  const items = await TournamentSquad.find(filter)
    .populate('teamId', 'name logoUrl')
    .populate('registeredBy', 'name email phone')
    .sort({ createdAt: -1 })
    .lean();
  apiResponse(res, 200, 'Registrations', { items, approved: await approvedCount(t._id), maxTeams: t.maxTeams });
});

// PATCH /tournaments/:id/registrations/:entryId   { action: 'approve' | 'reject', reason? }
const reviewRegistration = catchAsync(async (req, res) => {
  const t = await ownTournament(req.params.id, req.user.id);
  const { action, reason } = req.body;

  if (action === 'approve' && (await approvedCount(t._id)) >= t.maxTeams) {
    throw new ApiError(409, `This tournament already has ${t.maxTeams} approved teams`);
  }
  const entry = await TournamentSquad.findOneAndUpdate(
    { _id: req.params.entryId, tournamentId: t._id, approvalStatus: 'pending' },
    {
      $set: {
        approvalStatus: action === 'approve' ? 'approved' : 'rejected',
        reviewedBy: req.user.id,
        reviewedAt: new Date(),
        rejectionReason: action === 'reject' ? reason : undefined,
      },
    },
    { new: true }
  );
  if (!entry) throw new ApiError(404, 'Pending registration not found');
  apiResponse(res, 200, action === 'approve' ? 'Team approved' : 'Team rejected', entry);
});

module.exports = { registerMyTeam, withdrawMyTeam, myRegistrations, listRegistrations, reviewRegistration };