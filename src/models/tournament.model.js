const { Schema, model } = require('mongoose');

const tournamentSchema = new Schema(
  {
    name: { type: String, required: true },
    logo: { type: String },
    organizerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    format: { type: String, enum: ['T20', 'T15', 'T10', 'SORT-BOUNDARY'], default: 'SORT-BOUNDARY' },
    formatType: {
      type: String,
      enum: ["Knockout", "Round Robin", "League + Playoffs",
        "Double Elimination",
      ], default: 'Knockout'
    },
    maxTeams: { type: Number, min: 2, default: 16 },
    minSquadSize: { type: Number, min: 11, default: 11 },
    maxSquadSize: { type: Number, min: 11, default: 15 },
    startDate: { type: Date },
    endDate: { type: Date },
    registrationDeadline: { type: Date },
    venues: [{ type: Schema.Types.ObjectId, ref: 'Venue' }],
    rules: { type: String },
    winnerPrice: { type: Number, min: 0 },
    runnerPrice: { type: Number, min: 0 },
    status: {
      type: String,
      enum: ['draft', 'registration_open', 'ongoing', 'completed','upcoming'],
      default: 'draft',
    },
  },
  { timestamps: true }
);

module.exports = model('Tournament', tournamentSchema);
