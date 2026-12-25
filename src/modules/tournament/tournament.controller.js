// // tournament.controller.js
// const mongoose = require('mongoose');
// const apiResponse = require('../../utils/apiResponse');
// const catchAsync = require('../../utils/catchAsync');
// const ApiError = require('../../utils/apiError'); // adjust path/name if yours differs
// const { Tournament, TournamentSquad, Match } = require('../../models');

// const createTournament = catchAsync(async (req, res) => {
//     // req.body was already cleaned by createTournamentSchema (organizerId / status can't be forged)
//     const tournament = await Tournament.create({ ...req.body, organizerId: req.user.id });
//     apiResponse(res, 201, 'Tournament created', tournament);
// });

// const getTournament = catchAsync(async (req, res) => {
//     const filter = req.query.id
//         ? { _id: req.query.id, organizerId: req.user.id } // an organizer can only open their own here
//         : { organizerId: req.user.id };

//     const tournament = await Tournament.findOne(filter)
//         .populate('organizerId', 'name email')
//         .populate('venues', 'name city address');
//     if (!tournament) throw new ApiError(404, 'Tournament not found');
//     apiResponse(res, 200, 'Tournament fetched', tournament);
// });

// // allowed status moves (stops e.g. completed -> draft)
// const TRANSITIONS = {
//     draft: ['registration_open', 'upcoming'],
//     registration_open: ['draft', 'upcoming', 'ongoing'],
//     upcoming: ['registration_open', 'ongoing'],
//     ongoing: ['completed'],
//     completed: [],
// };

// const updateTournament = catchAsync(async (req, res) => {
//     const id = req.params.id || req.body.id; // PATCH /:id (new) or PATCH / with id in body (old UI)
//     const { id: _ignored, ...updates } = req.body;
//     if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Valid tournament id is required');

//     const current = await Tournament.findOne({ _id: id, organizerId: req.user.id });
//     if (!current) throw new ApiError(404, 'Tournament not found');

//     if (updates.status && updates.status !== current.status) {
//         if (!(TRANSITIONS[current.status] || []).includes(updates.status)) {
//             throw new ApiError(409, `Cannot move a tournament from ${current.status} to ${updates.status}`);
//         }
//     }
//     current.set(updates);
//     await current.save(); // runs schema validators
//     apiResponse(res, 200, 'Tournament updated', current);
// });

// const list = catchAsync(async (req, res) => {
//     const { status, format, search, page = 1, limit = 10 } = req.query;

//     const match = {};
//     if (status) match.status = status;
//     if (format) match.format = format;
//     if (search) match.name = { $regex: search, $options: 'i' };

//     const skip = (Number(page) - 1) * Number(limit);

//     const pipeline = [
//         { $match: match },
//         {
//             $lookup: {
//                 from: 'users',
//                 localField: 'organizerId',
//                 foreignField: '_id',
//                 as: 'organizer',
//             },
//         },
//         { $unwind: { path: '$organizer', preserveNullAndEmptyArrays: true } },
//         {
//             $lookup: {
//                 from: 'venues',
//                 localField: 'venues',
//                 foreignField: '_id',
//                 as: 'venues',
//             },
//         },
//         {
//             $lookup: {
//                 from: 'tournamentsquads',
//                 let: { tid: '$_id' },
//                 pipeline: [
//                     { $match: { $expr: { $eq: ['$tournamentId', '$$tid'] }, approvalStatus: 'approved' } },
//                     { $project: { _id: 1 } },
//                 ],
//                 as: 'teams',
//             },
//         },
//         {
//             $addFields: {
//                 venueCount: { $size: '$venues' },
//                 teamCount: { $size: { $ifNull: ['$teams', []] } },
//             },
//         },
//         {
//             $project: {
//                 name: 1,
//                 logo: 1,
//                 format: 1,
//                 formatType: 1,
//                 startDate: 1,
//                 endDate: 1,
//                 registrationDeadline: 1,
//                 status: 1,
//                 rules: 1,
//                 winnerPrice: 1,
//                 runnerPrice: 1,
//                 venues: { name: 1, city: 1, _id: 1 },
//                 maxTeams: 1,
//                 minSquadSize: 1,
//                 maxSquadSize: 1,
//                 venueCount: 1,
//                 teamCount: 1,
//                 createdAt: 1,
//                 updatedAt: 1,
//                 'organizer._id': 1,
//                 'organizer.name': 1,
//                 'organizer.email': 1,
//             },
//         },
//         { $sort: { createdAt: -1 } },
//         {
//             $facet: {
//                 data: [{ $skip: skip }, { $limit: Number(limit) }],
//                 totalCount: [{ $count: 'count' }],
//                 statusCounts: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
//                 participantTotal: [{ $group: { _id: null, total: { $sum: '$teamCount' } } }],
//             },
//         },
//     ];

//     const result = await Tournament.aggregate(pipeline);
//     const data = result[0].data;
//     const total = result[0].totalCount[0]?.count || 0;
//     const statusCounts = result[0].statusCounts.reduce((acc, s) => {
//         acc[s._id] = s.count;
//         return acc;
//     }, {});
//     const totalParticipants = result[0].participantTotal[0]?.total || 0;

//     apiResponse(res, 200, 'Tournaments fetched', {
//         tournaments: data,
//         pagination: {
//             total,
//             page: Number(page),
//             limit: Number(limit),
//             totalPages: Math.ceil(total / Number(limit)),
//         },
//         statusCounts,
//         totalParticipants,
//     });
// });
// const getById = catchAsync(async (req, res) => {
//     const { id } = req.params;
//     if (!mongoose.Types.ObjectId.isValid(id)) throw new ApiError(400, 'Invalid tournament id');

//     const tournament = await Tournament.findById(id)
//         .populate('organizerId', 'name email')
//         .populate('venues', 'name city');

//     if (!tournament) throw new ApiError(404, 'Tournament not found');

//     apiResponse(res, 200, 'Tournament fetched', tournament);
// });

// const deleteTournament = catchAsync(async (req, res) => {
//     const { id } = req.params;
//     if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid tournament id');

//     const tournament = await Tournament.findOne({ _id: id, organizerId: req.user.id });
//     if (!tournament) throw new ApiError(404, 'Tournament not found');

//     const [hasMatches, hasEntries] = await Promise.all([
//         Match.exists({ tournamentId: id }),
//         TournamentSquad.exists({ tournamentId: id, approvalStatus: { $in: ['pending', 'approved'] } }),
//     ]);
//     if (hasMatches || hasEntries) {
//         throw new ApiError(409, 'This tournament has team entries or matches. Cancel them first.');
//     }
//     await tournament.deleteOne();
//     await TournamentSquad.deleteMany({ tournamentId: id }); // only withdrawn / rejected entries are left
//     apiResponse(res, 200, 'Tournament deleted', { id });
// });

// module.exports = {
//     createTournament,
//     getTournament,
//     updateTournament,
//     deleteTournament,
//     list,
//     getById,
// };




// tournament.controller.js
const mongoose = require('mongoose');
const apiResponse = require('../../utils/apiResponse');
const catchAsync = require('../../utils/catchAsync');
const ApiError = require('../../utils/apiError'); // adjust path/name if yours differs
const { Tournament, TournamentSquad, Match } = require('../../models');

const createTournament = catchAsync(async (req, res) => {
    // req.body was already cleaned by createTournamentSchema (organizerId / status can't be forged)
    const tournament = await Tournament.create({ ...req.body, organizerId: req.user.id });
    apiResponse(res, 201, 'Tournament created', tournament);
});

const getTournament = catchAsync(async (req, res) => {
    const filter = req.query.id
        ? { _id: req.query.id, organizerId: req.user.id } // an organizer can only open their own here
        : { organizerId: req.user.id };

    const tournament = await Tournament.findOne(filter)
        .populate('organizerId', 'name email')
        .populate('venues', 'name city address');
    if (!tournament) throw new ApiError(404, 'Tournament not found');
    apiResponse(res, 200, 'Tournament fetched', tournament);
});

// allowed status moves (stops e.g. completed -> draft)
const TRANSITIONS = {
    draft: ['registration_open', 'upcoming'],
    registration_open: ['draft', 'upcoming', 'ongoing'],
    upcoming: ['registration_open', 'ongoing'],
    ongoing: ['completed'],
    completed: [],
};

const updateTournament = catchAsync(async (req, res) => {
    const id = req.params.id || req.body.id; // PATCH /:id (new) or PATCH / with id in body (old UI)
    const { id: _ignored, ...updates } = req.body;
    if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Valid tournament id is required');

    const current = await Tournament.findOne({ _id: id, organizerId: req.user.id });
    if (!current) throw new ApiError(404, 'Tournament not found');

    if (updates.status && updates.status !== current.status) {
        if (!(TRANSITIONS[current.status] || []).includes(updates.status)) {
            throw new ApiError(409, `Cannot move a tournament from ${current.status} to ${updates.status}`);
        }
    }
    current.set(updates);
    await current.save(); // runs schema validators
    apiResponse(res, 200, 'Tournament updated', current);
});

const list = catchAsync(async (req, res) => {
    const { status, format, search, page = 1, limit = 10 } = req.query;

    const match = {};
    if (status) match.status = status;
    if (format) match.format = format;
    if (search) match.name = { $regex: search, $options: 'i' };

    const skip = (Number(page) - 1) * Number(limit);

    const pipeline = [
        { $match: match },
        {
            $lookup: {
                from: 'users',
                localField: 'organizerId',
                foreignField: '_id',
                as: 'organizer',
            },
        },
        { $unwind: { path: '$organizer', preserveNullAndEmptyArrays: true } },
        {
            $lookup: {
                from: 'venues',
                localField: 'venues',
                foreignField: '_id',
                as: 'venues',
            },
        },
        {
            $lookup: {
                from: 'tournamentsquads',
                let: { tid: '$_id' },
                pipeline: [
                    { $match: { $expr: { $eq: ['$tournamentId', '$$tid'] }, approvalStatus: 'approved' } },
                    { $project: { _id: 1 } },
                ],
                as: 'teams',
            },
        },
        {
            $addFields: {
                venueCount: { $size: '$venues' },
                teamCount: { $size: { $ifNull: ['$teams', []] } },
            },
        },
        {
            $project: {
                name: 1,
                logo: 1,
                format: 1,
                formatType: 1,
                startDate: 1,
                endDate: 1,
                registrationDeadline: 1,
                status: 1,
                rules: 1,
                winnerPrice: 1,
                runnerPrice: 1,
                venues: { name: 1, city: 1, _id: 1 },
                maxTeams: 1,
                minSquadSize: 1,
                maxSquadSize: 1,
                venueCount: 1,
                teamCount: 1,
                createdAt: 1,
                updatedAt: 1,
                'organizer._id': 1,
                'organizer.name': 1,
                'organizer.email': 1,
            },
        },
        { $sort: { createdAt: -1 } },
        {
            $facet: {
                data: [{ $skip: skip }, { $limit: Number(limit) }],
                totalCount: [{ $count: 'count' }],
                statusCounts: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
                participantTotal: [{ $group: { _id: null, total: { $sum: '$teamCount' } } }],
            },
        },
    ];

    const result = await Tournament.aggregate(pipeline);
    const data = result[0].data;
    const total = result[0].totalCount[0]?.count || 0;
    const statusCounts = result[0].statusCounts.reduce((acc, s) => {
        acc[s._id] = s.count;
        return acc;
    }, {});
    const totalParticipants = result[0].participantTotal[0]?.total || 0;

    apiResponse(res, 200, 'Tournaments fetched', {
        tournaments: data,
        pagination: {
            total,
            page: Number(page),
            limit: Number(limit),
            totalPages: Math.ceil(total / Number(limit)),
        },
        statusCounts,
        totalParticipants,
    });
});
const getById = catchAsync(async (req, res) => {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) throw new ApiError(400, 'Invalid tournament id');

    const tournament = await Tournament.findById(id)
        .populate('organizerId', 'name email')
        // .populate('venues', 'name city');
        .populate('organizerId', 'name')

    if (!tournament) throw new ApiError(404, 'Tournament not found');

    apiResponse(res, 200, 'Tournament fetched', tournament);
});

const deleteTournament = catchAsync(async (req, res) => {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid tournament id');

    const tournament = await Tournament.findOne({ _id: id, organizerId: req.user.id });
    if (!tournament) throw new ApiError(404, 'Tournament not found');

    const [hasMatches, hasEntries] = await Promise.all([
        Match.exists({ tournamentId: id }),
        TournamentSquad.exists({ tournamentId: id, approvalStatus: { $in: ['pending', 'approved'] } }),
    ]);
    if (hasMatches || hasEntries) {
        throw new ApiError(409, 'This tournament has team entries or matches. Cancel them first.');
    }
    await tournament.deleteOne();
    await TournamentSquad.deleteMany({ tournamentId: id }); // only withdrawn / rejected entries are left
    apiResponse(res, 200, 'Tournament deleted', { id });
});

module.exports = {
    createTournament,
    getTournament,
    updateTournament,
    deleteTournament,
    list,
    getById,
};