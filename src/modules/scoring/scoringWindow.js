/*  A scorer can open a match for scoring from SCORING_OPEN_BEFORE_MINUTES before its start time
 *  (default 120 = two hours). Set it to -1 to switch the rule off (handy while testing).
 *  Once the toss is done the match is already open, so this only guards the first step.   */
const raw = process.env.SCORING_OPEN_BEFORE_MINUTES;
const OPEN_BEFORE_MIN = raw !== undefined && raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : 120;

const opensAt = (m) => new Date(new Date(m.scheduledAt).getTime() - Math.max(0, OPEN_BEFORE_MIN) * 60000);
const isOpen = (m) => OPEN_BEFORE_MIN < 0 || m.status !== 'scheduled' || Date.now() >= opensAt(m).getTime();

module.exports = { opensAt, isOpen, OPEN_BEFORE_MIN };