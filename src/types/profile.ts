export interface Profile {
  id: string;
  email: string;
  userName: string | null;
  fullName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  preferredFishingMethods: string | null;
  /** Counted, without a name, in "anglers fishing nearby" on spots while fishing (FR-50). */
  showInSpotActivity?: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface UpdateProfilePayload {
  fullName?: string;
  bio?: string;
  preferredFishingMethods?: string;
  showInSpotActivity?: boolean;
}

export interface PublicProfile {
  id: string;
  fullName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  preferredFishingMethods: string | null;
  memberSince: string;
  publicTripCount: number;
  publicCatchCount: number;
  followerCount: number;
  followingCount: number;
  isFollowedByCurrentUser: boolean;
}
