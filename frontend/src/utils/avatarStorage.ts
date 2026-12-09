const AVATAR_EVENT = 'codepulse-avatar-changed';

function getAvatarKey(userKey?: string | null): string {
  const safe = (userKey || 'default').toLowerCase().replace(/[^a-z0-9@._-]/g, '_');
  return `codepulse_avatar_v1_${safe}`;
}

export function getStoredAvatar(userKey?: string | null): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(getAvatarKey(userKey));
  } catch {
    return null;
  }
}

export function setStoredAvatar(userKey: string | null | undefined, dataUrl: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getAvatarKey(userKey), dataUrl);
    window.dispatchEvent(new CustomEvent(AVATAR_EVENT));
  } catch {
    // Ignore quota errors
  }
}

export function clearStoredAvatar(userKey?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(getAvatarKey(userKey));
    window.dispatchEvent(new CustomEvent(AVATAR_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export function subscribeAvatarChange(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(AVATAR_EVENT, cb);
  return () => window.removeEventListener(AVATAR_EVENT, cb);
}
