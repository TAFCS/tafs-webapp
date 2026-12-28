/**
 * TAFSD-875: the one super admin above the others (muhammad.hassan.mirza), by
 * login id because a username can be renamed. Only they may delete, or sign in
 * as, another super admin, and only they may change their own account. The API
 * enforces this (tafs-backend src/common/auth/super-admin.ts); this only
 * decides which buttons show.
 */
export const TOP_ADMIN_ID = "a05df842-daa3-4a3e-ab4f-e848b543bed6";

/** False when `targetId` is the top admin's account and the viewer is someone else. */
export const mayTouchTopAdmin = (viewerId: string | null | undefined, targetId: string | null | undefined) =>
  targetId !== TOP_ADMIN_ID || viewerId === TOP_ADMIN_ID;
