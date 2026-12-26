const { Schema, model } = require('mongoose');

const playerSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    // The team the player is in right now (null = free agent). One team at a time.
    currentTeam: { type: Schema.Types.ObjectId, ref: 'Team', default: null, index: true },
    // legacy: set when an organizer created the player by e-mail (organizer module)
    // The GROUP the player belongs to = the user id of ONE captain or organizer (null = outsider).
    forPlayer: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    personalInfo: { dob: Date, gender: String, city: String, country: String },
    battingStyle: { type: String, enum: ['right_hand', 'left_hand'], default:"left_hand" },
    bowlingStyle: { type: String },
    playerType: { type: String, enum: ['batter', 'bowler', 'all_rounder', 'wicket_keeper'], default: 'batter' },
    isWicketKeeper: { type: Boolean, default: false },
    verified: { type: Boolean, default: false },
    status: { type: String, enum: ['active', 'suspended'], default: 'active' },
    availability: {
      type: String,
      enum: ['Available', 'Injured', 'Unavailable', 'Rested', 'Retired'],
      default: 'Available',
    },
  },
  { timestamps: true }
);

module.exports = model('Player', playerSchema);
