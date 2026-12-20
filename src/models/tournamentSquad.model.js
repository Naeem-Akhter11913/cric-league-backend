const { Schema, model } = require('mongoose');

// A team's ENTRY into a tournament (what the captain submits, the organizer approves).
const tournamentSquadSchema = new Schema(
  {
    tournamentId: { type: Schema.Types.ObjectId, ref: 'Tournament', required: true },
    teamId: { type: Schema.Types.ObjectId, ref: 'Team', required: true },
    registeredBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    // squad snapshot for THIS tournament (subset of the team roster)
    players: [{ type: Schema.Types.ObjectId, ref: 'Player' }],
    approvalStatus: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'withdrawn'],
      default: 'pending',
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    rejectionReason: { type: String, trim: true },
  },
  { timestamps: true }
);

tournamentSquadSchema.index({ tournamentId: 1, teamId: 1 }, { unique: true });

module.exports = model('TournamentSquad', tournamentSquadSchema);
