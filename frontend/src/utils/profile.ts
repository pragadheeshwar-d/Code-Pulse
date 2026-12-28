import { UserProfile } from '../types';

export function deriveUsernameHandle(user: UserProfile | null): string {
  if (user?.name) {
    const slug = user.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (slug) return slug;
  }
  if (user?.email) {
    return user.email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
  }
  return 'developer';
}
