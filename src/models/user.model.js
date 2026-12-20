const { Schema, model } = require('mongoose');

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    passwordHash: { type: String, required: true, select: false },
    // player    : registers individually and can ask to join any team
    // team      : the captain - owns one team and enters it into tournaments
    // organizer : creates and runs tournaments, approves team entries
    // (super_admin and scorer exist for the scoring module; they are never self-registered)
    role: {
      type: String,
      enum: ['super_admin', 'organizer', 'team', 'player', 'scorer'],
      required: true,
      default: 'player',
    },
    status: { type: String, enum: ['pending', 'approved', 'suspended'], default: 'approved' },
    avatarUrl: { type: String },
    refreshTokens: { type: [String], select: false, default: [] },
  },
  { timestamps: true }
);

module.exports = model('User', userSchema);
