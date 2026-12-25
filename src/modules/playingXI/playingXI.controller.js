const mongoose = require('mongoose');
const { PlayingXI, Team, Tournament, TournamentSquad } = require('../../models');
const apiResponse = require('../../utils/apiResponse');
const catchAsync = require('../../utils/catchAsync');

const MAX_SUBS = 4;

// Which teams may this user touch?
//  team      -> only the team they captain
//  organizer -> teams with an APPROVED entry in one of their tournaments
// Which teams may this user touch?
//  captain   -> all teams they own
//  organizer -> all teams they own + teams with an APPROVED entry in one of their tournaments
async function allowedTeamIds(user) {
    const own = await Team.find({ managerId: user.id }).distinct('_id');
    if (user.role !== 'organizer') return own.map(String);
    const tIds = await Tournament.find({ organizerId: user.id }).distinct('_id');
    const entered = await TournamentSquad.find({ tournamentId: { $in: tIds }, approvalStatus: 'approved' }).distinct('teamId');
    return [...new Set([...own, ...entered].map(String))];
}
const canUse = async (user, teamId) => mongoose.isValidObjectId(teamId) && (await allowedTeamIds(user)).includes(String(teamId));

const get = catchAsync(async (req, res) => {
    const { teamId, format = 'T20', matchId } = req.query;
    if (!teamId) return apiResponse(res, 400, 'teamId is required');
    if (!(await canUse(req.user, teamId))) return apiResponse(res, 403, 'You cannot access this team');
    const xi = await PlayingXI.findOne({ teamId, format, matchId: matchId || null }).lean();
    apiResponse(res, 200, 'Playing XI fetched', xi); // null when none saved yet
});

const save = catchAsync(async (req, res) => {
    const { teamId, format = 'T20', matchId = null, players = [], substitutes = [], captain, viceCaptain } = req.body;

    if (!(await canUse(req.user, teamId))) return apiResponse(res, 403, 'You cannot manage this team');
    const team = await Team.findById(teamId).select('players');
    if (!team) return apiResponse(res, 404, 'Team not found');

    const teamPlayers = new Set(team.players.map(String));
    const xi = players.map(String);
    const subs = substitutes.map(String);

    if (xi.length !== 11 || new Set(xi).size !== 11)
        return apiResponse(res, 400, 'Playing XI must have exactly 11 different players');
    if (subs.length > MAX_SUBS)
        return apiResponse(res, 400, `Maximum ${MAX_SUBS} substitutes allowed`);
    if (![...xi, ...subs].every((id) => teamPlayers.has(id)))
        return apiResponse(res, 400, 'All players must belong to the selected team');
    if (subs.some((id) => xi.includes(id)))
        return apiResponse(res, 400, 'A player cannot be in both the XI and the substitutes');
    if (!xi.includes(String(captain)) || !xi.includes(String(viceCaptain)) || String(captain) === String(viceCaptain))
        return apiResponse(res, 400, 'Captain and vice captain must be two different players from the XI');

    const saved = await PlayingXI.findOneAndUpdate(
        { teamId, format, matchId },
        { $set: { players: xi, substitutes: subs, captain, viceCaptain, createdBy: req.user.id } },
        { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true }
    );
    apiResponse(res, 200, 'Playing XI saved', saved);
});


const list = catchAsync(async (req, res) => {
    const { page = 1, limit = 10, teamId, format } = req.query;
    const allowed = await allowedTeamIds(req.user);
    const filter = { teamId: { $in: allowed } };
    if (teamId) filter.teamId = allowed.includes(String(teamId)) ? teamId : { $in: [] };
    if (format) filter.format = format;

    const playerName = { path: 'userId', select: 'name' };

    const [items, total] = await Promise.all([
        PlayingXI.find(filter)
            .populate('teamId', 'name logoUrl')
            .populate({ path: 'captain', select: 'userId', populate: playerName })
            .populate({ path: 'viceCaptain', select: 'userId', populate: playerName })
            .sort({ updatedAt: -1 })
            .skip((Number(page) - 1) * Number(limit))
            .limit(Number(limit))
            .lean(),
        PlayingXI.countDocuments(filter),
    ]);

    apiResponse(res, 200, 'Playing XIs fetched', { items, total, page: Number(page), limit: Number(limit) });
});

const remove = catchAsync(async (req, res) => {
    const xi = await PlayingXI.findById(req.params.id);
    if (!xi) return apiResponse(res, 404, 'Playing XI not found');
    if (!(await canUse(req.user, xi.teamId))) return apiResponse(res, 403, 'You cannot manage this team');
    await xi.deleteOne();
    apiResponse(res, 200, 'Playing XI deleted');
});

module.exports = { get, save, list, remove };
