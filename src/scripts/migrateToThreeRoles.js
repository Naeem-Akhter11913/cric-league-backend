// /* One-time migration:  node src/scripts/migrateToThreeRoles.js
//    1. users.role  team_manager -> team
//    2. Player.currentTeam is filled from the old Team.players arrays
//    3. old TeamPlayer rows are merged into Team.players (then the collection is left alone)
//    4. reports teams that share a managerId (must be one team per captain) */
// require('dotenv').config();
// const mongoose = require('mongoose');
// const env = require('../config/env');

// (async () => {
//   await mongoose.connect(env.mongoUri);
//   const db = mongoose.connection.db;

//   const r1 = await db.collection('users').updateMany({ role: 'team_manager' }, { $set: { role: 'team' } });
//   console.log('users team_manager -> team:', r1.modifiedCount);

//   const legacy = db.collection('teamplayers');
//   if ((await db.listCollections({ name: 'teamplayers' }).toArray()).length) {
//     for await (const row of legacy.find({ status: 'active' })) {
//       await db.collection('teams').updateOne({ _id: row.teamId }, { $addToSet: { players: row.playerId } });
//     }
//     console.log('merged teamplayers into teams.players');
//   }

//   let linked = 0;
//   for await (const team of db.collection('teams').find({})) {
//     for (const pid of team.players || []) {
//       const r = await db.collection('players').updateOne({ _id: pid, currentTeam: { $in: [null, undefined] } }, { $set: { currentTeam: team._id } });
//       linked += r.modifiedCount;
//     }
//   }
//   console.log('players linked to their team:', linked);

//   const dup = await db.collection('teams').aggregate([{ $group: { _id: '$managerId', n: { $sum: 1 }, names: { $push: '$name' } } }, { $match: { n: { $gt: 1 } } }]).toArray();
//   if (dup.length) console.warn('FIX BY HAND (one team per captain is now enforced):', JSON.stringify(dup));

//   await mongoose.disconnect();
// })().catch((e) => { console.error(e); process.exit(1); });
