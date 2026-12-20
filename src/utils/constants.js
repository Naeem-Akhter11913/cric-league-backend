const ROLES = {
  SUPER_ADMIN: 'super_admin',
  ORGANIZER: 'organizer',
  TEAM: 'team', // the captain: owns one team and registers it into tournaments
  PLAYER: 'player',
  SCORER: 'scorer',
};

const MATCH_STATUS = {
  SCHEDULED: 'scheduled',
  TOSS_DONE: 'toss_done',
  LIVE: 'live',
  INNINGS_BREAK: 'innings_break',
  COMPLETED: 'completed',
  ABANDONED: 'abandoned',
};

const BALL_EXTRA_TYPES = {
  WIDE: 'wide',
  NO_BALL: 'no_ball',
  BYE: 'bye',
  LEG_BYE: 'leg_bye',
};

const WICKET_TYPES = {
  BOWLED: 'bowled',
  CAUGHT: 'caught',
  LBW: 'lbw',
  RUN_OUT: 'run_out',
  STUMPED: 'stumped',
  HIT_WICKET: 'hit_wicket',
  OTHER: 'other',
};

// Roles a person may pick for themselves at sign-up. super_admin / scorer are never self-service.
const SELF_REGISTER_ROLES = [ROLES.PLAYER, ROLES.TEAM, ROLES.ORGANIZER];

module.exports = { SELF_REGISTER_ROLES, ROLES, MATCH_STATUS, BALL_EXTRA_TYPES, WICKET_TYPES };
