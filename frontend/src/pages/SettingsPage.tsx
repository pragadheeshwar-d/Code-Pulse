import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  User,
  Briefcase,
  GraduationCap,
  Link2,
  Mail,
  Globe,
  Shield,
  Bell,
  Database,
  CheckCircle2,
  AlertCircle,
  Upload,
  Trash2,
  Plus,
  Pencil,
  Copy,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Download,
  FileSpreadsheet,
  Sparkles,
  X,
  Github,
  Linkedin,
  Youtube,
  Twitter
} from 'lucide-react';
import {
  UserProfile,
  UserSettings,
  SyncLog,
  PlatformCardData,
  PlatformType,
  EducationEntry,
  SocialLinkEntry,
  SocialLinkPlatform,
  NotificationPreferences,
  SecurityInfoResponse
} from '../types';
import { api } from '../services/api';
import { CreativeToggle } from '../components/CreativeToggle';
import { PhotoCropModal } from '../components/PhotoCropModal';
import { JoinCampusCard } from '../components/JoinCampusCard';
import { useTheme } from '../utils/theme';
import { getStoredAvatar, setStoredAvatar, clearStoredAvatar } from '../utils/avatarStorage';

export type SettingsSectionId =
  | 'personal'
  | 'professional'
  | 'education'
  | 'social'
  | 'account'
  | 'visibility'
  | 'security'
  | 'data';

interface SettingsPageProps {
  user: UserProfile | null;
  settings: UserSettings | null;
  platforms: PlatformCardData[];
  syncLogs: SyncLog[];
  onUpdateProfile: (data: Partial<UserProfile & UserSettings>) => Promise<void>;
  onDisconnectPlatform: (platform: PlatformType) => Promise<void>;
  onConnectPlatform?: (platform: PlatformType) => void;
  onLogout?: () => void;
  onOpenPublicProfile?: (username: string) => void;
}

const PROFESSION_SUGGESTIONS = [
  'Student',
  'Software Developer',
  'Full Stack Developer',
  'Freelancer',
  'Software Engineer',
  'Data Scientist',
  'Competitive Programmer',
  'Other'
];

const SOCIAL_PLATFORMS: Array<{ id: SocialLinkPlatform; label: string; placeholder: string }> = [
  { id: 'github', label: 'GitHub', placeholder: 'https://github.com/username' },
  { id: 'linkedin', label: 'LinkedIn', placeholder: 'https://linkedin.com/in/username' },
  { id: 'twitter', label: 'X (Twitter)', placeholder: 'https://x.com/username' },
  { id: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/@channel' },
  { id: 'portfolio', label: 'Portfolio', placeholder: 'https://yourportfolio.dev' },
  { id: 'website', label: 'Personal Website', placeholder: 'https://yourdomain.com' },
  { id: 'custom', label: 'Custom Link', placeholder: 'https://example.com' }
];

const NOTIFICATION_ITEMS: Array<{
  key: 'daily_reminder' | 'weekly_report' | 'streak_milestone' | 'leaderboard_update' | 'platform_sync' | 'product_announcements';
  title: string;
  description: string;
}> = [
  {
    key: 'daily_reminder',
    title: 'Daily Coding Reminders',
    description: 'Gentle reminder to keep your daily problem-solving momentum.'
  },
  {
    key: 'weekly_report',
    title: 'Weekly Performance Reports',
    description: 'Weekly digest of problems solved, streaks, and contest progress.'
  },
  {
    key: 'streak_milestone',
    title: 'Streak Milestones',
    description: 'Celebrate 7-day, 30-day, and 100-day consistency milestones.'
  },
  {
    key: 'leaderboard_update',
    title: 'Leaderboard Rank Updates',
    description: 'Notifications when your Global or College rank moves.'
  },
  {
    key: 'platform_sync',
    title: 'Platform Sync Notifications',
    description: 'Alerts when a connected platform sync succeeds or needs attention.'
  },
  {
    key: 'product_announcements',
    title: 'Product Announcements',
    description: 'Occasional updates on new CodePulse features and tools.'
  }
];

const DEFAULT_NOTIFICATIONS: NotificationPreferences = {
  email_daily_reminder: false,
  email_weekly_report: true,
  email_streak_milestone: true,
  email_leaderboard_update: true,
  email_platform_sync: false,
  email_product_announcements: true,
  inapp_daily_reminder: true,
  inapp_weekly_report: true,
  inapp_streak_milestone: true,
  inapp_leaderboard_update: true,
  inapp_platform_sync: true,
  inapp_product_announcements: true
};

function renderSocialIcon(platform: SocialLinkPlatform) {
  switch (platform) {
    case 'github':
      return <Github className="w-4 h-4 text-[var(--text)]" />;
    case 'linkedin':
      return <Linkedin className="w-4 h-4 text-sky-600" />;
    case 'twitter':
      return <Twitter className="w-4 h-4 text-sky-500" />;
    case 'youtube':
      return <Youtube className="w-4 h-4 text-rose-500" />;
    case 'portfolio':
    case 'website':
      return <Globe className="w-4 h-4 text-[var(--accent)]" />;
    default:
      return <Link2 className="w-4 h-4 text-[var(--muted)]" />;
  }
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  user,
  platforms,
  onUpdateProfile,
  onDisconnectPlatform,
  onConnectPlatform,
  onLogout,
  onOpenPublicProfile
}) => {
  const isSuperAdmin = user?.role === 'super_admin';

  const [activeSection, setActiveSection] = useState<SettingsSectionId>(() => {
    if (user?.role === 'super_admin') return 'account';
    try {
      const p = new URLSearchParams(window.location.search).get('section') as SettingsSectionId | null;
      const valid: SettingsSectionId[] = [
        'personal',
        'professional',
        'education',
        'social',
        'account',
        'visibility',
        'security',
        'data'
      ];
      return p && valid.includes(p) ? p : 'personal';
    } catch {
      return 'personal';
    }
  });

  useEffect(() => {
    if (isSuperAdmin && activeSection !== 'account' && activeSection !== 'security') {
      setActiveSection('account');
    }
  }, [isSuperAdmin, activeSection]);

  const [loadingAll, setLoadingAll] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { theme, setTheme } = useTheme();

  // 1. Personal Information
  const [name, setName] = useState(user?.name || '');
  const [username, setUsername] = useState(user?.username || '');
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const [website, setWebsite] = useState('');
  const [dob, setDob] = useState('');
  const [personalSnapshot, setPersonalSnapshot] = useState('');
  const [personalSaving, setPersonalSaving] = useState(false);
  const [personalMsg, setPersonalMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Username availability checker
  const [usernameStatus, setUsernameStatus] = useState<{
    checking: boolean;
    available: boolean | null;
    reason: string;
  }>({ checking: false, available: null, reason: '' });
  const initialUsernameRef = useRef<string>('');

  // Photo & cropper
  const userKey = user?.email || user?.id;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(() => getStoredAvatar(userKey));
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);

  // 2. Professional Information (NO experience level)
  const [profession, setProfession] = useState('');
  const [customProfession, setCustomProfession] = useState('');
  const [organization, setOrganization] = useState('');
  const [industry, setIndustry] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [interestInput, setInterestInput] = useState('');
  const [profSnapshot, setProfSnapshot] = useState('');
  const [profSaving, setProfSaving] = useState(false);
  const [profMsg, setProfMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // 3. Education (optional, multiple)
  const [educationList, setEducationList] = useState<EducationEntry[]>([]);
  const [eduFormOpen, setEduFormOpen] = useState(false);
  const [editingEduId, setEditingEduId] = useState<string | null>(null);
  const [eduForm, setEduForm] = useState({
    education_level: '',
    degree: '',
    field_of_study: '',
    institution: '',
    graduation_year: ''
  });
  const [eduBusy, setEduBusy] = useState(false);
  const [eduMsg, setEduMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // 4. Social Links
  const [socialLinks, setSocialLinks] = useState<SocialLinkEntry[]>([]);
  const [socFormOpen, setSocFormOpen] = useState(false);
  const [editingSocId, setEditingSocId] = useState<string | null>(null);
  const [socForm, setSocForm] = useState<{ platform: SocialLinkPlatform; label: string; url: string }>({
    platform: 'github',
    label: '',
    url: ''
  });
  const [socBusy, setSocBusy] = useState(false);
  const [socMsg, setSocMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // 5. Account & Email
  const [accountInfo, setAccountInfo] = useState<{
    id: string;
    email: string;
    email_verified: boolean;
    created_at: string;
    pending_email_change: { id: string; new_email: string; expires_at: string } | null;
  }>({
    id: user?.id || '',
    email: user?.email || '',
    email_verified: true,
    created_at: user?.created_at || '',
    pending_email_change: null
  });
  const [newEmail, setNewEmail] = useState('');
  const [emailTokenInput, setEmailTokenInput] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailMsg, setEmailMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // 6. Public Profile & Visibility
  const [vis, setVis] = useState({
    is_public: true,
    leaderboard_visibility: 'public' as 'public' | 'private',
    show_in_global: true,
    show_in_college: true,
    show_coding_stats: true,
    show_activity_history: true,
    show_social_links: true,
    show_professional_info: true,
    show_education: true,
    country: '',
    college: ''
  });
  const [visSnapshot, setVisSnapshot] = useState('');
  const [visSaving, setVisSaving] = useState(false);
  const [visMsg, setVisMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // 7. Security
  const [secInfo, setSecInfo] = useState<SecurityInfoResponse | null>(null);
  const [secLoading, setSecLoading] = useState(false);
  const [pwdForm, setPwdForm] = useState({ current_password: '', new_password: '', confirm_password: '' });
  const [showPwds, setShowPwds] = useState(false);
  const [pwdBusy, setPwdBusy] = useState(false);
  const [secMsg, setSecMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);

  // 8. Notifications
  const [notif, setNotif] = useState<NotificationPreferences>(DEFAULT_NOTIFICATIONS);
  const [notifSnapshot, setNotifSnapshot] = useState('');
  const [notifSaving, setNotifSaving] = useState(false);
  const [notifMsg, setNotifMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // 9. Data & Privacy
  const [exportBusy, setExportBusy] = useState(false);
  const [dataMsg, setDataMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Dirty state tracking
  const personalDirty = useMemo(() => {
    if (!personalSnapshot) return false;
    return JSON.stringify({ name, username, bio, location, website, dob }) !== personalSnapshot;
  }, [name, username, bio, location, website, dob, personalSnapshot]);

  const effectiveProfession = profession === 'Other' ? customProfession : profession;
  const profDirty = useMemo(() => {
    if (!profSnapshot) return false;
    return JSON.stringify({ profession: effectiveProfession, organization, industry, interests }) !== profSnapshot;
  }, [effectiveProfession, organization, industry, interests, profSnapshot]);

  const visDirty = useMemo(() => {
    if (!visSnapshot) return false;
    return JSON.stringify(vis) !== visSnapshot;
  }, [vis, visSnapshot]);

  const notifDirty = useMemo(() => {
    if (!notifSnapshot) return false;
    return JSON.stringify(notif) !== notifSnapshot;
  }, [notif, notifSnapshot]);

  const hasUnsavedChanges = personalDirty || profDirty || visDirty || notifDirty;

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasUnsavedChanges]);

  // Load all settings on mount
  useEffect(() => {
    let cancelled = false;
    setLoadingAll(true);
    setLoadError(null);

    api
      .getFullSettings()
      .then((data) => {
        if (cancelled) return;
        const p = data.personal;
        setName(p.name || '');
        setUsername(p.username || '');
        initialUsernameRef.current = p.username || '';
        setBio(p.bio || '');
        setLocation(p.location || '');
        setWebsite(p.website || '');
        setDob(p.dob || '');
        setPersonalSnapshot(
          JSON.stringify({
            name: p.name || '',
            username: p.username || '',
            bio: p.bio || '',
            location: p.location || '',
            website: p.website || '',
            dob: p.dob || ''
          })
        );
        if (p.image) {
          setAvatarPreview(p.image);
          setStoredAvatar(userKey, p.image);
        }

        const pr = data.professional;
        const isPreset = PROFESSION_SUGGESTIONS.includes(pr.profession);
        if (!pr.profession || isPreset) {
          setProfession(pr.profession || '');
          setCustomProfession('');
        } else {
          setProfession('Other');
          setCustomProfession(pr.profession);
        }
        setOrganization(pr.organization || '');
        setIndustry(pr.industry || '');
        setInterests(pr.interests || []);
        setProfSnapshot(
          JSON.stringify({
            profession: pr.profession || '',
            organization: pr.organization || '',
            industry: pr.industry || '',
            interests: pr.interests || []
          })
        );

        setEducationList(data.education || []);
        setSocialLinks(data.social_links || []);
        setAccountInfo(data.account);

        const v = {
          is_public: data.visibility.is_public,
          leaderboard_visibility: data.visibility.leaderboard_visibility,
          show_in_global: data.visibility.show_in_global,
          show_in_college: data.visibility.show_in_college,
          show_coding_stats: data.visibility.show_coding_stats,
          show_activity_history: data.visibility.show_activity_history,
          show_social_links: data.visibility.show_social_links,
          show_professional_info: data.visibility.show_professional_info,
          show_education: data.visibility.show_education,
          country: data.visibility.country || '',
          college: data.visibility.college || ''
        };
        setVis(v);
        setVisSnapshot(JSON.stringify(v));

        setNotif(data.notifications);
        setNotifSnapshot(JSON.stringify(data.notifications));
      })
      .catch((err: any) => {
        if (!cancelled) setLoadError(err?.message || 'Failed to load profile settings.');
      })
      .finally(() => {
        if (!cancelled) setLoadingAll(false);
      });

    return () => {
      cancelled = true;
    };
  }, [userKey]);

  // Handle ?email_token=... verification link automatically
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('email_token');
    if (token) {
      setActiveSection('account');
      setEmailBusy(true);
      api
        .verifyEmailChange(token)
        .then((res) => {
          setAccountInfo((prev) => ({
            ...prev,
            email: res.email,
            email_verified: true,
            pending_email_change: null
          }));
          setEmailMsg({ type: 'ok', text: `Email updated and verified to ${res.email}.` });
          const next = new URL(window.location.href);
          next.searchParams.delete('email_token');
          window.history.replaceState({}, '', next.toString());
        })
        .catch((err: any) => {
          setEmailMsg({ type: 'err', text: err?.message || 'Email verification failed.' });
        })
        .finally(() => setEmailBusy(false));
    }
  }, []);

  // Load security info when Security section opens
  useEffect(() => {
    if (activeSection !== 'security') return;
    let cancelled = false;
    setSecLoading(true);
    api
      .getSecurityInfo()
      .then((info) => {
        if (!cancelled) setSecInfo(info);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setSecLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSection]);

  // Debounced username availability check
  useEffect(() => {
    const clean = username.trim().replace(/^@+/, '');
    if (!clean || clean.toLowerCase() === (initialUsernameRef.current || '').toLowerCase()) {
      setUsernameStatus({ checking: false, available: null, reason: '' });
      return;
    }
    setUsernameStatus({ checking: true, available: null, reason: 'Checking availability...' });
    const t = setTimeout(() => {
      api
        .checkUsernameAvailability(clean)
        .then((res) => {
          setUsernameStatus({ checking: false, available: res.available, reason: res.reason });
        })
        .catch(() => {
          setUsernameStatus({ checking: false, available: false, reason: 'Unable to verify username.' });
        });
    }, 350);
    return () => clearTimeout(t);
  }, [username]);

  const handleSelectSection = (next: SettingsSectionId) => {
    if (next === activeSection) return;
    if (hasUnsavedChanges) {
      const ok = window.confirm('You have unsaved changes in this section. Switch sections anyway?');
      if (!ok) return;
    }
    setActiveSection(next);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('section', next);
      window.history.replaceState({}, '', url.pathname + url.search);
    } catch {}
  };

  // 1. Personal handlers
  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setPersonalMsg({ type: 'err', text: 'Only PNG, JPG, and WebP images are supported.' });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setPersonalMsg({ type: 'err', text: 'Profile photo must be 2 MB or smaller.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCropSrc(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleConfirmCrop = async (croppedDataUrl: string) => {
    setCropSrc(null);
    setPhotoBusy(true);
    setPersonalMsg(null);
    try {
      const res = await api.uploadProfilePhoto(croppedDataUrl);
      setAvatarPreview(res.image);
      setStoredAvatar(userKey, res.image);
      setPersonalMsg({ type: 'ok', text: 'Profile photo updated.' });
    } catch (err: any) {
      setPersonalMsg({ type: 'err', text: err?.message || 'Failed to upload photo.' });
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleRemovePhoto = async () => {
    setPhotoBusy(true);
    setPersonalMsg(null);
    try {
      await api.removeProfilePhoto();
      setAvatarPreview(null);
      clearStoredAvatar(userKey);
      setPersonalMsg({ type: 'ok', text: 'Profile photo removed.' });
    } catch (err: any) {
      setPersonalMsg({ type: 'err', text: err?.message || 'Failed to remove photo.' });
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSavePersonal = async (e: React.FormEvent) => {
    e.preventDefault();
    setPersonalMsg(null);
    if (!name.trim()) {
      setPersonalMsg({ type: 'err', text: 'Display name is required.' });
      return;
    }
    if (usernameStatus.available === false) {
      setPersonalMsg({ type: 'err', text: usernameStatus.reason || 'Choose an available username.' });
      return;
    }
    if (website.trim()) {
      try {
        const u = new URL(website.trim());
        if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error();
      } catch {
        setPersonalMsg({ type: 'err', text: 'Website must start with http:// or https://.' });
        return;
      }
    }

    setPersonalSaving(true);
    try {
      const cleanUser = username.trim().replace(/^@+/, '') || null;
      await api.updatePersonalSettings({
        name: name.trim(),
        username: cleanUser,
        bio,
        location,
        website: website.trim(),
        dob
      });
      await onUpdateProfile({ name: name.trim(), ...(cleanUser ? { username: cleanUser } : {}) });
      initialUsernameRef.current = cleanUser || '';
      setPersonalSnapshot(JSON.stringify({ name: name.trim(), username: cleanUser || '', bio, location, website: website.trim(), dob }));
      setPersonalMsg({ type: 'ok', text: 'Personal information saved.' });
    } catch (err: any) {
      setPersonalMsg({ type: 'err', text: err?.message || 'Failed to save personal information.' });
    } finally {
      setPersonalSaving(false);
    }
  };

  // 2. Professional handlers
  const handleAddInterest = () => {
    const val = interestInput.trim();
    if (!val || interests.includes(val) || interests.length >= 20) return;
    setInterests([...interests, val]);
    setInterestInput('');
  };

  const handleSaveProfessional = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfSaving(true);
    setProfMsg(null);
    try {
      const saved = await api.updateProfessionalSettings({
        profession: effectiveProfession.trim(),
        organization: organization.trim(),
        industry: industry.trim(),
        interests
      });
      setProfSnapshot(JSON.stringify(saved));
      setProfMsg({ type: 'ok', text: 'Professional information saved.' });
    } catch (err: any) {
      setProfMsg({ type: 'err', text: err?.message || 'Failed to save professional information.' });
    } finally {
      setProfSaving(false);
    }
  };

  // 3. Education handlers
  const openNewEducation = () => {
    setEditingEduId(null);
    setEduForm({ education_level: '', degree: '', field_of_study: '', institution: '', graduation_year: '' });
    setEduFormOpen(true);
    setEduMsg(null);
  };

  const openEditEducation = (entry: EducationEntry) => {
    setEditingEduId(entry.id);
    setEduForm({
      education_level: entry.education_level || '',
      degree: entry.degree || '',
      field_of_study: entry.field_of_study || '',
      institution: entry.institution || '',
      graduation_year: entry.graduation_year || ''
    });
    setEduFormOpen(true);
    setEduMsg(null);
  };

  const handleSaveEducation = async (e: React.FormEvent) => {
    e.preventDefault();
    setEduBusy(true);
    setEduMsg(null);
    try {
      if (editingEduId) {
        const updated = await api.updateEducation(editingEduId, eduForm);
        setEducationList((prev) => prev.map((x) => (x.id === editingEduId ? updated : x)));
        setEduMsg({ type: 'ok', text: 'Education entry updated.' });
      } else {
        const created = await api.createEducation(eduForm);
        setEducationList((prev) => [created, ...prev]);
        setEduMsg({ type: 'ok', text: 'Education entry added.' });
      }
      setEduFormOpen(false);
    } catch (err: any) {
      setEduMsg({ type: 'err', text: err?.message || 'Failed to save education entry.' });
    } finally {
      setEduBusy(false);
    }
  };

  const handleDeleteEducation = async (id: string) => {
    setEduBusy(true);
    setEduMsg(null);
    try {
      await api.deleteEducation(id);
      setEducationList((prev) => prev.filter((x) => x.id !== id));
      setEduMsg({ type: 'ok', text: 'Education entry removed.' });
    } catch (err: any) {
      setEduMsg({ type: 'err', text: err?.message || 'Failed to remove education entry.' });
    } finally {
      setEduBusy(false);
    }
  };

  // 4. Social Link handlers
  const openNewSocial = () => {
    setEditingSocId(null);
    setSocForm({ platform: 'github', label: '', url: '' });
    setSocFormOpen(true);
    setSocMsg(null);
  };

  const openEditSocial = (entry: SocialLinkEntry) => {
    setEditingSocId(entry.id);
    setSocForm({ platform: entry.platform, label: entry.label || '', url: entry.url });
    setSocFormOpen(true);
    setSocMsg(null);
  };

  const handleSaveSocial = async (e: React.FormEvent) => {
    e.preventDefault();
    setSocBusy(true);
    setSocMsg(null);
    try {
      if (editingSocId) {
        const updated = await api.updateSocialLink(editingSocId, socForm);
        setSocialLinks((prev) => prev.map((x) => (x.id === editingSocId ? updated : x)));
        setSocMsg({ type: 'ok', text: 'Social link updated.' });
      } else {
        const created = await api.createSocialLink(socForm);
        setSocialLinks((prev) => [...prev, created]);
        setSocMsg({ type: 'ok', text: 'Social link added.' });
      }
      setSocFormOpen(false);
    } catch (err: any) {
      setSocMsg({ type: 'err', text: err?.message || 'Failed to save social link.' });
    } finally {
      setSocBusy(false);
    }
  };

  const handleDeleteSocial = async (id: string) => {
    setSocBusy(true);
    setSocMsg(null);
    try {
      await api.deleteSocialLink(id);
      setSocialLinks((prev) => prev.filter((x) => x.id !== id));
      setSocMsg({ type: 'ok', text: 'Social link removed.' });
    } catch (err: any) {
      setSocMsg({ type: 'err', text: err?.message || 'Failed to remove social link.' });
    } finally {
      setSocBusy(false);
    }
  };

  // 5. Email handlers
  const handleRequestEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailBusy(true);
    setEmailMsg(null);
    try {
      const res = await api.requestEmailChange(newEmail.trim());
      setAccountInfo((prev) => ({
        ...prev,
        pending_email_change: { id: 'pending', new_email: res.pending_email, expires_at: res.expires_at }
      }));
      setNewEmail('');
      setEmailMsg({ type: 'ok', text: res.message });
    } catch (err: any) {
      setEmailMsg({ type: 'err', text: err?.message || 'Failed to request email change.' });
    } finally {
      setEmailBusy(false);
    }
  };

  const handleVerifyEmailToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailTokenInput.trim()) return;
    setEmailBusy(true);
    setEmailMsg(null);
    try {
      const res = await api.verifyEmailChange(emailTokenInput.trim());
      setAccountInfo((prev) => ({
        ...prev,
        email: res.email,
        email_verified: true,
        pending_email_change: null
      }));
      setEmailTokenInput('');
      setEmailMsg({ type: 'ok', text: `Email updated to ${res.email}.` });
    } catch (err: any) {
      setEmailMsg({ type: 'err', text: err?.message || 'Verification failed.' });
    } finally {
      setEmailBusy(false);
    }
  };

  // 6. Visibility handlers
  const publicHandle = (username || user?.username || name || 'developer')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-');
  const publicUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/@${publicHandle}`;

  const handleSaveVisibility = async (e: React.FormEvent) => {
    e.preventDefault();
    setVisSaving(true);
    setVisMsg(null);
    try {
      await api.updateVisibilitySettings(vis);
      setVisSnapshot(JSON.stringify(vis));
      setVisMsg({ type: 'ok', text: 'Visibility preferences saved.' });
    } catch (err: any) {
      setVisMsg({ type: 'err', text: err?.message || 'Failed to save visibility preferences.' });
    } finally {
      setVisSaving(false);
    }
  };

  // 7. Security handlers
  const passwordStrength = useMemo(() => {
    const p = pwdForm.new_password;
    if (!p) return null;
    let score = 0;
    if (p.length >= 8) score++;
    if (/[A-Z]/.test(p) && /[a-z]/.test(p)) score++;
    if (/[0-9]/.test(p)) score++;
    if (/[^A-Za-z0-9]/.test(p)) score++;
    if (score <= 1) return { label: 'Weak', color: 'text-[var(--danger)]' };
    if (score <= 2) return { label: 'Fair', color: 'text-[var(--warm)]' };
    return { label: 'Strong', color: 'text-emerald-600' };
  }, [pwdForm.new_password]);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecMsg(null);
    if (pwdForm.new_password !== pwdForm.confirm_password) {
      setSecMsg({ type: 'err', text: 'New password and confirmation do not match.' });
      return;
    }
    setPwdBusy(true);
    try {
      const res = await api.changePassword({
        current_password: pwdForm.current_password,
        new_password: pwdForm.new_password
      });
      setPwdForm({ current_password: '', new_password: '', confirm_password: '' });
      setSecMsg({
        type: 'ok',
        text: `Password updated.${res.revoked_other_sessions ? ` Revoked ${res.revoked_other_sessions} other session(s).` : ''}`
      });
      const refreshed = await api.getSecurityInfo();
      setSecInfo(refreshed);
    } catch (err: any) {
      setSecMsg({ type: 'err', text: err?.message || 'Failed to change password.' });
    } finally {
      setPwdBusy(false);
    }
  };

  const handleRevokeSession = async (id: string) => {
    setSecMsg(null);
    try {
      await api.revokeSession(id);
      setSecInfo((prev) =>
        prev
          ? {
              ...prev,
              active_sessions: prev.active_sessions.filter((s) => s.id !== id),
              login_history: prev.login_history.filter((s) => s.id !== id)
            }
          : prev
      );
      setSecMsg({ type: 'ok', text: 'Session revoked.' });
    } catch (err: any) {
      setSecMsg({ type: 'err', text: err?.message || 'Failed to revoke session.' });
    }
  };

  const handleLogoutAll = async () => {
    setSecMsg(null);
    try {
      const res = await api.logoutAllDevices();
      setConfirmLogoutAll(false);
      setSecMsg({ type: 'ok', text: `Logged out from ${res.revoked_sessions} session(s).` });
      if (onLogout) onLogout();
    } catch (err: any) {
      setSecMsg({ type: 'err', text: err?.message || 'Failed to log out from all devices.' });
    }
  };

  // 8. Notifications handler
  const handleSaveNotifications = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotifSaving(true);
    setNotifMsg(null);
    try {
      await api.updateNotificationPreferences(notif);
      setNotifSnapshot(JSON.stringify(notif));
      setNotifMsg({ type: 'ok', text: 'Notification preferences saved.' });
    } catch (err: any) {
      setNotifMsg({ type: 'err', text: err?.message || 'Failed to save notification preferences.' });
    } finally {
      setNotifSaving(false);
    }
  };

  // 9. Data & Privacy handlers
  const handleExportJson = async () => {
    setExportBusy(true);
    setDataMsg(null);
    try {
      const data = await api.exportAccountData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `codepulse-account-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setDataMsg({ type: 'ok', text: 'Personal data export downloaded.' });
    } catch (err: any) {
      setDataMsg({ type: 'err', text: err?.message || 'Failed to export account data.' });
    } finally {
      setExportBusy(false);
    }
  };

  const handleExportStatsCsv = async () => {
    setExportBusy(true);
    setDataMsg(null);
    try {
      const data = await api.exportAccountData();
      const rows: Array<string[]> = [['Platform', 'Username', 'Verified', 'Status', 'Last Synced']];
      for (const p of data.platforms || []) {
        rows.push([
          String(p.platform || ''),
          String(p.username || ''),
          p.is_verified ? 'Yes' : 'No',
          String(p.connection_status || ''),
          String(p.last_synced_at || '')
        ]);
      }
      const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `codepulse-coding-stats-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setDataMsg({ type: 'ok', text: 'Coding statistics CSV exported.' });
    } catch (err: any) {
      setDataMsg({ type: 'err', text: err?.message || 'Failed to export coding statistics.' });
    } finally {
      setExportBusy(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api.deleteAccount({ confirmation: deleteConfirmText.trim(), password: deletePassword });
      setDeleteOpen(false);
      if (onLogout) onLogout();
    } catch (err: any) {
      setDeleteError(err?.message || 'Failed to delete account.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const ALL_NAV_SECTIONS: Array<{ id: SettingsSectionId; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'personal', label: 'Personal Information', icon: User },
    { id: 'professional', label: 'Professional Information', icon: Briefcase },
    { id: 'education', label: 'Education', icon: GraduationCap },
    { id: 'social', label: 'Social Links', icon: Link2 },
    { id: 'account', label: 'Account & Email', icon: Mail },
    { id: 'visibility', label: 'Public Profile & Visibility', icon: Globe },
    { id: 'security', label: 'Security', icon: Shield },
    { id: 'data', label: 'Data & Privacy', icon: Database }
  ];

  const NAV_SECTIONS = isSuperAdmin
    ? ALL_NAV_SECTIONS.filter(s => s.id === 'account' || s.id === 'security')
    : ALL_NAV_SECTIONS;

  const renderFeedback = (msg: { type: 'ok' | 'err'; text: string } | null) => {
    if (!msg) return <span />;
    return (
      <span
        className={`text-xs font-mono flex items-center gap-1.5 ${
          msg.type === 'ok' ? 'text-emerald-600' : 'text-[var(--danger)]'
        }`}
      >
        {msg.type === 'ok' ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
        <span>{msg.text}</span>
      </span>
    );
  };

  return (
    <>
      <div className="flex flex-col lg:flex-row gap-5 items-start max-w-6xl animate-liquid-reveal">
        {/* Left Small Section Navigation Rail (unchanged compact rail pattern) */}
        <aside className="w-full lg:w-[235px] shrink-0 lg:sticky lg:top-4 space-y-3">
          {/* Mobile Compact Dropdown */}
          <div className="lg:hidden glass-panel rounded-2xl p-2.5">
            <label htmlFor="settings-mobile-nav" className="block text-[10px] font-mono uppercase text-[var(--muted)] mb-1">
              Settings Section
            </label>
            <select
              id="settings-mobile-nav"
              value={activeSection}
              onChange={(e) => handleSelectSection(e.target.value as SettingsSectionId)}
              className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-semibold text-[var(--text)]"
            >
              {NAV_SECTIONS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          {/* Desktop Vertical Rail */}
          <nav
            aria-label="Profile Settings Sections"
            className="hidden lg:flex flex-col gap-1 glass-panel rounded-2xl p-2"
          >
            {NAV_SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const active = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => handleSelectSection(sec.id)}
                  data-testid={`settings-nav-${sec.id}`}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all text-left focus:outline-none ${
                    active
                      ? 'bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] text-white shadow-[0_4px_14px_rgba(124,58,237,0.28)]'
                      : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)]/60'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{sec.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Compact Appearance Quick Toggle */}
          <div className="hidden lg:block glass-panel rounded-2xl p-3">
            <CreativeToggle
              size="sm"
              checked={theme === 'dark'}
              onChange={(checked) => setTheme(checked ? 'dark' : 'light')}
              label="Dark Mode"
              data-testid="settings-theme-toggle"
            />
          </div>
        </aside>

        {/* Right Main Settings Workspace */}
        <div className="flex-1 min-w-0 w-full space-y-4">
          {loadError && (
            <div className="p-3.5 rounded-2xl bg-[var(--danger-muted)] border border-[var(--danger)]/30 text-xs text-[var(--danger)] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{loadError}</span>
            </div>
          )}

          {loadingAll ? (
            <div className="glass-panel rounded-2xl p-6 space-y-4 animate-pulse">
              <div className="h-5 w-48 rounded bg-[var(--surface-hover)]" />
              <div className="h-16 rounded-xl bg-[var(--surface-hover)]" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="h-10 rounded-xl bg-[var(--surface-hover)]" />
                <div className="h-10 rounded-xl bg-[var(--surface-hover)]" />
              </div>
            </div>
          ) : (
            <>
              {/* 1. PERSONAL INFORMATION */}
              {activeSection === 'personal' && (
                <div className="glass-panel p-5 rounded-2xl space-y-5">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
                    <div className="flex items-center gap-2">
                      <User className="w-4 h-4 text-[var(--accent)]" />
                      <h2 className="font-bold text-sm text-[var(--text)]">Personal Information</h2>
                    </div>
                    {personalDirty && (
                      <span className="text-[11px] font-mono text-[var(--warm)]">Unsaved changes</span>
                    )}
                  </div>

                  {/* Profile Photo */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-4 border-b border-[var(--border-subtle)]">
                    <div className="w-16 h-16 rounded-full overflow-hidden bg-gradient-to-br from-[var(--accent)] to-[var(--neon-violet)] text-white flex items-center justify-center font-bold text-xl font-mono shrink-0 shadow-md">
                      {avatarPreview ? (
                        <img src={avatarPreview} alt="Profile avatar" className="w-full h-full object-cover" />
                      ) : (
                        (name || accountInfo.email || 'U').charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-[var(--text)]">Profile Photo</div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleFileSelected}
                          className="hidden"
                          data-testid="avatar-file-input"
                        />
                        <button
                          type="button"
                          disabled={photoBusy}
                          onClick={() => fileInputRef.current?.click()}
                          data-testid="upload-avatar-btn"
                          className="liquid-btn glass-pill px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Upload className="w-3.5 h-3.5 text-[var(--accent)]" />
                          <span>{photoBusy ? 'Uploading...' : 'Upload & Crop'}</span>
                        </button>
                        {avatarPreview && (
                          <button
                            type="button"
                            disabled={photoBusy}
                            onClick={handleRemovePhoto}
                            className="liquid-btn glass-pill px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--danger)] inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--muted)]">
                        PNG, JPG, or WebP up to 2 MB. Crop and reposition before saving.
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleSavePersonal} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-mono text-[var(--muted)] mb-1">
                          Display Name <span className="text-[var(--danger)]">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={100}
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          className="w-full px-3 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-mono text-[var(--muted)] mb-1">
                          Username
                        </label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-[var(--muted)]">@</span>
                          <input
                            type="text"
                            maxLength={40}
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            placeholder="your-handle"
                            data-testid="settings-username-input"
                            className="w-full pl-7 pr-3 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                          />
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px] font-mono">
                          <span className="text-[var(--muted)]">/@{publicHandle}</span>
                          {usernameStatus.checking ? (
                            <span className="text-[var(--muted)]">Checking...</span>
                          ) : usernameStatus.available === true ? (
                            <span className="text-emerald-600">Available</span>
                          ) : usernameStatus.available === false ? (
                            <span className="text-[var(--danger)]">{usernameStatus.reason}</span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-mono text-[var(--muted)]">Bio / About Me</label>
                        <span className="text-[10px] font-mono text-[var(--muted)]">{bio.length} / 300</span>
                      </div>
                      <textarea
                        rows={3}
                        maxLength={300}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="Tell other developers what you build or focus on..."
                        className="w-full px-3 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)] resize-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label className="block text-xs font-mono text-[var(--muted)] mb-1">Location</label>
                        <input
                          type="text"
                          maxLength={120}
                          value={location}
                          onChange={(e) => setLocation(e.target.value)}
                          placeholder="City, Country"
                          className="w-full px-3 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-mono text-[var(--muted)] mb-1">Website / Portfolio</label>
                        <input
                          type="url"
                          maxLength={300}
                          value={website}
                          onChange={(e) => setWebsite(e.target.value)}
                          placeholder="https://yoursite.dev"
                          className="w-full px-3 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-mono text-[var(--muted)]">Date of Birth</label>
                          <span className="text-[10px] font-mono text-[var(--muted)] flex items-center gap-1">
                            <Lock className="w-2.5 h-2.5" /> Private
                          </span>
                        </div>
                        <input
                          type="date"
                          value={dob}
                          onChange={(e) => setDob(e.target.value)}
                          className="w-full px-3 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      {renderFeedback(personalMsg)}
                      <button
                        type="submit"
                        disabled={!personalDirty || personalSaving}
                        className="liquid-btn px-4 py-2 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] text-white text-xs font-semibold disabled:opacity-40"
                      >
                        {personalSaving ? 'Saving...' : 'Save Personal Info'}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* 2. PROFESSIONAL INFORMATION (No Experience Level) */}
              {activeSection === 'professional' && (
                <div className="glass-panel p-5 rounded-2xl space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
                    <div className="flex items-center gap-2">
                      <Briefcase className="w-4 h-4 text-[var(--accent)]" />
                      <h2 className="font-bold text-sm text-[var(--text)]">Professional Information</h2>
                    </div>
                    {profDirty && <span className="text-[11px] font-mono text-[var(--warm)]">Unsaved changes</span>}
                  </div>

                  <form onSubmit={handleSaveProfessional} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-mono text-[var(--muted)] mb-1">
                          Current Role / Profession
                        </label>
                        <select
                          value={profession}
                          onChange={(e) => setProfession(e.target.value)}
                          className="w-full px-3 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                        >
                          <option value="">Select role (optional)</option>
                          {PROFESSION_SUGGESTIONS.map((role) => (
                            <option key={role} value={role}>
                              {role}
                            </option>
                          ))}
                        </select>
                      </div>

                      {profession === 'Other' && (
                        <div>
                          <label className="block text-xs font-mono text-[var(--muted)] mb-1">
                            Custom Role / Profession
                          </label>
                          <input
                            type="text"
                            maxLength={100}
                            value={customProfession}
                            onChange={(e) => setCustomProfession(e.target.value)}
                            placeholder="e.g. Systems Architect, Indie Hacker"
                            className="w-full px-3 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                          />
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-mono text-[var(--muted)] mb-1">
                          Organization / Company <span className="text-[10px]">(optional)</span>
                        </label>
                        <input
                          type="text"
                          maxLength={120}
                          value={organization}
                          onChange={(e) => setOrganization(e.target.value)}
                          placeholder="Company, studio, or independent"
                          className="w-full px-3 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-mono text-[var(--muted)] mb-1">
                          Industry <span className="text-[10px]">(optional)</span>
                        </label>
                        <input
                          type="text"
                          maxLength={100}
                          value={industry}
                          onChange={(e) => setIndustry(e.target.value)}
                          placeholder="e.g. FinTech, AI, Cloud Infrastructure"
                          className="w-full px-3 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-mono text-[var(--muted)] mb-1.5">
                        Areas of Interest
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={50}
                          value={interestInput}
                          onChange={(e) => setInterestInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddInterest();
                            }
                          }}
                          placeholder="e.g. Distributed Systems, Algorithms, WebAssembly"
                          className="flex-1 px-3 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                        />
                        <button
                          type="button"
                          onClick={handleAddInterest}
                          className="liquid-btn glass-pill px-3 py-2 rounded-xl text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
                          <span>Add</span>
                        </button>
                      </div>

                      {interests.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2.5">
                          {interests.map((tag) => (
                            <span
                              key={tag}
                              className="glass-pill px-2.5 py-1 rounded-full text-[11px] font-medium text-[var(--text)] inline-flex items-center gap-1.5"
                            >
                              <span>{tag}</span>
                              <button
                                type="button"
                                aria-label={`Remove ${tag}`}
                                onClick={() => setInterests(interests.filter((x) => x !== tag))}
                                className="text-[var(--muted)] hover:text-[var(--danger)]"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      {renderFeedback(profMsg)}
                      <button
                        type="submit"
                        disabled={!profDirty || profSaving}
                        className="liquid-btn px-4 py-2 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] text-white text-xs font-semibold disabled:opacity-40"
                      >
                        {profSaving ? 'Saving...' : 'Save Professional Info'}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* 3. EDUCATION (OPTIONAL, MULTIPLE ENTRIES) */}
              {activeSection === 'education' && (
                <div className="glass-panel p-5 rounded-2xl space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
                    <div>
                      <h2 className="font-bold text-sm text-[var(--text)] flex items-center gap-2">
                        <GraduationCap className="w-4 h-4 text-[var(--accent)]" />
                        <span>Education</span>
                        <span className="text-[10px] font-mono text-[var(--muted)] font-normal">(Optional)</span>
                      </h2>
                      <p className="text-[11px] text-[var(--muted)] mt-0.5">
                        Add degrees, certifications, or self-taught milestones—completely optional.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={openNewEducation}
                      className="liquid-btn glass-pill px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>Add Education</span>
                    </button>
                  </div>

                  {eduMsg && <div>{renderFeedback(eduMsg)}</div>}

                  {eduFormOpen && (
                    <form onSubmit={handleSaveEducation} className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-mono text-[var(--muted)] mb-1">Education Level</label>
                          <input
                            type="text"
                            value={eduForm.education_level}
                            onChange={(e) => setEduForm({ ...eduForm, education_level: e.target.value })}
                            placeholder="e.g. Undergraduate, Postgraduate, Bootcamp"
                            className="w-full px-3 py-1.5 bg-[var(--bg)] border border-[var(--border)] rounded-lg text-xs text-[var(--text)]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-mono text-[var(--muted)] mb-1">Degree / Qualification</label>
                          <input
                            type="text"
                            value={eduForm.degree}
                            onChange={(e) => setEduForm({ ...eduForm, degree: e.target.value })}
                            placeholder="e.g. B.Tech, B.Sc, Self-Taught"
                            className="w-full px-3 py-1.5 bg-[var(--bg)] border border-[var(--border)] rounded-lg text-xs text-[var(--text)]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-mono text-[var(--muted)] mb-1">Field of Study</label>
                          <input
                            type="text"
                            value={eduForm.field_of_study}
                            onChange={(e) => setEduForm({ ...eduForm, field_of_study: e.target.value })}
                            placeholder="e.g. Information Technology, Computer Science"
                            className="w-full px-3 py-1.5 bg-[var(--bg)] border border-[var(--border)] rounded-lg text-xs text-[var(--text)]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-mono text-[var(--muted)] mb-1">Institution / University</label>
                          <input
                            type="text"
                            value={eduForm.institution}
                            onChange={(e) => setEduForm({ ...eduForm, institution: e.target.value })}
                            placeholder="University or organization name"
                            className="w-full px-3 py-1.5 bg-[var(--bg)] border border-[var(--border)] rounded-lg text-xs text-[var(--text)]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-mono text-[var(--muted)] mb-1">Graduation Year</label>
                          <input
                            type="text"
                            maxLength={10}
                            value={eduForm.graduation_year}
                            onChange={(e) => setEduForm({ ...eduForm, graduation_year: e.target.value })}
                            placeholder="e.g. 2029 or 2022"
                            className="w-full px-3 py-1.5 bg-[var(--bg)] border border-[var(--border)] rounded-lg text-xs text-[var(--text)]"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEduFormOpen(false)}
                          className="liquid-btn glass-pill px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--text)]"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={eduBusy}
                          className="liquid-btn px-4 py-1.5 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] text-white text-xs font-semibold"
                        >
                          {eduBusy ? 'Saving...' : editingEduId ? 'Update Entry' : 'Add Entry'}
                        </button>
                      </div>
                    </form>
                  )}

                  {!eduFormOpen && educationList.length === 0 && (
                    <div className="flex items-center gap-2 flex-wrap pt-1">
                      <span className="text-[11px] font-mono text-[var(--muted)] mr-1">Quick add:</span>
                      {[
                        { label: 'B.Tech / B.E.', level: 'Undergraduate', degree: 'B.Tech' },
                        { label: 'B.Sc. / BCA', level: 'Undergraduate', degree: 'B.Sc' },
                        { label: 'M.Tech / M.Sc.', level: 'Postgraduate', degree: 'M.Tech' },
                        { label: 'Bootcamp', level: 'Bootcamp', degree: 'Certificate' },
                        { label: 'Self-Taught', level: 'Self-Taught', degree: 'Independent' }
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setEditingEduId(null);
                            setEduForm({
                              education_level: preset.level,
                              degree: preset.degree,
                              field_of_study: '',
                              institution: '',
                              graduation_year: ''
                            });
                            setEduFormOpen(true);
                            setEduMsg(null);
                          }}
                          className="glass-pill px-2.5 py-1 rounded-full text-[11px] font-semibold text-[var(--text)] hover:border-[var(--accent)]/40 inline-flex items-center gap-1 transition"
                        >
                          <Plus className="w-3 h-3 text-[var(--accent)]" />
                          <span>{preset.label}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {educationList.length > 0 && (
                    <div className="space-y-2.5">
                      {educationList.map((ed) => (
                        <div
                          key={ed.id}
                          className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] flex items-start justify-between gap-3"
                        >
                          <div className="space-y-0.5 text-xs">
                            <div className="font-semibold text-[var(--text)]">
                              {[ed.degree, ed.field_of_study].filter(Boolean).join(' · ') || ed.education_level || 'Education'}
                            </div>
                            <div className="text-[var(--muted)]">
                              {[ed.institution, ed.graduation_year].filter(Boolean).join(' • ')}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditEducation(ed)}
                              aria-label="Edit education"
                              className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)]"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteEducation(ed.id)}
                              aria-label="Delete education"
                              className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--danger)]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* 4. SOCIAL LINKS */}
              {activeSection === 'social' && (
                <div className="glass-panel p-5 rounded-2xl space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
                    <div>
                      <h2 className="font-bold text-sm text-[var(--text)] flex items-center gap-2">
                        <Link2 className="w-4 h-4 text-[var(--accent)]" />
                        <span>Social Links</span>
                      </h2>
                      <p className="text-[11px] text-[var(--muted)] mt-0.5">
                        Public profile links (GitHub, LinkedIn, X, YouTube, Portfolio, or Custom Links).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={openNewSocial}
                      className="liquid-btn glass-pill px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>Add Link</span>
                    </button>
                  </div>

                  {socMsg && <div>{renderFeedback(socMsg)}</div>}

                  {socFormOpen && (
                    <form onSubmit={handleSaveSocial} className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-mono text-[var(--muted)] mb-1">Platform</label>
                          <select
                            value={socForm.platform}
                            onChange={(e) => setSocForm({ ...socForm, platform: e.target.value as SocialLinkPlatform })}
                            className="w-full px-3 py-1.5 bg-[var(--bg)] border border-[var(--border)] rounded-lg text-xs text-[var(--text)]"
                          >
                            {SOCIAL_PLATFORMS.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {socForm.platform === 'custom' && (
                          <div>
                            <label className="block text-xs font-mono text-[var(--muted)] mb-1">Label</label>
                            <input
                              type="text"
                              maxLength={60}
                              value={socForm.label}
                              onChange={(e) => setSocForm({ ...socForm, label: e.target.value })}
                              placeholder="e.g. Tech Blog"
                              className="w-full px-3 py-1.5 bg-[var(--bg)] border border-[var(--border)] rounded-lg text-xs text-[var(--text)]"
                            />
                          </div>
                        )}

                        <div className={socForm.platform === 'custom' ? '' : 'sm:col-span-2'}>
                          <label className="block text-xs font-mono text-[var(--muted)] mb-1">URL</label>
                          <input
                            type="url"
                            required
                            value={socForm.url}
                            onChange={(e) => setSocForm({ ...socForm, url: e.target.value })}
                            placeholder={SOCIAL_PLATFORMS.find((x) => x.id === socForm.platform)?.placeholder}
                            className="w-full px-3 py-1.5 bg-[var(--bg)] border border-[var(--border)] rounded-lg text-xs text-[var(--text)]"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setSocFormOpen(false)}
                          className="liquid-btn glass-pill px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--text)]"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={socBusy}
                          className="liquid-btn px-4 py-1.5 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] text-white text-xs font-semibold"
                        >
                          {socBusy ? 'Saving...' : editingSocId ? 'Update Link' : 'Add Link'}
                        </button>
                      </div>
                    </form>
                  )}

                  {socialLinks.length === 0 ? (
                    <div className="p-6 text-center rounded-xl border border-dashed border-[var(--border)] text-xs text-[var(--muted)]">
                      No social links added yet.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {socialLinks.map((link) => (
                        <div
                          key={link.id}
                          className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {renderSocialIcon(link.platform)}
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[var(--text)]">
                                {link.label || SOCIAL_PLATFORMS.find((p) => p.id === link.platform)?.label || link.platform}
                              </div>
                              <a
                                href={link.url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[11px] font-mono text-[var(--accent)] hover:underline truncate block"
                              >
                                {link.url}
                              </a>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditSocial(link)}
                              aria-label="Edit social link"
                              className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)]"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSocial(link.id)}
                              aria-label="Delete social link"
                              className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--danger)]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* 5. ACCOUNT & EMAIL + JOIN CAMPUS */}
              {activeSection === 'account' && (
                <div className="space-y-5">
                  {!isSuperAdmin && <JoinCampusCard onMembershipChanged={() => window.location.reload()} />}
                  <div className="glass-panel p-5 rounded-2xl space-y-5">
                  <div className="flex items-center gap-2 pb-3 border-b border-[var(--border)]">
                    <Mail className="w-4 h-4 text-[var(--accent)]" />
                    <h2 className="font-bold text-sm text-[var(--text)]">Account &amp; Email</h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                      <div className="text-[10px] font-mono uppercase text-[var(--muted)]">Current Email</div>
                      <div className="font-semibold text-[var(--text)] mt-1 truncate">{accountInfo.email || '—'}</div>
                      <div className="mt-1">
                        {accountInfo.email_verified ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-600">
                            <CheckCircle2 className="w-3 h-3" /> Verified
                          </span>
                        ) : (
                          <span className="text-[10px] font-mono text-[var(--warm)]">Unverified</span>
                        )}
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                      <div className="text-[10px] font-mono uppercase text-[var(--muted)]">Account Created</div>
                      <div className="font-semibold text-[var(--text)] mt-1">
                        {accountInfo.created_at ? new Date(accountInfo.created_at).toLocaleDateString() : '—'}
                      </div>
                    </div>
                  </div>

                  {emailMsg && <div>{renderFeedback(emailMsg)}</div>}

                  <form onSubmit={handleRequestEmailChange} className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
                    <div className="text-xs font-semibold text-[var(--text)]">Change Email Address</div>
                    <p className="text-[11px] text-[var(--muted)]">
                      Your current email remains active until the new address is verified. A security notice is also sent to your current email.
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="email"
                        required
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        placeholder="new-email@example.com"
                        className="flex-1 px-3 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)]"
                      />
                      <button
                        type="submit"
                        disabled={emailBusy || !newEmail.trim()}
                        className="liquid-btn px-4 py-2 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] text-white text-xs font-semibold disabled:opacity-40 shrink-0"
                      >
                        {emailBusy ? 'Sending...' : 'Send Verification'}
                      </button>
                    </div>
                  </form>

                  {accountInfo.pending_email_change && (
                    <form
                      onSubmit={handleVerifyEmailToken}
                      className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--accent)]/30 space-y-2.5"
                    >
                      <div className="text-xs font-semibold text-[var(--text)]">
                        Pending verification for <span className="font-mono text-[var(--accent)]">{accountInfo.pending_email_change.new_email}</span>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={emailTokenInput}
                          onChange={(e) => setEmailTokenInput(e.target.value)}
                          placeholder="Paste verification token..."
                          className="flex-1 px-3 py-1.5 bg-[var(--bg)] border border-[var(--border)] rounded-lg text-xs font-mono text-[var(--text)]"
                        />
                        <button
                          type="submit"
                          disabled={emailBusy || !emailTokenInput.trim()}
                          className="liquid-btn glass-pill px-3.5 py-1.5 rounded-xl text-xs font-semibold text-[var(--text)]"
                        >
                          Verify Token
                        </button>
                      </div>
                    </form>
                  )}
                  </div>
                </div>
              )}

              {/* 6. PUBLIC PROFILE & VISIBILITY */}
              {activeSection === 'visibility' && (
                <div className="glass-panel p-5 rounded-2xl space-y-5">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
                    <div className="flex items-center gap-2">
                      <Globe className="w-4 h-4 text-[var(--accent)]" />
                      <h2 className="font-bold text-sm text-[var(--text)]">Public Profile &amp; Visibility</h2>
                    </div>
                    {visDirty && <span className="text-[11px] font-mono text-[var(--warm)]">Unsaved changes</span>}
                  </div>

                  {/* Public URL Bar */}
                  <div className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[10px] font-mono uppercase text-[var(--muted)]">Your Public Profile URL</div>
                      <div className="text-xs font-mono font-semibold text-[var(--accent)] truncate mt-0.5">
                        {publicUrl}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(publicUrl);
                          setCopiedUrl(true);
                          setTimeout(() => setCopiedUrl(false), 2000);
                        }}
                        className="liquid-btn glass-pill px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5"
                      >
                        {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-[var(--accent)]" />}
                        <span>{copiedUrl ? 'Copied' : 'Copy URL'}</span>
                      </button>
                      <a
                        href={`/@${publicHandle}`}
                        target="_blank"
                        rel="noreferrer"
                        className="liquid-btn glass-pill px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[var(--accent)]" />
                        <span>Open</span>
                      </a>
                      {onOpenPublicProfile && (
                        <button
                          type="button"
                          onClick={() => onOpenPublicProfile(publicHandle)}
                          className="liquid-btn px-3 py-1.5 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Preview</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <form onSubmit={handleSaveVisibility} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-2">
                      <div>
                        <label className="block text-xs font-mono text-[var(--muted)] mb-1">Country (for Leaderboard)</label>
                        <input
                          type="text"
                          value={vis.country}
                          onChange={(e) => setVis({ ...vis, country: e.target.value })}
                          placeholder="e.g. India"
                          className="w-full px-3 py-1.5 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-mono text-[var(--muted)] mb-1">College / Institution (for Leaderboard)</label>
                        <input
                          type="text"
                          value={vis.college}
                          onChange={(e) => setVis({ ...vis, college: e.target.value })}
                          placeholder="Optional"
                          className="w-full px-3 py-1.5 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)]"
                        />
                      </div>
                    </div>

                    <CreativeToggle
                      checked={vis.is_public}
                      onChange={(c) => setVis({ ...vis, is_public: c })}
                      label="Public Profile"
                      description="Allow visitors to view your /@username public developer page."
                    />
                    <CreativeToggle
                      checked={vis.leaderboard_visibility === 'public'}
                      onChange={(c) => setVis({ ...vis, leaderboard_visibility: c ? 'public' : 'private' })}
                      label="Leaderboard Visibility"
                      description="Independently control whether your verified score appears on CodePulse leaderboards."
                    />
                    <CreativeToggle
                      checked={vis.show_coding_stats}
                      onChange={(c) => setVis({ ...vis, show_coding_stats: c })}
                      label="Show Coding Statistics"
                      description="Display connected platforms, solved counts, difficulty, and contest ratings publicly."
                    />
                    <CreativeToggle
                      checked={vis.show_activity_history}
                      onChange={(c) => setVis({ ...vis, show_activity_history: c })}
                      label="Show Activity History"
                      description="Display submission heatmap and solve trajectory on your public profile."
                    />
                    <CreativeToggle
                      checked={vis.show_social_links}
                      onChange={(c) => setVis({ ...vis, show_social_links: c })}
                      label="Show Social Links"
                      description="Display your saved social and portfolio links on your public profile."
                    />
                    <CreativeToggle
                      checked={vis.show_professional_info}
                      onChange={(c) => setVis({ ...vis, show_professional_info: c })}
                      label="Show Professional Information"
                      description="Display your role, organization, industry, and areas of interest publicly."
                    />
                    <CreativeToggle
                      checked={vis.show_education}
                      onChange={(c) => setVis({ ...vis, show_education: c })}
                      label="Show Education"
                      description="Display your optional education entries on your public profile."
                    />

                    <div className="flex items-center justify-between pt-2">
                      {renderFeedback(visMsg)}
                      <button
                        type="submit"
                        disabled={!visDirty || visSaving}
                        className="liquid-btn px-4 py-2 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] text-white text-xs font-semibold disabled:opacity-40"
                      >
                        {visSaving ? 'Saving...' : 'Save Visibility'}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* 7. SECURITY */}
              {activeSection === 'security' && (
                <div className="glass-panel p-5 rounded-2xl space-y-5">
                  <div className="flex items-center gap-2 pb-3 border-b border-[var(--border)]">
                    <Shield className="w-4 h-4 text-[var(--accent)]" />
                    <h2 className="font-bold text-sm text-[var(--text)]">Security</h2>
                  </div>

                  {secMsg && <div>{renderFeedback(secMsg)}</div>}

                  {/* Change Password */}
                  <form onSubmit={handleChangePassword} className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[var(--text)]">
                          {secInfo?.has_password === false ? 'Set Account Password' : 'Change Password'}
                        </div>
                        <p className="text-[11px] text-[var(--muted)] mt-0.5">
                          Minimum 8 characters including letters and numbers.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowPwds((v) => !v)}
                        className="glass-pill px-2.5 py-1 rounded-lg text-[11px] font-mono text-[var(--muted)] hover:text-[var(--text)] inline-flex items-center gap-1 shrink-0"
                      >
                        {showPwds ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        <span>{showPwds ? 'Hide' : 'Show'}</span>
                      </button>
                    </div>

                    <div
                      className={`grid grid-cols-1 gap-3 ${
                        secInfo?.has_password !== false ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                      }`}
                    >
                      {secInfo?.has_password !== false && (
                        <div>
                          <label className="block text-xs font-mono text-[var(--muted)] mb-1">Current Password</label>
                          <input
                            type={showPwds ? 'text' : 'password'}
                            required
                            value={pwdForm.current_password}
                            onChange={(e) => setPwdForm({ ...pwdForm, current_password: e.target.value })}
                            placeholder="••••••••"
                            className="w-full px-3 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                          />
                        </div>
                      )}
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-mono text-[var(--muted)]">New Password</label>
                          {passwordStrength && (
                            <span className={`text-[10px] font-mono font-semibold ${passwordStrength.color}`}>
                              {passwordStrength.label}
                            </span>
                          )}
                        </div>
                        <input
                          type={showPwds ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={pwdForm.new_password}
                          onChange={(e) => setPwdForm({ ...pwdForm, new_password: e.target.value })}
                          placeholder="At least 8 characters"
                          className="w-full px-3 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-mono text-[var(--muted)] mb-1">Confirm Password</label>
                        <input
                          type={showPwds ? 'text' : 'password'}
                          required
                          value={pwdForm.confirm_password}
                          onChange={(e) => setPwdForm({ ...pwdForm, confirm_password: e.target.value })}
                          placeholder="Repeat new password"
                          className="w-full px-3 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] font-mono text-[var(--muted)]">
                        {pwdForm.confirm_password && pwdForm.new_password !== pwdForm.confirm_password ? (
                          <span className="text-[var(--danger)]">Passwords do not match</span>
                        ) : (
                          'Updating revokes other active sessions.'
                        )}
                      </span>
                      <button
                        type="submit"
                        disabled={
                          pwdBusy ||
                          !pwdForm.new_password ||
                          pwdForm.new_password !== pwdForm.confirm_password
                        }
                        className="liquid-btn px-4 py-2 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] text-white text-xs font-semibold disabled:opacity-40 shrink-0"
                      >
                        {pwdBusy ? 'Updating...' : secInfo?.has_password === false ? 'Set Password' : 'Update Password'}
                      </button>
                    </div>
                  </form>

                  {/* Active Sessions */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-semibold text-[var(--text)]">Active Sessions &amp; Login History</div>
                      <button
                        type="button"
                        onClick={() => setConfirmLogoutAll(true)}
                        className="text-[11px] font-semibold text-[var(--danger)] hover:underline inline-flex items-center gap-1"
                      >
                        <LogOut className="w-3 h-3" />
                        <span>Log out all devices</span>
                      </button>
                    </div>

                    {confirmLogoutAll && (
                      <div className="p-3 rounded-xl bg-[var(--danger-muted)] border border-[var(--danger)]/30 flex items-center justify-between gap-2 text-xs">
                        <span className="text-[var(--danger)]">Sign out from all active sessions?</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setConfirmLogoutAll(false)}
                            className="glass-pill px-2.5 py-1 rounded-lg text-[11px]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleLogoutAll}
                            className="px-2.5 py-1 rounded-lg bg-[var(--danger)] text-white text-[11px] font-semibold"
                          >
                            Confirm
                          </button>
                        </div>
                      </div>
                    )}

                    {secLoading ? (
                      <div className="h-16 rounded-xl bg-[var(--surface-hover)] animate-pulse" />
                    ) : !secInfo || secInfo.login_history.length === 0 ? (
                      <div className="p-4 rounded-xl border border-dashed border-[var(--border)] text-xs text-[var(--muted)]">
                        No Better Auth session records found for the current token.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {secInfo.login_history.slice(0, 8).map((s) => (
                          <div
                            key={s.id}
                            className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-[var(--text)] truncate flex items-center gap-2">
                                <span className="truncate">{s.userAgent || 'Browser / API Session'}</span>
                                {s.is_current ? (
                                  <span className="px-1.5 py-0.5 rounded bg-[var(--accent-muted)] text-[var(--accent)] text-[10px] font-mono">
                                    Current
                                  </span>
                                ) : null}
                              </div>
                              <div className="text-[11px] font-mono text-[var(--muted)] mt-0.5">
                                {s.ipAddress ? `${s.ipAddress} · ` : ''}
                                Active {new Date(s.updatedAt || s.createdAt).toLocaleString()}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRevokeSession(s.id)}
                              className="text-[11px] font-mono text-[var(--danger)] hover:underline shrink-0"
                            >
                              Revoke
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 9. DATA & PRIVACY */}
              {activeSection === 'data' && (
                <div className="glass-panel p-5 rounded-2xl space-y-5">
                  <div className="flex items-center gap-2 pb-3 border-b border-[var(--border)]">
                    <Database className="w-4 h-4 text-[var(--accent)]" />
                    <h2 className="font-bold text-sm text-[var(--text)]">Data &amp; Privacy</h2>
                  </div>

                  {/* Manage Connected Platforms & Privacy Shortcut */}
                  <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-semibold text-[var(--text)]">Connected Platforms &amp; Account Data</div>
                      <button
                        type="button"
                        onClick={() => handleSelectSection('visibility')}
                        className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
                      >
                        Manage Privacy Settings →
                      </button>
                    </div>
                    <div className="divide-y divide-[var(--border-subtle)]">
                      {platforms.map((p) => (
                        <div key={p.platform} className="py-2 flex items-center justify-between text-xs">
                          <div>
                            <span className="font-semibold text-[var(--text)] capitalize">{p.platform}</span>{' '}
                            <span className="text-[11px] font-mono text-[var(--muted)]">
                              {p.connected ? `@${p.username}` : 'Not connected'}
                            </span>
                          </div>
                          {p.connected ? (
                            <button
                              type="button"
                              onClick={() => onDisconnectPlatform(p.platform)}
                              className="text-[11px] font-mono text-[var(--danger)] hover:underline"
                            >
                              Disconnect
                            </button>
                          ) : onConnectPlatform ? (
                            <button
                              type="button"
                              onClick={() => onConnectPlatform(p.platform)}
                              className="text-[11px] font-mono text-[var(--accent)] hover:underline"
                            >
                              Connect
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Delete Account */}
                  <div className="p-4 rounded-xl bg-[var(--danger-muted)]/60 border border-[var(--danger)]/30 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-[var(--danger)]">Delete Account</div>
                        <p className="text-[11px] text-[var(--muted)] mt-0.5">
                          Permanently remove your profile, connected platforms, leaderboard scores, and active sessions.
                        </p>
                      </div>
                      {!deleteOpen && (
                        <button
                          type="button"
                          onClick={() => setDeleteOpen(true)}
                          className="px-3 py-1.5 rounded-xl border border-[var(--danger)]/40 text-[var(--danger)] text-xs font-semibold shrink-0 hover:bg-[var(--danger)] hover:text-white transition"
                        >
                          Delete Account
                        </button>
                      )}
                    </div>

                    {deleteOpen && (
                      <form onSubmit={handleDeleteAccount} className="space-y-3 pt-2 border-t border-[var(--danger)]/20">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-mono text-[var(--text)] mb-1">
                              Type <strong>DELETE</strong> to confirm
                            </label>
                            <input
                              type="text"
                              required
                              value={deleteConfirmText}
                              onChange={(e) => setDeleteConfirmText(e.target.value)}
                              placeholder="DELETE"
                              className="w-full px-3 py-1.5 bg-[var(--bg)] border border-[var(--danger)]/40 rounded-lg text-xs font-mono text-[var(--text)]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-mono text-[var(--text)] mb-1">
                              Current Password (for reauthentication)
                            </label>
                            <input
                              type="password"
                              value={deletePassword}
                              onChange={(e) => setDeletePassword(e.target.value)}
                              placeholder="Enter password"
                              className="w-full px-3 py-1.5 bg-[var(--bg)] border border-[var(--danger)]/40 rounded-lg text-xs text-[var(--text)]"
                            />
                          </div>
                        </div>
                        {deleteError && (
                          <div className="text-xs font-mono text-[var(--danger)]">{deleteError}</div>
                        )}
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteOpen(false);
                              setDeleteConfirmText('');
                              setDeletePassword('');
                              setDeleteError(null);
                            }}
                            className="liquid-btn glass-pill px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--text)]"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={deleteBusy || deleteConfirmText.trim() !== 'DELETE'}
                            className="px-4 py-1.5 rounded-xl bg-[var(--danger)] text-white text-xs font-semibold disabled:opacity-40"
                          >
                            {deleteBusy ? 'Deleting...' : 'Permanently Delete Account'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {cropSrc && (
        <PhotoCropModal
          imageSrc={cropSrc}
          onCancel={() => setCropSrc(null)}
          onConfirm={handleConfirmCrop}
        />
      )}
    </>
  );
};
