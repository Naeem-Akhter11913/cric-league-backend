const { Schema, model } = require('mongoose');

const teamSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    logoUrl: { type: String },
    // The OWNER of the team = the captain or the organizer who created it (a User id).
    // One owner can have many teams. Teams are private to the owner's group.
    managerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    homeVenue: { type: Schema.Types.ObjectId, ref: 'Venue', default: null },
    // This team's squad. Every player here must be a member of the owner's group
    // (Player.forPlayer === managerId). Changed only through PUT /teams/:id/players.
    players: [{ type: Schema.Types.ObjectId, ref: 'Player' }],
    status: { type: String, enum: ['active', 'inactive', 'blocked'], default: 'active' },
  },
  { timestamps: true }
);

// team names only have to be unique inside ONE owner's group (not globally)
teamSchema.index({ managerId: 1, name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

module.exports = model('Team', teamSchema);