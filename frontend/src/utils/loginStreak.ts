export interface LoginStreakState {
  currentStreak: number;
  bestStreak: number;
  lastCheckInDate: string | null;
  history: string[]; // YYYY-MM-DD
  totalCheckIns: number;
  simulatedOffsetDays: number;
}

export interface CheckInResult {
  state: LoginStreakState;
  isNewDay: boolean;
  milestoneReached: number | null;
  message: string;
}

export const STREAK_MILESTONES = [1, 3, 7, 14, 30, 60, 100, 180, 365, 500];

function getStorageKey(userKey?: string | null): string {
  const safe = (userKey || 'guest').toLowerCase().replace(/[^a-z0-9@._-]/g, '_');
  return `codepulse_login_streak_v1_${safe}`;
}

export function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysToYYYYMMDD(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return formatLocalDate(dt);
}

function getEffectiveDate(offsetDays: number): string {
  const dt = new Date();
  if (offsetDays) {
    dt.setDate(dt.getDate() + offsetDays);
  }
  return formatLocalDate(dt);
}

const DEFAULT_STATE: LoginStreakState = {
  currentStreak: 0,
  bestStreak: 0,
  lastCheckInDate: null,
  history: [],
  totalCheckIns: 0,
  simulatedOffsetDays: 0
};

export function getLoginStreakState(userKey?: string | null): LoginStreakState {
  if (typeof window === 'undefined') return { ...DEFAULT_STATE };
  try {
    const raw = window.localStorage.getItem(getStorageKey(userKey));
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw);
    return {
      currentStreak: Number(parsed.currentStreak) || 0,
      bestStreak: Number(parsed.bestStreak) || 0,
      lastCheckInDate: typeof parsed.lastCheckInDate === 'string' ? parsed.lastCheckInDate : null,
      history: Array.isArray(parsed.history) ? parsed.history.filter((x: unknown) => typeof x === 'string') : [],
      totalCheckIns: Number(parsed.totalCheckIns) || 0,
      simulatedOffsetDays: Number(parsed.simulatedOffsetDays) || 0
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

function saveLoginStreakState(userKey: string | null | undefined, state: LoginStreakState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(userKey), JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function getEncouragingMessage(streak: number, milestone: number | null): string {
  if (milestone === 500) return '500-day immortal! Extraordinary dedication to daily coding.';
  if (milestone === 365) return '365-day full year streak! A whole year of daily momentum.';
  if (milestone === 180) return '180-day half-year streak! Half a year of unstoppable consistency.';
  if (milestone === 100) return '100-day legend! Unstoppable consistency across every session.';
  if (milestone === 60) return '60 days strong! Your daily engineering habit is rock-solid.';
  if (milestone === 30) return '30-day milestone unlocked! A full month of daily momentum.';
  if (milestone === 14) return '2-week streak! Your coding pulse is gaining serious velocity.';
  if (milestone === 7) return '7-day full week streak! Incredible focus and consistency.';
  if (milestone === 3) return '3-day streak! Momentum is building—keep showing up.';
  if (streak === 1) return 'Daily check-in recorded! Welcome back to your coding workspace.';
  return `${streak}-day login streak! Another day of steady progress logged.`;
}

export function recordDailyLoginCheckIn(userKey?: string | null): CheckInResult {
  const prev = getLoginStreakState(userKey);
  const today = getEffectiveDate(prev.simulatedOffsetDays);

  if (prev.lastCheckInDate === today) {
    return {
      state: prev,
      isNewDay: false,
      milestoneReached: null,
      message: getEncouragingMessage(prev.currentStreak, null)
    };
  }

  const yesterday = addDaysToYYYYMMDD(today, -1);
  const nextStreak = prev.lastCheckInDate === yesterday ? prev.currentStreak + 1 : 1;
  const nextBest = Math.max(prev.bestStreak, nextStreak);
  const nextHistory = Array.from(new Set([...prev.history, today])).sort().slice(-90);

  const nextState: LoginStreakState = {
    currentStreak: nextStreak,
    bestStreak: nextBest,
    lastCheckInDate: today,
    history: nextHistory,
    totalCheckIns: prev.totalCheckIns + 1,
    simulatedOffsetDays: prev.simulatedOffsetDays
  };

  saveLoginStreakState(userKey, nextState);

  const milestoneReached = STREAK_MILESTONES.includes(nextStreak) ? nextStreak : null;

  return {
    state: nextState,
    isNewDay: true,
    milestoneReached,
    message: getEncouragingMessage(nextStreak, milestoneReached)
  };
}

/**
 * Advances local check-in by +1 simulated day so users/testers can verify
 * multi-day streak progression and milestone appreciation on localhost.
 */
export function simulateNextDayCheckIn(userKey?: string | null): CheckInResult {
  const prev = getLoginStreakState(userKey);
  const updated: LoginStreakState = {
    ...prev,
    simulatedOffsetDays: prev.simulatedOffsetDays + 1
  };
  saveLoginStreakState(userKey, updated);
  return recordDailyLoginCheckIn(userKey);
}

export function resetLoginStreak(userKey?: string | null): LoginStreakState {
  const fresh = { ...DEFAULT_STATE };
  saveLoginStreakState(userKey, fresh);
  return fresh;
}

export function getNextMilestone(currentStreak: number): number {
  for (const m of STREAK_MILESTONES) {
    if (m > currentStreak) return m;
  }
  return Math.ceil((currentStreak + 1) / 50) * 50;
}

export function getLast7DaysStrip(state: LoginStreakState): Array<{ date: string; label: string; checkedIn: boolean; isToday: boolean }> {
  const today = getEffectiveDate(state.simulatedOffsetDays);
  const historySet = new Set(state.history);
  const days: Array<{ date: string; label: string; checkedIn: boolean; isToday: boolean }> = [];

  for (let i = -6; i <= 0; i++) {
    const dateStr = addDaysToYYYYMMDD(today, i);
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    const label = dt.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2);
    days.push({
      date: dateStr,
      label,
      checkedIn: historySet.has(dateStr),
      isToday: i === 0
    });
  }

  return days;
}
