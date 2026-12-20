const { Schema, model } = require('mongoose');

const joinRequestSchema = new Schema(
  {
    playerId: { type: Schema.Types.ObjectId, ref: 'Player', required: true },
    teamId: { type: Schema.Types.ObjectId, ref: 'Team', required: true },
    message: { type: String, trim: true, maxlength: 300 },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'cancelled'],
      default: 'pending',
    },
    decidedAt: { type: Date },
  },
  { timestamps: true }
);

// a player can have only ONE pending request per team
joinRequestSchema.index(
  { playerId: 1, teamId: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);

module.exports = model('JoinRequest', joinRequestSchema);
