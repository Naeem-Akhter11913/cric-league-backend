const { Schema, model } = require('mongoose');

// A player <-> group link that is still waiting for an answer.
// "Group" = the people who belong to one captain or one organizer (the owner is a User).
const groupRequestSchema = new Schema(
  {
    playerId: { type: Schema.Types.ObjectId, ref: 'Player', required: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true }, // captain or organizer
    // 'player' = the player asked to join (the owner decides)
    // 'owner'  = the owner invited the player (the player decides)
    initiatedBy: { type: String, enum: ['player', 'owner'], required: true },
    message: { type: String, trim: true, maxlength: 300 },
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'cancelled'], default: 'pending' },
    decidedAt: { type: Date },
  },
  { timestamps: true }
);

// only ONE pending item between the same player and the same owner
groupRequestSchema.index(
  { playerId: 1, ownerId: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);

module.exports = model('GroupRequest', groupRequestSchema);