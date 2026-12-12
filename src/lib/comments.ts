/** Prisma select for a comment's author. The email is deliberately never loaded. */
export const COMMENT_USER_SELECT = { id: true, name: true } as const;

/** Shown for accounts without a username. Never derive this from the email. */
export function commentAuthorName(user: { name: string | null }): string {
  return user.name || "Anonymous";
}
