export interface Location {
  id: string;
  name: string;
  description: string | null;
  latitude: number;
  longitude: number;
  waterType: string;
  isPublic: boolean;
  /** Other anglers fishing within about 300 m right now (FR-50). Never a name or exact count. */
  spotActivity?: SpotActivityLevel;
}

export type SpotActivityLevel = 'none' | 'few' | 'many';

export interface CreateLocationPayload {
  name: string;
  description: string | null;
  latitude: number;
  longitude: number;
  waterType: string;
  isPublic: boolean;
}
