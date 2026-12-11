export interface BestCatch {
  catchId: string;
  tripId: string;
  speciesName: string;
  value: number;
  tripDate: string;
}

export interface DashboardSummary {
  tripCount: number;
  publishedTripCount: number;
  catchCount: number;
  speciesCount: number;
  tripsThisMonth: number;
  catchesThisMonth: number;
  lastTripDate: string | null;
  heaviestCatch: BestCatch | null;
  longestCatch: BestCatch | null;
  topSpecies: { speciesName: string; count: number }[];
}

/** Most Catches and Most Active Angler (pre-defense revision): no weight or length rankings. */
export type LeaderboardMetric = 'catches' | 'active';
/** The leaderboards cover the current month and reset each month. */
export type LeaderboardPeriod = 'month';

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  userName: string | null;
  fullName: string | null;
  avatarUrl: string | null;
  /** Catches (Most Catches) or days fished (Most Active Angler). */
  value: number;
  /** Catches with a photo this month; breaks ties for Most Active Angler. */
  catchCount: number;
}

export interface Leaderboard {
  metric: LeaderboardMetric;
  period: LeaderboardPeriod;
  unit: 'catches' | 'days';
  from: string | null;
  to: string;
  totalAnglers: number;
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null;
}
