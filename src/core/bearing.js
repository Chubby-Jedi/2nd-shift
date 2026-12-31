// Which way is it? North is up on the phone's map, which is -z in the world.
const TAU = Math.PI * 2;
export const wrap = (a) => a - TAU * Math.round(a / TAU);
/** Compass direction from one spot to another: 0 north, a quarter turn is east. */
export const bearing = (from, to) => Math.atan2(to.x - from.x, -(to.z - from.z));
/** Compass direction you're facing, from the player's yaw. */
export const heading = (yaw) => wrap(-yaw);
/** How far to turn to face it: negative is left. */
export const turnTo = (from, yaw, to) => wrap(bearing(from, to) - heading(yaw));
