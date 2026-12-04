/**
 * The creature's joints, as the shake (`twitch.ts`) moves them and the skeleton (`creatureSkeleton.ts`) poses them: their names, a joint's
 * turn, and the head's shift. Its own file so that the shake can read the skeleton's shape and the skeleton the joints, with neither
 * importing the other's.
 */

/** The joints, each turning the segment it names and everything that hangs from it. */
export const JOINTS = [
  "head", "neck", "chest", "arm.upper.left", "arm.upper.right", "arm.lower.left", "arm.lower.right", "hand.left", "hand.right",
  "thigh.left", "thigh.right", "shin.left", "shin.right",
] as const;
export type Joint = (typeof JOINTS)[number];

/** A joint's turn from rest, radians: about the creature's up (`yaw`), its right (`pitch`, forward and down) and its facing (`roll`). */
export type JointAngle = { yaw: number; pitch: number; roll: number };
export type JointAngles = Readonly<Record<Joint, JointAngle>>;
/** How far the head is moved from its place, metres, in the creature's own frame: x across it, y up, z ahead. */
export type HeadShift = { x: number; y: number; z: number };

/** Every joint at rest. */
export function restAngles(): JointAngles {
  return Object.fromEntries(JOINTS.map((j) => [j, { yaw: 0, pitch: 0, roll: 0 }])) as Record<Joint, JointAngle>;
}
