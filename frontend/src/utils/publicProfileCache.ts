import {
  PlatformCardData,
  HeatmapDay,
  DifficultyData,
  TopicData,
  ChartPoint,
  ContestRecord
} from '../types';

export interface PublicProfileSnapshot {
  handle: string;
  name: string;
  headline?: string | null;
  isPublic: boolean;
  totalSolved: number;
  activeDays: number;
  loginStreak: number;
  bestStreak: number;
  platforms: PlatformCardData[];
  activityData: HeatmapDay[];
  difficultyData: DifficultyData;
  topicsData: TopicData[];
  chartData: ChartPoint[];
  contests: ContestRecord[];
  updatedAt: string;
}

function getSnapshotKey(handle: string): string {
  const safe = handle.toLowerCase().replace(/[^a-z0-9._-]/g, '-');
  return `codepulse_public_snapshot_v1_${safe}`;
}

export function savePublicProfileSnapshot(snapshot: PublicProfileSnapshot): void {
  if (typeof window === 'undefined' || !snapshot.handle) return;
  try {
    window.localStorage.setItem(getSnapshotKey(snapshot.handle), JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPublicProfileSnapshot(handle: string): PublicProfileSnapshot | null {
  if (typeof window === 'undefined' || !handle) return null;
  try {
    const raw = window.localStorage.getItem(getSnapshotKey(handle));
    if (!raw) return null;
    return JSON.parse(raw) as PublicProfileSnapshot;
  } catch {
    return null;
  }
}
