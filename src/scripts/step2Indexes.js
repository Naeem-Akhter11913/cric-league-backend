/* Run ONCE after deploying step 2:   node src/scripts/step2Indexes.js
   1. drops the old Team indexes (unique managerId, unique name): they stop an owner from having several teams
   2. creates the new (managerId + name) index
   3. players already in an old team squad become members of that team owner's group     */
require('dotenv').config();
const mongoose = require('mongoose');
const env = require('../config/env');

(async () => {
  await mongoose.connect(env.mongoUri);
  const { Team } = require('../models');
  const teams = mongoose.connection.collection('teams');
  const players = mongoose.connection.collection('players');

  for (const name of ['managerId_1', 'name_1']) {
    try {
      await teams.dropIndex(name);
      console.log('dropped index', name);
    } catch (e) {
      console.log('skipped', name, '-', e.codeName || e.message);
    }
  }
  await Team.syncIndexes();
  console.log('teams indexes now:', (await teams.indexes()).map((i) => i.name).join(', '));

  let adopted = 0;
  const conflicts = [];
  for await (const team of teams.find({})) {
    for (const pid of team.players || []) {
      const r = await players.updateOne({ _id: pid, forPlayer: null }, { $set: { forPlayer: team.managerId } });
      adopted += r.modifiedCount;
      if (!r.matchedCount) {
        const p = await players.findOne({ _id: pid }, { projection: { forPlayer: 1 } });
        if (p && String(p.forPlayer) !== String(team.managerId)) conflicts.push({ team: team.name, player: String(pid) });
      }
    }
  }
  console.log('players added to their team owner\'s group:', adopted);
  if (conflicts.length) console.warn('These players are in ANOTHER owner\'s group but sit in this squad; remove them by hand:', JSON.stringify(conflicts));

  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });