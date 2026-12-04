export interface SubmissionRoomIdentity {
  id?: string;
  email?: string;
}

export interface SubmissionRoomOwner {
  userId: string | null;
  email: string | null;
}

export function canJoinSubmissionRoom(
  identity: SubmissionRoomIdentity,
  owner: SubmissionRoomOwner
): boolean {
  const identityEmail = identity.email?.trim().toLowerCase();
  const ownerEmail = owner.email?.trim().toLowerCase();

  return Boolean(
    (identity.id && owner.userId && identity.id === owner.userId) ||
    (identityEmail && ownerEmail && identityEmail === ownerEmail)
  );
}
