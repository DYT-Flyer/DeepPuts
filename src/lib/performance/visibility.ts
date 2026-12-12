/** Set to true to open the Track Record page to everyone. Until then only admins see it. */
const TRACK_RECORD_PUBLIC: boolean = false;

export function canSeeTrackRecord(user: object | null | undefined): boolean {
  return TRACK_RECORD_PUBLIC || (user as { role?: string } | null | undefined)?.role === "admin";
}
