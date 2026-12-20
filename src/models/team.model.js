const { Schema, model } = require('mongoose');

const teamSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    logoUrl: { type: String },
    // The captain's USER id. One captain owns exactly one team.
    managerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    homeVenue: { type: Schema.Types.ObjectId, ref: 'Venue', default: null },
    // THE roster. Single source of truth (TeamPlayer is no longer used).
    // Only changed through membership.service.js so Player.currentTeam stays in sync.
    players: [{ type: Schema.Types.ObjectId, ref: 'Player' }],
    status: { type: String, enum: ['active', 'inactive', 'blocked'], default: 'active' },
  },
  { timestamps: true }
);

teamSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

module.exports = model('Team', teamSchema);
