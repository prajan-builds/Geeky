import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './src/lib/supabase';
import { loadCloudWorkspace, saveCloudWorkspace } from './src/lib/workspaceSync';
import {
  LayoutDashboard,
  CheckSquare,
  Flame,
  Clock,
  Calendar,
  Target,
  BarChart3,
  Sparkles,
  Bell,
  User,
  Plus,
  Search,
  Trash2,
  Pencil,
  Check,
  X,
  Sun,
  Moon,
  RefreshCw,
  Quote,
  Flag,
  Tag,
  Repeat,
  Settings,
  Download,
  Upload,
  Play,
  Pause,
  RotateCcw,
  Maximize2,
  Minimize2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Archive,
  ListChecks,
  Cloud,
  CloudOff,
  Shield,
  Send,
  Menu,
  Volume2,
  VolumeX,
  ArrowRight,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

// =============================================================================
// 1. CONSTANTS & STORAGE KEYS (With Phase 1 Backward-Compatible Migration)
// =============================================================================

const LEGACY_KEYS = {
  TASKS: 'interactive_todo_tasks_v1',
  HABITS: 'interactive_habit_tracker_v1',
  PROFILE: 'interactive_profile_v1',
  THEME: 'interactive_theme_v1',
  QUOTE_VISIBLE: 'interactive_quote_visible_v1',
};

const STORAGE_KEYS = {
  STATE: 'pph_workspace_v2',
  BACKUP_PHASE1: 'pph_backup_phase1_v1',
  TIMER: 'pph_active_timer_v2',
  ACTIVE_TAB: 'pph_active_tab_v2',
};

const CATEGORIES = ['General', 'Work', 'Personal', 'Health', 'Learning', 'Finance'];
const PRIORITIES = ['high', 'medium', 'low'];
const RECURRENCES = ['none', 'daily', 'weekly', 'monthly', 'custom'];
const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const MOTIVATIONAL_QUOTES = [
  { text: 'Small daily improvements over time lead to stunning results.', author: 'Robin Sharma' },
  { text: 'We are what we repeatedly do. Excellence, then, is not an act, but a habit.', author: 'Will Durant' },
  { text: 'You do not rise to the level of your goals. You fall to the level of your systems.', author: 'James Clear' },
  { text: 'Focus on being productive instead of busy.', author: 'Tim Ferriss' },
  { text: 'The secret of getting ahead is getting started.', author: 'Mark Twain' },
  { text: 'Discipline is choosing between what you want now and what you want most.', author: 'Abraham Lincoln' },
  { text: 'Consistency beats intensity when intensity cannot be sustained.', author: 'Productivity Principle' },
];

// =============================================================================
// 2. DATE, TIMEZONE & DOMAIN UTILITIES (Pure Business Logic)
// =============================================================================

function uid(prefix = 'id') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Formats a Date object as local YYYY-MM-DD (safe across timezones). */
function formatDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Parses YYYY-MM-DD into a local midnight Date. */
function parseDateKey(dateKey) {
  if (!dateKey || typeof dateKey !== 'string') return new Date();
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** Returns local YYYY-MM-DD offset by daysAgo (positive = past, negative = future). */
function getDateKeyOffset(daysAgo = 0) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return formatDateKey(d);
}

/** Advances a YYYY-MM-DD date string by recurrence rule. */
function getNextRecurrenceDate(baseDateKey, recurrence, customIntervalDays = 2) {
  const d = parseDateKey(baseDateKey || getDateKeyOffset(0));
  if (recurrence === 'daily') d.setDate(d.getDate() + 1);
  else if (recurrence === 'weekly') d.setDate(d.getDate() + 7);
  else if (recurrence === 'monthly') d.setMonth(d.getMonth() + 1);
  else if (recurrence === 'custom') d.setDate(d.getDate() + Math.max(2, Number(customIntervalDays) || 2));
  return formatDateKey(d);
}

function getTimeGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getInitials(name) {
  const parts = (name || 'U').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatDueMeta(dueDate) {
  if (!dueDate) return null;
  const today = getDateKeyOffset(0);
  const tomorrow = getDateKeyOffset(-1);
  if (dueDate === today) return { label: 'Today', isOverdue: false, isToday: true };
  if (dueDate === tomorrow) return { label: 'Tomorrow', isOverdue: false, isToday: false };
  const isOverdue = dueDate < today;
  const formatted = parseDateKey(dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return { label: formatted, isOverdue, isToday: false };
}

function timeToMinutes(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return 0;
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function formatTimerClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/** Checks if a habit is scheduled for a given Date object. */
function isHabitScheduledOnDate(habit, dateObj) {
  const day = dateObj.getDay(); // 0=Sun..6=Sat
  const schedule = habit.schedule || 'daily';
  if (schedule === 'daily') return true;
  if (schedule === 'weekdays') return day >= 1 && day <= 5;
  if (schedule === 'weekends') return day === 0 || day === 6;
  if (schedule === 'custom') {
    const days = Array.isArray(habit.customDays) && habit.customDays.length > 0 ? habit.customDays : [0, 1, 2, 3, 4, 5, 6];
    return days.includes(day);
  }
  return true;
}

/** Computes genuine current streak, longest streak, 7d/30d consistency, and missed days for a habit. */
function computeHabitStats(habit, habitLogs) {
  const logs = habitLogs.filter((l) => l.habitId === habit.id).map((l) => l.dateKey);
  const logSet = new Set(logs);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const created = new Date(habit.createdAt || Date.now());
  created.setHours(0, 0, 0, 0);

  // Current streak (respects scheduled days, starts from today or most recent scheduled day)
  let currentStreak = 0;
  let cursor = new Date(today);
  const todayKey = formatDateKey(today);
  if (!logSet.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
  }
  for (let i = 0; i < 365; i++) {
    if (isHabitScheduledOnDate(habit, cursor)) {
      if (logSet.has(formatDateKey(cursor))) {
        currentStreak++;
      } else {
        break;
      }
    }
    cursor.setDate(cursor.getDate() - 1);
  }

  // Longest streak across all recorded logs
  const sortedUnique = Array.from(logSet).sort();
  let longestStreak = 0;
  if (sortedUnique.length > 0) {
    let run = 0;
    const start = parseDateKey(sortedUnique[0]);
    const end = parseDateKey(sortedUnique[sortedUnique.length - 1]);
    const scan = new Date(start);
    while (scan <= end) {
      if (isHabitScheduledOnDate(habit, scan)) {
        if (logSet.has(formatDateKey(scan))) {
          run++;
          if (run > longestStreak) longestStreak = run;
        } else {
          run = 0;
        }
      }
      scan.setDate(scan.getDate() + 1);
    }
  }

  // Weekly (7d) & Monthly (30d) consistency + Missed days since creation (last 30d window)
  const calcWindow = (days) => {
    let scheduled = 0;
    let completed = 0;
    let missed = 0;
    for (let i = 0; i < days; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      if (d < created) continue;
      if (isHabitScheduledOnDate(habit, d)) {
        scheduled++;
        if (logSet.has(formatDateKey(d))) completed++;
        else if (i > 0) missed++; // Don't count today as missed yet
      }
    }
    return {
      pct: scheduled === 0 ? 0 : Math.round((completed / scheduled) * 100),
      completed,
      scheduled,
      missed,
    };
  };

  const week = calcWindow(7);
  const month = calcWindow(30);

  return {
    currentStreak,
    longestStreak: Math.max(longestStreak, currentStreak),
    weeklyPct: week.pct,
    monthlyPct: month.pct,
    missedLast30: month.missed,
    totalCompletions: logSet.size,
  };
}

/** Gentle Web Audio chime for Focus Timer completion. */
function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18); // A5
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.7);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.72);
  } catch {
    // Ignore audio context blocks
  }
}

// =============================================================================
// 3. SAFE MIGRATION & WORKSPACE PERSISTENCE
// =============================================================================

function createDefaultWorkspace() {
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;

  return {
    version: 2,
    migratedFromPhase1: false,
    profile: { name: 'Friend', dob: '', photo: '', email: '' },
    tasks: [],
    taskCompletions: [],
    habits: [],
    habitLogs: [],
    focusSessions: [],
    plannerEvents: [],
    goals: [],
    reminders: [],
    settings: {
      theme: prefersDark ? 'dark' : 'light',
      quoteVisible: true,
      focusDuration: 25,
      shortBreakDuration: 5,
      longBreakDuration: 15,
      soundEnabled: true,
      notificationsEnabled: false,
      aiConsentGranted: false,
      aiEndpoint: '',
      supabaseUrl: '',
      supabaseAnonKey: '',
    },
    sync: {
      lastSyncedAt: null,
      pendingChanges: 0,
      userEmail: '',
    },
  };
}

/**
 * Safely loads v2 workspace or migrates Phase 1 localStorage without losing data.
 * Creates an immutable Phase 1 backup before migrating. Never injects fake history.
 */
function loadOrMigrateWorkspace() {
  try {
    const existingV2 = localStorage.getItem(STORAGE_KEYS.STATE);
    if (existingV2) {
      const parsed = JSON.parse(existingV2);
      const base = createDefaultWorkspace();
      return {
        ...base,
        ...parsed,
        profile: { ...base.profile, ...(parsed.profile || {}) },
        settings: { ...base.settings, ...(parsed.settings || {}) },
        sync: { ...base.sync, ...(parsed.sync || {}) },
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        taskCompletions: Array.isArray(parsed.taskCompletions) ? parsed.taskCompletions : [],
        habits: Array.isArray(parsed.habits) ? parsed.habits : [],
        habitLogs: Array.isArray(parsed.habitLogs) ? parsed.habitLogs : [],
        focusSessions: Array.isArray(parsed.focusSessions) ? parsed.focusSessions : [],
        plannerEvents: Array.isArray(parsed.plannerEvents) ? parsed.plannerEvents : [],
        goals: Array.isArray(parsed.goals) ? parsed.goals : [],
        reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
      };
    }

    // Attempt safe migration from Phase 1 keys
    const legacyTasksRaw = localStorage.getItem(LEGACY_KEYS.TASKS);
    const legacyHabitsRaw = localStorage.getItem(LEGACY_KEYS.HABITS);
    const legacyProfileRaw = localStorage.getItem(LEGACY_KEYS.PROFILE);
    const legacyTheme = localStorage.getItem(LEGACY_KEYS.THEME);
    const legacyQuote = localStorage.getItem(LEGACY_KEYS.QUOTE_VISIBLE);

    const workspace = createDefaultWorkspace();

    if (legacyTasksRaw || legacyHabitsRaw || legacyProfileRaw) {
      // Save untouched backup first
      localStorage.setItem(
        STORAGE_KEYS.BACKUP_PHASE1,
        JSON.stringify({
          backedUpAt: new Date().toISOString(),
          tasks: legacyTasksRaw,
          habits: legacyHabitsRaw,
          profile: legacyProfileRaw,
          theme: legacyTheme,
        })
      );

      // Migrate Profile
      if (legacyProfileRaw) {
        try {
          const p = JSON.parse(legacyProfileRaw);
          workspace.profile = {
            name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : 'Friend',
            dob: typeof p.dob === 'string' ? p.dob : '',
            photo: typeof p.photo === 'string' ? p.photo : '',
            email: '',
          };
        } catch {
          // keep default
        }
      }

      // Migrate Theme & Quote preference
      if (legacyTheme === 'dark' || legacyTheme === 'light') {
        workspace.settings.theme = legacyTheme;
      }
      if (legacyQuote !== null) {
        workspace.settings.quoteVisible = legacyQuote === 'true';
      }

      // Migrate Tasks + real completion records (skipping known synthetic starter IDs if desired, or preserving user edits)
      if (legacyTasksRaw) {
        try {
          const parsedTasks = JSON.parse(legacyTasksRaw);
          if (Array.isArray(parsedTasks)) {
            const seenIds = new Set();
            parsedTasks.forEach((t) => {
              if (!t || !t.text || seenIds.has(t.id)) return;
              seenIds.add(t.id);
              const taskId = t.id || uid('task');
              const completed = Boolean(t.completed);
              workspace.tasks.push({
                id: taskId,
                title: String(t.text).trim(),
                description: '',
                priority: PRIORITIES.includes(t.priority) ? t.priority : 'medium',
                category: CATEGORIES.includes(t.category) ? t.category : 'General',
                tags: [],
                startDate: '',
                dueDate: typeof t.dueDate === 'string' ? t.dueDate : '',
                recurrence: RECURRENCES.includes(t.period) ? t.period : 'none',
                customIntervalDays: Number(t.customIntervalDays) >= 2 ? Number(t.customIntervalDays) : 2,
                completed,
                completedAt: completed ? Date.now() : null,
                archived: false,
                goalId: '',
                subtasks: [],
                reminderTime: '',
                createdAt: t.createdAt || Date.now(),
                updatedAt: Date.now(),
              });
              if (completed && t.completedDate) {
                workspace.taskCompletions.push({
                  id: uid('tc'),
                  taskId,
                  dateKey: t.completedDate,
                  completedAt: t.createdAt || Date.now(),
                });
              }
            });
          }
        } catch {
          // skip corrupt legacy tasks
        }
      }

      // Migrate Habits + real completion logs
      if (legacyHabitsRaw) {
        try {
          const parsedHabits = JSON.parse(legacyHabitsRaw);
          if (Array.isArray(parsedHabits)) {
            const seenHabitIds = new Set();
            parsedHabits.forEach((h) => {
              if (!h || !h.name || seenHabitIds.has(h.id)) return;
              seenHabitIds.add(h.id);
              const habitId = h.id || uid('habit');
              workspace.habits.push({
                id: habitId,
                name: String(h.name).trim(),
                type: h.type === 'quit' ? 'quit' : 'build',
                schedule: 'daily',
                customDays: [0, 1, 2, 3, 4, 5, 6],
                goalId: '',
                reminderTime: '',
                createdAt: h.createdAt || Date.now(),
              });
              // Preserve genuine recorded dates (excluding synthetic starter IDs' fake past dates if untouched)
              if (Array.isArray(h.completedDates)) {
                const uniqueDates = Array.from(new Set(h.completedDates));
                uniqueDates.forEach((dk) => {
                  if (typeof dk === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dk)) {
                    workspace.habitLogs.push({
                      id: uid('hl'),
                      habitId,
                      dateKey: dk,
                      completedAt: Date.now(),
                    });
                  }
                });
              }
            });
          }
        } catch {
          // skip corrupt legacy habits
        }
      }

      workspace.migratedFromPhase1 = true;
    }

    localStorage.setItem(STORAGE_KEYS.STATE, JSON.stringify(workspace));
    return workspace;
  } catch {
    return createDefaultWorkspace();
  }
}

function loadActiveTimer(defaultFocusMin = 25) {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.TIMER);
    if (!raw) {
      return {
        mode: 'focus', // focus | shortBreak | longBreak
        status: 'idle', // idle | running | paused
        durationSec: defaultFocusMin * 60,
        remainingSec: defaultFocusMin * 60,
        targetEndTime: null,
        startedAt: null,
        taskId: '',
        notes: '',
        completedCycles: 0,
      };
    }
    const parsed = JSON.parse(raw);
    if (parsed.status === 'running' && parsed.targetEndTime) {
      const rem = Math.max(0, Math.ceil((parsed.targetEndTime - Date.now()) / 1000));
      return { ...parsed, remainingSec: rem };
    }
    return parsed;
  } catch {
    return {
      mode: 'focus',
      status: 'idle',
      durationSec: defaultFocusMin * 60,
      remainingSec: defaultFocusMin * 60,
      targetEndTime: null,
      startedAt: null,
      taskId: '',
      notes: '',
      completedCycles: 0,
    };
  }
}

// =============================================================================
// 4. DESIGN TOKENS (Minimal, High-Contrast Light & Dark)
// =============================================================================

function getThemeTokens(isDark) {
  return {
    appBg: isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900',
    surface: isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200/90',
    surfaceSubtle: isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50/90 border-slate-200/80',
    cardHover: isDark ? 'hover:border-slate-700' : 'hover:border-slate-300',
    input: isDark
      ? 'bg-slate-800/80 border-slate-700 text-slate-100 placeholder-slate-500 focus:bg-slate-800'
      : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:bg-white',
    mutedText: isDark ? 'text-slate-400' : 'text-slate-500',
    subtleText: isDark ? 'text-slate-500' : 'text-slate-400',
    headingText: isDark ? 'text-white' : 'text-slate-900',
    divider: isDark ? 'border-slate-800' : 'border-slate-200/80',
    pillBg: isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600',
    pillActive: isDark ? 'bg-slate-900 text-white shadow-sm' : 'bg-white text-slate-900 shadow-sm',
    navItemIdle: isDark
      ? 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70'
      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100',
    navItemActive: isDark ? 'bg-indigo-500/15 text-indigo-300' : 'bg-indigo-50 text-indigo-700',
  };
}

// =============================================================================
// 5. MAIN APPLICATION SHELL
// =============================================================================

export default function App() {
  const [workspace, setWorkspace] = useState(loadOrMigrateWorkspace);
  const [timer, setTimer] = useState(() => loadActiveTimer(workspace.settings.focusDuration));
  const [activeTab, setActiveTab] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.ACTIVE_TAB) || 'dashboard';
    } catch {
      return 'dashboard';
    }
  });
  const [quoteIndex, setQuoteIndex] = useState(() => new Date().getDate() % MOTIVATIONAL_QUOTES.length);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [focusFullscreen, setFocusFullscreen] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [toast, setToast] = useState(null);
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState('');
  const [syncStatus, setSyncStatus] = useState('checking');
  const [syncError, setSyncError] = useState('');
  const [cloudReady, setCloudReady] = useState(false);

  const isDark = workspace.settings.theme === 'dark';
  const t = useMemo(() => getThemeTokens(isDark), [isDark]);
  const todayKey = getDateKeyOffset(0);

  const showToast = useCallback((message, tone = 'info') => {
    setToast({ id: Date.now(), message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(id);
  }, [toast]);


  // Restore the signed-in user and listen for login/logout changes.
  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      setSyncStatus('not-configured');
      return;
    }
    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setAuthMessage(error.message);
      setSession(data.session);
      setAuthLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthLoading(false);
      setAuthMessage('');
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  // Load the signed-in user's cloud workspace. Merge records by ID so local
  // work is not discarded on the first login; keep a local safety snapshot too.
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId || !supabase) {
      setCloudReady(false);
      return;
    }
    let cancelled = false;
    setCloudReady(false);
    setSyncStatus('loading');
    setSyncError('');
    (async () => {
      try {
        const remote = await loadCloudWorkspace(userId);
        if (cancelled) return;
        const rawLocalSnapshot = workspace;
        const signedInEmail = (session?.user?.email || '').toLowerCase();
        const localOwnerEmail = (rawLocalSnapshot.sync?.userEmail || '').toLowerCase();
        const localSnapshot = localOwnerEmail && signedInEmail && localOwnerEmail !== signedInEmail
          ? createDefaultWorkspace()
          : rawLocalSnapshot;
        try {
          localStorage.setItem(`geeky_pre_cloud_backup_${userId}`, JSON.stringify({
            backedUpAt: new Date().toISOString(),
            workspace: rawLocalSnapshot,
          }));
        } catch { /* local backup is best-effort */ }
        if (remote?.workspace && typeof remote.workspace === 'object') {
          const cloud = remote.workspace as Record<string, any>;
          const merged: Record<string, any> = {
            ...createDefaultWorkspace(),
            ...cloud,
            profile: { ...localSnapshot.profile, ...(cloud.profile || {}) },
            settings: { ...localSnapshot.settings, ...(cloud.settings || {}) },
            sync: { ...localSnapshot.sync, ...(cloud.sync || {}), userEmail: session?.user?.email || '' },
          };
          ['tasks', 'taskCompletions', 'habits', 'habitLogs', 'focusSessions', 'plannerEvents', 'goals', 'reminders'].forEach((key) => {
            const localItems = Array.isArray((localSnapshot as any)[key]) ? (localSnapshot as any)[key] : [];
            const cloudItems = Array.isArray(cloud[key]) ? cloud[key] : [];
            const byId = new Map<string, any>();
            [...localItems, ...cloudItems].forEach((item: any, index: number) => {
              if (item && item.id) byId.set(String(item.id), item);
              else byId.set(`${key}-${index}`, item);
            });
            merged[key] = Array.from(byId.values());
          });
          setWorkspace(merged as any);
        } else {
          await saveCloudWorkspace(userId, {
            ...localSnapshot,
            sync: { ...localSnapshot.sync, userEmail: session?.user?.email || '' },
          });
          setWorkspace({
            ...localSnapshot,
            sync: { ...localSnapshot.sync, userEmail: session?.user?.email || '' },
          } as any);
        }
        if (!cancelled) {
          setCloudReady(true);
          setSyncStatus('synced');
        }
      } catch (error: any) {
        if (!cancelled) {
          setSyncStatus('error');
          setSyncError(error?.message || 'Could not load cloud data.');
        }
      }
    })();
    return () => { cancelled = true; };
  }, [session?.user?.id]);

  // Automatically save workspace changes to Supabase after a short pause.
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId || !cloudReady || !isOnline) return;
    const timeout = window.setTimeout(async () => {
      try {
        await saveCloudWorkspace(userId, {
          ...workspace,
          sync: { ...workspace.sync, userEmail: session?.user?.email || '' },
        });
        setSyncStatus('synced');
        setSyncError('');
      } catch (error: any) {
        setSyncStatus('error');
        setSyncError(error?.message || 'Cloud save failed. Your data remains on this device.');
      }
    }, 1000);
    return () => window.clearTimeout(timeout);
  }, [workspace, session?.user?.id, cloudReady, isOnline]);

  const handleAuthSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) {
      setAuthMessage('Supabase is not configured. Check the Vercel environment variables.');
      return;
    }
    setAuthBusy(true);
    setAuthMessage('');
    try {
      if (authMode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: authEmail.trim(),
          password: authPassword,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (!data.session) {
          setAuthMessage('Account created. Check your email to confirm your address, then sign in.');
        } else {
          setAuthMessage('Account created successfully.');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: authEmail.trim(),
          password: authPassword,
        });
        if (error) throw error;
      }
    } catch (error: any) {
      setAuthMessage(error?.message || 'Authentication failed. Please try again.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!supabase || !authEmail.trim()) {
      setAuthMessage('Enter your email address first.');
      return;
    }
    setAuthBusy(true);
    setAuthMessage('');
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(authEmail.trim(), {
        redirectTo: window.location.origin,
      });
      if (error) throw error;
      setAuthMessage('Password reset link sent. Check your email.');
    } catch (error: any) {
      setAuthMessage(error?.message || 'Could not send password reset email.');
    } finally {
      setAuthBusy(false);
    }
  };

  // Network connectivity listener
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      showToast('Back online. Local changes are ready to sync.', 'success');
    };
    const onOffline = () => {
      setIsOnline(false);
      showToast('Offline mode active. Changes will be saved locally.', 'warn');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [showToast]);

  // Persist workspace & theme
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(STORAGE_KEYS.STATE, JSON.stringify(workspace));
    } catch {
      // Handle quota error gracefully
    }
  }, [workspace, isDark]);

  // Persist active tab
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_TAB, activeTab);
    } catch {
      // ignore
    }
  }, [activeTab]);

  // Persist active timer state
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.TIMER, JSON.stringify(timer));
    } catch {
      // ignore
    }
  }, [timer]);

  // Helper to update workspace and track pending sync count
  const updateWorkspace = useCallback((updater) => {
    setWorkspace((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      return {
        ...next,
        sync: {
          ...next.sync,
          pendingChanges: (next.sync?.pendingChanges || 0) + 1,
        },
      };
    });
  }, []);

  // ===========================================================================
  // TIMESTAMP-ACCURATE FOCUS TIMER ENGINE (Survives refresh / tab sleep)
  // ===========================================================================
  const completeFocusSession = useCallback(
    (completedTimer) => {
      const plannedMin = Math.max(1, Math.round(completedTimer.durationSec / 60));
      const newSession = {
        id: uid('fs'),
        taskId: completedTimer.taskId || '',
        mode: completedTimer.mode,
        plannedMinutes: plannedMin,
        actualMinutes: plannedMin,
        notes: completedTimer.notes || '',
        startedAt: completedTimer.startedAt || Date.now() - completedTimer.durationSec * 1000,
        completedAt: Date.now(),
        dateKey: getDateKeyOffset(0),
      };

      updateWorkspace((prev) => ({
        ...prev,
        focusSessions: [newSession, ...prev.focusSessions],
      }));

      if (workspace.settings.soundEnabled) playGentleChime();

      const label =
        completedTimer.mode === 'focus'
          ? `Focus session complete (${plannedMin}m logged)!`
          : 'Break finished! Ready for your next session.';
      showToast(label, 'success');

      if (
        workspace.settings.notificationsEnabled &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification('Personal Productivity Hub', { body: label });
        } catch {
          // ignore
        }
      }

      // Transition to next mode cleanly
      const nextCycles = completedTimer.mode === 'focus' ? completedTimer.completedCycles + 1 : completedTimer.completedCycles;
      const nextMode =
        completedTimer.mode === 'focus'
          ? nextCycles % 4 === 0
            ? 'longBreak'
            : 'shortBreak'
          : 'focus';
      const nextDurationMin =
        nextMode === 'focus'
          ? workspace.settings.focusDuration
          : nextMode === 'shortBreak'
            ? workspace.settings.shortBreakDuration
            : workspace.settings.longBreakDuration;

      setTimer((prev) => ({
        ...prev,
        mode: nextMode,
        status: 'idle',
        durationSec: nextDurationMin * 60,
        remainingSec: nextDurationMin * 60,
        targetEndTime: null,
        startedAt: null,
        completedCycles: nextCycles,
      }));
    },
    [updateWorkspace, workspace.settings, showToast]
  );

  useEffect(() => {
    if (timer.status !== 'running' || !timer.targetEndTime) return;
    const tick = () => {
      const rem = Math.ceil((timer.targetEndTime - Date.now()) / 1000);
      if (rem <= 0) {
        completeFocusSession(timer);
      } else {
        setTimer((prev) => (prev.remainingSec !== rem ? { ...prev, remainingSec: rem } : prev));
      }
    };
    tick();
    const interval = setInterval(tick, 500);
    return () => clearInterval(interval);
  }, [timer, completeFocusSession]);

  // ===========================================================================
  // REMINDER ENGINE (Duplicate-safe, checks every 30s)
  // ===========================================================================
  useEffect(() => {
    const checkReminders = () => {
      const now = new Date();
      const currentDateKey = formatDateKey(now);
      const currentHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const triggerStamp = `${currentDateKey}T${currentHHMM}`;

      const dueReminders = workspace.reminders.filter(
        (r) =>
          r.enabled &&
          (!r.dateKey || r.dateKey === currentDateKey) &&
          r.time === currentHHMM &&
          r.lastTriggeredKey !== triggerStamp
      );

      if (dueReminders.length === 0) return;

      dueReminders.forEach((rem) => {
        showToast(`Reminder: ${rem.title}`, 'info');
        if (
          workspace.settings.notificationsEnabled &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        ) {
          try {
            new Notification('Productivity Reminder', { body: rem.title });
          } catch {
            // ignore
          }
        }
      });

      setWorkspace((prev) => ({
        ...prev,
        reminders: prev.reminders.map((r) =>
          dueReminders.some((d) => d.id === r.id) ? { ...r, lastTriggeredKey: triggerStamp } : r
        ),
      }));
    };

    checkReminders();
    const id = setInterval(checkReminders, 30000);
    return () => clearInterval(id);
  }, [workspace.reminders, workspace.settings.notificationsEnabled, showToast]);

  // ===========================================================================
  // CORE DOMAIN ACTIONS
  // ===========================================================================

  // Tasks
  const addTask = (data) => {
    const title = (data.title || '').trim();
    if (!title) return;
    const task = {
      id: uid('task'),
      title,
      description: (data.description || '').trim(),
      priority: PRIORITIES.includes(data.priority) ? data.priority : 'medium',
      category: CATEGORIES.includes(data.category) ? data.category : 'General',
      tags: Array.isArray(data.tags) ? data.tags : [],
      startDate: data.startDate || '',
      dueDate: data.dueDate || '',
      recurrence: RECURRENCES.includes(data.recurrence) ? data.recurrence : 'none',
      customIntervalDays: Math.max(2, Number(data.customIntervalDays) || 2),
      completed: false,
      completedAt: null,
      archived: false,
      goalId: data.goalId || '',
      subtasks: Array.isArray(data.subtasks) ? data.subtasks : [],
      reminderTime: data.reminderTime || '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    updateWorkspace((prev) => {
      const nextReminders = task.reminderTime
        ? [
            {
              id: uid('rem'),
              title: `Task: ${task.title}`,
              targetType: 'task',
              targetId: task.id,
              dateKey: task.dueDate || todayKey,
              time: task.reminderTime,
              enabled: true,
              lastTriggeredKey: '',
            },
            ...prev.reminders,
          ]
        : prev.reminders;
      return { ...prev, tasks: [task, ...prev.tasks], reminders: nextReminders };
    });
  };

  const updateTask = (id, patch) => {
    updateWorkspace((prev) => ({
      ...prev,
      tasks: prev.tasks.map((item) =>
        item.id === id ? { ...item, ...patch, updatedAt: Date.now() } : item
      ),
    }));
  };

  /**
   * Completing a recurring task logs a genuine record in `taskCompletions`
   * and advances its dueDate to the next occurrence without erasing history.
   */
  const toggleTaskComplete = (id) => {
    const task = workspace.tasks.find((item) => item.id === id);
    if (!task) return;

    if (!task.completed && task.recurrence && task.recurrence !== 'none') {
      const nextDue = getNextRecurrenceDate(
        task.dueDate || todayKey,
        task.recurrence,
        task.customIntervalDays
      );
      updateWorkspace((prev) => ({
        ...prev,
        taskCompletions: [
          { id: uid('tc'), taskId: task.id, dateKey: todayKey, completedAt: Date.now() },
          ...prev.taskCompletions,
        ],
        tasks: prev.tasks.map((item) =>
          item.id === id ? { ...item, dueDate: nextDue, updatedAt: Date.now() } : item
        ),
      }));
      showToast(`Logged occurrence! Next due: ${nextDue}`, 'success');
      return;
    }

    const nextCompleted = !task.completed;
    updateWorkspace((prev) => ({
      ...prev,
      tasks: prev.tasks.map((item) =>
        item.id === id
          ? { ...item, completed: nextCompleted, completedAt: nextCompleted ? Date.now() : null, updatedAt: Date.now() }
          : item
      ),
      taskCompletions: nextCompleted
        ? [{ id: uid('tc'), taskId: id, dateKey: todayKey, completedAt: Date.now() }, ...prev.taskCompletions]
        : prev.taskCompletions.filter((c) => !(c.taskId === id && c.dateKey === todayKey)),
    }));
  };

  const deleteTask = (id) => {
    updateWorkspace((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((item) => item.id !== id),
      reminders: prev.reminders.filter((r) => r.targetId !== id),
    }));
  };

  // Habits
  const addHabit = (data) => {
    const name = (data.name || '').trim();
    if (!name) return;
    const habit = {
      id: uid('habit'),
      name,
      type: data.type === 'quit' ? 'quit' : 'build',
      schedule: data.schedule || 'daily',
      customDays: Array.isArray(data.customDays) ? data.customDays : [0, 1, 2, 3, 4, 5, 6],
      goalId: data.goalId || '',
      reminderTime: data.reminderTime || '',
      createdAt: Date.now(),
    };
    updateWorkspace((prev) => {
      const nextReminders = habit.reminderTime
        ? [
            {
              id: uid('rem'),
              title: `Habit: ${habit.name}`,
              targetType: 'habit',
              targetId: habit.id,
              dateKey: '',
              time: habit.reminderTime,
              enabled: true,
              lastTriggeredKey: '',
            },
            ...prev.reminders,
          ]
        : prev.reminders;
      return { ...prev, habits: [habit, ...prev.habits], reminders: nextReminders };
    });
  };

  const updateHabit = (id, patch) => {
    updateWorkspace((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => (h.id === id ? { ...h, ...patch } : h)),
    }));
  };

  const toggleHabitLog = (habitId, dateKey) => {
    updateWorkspace((prev) => {
      const exists = prev.habitLogs.some((l) => l.habitId === habitId && l.dateKey === dateKey);
      return {
        ...prev,
        habitLogs: exists
          ? prev.habitLogs.filter((l) => !(l.habitId === habitId && l.dateKey === dateKey))
          : [{ id: uid('hl'), habitId, dateKey, completedAt: Date.now() }, ...prev.habitLogs],
      };
    });
  };

  const deleteHabit = (id) => {
    updateWorkspace((prev) => ({
      ...prev,
      habits: prev.habits.filter((h) => h.id !== id),
      habitLogs: prev.habitLogs.filter((l) => l.habitId !== id),
      reminders: prev.reminders.filter((r) => r.targetId !== id),
    }));
  };

  // Planner Events
  const addPlannerEvent = (data) => {
    if (!data.title?.trim()) return;
    const ev = {
      id: uid('ev'),
      title: data.title.trim(),
      description: (data.description || '').trim(),
      dateKey: data.dateKey || todayKey,
      startTime: data.startTime || '09:00',
      endTime: data.endTime || '10:00',
      taskId: data.taskId || '',
      completed: false,
      createdAt: Date.now(),
    };
    updateWorkspace((prev) => ({ ...prev, plannerEvents: [...prev.plannerEvents, ev] }));
  };

  const updatePlannerEvent = (id, patch) => {
    updateWorkspace((prev) => ({
      ...prev,
      plannerEvents: prev.plannerEvents.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
  };

  const deletePlannerEvent = (id) => {
    updateWorkspace((prev) => ({
      ...prev,
      plannerEvents: prev.plannerEvents.filter((e) => e.id !== id),
    }));
  };

  // Goals
  const addGoal = (data) => {
    if (!data.title?.trim()) return;
    const goal = {
      id: uid('goal'),
      title: data.title.trim(),
      description: (data.description || '').trim(),
      horizon: data.horizon === 'long' ? 'long' : 'short',
      category: CATEGORIES.includes(data.category) ? data.category : 'Personal',
      startDate: data.startDate || todayKey,
      deadline: data.deadline || '',
      status: 'active',
      milestones: Array.isArray(data.milestones) ? data.milestones : [],
      createdAt: Date.now(),
      completedAt: null,
    };
    updateWorkspace((prev) => ({ ...prev, goals: [goal, ...prev.goals] }));
  };

  const updateGoal = (id, patch) => {
    updateWorkspace((prev) => ({
      ...prev,
      goals: prev.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)),
    }));
  };

  const deleteGoal = (id) => {
    updateWorkspace((prev) => ({
      ...prev,
      goals: prev.goals.filter((g) => g.id !== id),
    }));
  };

  // Reminders
  const addReminder = (data) => {
    if (!data.title?.trim() || !data.time) return;
    const rem = {
      id: uid('rem'),
      title: data.title.trim(),
      targetType: data.targetType || 'custom',
      targetId: data.targetId || '',
      dateKey: data.dateKey || '',
      time: data.time,
      enabled: true,
      lastTriggeredKey: '',
    };
    updateWorkspace((prev) => ({ ...prev, reminders: [rem, ...prev.reminders] }));
  };

  const toggleReminder = (id) => {
    updateWorkspace((prev) => ({
      ...prev,
      reminders: prev.reminders.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)),
    }));
  };

  const deleteReminder = (id) => {
    updateWorkspace((prev) => ({
      ...prev,
      reminders: prev.reminders.filter((r) => r.id !== id),
    }));
  };

  // Derived Badge Counts
  const activeTaskCount = useMemo(
    () => workspace.tasks.filter((item) => !item.completed && !item.archived).length,
    [workspace.tasks]
  );
  const habitsRemainingToday = useMemo(() => {
    const doneIds = new Set(workspace.habitLogs.filter((l) => l.dateKey === todayKey).map((l) => l.habitId));
    return workspace.habits.filter((h) => !doneIds.has(h.id)).length;
  }, [workspace.habits, workspace.habitLogs, todayKey]);

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, badge: null },
    { id: 'tasks', label: 'Tasks', icon: CheckSquare, badge: activeTaskCount || null },
    { id: 'habits', label: 'Habits', icon: Flame, badge: habitsRemainingToday || null },
    { id: 'focus', label: 'Focus', icon: Clock, badge: timer.status === 'running' ? formatTimerClock(timer.remainingSec) : null },
    { id: 'planner', label: 'Planner', icon: Calendar, badge: null },
    { id: 'goals', label: 'Goals', icon: Target, badge: null },
    { id: 'analytics', label: 'Analytics', icon: BarChart3, badge: null },
    { id: 'ai', label: 'AI Assistant', icon: Sparkles, badge: null },
    { id: 'reminders', label: 'Reminders', icon: Bell, badge: null },
    { id: 'profile', label: 'Profile & Settings', icon: User, badge: null },
  ];

  const currentQuote = MOTIVATIONAL_QUOTES[quoteIndex % MOTIVATIONAL_QUOTES.length];
  const formattedDate = useMemo(
    () => new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }),
    []
  );

  // Fullscreen Distraction-Free Focus Overlay
  if (focusFullscreen) {
    return (
      <div className={`min-h-screen flex flex-col items-center justify-center p-6 ${t.appBg}`}>
        <div className={`w-full max-w-md p-8 rounded-3xl border text-center space-y-6 ${t.surface}`}>
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold uppercase tracking-wider ${t.mutedText}`}>
              {timer.mode === 'focus' ? 'Deep Focus' : timer.mode === 'shortBreak' ? 'Short Break' : 'Long Break'}
            </span>
            <button
              type="button"
              onClick={() => setFocusFullscreen(false)}
              className={`p-2 rounded-xl ${t.navItemIdle}`}
              aria-label="Exit distraction-free mode"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
          </div>
          <p className={`text-7xl font-bold tracking-tight tabular-nums ${t.headingText}`}>
            {formatTimerClock(timer.remainingSec)}
          </p>
          {timer.taskId && (
            <p className={`text-sm font-medium ${t.mutedText}`}>
              Working on: {workspace.tasks.find((x) => x.id === timer.taskId)?.title || 'Task'}
            </p>
          )}
          <div className="flex items-center justify-center gap-3">
            {timer.status === 'running' ? (
              <button
                type="button"
                onClick={() => setTimer((p) => ({ ...p, status: 'paused', targetEndTime: null }))}
                className="px-6 py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-semibold inline-flex items-center gap-2"
              >
                <Pause className="w-4 h-4" /> Pause
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setTimer((p) => ({
                    ...p,
                    status: 'running',
                    startedAt: p.startedAt || Date.now(),
                    targetEndTime: Date.now() + p.remainingSec * 1000,
                  }))
                }
                className="px-6 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold inline-flex items-center gap-2"
              >
                <Play className="w-4 h-4" /> {timer.status === 'paused' ? 'Resume' : 'Start'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const renderView = () => {
    switch (activeTab) {
      case 'dashboard':
        return (
          <DashboardView
            t={t}
            isDark={isDark}
            workspace={workspace}
            todayKey={todayKey}
            onToggleTask={toggleTaskComplete}
            onToggleHabit={toggleHabitLog}
            onNavigate={setActiveTab}
          />
        );
      case 'tasks':
        return (
          <TasksView
            t={t}
            isDark={isDark}
            tasks={workspace.tasks}
            goals={workspace.goals}
            taskCompletions={workspace.taskCompletions}
            onAddTask={addTask}
            onUpdateTask={updateTask}
            onToggleTask={toggleTaskComplete}
            onDeleteTask={deleteTask}
          />
        );
      case 'habits':
        return (
          <HabitsView
            t={t}
            isDark={isDark}
            habits={workspace.habits}
            habitLogs={workspace.habitLogs}
            goals={workspace.goals}
            todayKey={todayKey}
            onAddHabit={addHabit}
            onUpdateHabit={updateHabit}
            onToggleHabitLog={toggleHabitLog}
            onDeleteHabit={deleteHabit}
          />
        );
      case 'focus':
        return (
          <FocusTimerView
            t={t}
            isDark={isDark}
            timer={timer}
            setTimer={setTimer}
            tasks={workspace.tasks}
            focusSessions={workspace.focusSessions}
            settings={workspace.settings}
            onUpdateSettings={(patch) =>
              updateWorkspace((p) => ({ ...p, settings: { ...p.settings, ...patch } }))
            }
            onCompleteEarly={() => completeFocusSession(timer)}
            onEnterFullscreen={() => setFocusFullscreen(true)}
          />
        );
      case 'planner':
        return (
          <PlannerView
            t={t}
            isDark={isDark}
            events={workspace.plannerEvents}
            tasks={workspace.tasks}
            todayKey={todayKey}
            onAddEvent={addPlannerEvent}
            onUpdateEvent={updatePlannerEvent}
            onDeleteEvent={deletePlannerEvent}
          />
        );
      case 'goals':
        return (
          <GoalsView
            t={t}
            isDark={isDark}
            goals={workspace.goals}
            tasks={workspace.tasks}
            habits={workspace.habits}
            habitLogs={workspace.habitLogs}
            onAddGoal={addGoal}
            onUpdateGoal={updateGoal}
            onDeleteGoal={deleteGoal}
          />
        );
      case 'analytics':
        return <AnalyticsView t={t} isDark={isDark} workspace={workspace} />;
      case 'ai':
        return (
          <AIAssistantView
            t={t}
            isDark={isDark}
            workspace={workspace}
            todayKey={todayKey}
            onGrantConsent={(val) =>
              updateWorkspace((p) => ({ ...p, settings: { ...p.settings, aiConsentGranted: val } }))
            }
            onApplyTask={addTask}
            onApplyEvent={addPlannerEvent}
            onApplyGoal={addGoal}
            showToast={showToast}
          />
        );
      case 'reminders':
        return (
          <RemindersView
            t={t}
            isDark={isDark}
            reminders={workspace.reminders}
            settings={workspace.settings}
            todayKey={todayKey}
            onAddReminder={addReminder}
            onToggleReminder={toggleReminder}
            onDeleteReminder={deleteReminder}
            onUpdateSettings={(patch) =>
              updateWorkspace((p) => ({ ...p, settings: { ...p.settings, ...patch } }))
            }
            showToast={showToast}
          />
        );
      case 'profile':
        return (
          <ProfileSettingsView
            t={t}
            isDark={isDark}
            workspace={workspace}
            isOnline={isOnline}
            onUpdateWorkspace={updateWorkspace}
            onReplaceWorkspace={(next) => setWorkspace(next)}
            showToast={showToast}
          />
        );
      default:
        return null;
    }
  };


  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#fff9e9] text-[#171717]">
        <div className="border-2 border-black bg-white px-6 py-5 shadow-[6px_6px_0_#171717] font-bold">Loading Geeky…</div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#fff9e9] px-4 py-10 text-[#171717]">
        <div className="w-full max-w-md border-2 border-black bg-white p-7 shadow-[8px_8px_0_#171717]">
          <div className="text-3xl font-black tracking-tight">GEEKY<span className="text-[#e5b800]">.</span></div>
          <p className="mt-2 text-sm text-neutral-600">Your simple space to plan, focus and grow.</p>
          <div className="mt-6 flex gap-2 border-b-2 border-black pb-3">
            <button type="button" onClick={() => { setAuthMode('login'); setAuthMessage(''); }} className={`px-3 py-2 text-sm font-bold border-2 border-black ${authMode === 'login' ? 'bg-[#ffe66d] shadow-[3px_3px_0_#171717]' : 'bg-white'}`}>Log in</button>
            <button type="button" onClick={() => { setAuthMode('signup'); setAuthMessage(''); }} className={`px-3 py-2 text-sm font-bold border-2 border-black ${authMode === 'signup' ? 'bg-[#ffe66d] shadow-[3px_3px_0_#171717]' : 'bg-white'}`}>Create account</button>
          </div>
          <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
            <label className="block text-sm font-bold">Email
              <input type="email" required autoComplete="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} className="mt-1 w-full border-2 border-black bg-[#fffdf6] px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-[#e5b800]" placeholder="you@example.com" />
            </label>
            <label className="block text-sm font-bold">Password
              <input type="password" required minLength={6} autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'} value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} className="mt-1 w-full border-2 border-black bg-[#fffdf6] px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-[#e5b800]" placeholder="At least 6 characters" />
            </label>
            {authMessage && <p role="status" className="border-2 border-black bg-[#fff1b8] p-3 text-sm">{authMessage}</p>}
            {!supabase && <p className="border-2 border-red-700 bg-red-50 p-3 text-sm text-red-800">Supabase environment variables are missing. Add them in Vercel before signing in.</p>}
            <button type="submit" disabled={authBusy || !supabase} className="w-full border-2 border-black bg-[#ffe66d] px-4 py-3 font-black shadow-[4px_4px_0_#171717] disabled:opacity-50">
              {authBusy ? 'Please wait…' : authMode === 'signup' ? 'CREATE ACCOUNT' : 'LOG IN'}
            </button>
          </form>
          {authMode === 'login' && <button type="button" disabled={authBusy} onClick={handlePasswordReset} className="mt-4 text-sm font-bold underline underline-offset-4 disabled:opacity-50">Forgot password?</button>}
          <p className="mt-5 text-xs text-neutral-500">Your workspace is private to your account. Sign in to sync your data across devices.</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen flex flex-col md:flex-row transition-colors duration-200 ${t.appBg}`}>
      {/* DESKTOP SIDEBAR */}
      <aside className={`hidden md:flex md:flex-col md:w-60 md:shrink-0 border-r ${t.surface} sticky top-0 h-screen`}>
        <div className={`px-5 py-4 border-b ${t.divider} flex items-center gap-3`}>
          <div className="w-9 h-9 border-2 border-black bg-[#ffe66d] text-black flex items-center justify-center font-black text-sm shadow-[3px_3px_0_#171717]">
            G
          </div>
          <div className="min-w-0">
            <p className={`text-lg font-black tracking-tight truncate ${t.headingText}`}>GEEKY.</p>
            <p className={`text-[11px] flex items-center gap-1 ${t.mutedText}`}>
              {isOnline ? <Cloud className="w-3 h-3 text-emerald-500" /> : <CloudOff className="w-3 h-3 text-amber-500" />}
              {!isOnline ? 'Offline · saved locally' : syncStatus === 'synced' ? 'Cloud synced' : syncStatus === 'loading' ? 'Syncing…' : syncStatus === 'error' ? 'Sync issue' : 'Cloud ready'}
            </p>
          </div>
        </div>

        <nav className="flex-1 px-2.5 py-3 space-y-0.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium transition ${
                  isActive ? t.navItemActive : t.navItemIdle
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== null && (
                  <span
                    className={`px-2 py-0.5 text-[10px] font-semibold rounded-full shrink-0 ${
                      item.id === 'focus'
                        ? 'bg-emerald-500/20 text-emerald-500 tabular-nums'
                        : isActive
                          ? isDark
                            ? 'bg-indigo-500/30 text-indigo-200'
                            : 'bg-indigo-100 text-indigo-700'
                          : t.pillBg
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className={`p-3 border-t ${t.divider}`}>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`w-full flex items-center gap-2.5 p-2 rounded-xl transition ${t.navItemIdle}`}
          >
            <div className="w-8 h-8 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center overflow-hidden shrink-0">
              {workspace.profile.photo ? (
                <img src={workspace.profile.photo} alt={workspace.profile.name} className="w-full h-full object-cover" />
              ) : (
                getInitials(workspace.profile.name)
              )}
            </div>
            <div className="min-w-0 text-left flex-1">
              <p className={`text-xs font-semibold truncate ${t.headingText}`}>{workspace.profile.name}</p>
              <p className={`text-[11px] truncate ${t.mutedText}`}>
                {workspace.sync.userEmail || 'Local Workspace'}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={async () => { await supabase?.auth.signOut(); }}
            className="mt-2 w-full border-2 border-black bg-white px-3 py-2 text-xs font-bold text-left hover:bg-[#ffe66d]"
          >
            Sign out
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-0">
        {/* TOP HEADER */}
        <header
          className={`sticky top-0 z-20 border-b backdrop-blur-md ${
            isDark ? 'bg-slate-950/85 border-slate-800' : 'bg-slate-50/85 border-slate-200/80'
          }`}
        >
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h1 className={`text-base sm:text-xl font-bold tracking-tight truncate ${t.headingText}`}>
                  {getTimeGreeting()}, {workspace.profile.name}
                </h1>
                <p className={`text-xs ${t.mutedText}`}>{formattedDate}</p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {timer.status === 'running' && activeTab !== 'focus' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('focus')}
                    className="px-2.5 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-500 text-xs font-bold tabular-nums inline-flex items-center gap-1.5"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    {formatTimerClock(timer.remainingSec)}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setActiveTab('analytics')}
                  title="Analytics"
                  className={`p-2 rounded-xl transition ${activeTab === 'analytics' ? 'bg-indigo-600 text-white' : t.navItemIdle}`}
                >
                  <BarChart3 className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateWorkspace((p) => ({
                      ...p,
                      settings: { ...p.settings, quoteVisible: !p.settings.quoteVisible },
                    }))
                  }
                  title="Toggle quote"
                  className={`p-2 rounded-xl transition ${
                    workspace.settings.quoteVisible ? t.navItemActive : t.navItemIdle
                  }`}
                >
                  <Quote className="w-4 h-4" />
                </button>
              </div>
            </div>

            {workspace.settings.quoteVisible && (
              <div className={`flex items-start justify-between gap-3 px-3.5 py-2 rounded-xl border ${t.surface}`}>
                <div className="min-w-0">
                  <p className={`text-xs italic leading-relaxed ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
                    “{currentQuote.text}”
                  </p>
                  <p className="text-[11px] font-semibold text-indigo-500 mt-0.5">— {currentQuote.author}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setQuoteIndex((i) => (i + 1) % MOTIVATIONAL_QUOTES.length)}
                  aria-label="Next quote"
                  className={`p-1.5 rounded-lg shrink-0 ${t.navItemIdle}`}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </header>

        {/* TOAST BANNER */}
        {toast && (
          <div className="fixed top-4 right-4 z-50 max-w-sm">
            <div
              className={`px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold flex items-center gap-2.5 ${
                toast.tone === 'success'
                  ? 'bg-emerald-600 text-white border-emerald-500'
                  : toast.tone === 'warn'
                    ? 'bg-amber-600 text-white border-amber-500'
                    : isDark
                      ? 'bg-slate-800 text-white border-slate-700'
                      : 'bg-slate-900 text-white border-slate-800'
              }`}
            >
              <span className="flex-1">{toast.message}</span>
              <button type="button" onClick={() => setToast(null)} className="opacity-80 hover:opacity-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* ACTIVE MODULE */}
        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-5">{renderView()}</main>
      </div>

      {/* MOBILE BOTTOM NAVIGATION + MORE DRAWER */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-40 bg-black/50 flex items-end" onClick={() => setMobileMenuOpen(false)}>
          <div
            className={`w-full rounded-t-3xl border-t p-5 space-y-3 ${t.surface}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className={`text-sm font-bold ${t.headingText}`}>All Modules</span>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className={`p-1.5 rounded-lg ${t.navItemIdle}`}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {navItems
                .filter((i) => !['dashboard', 'tasks', 'habits', 'focus'].includes(i.id))
                .map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex flex-col items-center gap-1.5 p-3 rounded-2xl border text-xs font-semibold ${
                        activeTab === item.id ? t.navItemActive : `${t.surfaceSubtle} ${t.headingText}`
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                      <span className="text-center leading-tight">{item.label}</span>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      <nav
        className={`md:hidden fixed bottom-0 inset-x-0 z-30 border-t backdrop-blur-md ${
          isDark ? 'bg-slate-900/95 border-slate-800' : 'bg-white/95 border-slate-200'
        }`}
      >
        <div className="grid grid-cols-5 gap-1 px-1.5 py-2">
          {navItems
            .filter((i) => ['dashboard', 'tasks', 'habits', 'focus'].includes(i.id))
            .map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[10px] font-semibold ${
                    isActive ? t.navItemActive : t.navItemIdle
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[10px] font-semibold ${t.navItemIdle}`}
          >
            <Menu className="w-4 h-4" />
            <span>More</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

// =============================================================================
// MODULE A: DASHBOARD (100% Real Computed Data)
// =============================================================================

function DashboardView({ t, isDark, workspace, todayKey, onToggleTask, onToggleHabit, onNavigate }) {
  const activeTasks = workspace.tasks.filter((x) => !x.completed && !x.archived);
  const dueToday = activeTasks.filter((x) => x.dueDate === todayKey);
  const overdue = activeTasks.filter((x) => x.dueDate && x.dueDate < todayKey);
  const completedToday = workspace.taskCompletions.filter((c) => c.dateKey === todayKey).length;

  const doneHabitIdsToday = new Set(
    workspace.habitLogs.filter((l) => l.dateKey === todayKey).map((l) => l.habitId)
  );
  const habitsDoneCount = workspace.habits.filter((h) => doneHabitIdsToday.has(h.id)).length;
  const topStreak = workspace.habits.reduce(
    (max, h) => Math.max(max, computeHabitStats(h, workspace.habitLogs).currentStreak),
    0
  );

  const focusMinutesToday = workspace.focusSessions
    .filter((s) => s.dateKey === todayKey && s.mode === 'focus')
    .reduce((sum, s) => sum + (s.actualMinutes || 0), 0);

  const activeGoals = workspace.goals.filter((g) => g.status === 'active');
  const upcomingEvents = workspace.plannerEvents
    .filter((e) => e.dateKey >= todayKey && !e.completed)
    .sort((a, b) => `${a.dateKey}${a.startTime}`.localeCompare(`${b.dateKey}${b.startTime}`))
    .slice(0, 4);

  const priorityRank = { high: 0, medium: 1, low: 2 };
  const topPriorities = [...activeTasks]
    .sort((a, b) => {
      const p = priorityRank[a.priority] - priorityRank[b.priority];
      if (p !== 0) return p;
      if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      return a.dueDate ? -1 : 1;
    })
    .slice(0, 5);

  return (
    <div className="space-y-5">
      {/* Real KPI Summary */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => onNavigate('tasks')}
          className={`p-4 rounded-2xl border text-left transition ${t.surface} ${t.cardHover}`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className={`text-[11px] font-semibold uppercase tracking-wider ${t.mutedText}`}>Tasks</span>
            <CheckSquare className="w-4 h-4 text-indigo-500" />
          </div>
          <p className={`text-2xl font-bold ${t.headingText}`}>{activeTasks.length} pending</p>
          <p className={`text-xs mt-1 ${overdue.length > 0 ? 'text-rose-500 font-medium' : t.mutedText}`}>
            {overdue.length > 0 ? `${overdue.length} overdue · ` : ''}
            {dueToday.length} due today · {completedToday} done
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('habits')}
          className={`p-4 rounded-2xl border text-left transition ${t.surface} ${t.cardHover}`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className={`text-[11px] font-semibold uppercase tracking-wider ${t.mutedText}`}>Habits</span>
            <Flame className="w-4 h-4 text-emerald-500" />
          </div>
          <p className={`text-2xl font-bold ${t.headingText}`}>
            {habitsDoneCount}/{workspace.habits.length}
          </p>
          <p className={`text-xs mt-1 ${t.mutedText}`}>Best active streak: {topStreak}d</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('focus')}
          className={`p-4 rounded-2xl border text-left transition ${t.surface} ${t.cardHover}`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className={`text-[11px] font-semibold uppercase tracking-wider ${t.mutedText}`}>Focus Today</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <p className={`text-2xl font-bold ${t.headingText}`}>{focusMinutesToday}m</p>
          <p className={`text-xs mt-1 ${t.mutedText}`}>
            {workspace.focusSessions.filter((s) => s.dateKey === todayKey && s.mode === 'focus').length} sessions completed
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('goals')}
          className={`p-4 rounded-2xl border text-left transition ${t.surface} ${t.cardHover}`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className={`text-[11px] font-semibold uppercase tracking-wider ${t.mutedText}`}>Goals</span>
            <Target className="w-4 h-4 text-violet-500" />
          </div>
          <p className={`text-2xl font-bold ${t.headingText}`}>{activeGoals.length} active</p>
          <p className={`text-xs mt-1 ${t.mutedText}`}>
            {workspace.goals.filter((g) => g.status === 'completed').length} completed total
          </p>
        </button>
      </section>

      {/* Main Two-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Today's Priorities */}
        <section className={`p-5 rounded-2xl border ${t.surface}`}>
          <div className="flex items-center justify-between mb-3.5">
            <h2 className={`text-sm font-bold ${t.headingText}`}>Today’s Priorities</h2>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="text-xs font-semibold text-indigo-500 hover:underline inline-flex items-center gap-1"
            >
              Tasks <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          {topPriorities.length === 0 ? (
            <p className={`text-xs py-6 text-center ${t.mutedText}`}>No active tasks. Add one to start your day.</p>
          ) : (
            <ul className={`divide-y ${t.divider}`}>
              {topPriorities.map((task) => {
                const due = formatDueMeta(task.dueDate);
                return (
                  <li key={task.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => onToggleTask(task.id)}
                      aria-label={`Complete ${task.title}`}
                      className={`mt-0.5 w-5 h-5 rounded-full border-2 shrink-0 ${
                        isDark ? 'border-slate-600 hover:border-indigo-400' : 'border-slate-300 hover:border-indigo-600'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-medium truncate ${t.headingText}`}>{task.title}</p>
                      <div className="flex items-center gap-2 mt-0.5 text-[11px]">
                        <PriorityBadge priority={task.priority} isDark={isDark} />
                        <span className={t.mutedText}>{task.category}</span>
                        {due && (
                          <span className={due.isOverdue ? 'text-rose-500 font-semibold' : t.mutedText}>
                            · {due.label}
                          </span>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Daily Habits Check-In */}
        <section className={`p-5 rounded-2xl border ${t.surface}`}>
          <div className="flex items-center justify-between mb-3.5">
            <h2 className={`text-sm font-bold ${t.headingText}`}>Daily Habits</h2>
            <button
              type="button"
              onClick={() => onNavigate('habits')}
              className="text-xs font-semibold text-indigo-500 hover:underline inline-flex items-center gap-1"
            >
              Manage <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          {workspace.habits.length === 0 ? (
            <p className={`text-xs py-6 text-center ${t.mutedText}`}>No habits tracked yet.</p>
          ) : (
            <ul className={`divide-y ${t.divider}`}>
              {workspace.habits.slice(0, 5).map((h) => {
                const done = doneHabitIdsToday.has(h.id);
                const stats = computeHabitStats(h, workspace.habitLogs);
                return (
                  <li key={h.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => onToggleHabit(h.id, todayKey)}
                        className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition ${
                          done
                            ? h.type === 'build'
                              ? 'bg-emerald-500 border-emerald-500 text-white'
                              : 'bg-rose-500 border-rose-500 text-white'
                            : isDark
                              ? 'border-slate-600'
                              : 'border-slate-300'
                        }`}
                      >
                        {done && <Check className="w-3.5 h-3.5" />}
                      </button>
                      <div className="min-w-0">
                        <p className={`text-sm font-medium truncate ${t.headingText}`}>{h.name}</p>
                        <p className={`text-[11px] ${t.mutedText}`}>
                          {h.type === 'build' ? 'Build' : 'Quit'} · {stats.currentStreak}d streak · {stats.monthlyPct}% (30d)
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Upcoming Schedule + Goal Progress */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className={`p-5 rounded-2xl border ${t.surface}`}>
          <div className="flex items-center justify-between mb-3.5">
            <h2 className={`text-sm font-bold ${t.headingText}`}>Upcoming Schedule & Reminders</h2>
            <button
              type="button"
              onClick={() => onNavigate('planner')}
              className="text-xs font-semibold text-indigo-500 hover:underline inline-flex items-center gap-1"
            >
              Planner <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          {upcomingEvents.length === 0 ? (
            <p className={`text-xs py-5 text-center ${t.mutedText}`}>No upcoming scheduled blocks.</p>
          ) : (
            <ul className="space-y-2">
              {upcomingEvents.map((ev) => (
                <li key={ev.id} className={`p-3 rounded-xl border flex items-center justify-between ${t.surfaceSubtle}`}>
                  <div className="min-w-0">
                    <p className={`text-xs font-semibold truncate ${t.headingText}`}>{ev.title}</p>
                    <p className={`text-[11px] ${t.mutedText}`}>
                      {ev.dateKey === todayKey ? 'Today' : ev.dateKey} · {ev.startTime} – {ev.endTime}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={`p-5 rounded-2xl border ${t.surface}`}>
          <div className="flex items-center justify-between mb-3.5">
            <h2 className={`text-sm font-bold ${t.headingText}`}>Goal Progress</h2>
            <button
              type="button"
              onClick={() => onNavigate('goals')}
              className="text-xs font-semibold text-indigo-500 hover:underline inline-flex items-center gap-1"
            >
              Goals <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          {activeGoals.length === 0 ? (
            <p className={`text-xs py-5 text-center ${t.mutedText}`}>Create a short-term or long-term goal to track progress.</p>
          ) : (
            <div className="space-y-3">
              {activeGoals.slice(0, 3).map((g) => {
                const pct = calculateGoalProgress(g, workspace.tasks);
                return (
                  <div key={g.id}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className={`font-semibold truncate ${t.headingText}`}>{g.title}</span>
                      <span className={t.mutedText}>{pct}%</span>
                    </div>
                    <div className={`w-full h-2 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}>
                      <div className="h-full bg-indigo-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Quick Actions */}
      <section className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-2 ${t.surfaceSubtle}`}>
        <span className={`text-xs font-semibold ${t.mutedText}`}>Quick Actions</span>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('tasks')}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> Add Task
          </button>
          <button
            type="button"
            onClick={() => onNavigate('focus')}
            className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${t.surface} ${t.cardHover}`}
          >
            <Clock className="w-3.5 h-3.5 text-amber-500" /> Focus Session
          </button>
          <button
            type="button"
            onClick={() => onNavigate('planner')}
            className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${t.surface} ${t.cardHover}`}
          >
            <Calendar className="w-3.5 h-3.5 text-sky-500" /> Plan Day
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ai')}
            className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${t.surface} ${t.cardHover}`}
          >
            <Sparkles className="w-3.5 h-3.5 text-violet-500" /> AI Assistant
          </button>
        </div>
      </section>
    </div>
  );
}

// =============================================================================
// MODULE B: ADVANCED TASK MANAGEMENT (Subtasks, Notes, Tags, Archive, Recurrence)
// =============================================================================

function TasksView({ t, isDark, tasks, goals, taskCompletions, onAddTask, onUpdateTask, onToggleTask, onDeleteTask }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('medium');
  const [category, setCategory] = useState('General');
  const [tagsText, setTagsText] = useState('');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [recurrence, setRecurrence] = useState('none');
  const [customIntervalDays, setCustomIntervalDays] = useState(2);
  const [goalId, setGoalId] = useState('');
  const [reminderTime, setReminderTime] = useState('');
  const [showAdvancedAdd, setShowAdvancedAdd] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('active'); // all | active | completed | archived
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState('priority'); // priority | dueDate | newest

  const [expandedTaskId, setExpandedTaskId] = useState(null);
  const [newSubtaskText, setNewSubtaskText] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState(null);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    const tags = tagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    onAddTask({
      title,
      description,
      priority,
      category,
      tags,
      startDate,
      dueDate,
      recurrence,
      customIntervalDays,
      goalId,
      reminderTime,
    });
    setTitle('');
    setDescription('');
    setTagsText('');
    setStartDate('');
    setDueDate('');
    setReminderTime('');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const pRank = { high: 0, medium: 1, low: 2 };
    return tasks
      .filter((item) => {
        if (statusFilter === 'archived') return item.archived;
        if (item.archived) return false;
        if (statusFilter === 'active' && item.completed) return false;
        if (statusFilter === 'completed' && !item.completed) return false;
        if (priorityFilter !== 'all' && item.priority !== priorityFilter) return false;
        if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
        if (
          q &&
          !item.title.toLowerCase().includes(q) &&
          !(item.description || '').toLowerCase().includes(q) &&
          !(item.tags || []).some((tg) => tg.toLowerCase().includes(q))
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'priority') return pRank[a.priority] - pRank[b.priority];
        if (sortBy === 'dueDate') {
          if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
          return a.dueDate ? -1 : 1;
        }
        return b.createdAt - a.createdAt;
      });
  }, [tasks, search, statusFilter, priorityFilter, categoryFilter, sortBy]);

  return (
    <div className="space-y-5">
      {/* Add Task Form */}
      <form onSubmit={handleSubmit} className={`p-4 sm:p-5 rounded-2xl border space-y-3 ${t.surface}`}>
        <div className="flex gap-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Add a task..."
            className={`flex-1 min-w-0 px-4 py-2.5 text-sm rounded-xl border focus:outline-none focus:ring-2 focus:ring-indigo-500 ${t.input}`}
          />
          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" /> Add
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <select value={priority} onChange={(e) => setPriority(e.target.value)} className={`px-2.5 py-1.5 text-xs rounded-lg border ${t.input}`}>
            <option value="high">High Priority</option>
            <option value="medium">Medium Priority</option>
            <option value="low">Low Priority</option>
          </select>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={`px-2.5 py-1.5 text-xs rounded-lg border ${t.input}`}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select value={recurrence} onChange={(e) => setRecurrence(e.target.value)} className={`px-2.5 py-1.5 text-xs rounded-lg border ${t.input}`}>
            <option value="none">One-time</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="custom">Custom interval</option>
          </select>
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} aria-label="Due date" className={`px-2.5 py-1.5 text-xs rounded-lg border ${t.input}`} />
        </div>

        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShowAdvancedAdd((v) => !v)}
            className="text-xs font-semibold text-indigo-500 hover:underline"
          >
            {showAdvancedAdd ? 'Hide details' : '+ Notes, tags, start date, goal & reminder'}
          </button>
          {recurrence === 'custom' && (
            <div className="flex items-center gap-1.5 text-xs">
              <span className={t.mutedText}>Every</span>
              <input
                type="number"
                min={2}
                max={90}
                value={customIntervalDays}
                onChange={(e) => setCustomIntervalDays(e.target.value)}
                className={`w-14 px-2 py-1 text-xs rounded-lg border text-center ${t.input}`}
              />
              <span className={t.mutedText}>days</span>
            </div>
          )}
        </div>

        {showAdvancedAdd && (
          <div className={`pt-3 border-t ${t.divider} space-y-2.5`}>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description or notes..."
              className={`w-full px-3 py-2 text-xs rounded-xl border ${t.input}`}
            />
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="Tags (comma separated)"
                className={`px-2.5 py-1.5 text-xs rounded-lg border ${t.input}`}
              />
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                title="Start date"
                className={`px-2.5 py-1.5 text-xs rounded-lg border ${t.input}`}
              />
              <select value={goalId} onChange={(e) => setGoalId(e.target.value)} className={`px-2.5 py-1.5 text-xs rounded-lg border ${t.input}`}>
                <option value="">Link to Goal (optional)</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>{g.title}</option>
                ))}
              </select>
              <input
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
                title="Reminder time"
                className={`px-2.5 py-1.5 text-xs rounded-lg border ${t.input}`}
              />
            </div>
          </div>
        )}
      </form>

      {/* Search, Filter & Sort Toolbar */}
      <div className={`p-3.5 rounded-2xl border space-y-2.5 ${t.surface}`}>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${t.subtleText}`} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks, notes, or tags..."
              className={`w-full pl-9 pr-3 py-2 text-xs rounded-xl border ${t.input}`}
            />
          </div>
          <div className={`inline-flex p-1 rounded-xl ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}>
            {['active', 'completed', 'all', 'archived'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg capitalize ${
                  statusFilter === st ? t.pillActive : t.mutedText
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className={`px-2.5 py-1 text-xs rounded-lg border ${t.input}`}>
            <option value="all">All Priorities</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className={`px-2.5 py-1 text-xs rounded-lg border ${t.input}`}>
            <option value="all">All Categories</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className={`px-2.5 py-1 text-xs rounded-lg border ${t.input}`}>
            <option value="priority">Sort: Priority</option>
            <option value="dueDate">Sort: Due Date</option>
            <option value="newest">Sort: Newest</option>
          </select>
        </div>
      </div>

      {/* Task List */}
      <div className={`rounded-2xl border overflow-hidden ${t.surface}`}>
        {filtered.length === 0 ? (
          <div className="py-12 text-center">
            <p className={`text-sm font-semibold ${t.headingText}`}>No tasks in this view</p>
            <p className={`text-xs mt-1 ${t.mutedText}`}>Add a task above or change your filters.</p>
          </div>
        ) : (
          <ul className={`divide-y ${t.divider}`}>
            {filtered.map((task) => {
              const due = formatDueMeta(task.dueDate);
              const isExpanded = expandedTaskId === task.id;
              const isEditing = editingId === task.id;
              const occurrencesLogged = taskCompletions.filter((c) => c.taskId === task.id).length;
              const doneSubs = (task.subtasks || []).filter((s) => s.done).length;

              if (isEditing && editDraft) {
                return (
                  <li key={task.id} className="p-4 space-y-2.5">
                    <input
                      type="text"
                      value={editDraft.title}
                      onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                      className={`w-full px-3 py-2 text-sm rounded-xl border ${t.input}`}
                    />
                    <textarea
                      rows={2}
                      value={editDraft.description}
                      onChange={(e) => setEditDraft({ ...editDraft, description: e.target.value })}
                      placeholder="Notes..."
                      className={`w-full px-3 py-1.5 text-xs rounded-xl border ${t.input}`}
                    />
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <select value={editDraft.priority} onChange={(e) => setEditDraft({ ...editDraft, priority: e.target.value })} className={`px-2 py-1.5 text-xs rounded-lg border ${t.input}`}>
                        <option value="high">High</option>
                        <option value="medium">Medium</option>
                        <option value="low">Low</option>
                      </select>
                      <select value={editDraft.category} onChange={(e) => setEditDraft({ ...editDraft, category: e.target.value })} className={`px-2 py-1.5 text-xs rounded-lg border ${t.input}`}>
                        {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                      <select value={editDraft.recurrence} onChange={(e) => setEditDraft({ ...editDraft, recurrence: e.target.value })} className={`px-2 py-1.5 text-xs rounded-lg border ${t.input}`}>
                        <option value="none">One-time</option>
                        <option value="daily">Daily</option>
                        <option value="weekly">Weekly</option>
                        <option value="monthly">Monthly</option>
                        <option value="custom">Custom</option>
                      </select>
                      <input type="date" value={editDraft.dueDate} onChange={(e) => setEditDraft({ ...editDraft, dueDate: e.target.value })} className={`px-2 py-1.5 text-xs rounded-lg border ${t.input}`} />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setEditingId(null)} className={`px-3 py-1.5 text-xs rounded-lg ${t.navItemIdle}`}>Cancel</button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateTask(task.id, editDraft);
                          setEditingId(null);
                        }}
                        className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white"
                      >
                        Save
                      </button>
                    </div>
                  </li>
                );
              }

              return (
                <li key={task.id} className="px-4 py-3.5 space-y-2.5">
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => onToggleTask(task.id)}
                      aria-label="Toggle task completion"
                      className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition ${
                        task.completed
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : isDark
                            ? 'border-slate-600 hover:border-indigo-400'
                            : 'border-slate-300 hover:border-indigo-500'
                      }`}
                    >
                      {task.completed && <Check className="w-3 h-3" />}
                    </button>

                    <div className="flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                        className="text-left w-full"
                      >
                        <p className={`text-sm font-medium break-words ${task.completed ? `line-through ${t.subtleText}` : t.headingText}`}>
                          {task.title}
                        </p>
                      </button>

                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <PriorityBadge priority={task.priority} isDark={isDark} />
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-medium ${t.pillBg}`}>{task.category}</span>
                        {task.recurrence !== 'none' && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-sky-500/15 text-sky-500 inline-flex items-center gap-1">
                            <Repeat className="w-2.5 h-2.5" />
                            {task.recurrence === 'custom' ? `Every ${task.customIntervalDays}d` : task.recurrence}
                            {occurrencesLogged > 0 ? ` (${occurrencesLogged}×)` : ''}
                          </span>
                        )}
                        {due && (
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-medium inline-flex items-center gap-1 ${
                              due.isOverdue && !task.completed ? 'bg-rose-500/15 text-rose-500' : t.pillBg
                            }`}
                          >
                            <Calendar className="w-2.5 h-2.5" /> {due.label}
                          </span>
                        )}
                        {(task.subtasks || []).length > 0 && (
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-medium inline-flex items-center gap-1 ${t.pillBg}`}>
                            <ListChecks className="w-2.5 h-2.5" /> {doneSubs}/{task.subtasks.length}
                          </span>
                        )}
                        {(task.tags || []).map((tg) => (
                          <span key={tg} className="text-[10px] text-indigo-500 font-medium">#{tg}</span>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(task.id);
                          setEditDraft({
                            title: task.title,
                            description: task.description || '',
                            priority: task.priority,
                            category: task.category,
                            recurrence: task.recurrence,
                            dueDate: task.dueDate || '',
                          });
                        }}
                        title="Edit task"
                        className={`p-1.5 rounded-lg ${t.navItemIdle}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateTask(task.id, { archived: !task.archived })}
                        title={task.archived ? 'Restore task' : 'Archive task'}
                        className={`p-1.5 rounded-lg ${t.navItemIdle}`}
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTask(task.id)}
                        title="Delete task"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Expanded Subtasks & Description */}
                  {isExpanded && (
                    <div className={`ml-8 p-3 rounded-xl border space-y-2.5 ${t.surfaceSubtle}`}>
                      {task.description && <p className={`text-xs whitespace-pre-wrap ${t.mutedText}`}>{task.description}</p>}
                      <div className="space-y-1.5">
                        <p className={`text-[11px] font-semibold uppercase tracking-wider ${t.subtleText}`}>Subtasks</p>
                        {(task.subtasks || []).map((sub) => (
                          <div key={sub.id} className="flex items-center justify-between gap-2 text-xs">
                            <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                              <input
                                type="checkbox"
                                checked={sub.done}
                                onChange={() =>
                                  onUpdateTask(task.id, {
                                    subtasks: task.subtasks.map((s) => (s.id === sub.id ? { ...s, done: !s.done } : s)),
                                  })
                                }
                              />
                              <span className={sub.done ? `line-through ${t.subtleText}` : t.headingText}>{sub.text}</span>
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateTask(task.id, {
                                  subtasks: task.subtasks.filter((s) => s.id !== sub.id),
                                })
                              }
                              className="text-slate-400 hover:text-rose-500"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                        <div className="flex gap-1.5 pt-1">
                          <input
                            type="text"
                            value={newSubtaskText}
                            onChange={(e) => setNewSubtaskText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && newSubtaskText.trim()) {
                                e.preventDefault();
                                onUpdateTask(task.id, {
                                  subtasks: [...(task.subtasks || []), { id: uid('sub'), text: newSubtaskText.trim(), done: false }],
                                });
                                setNewSubtaskText('');
                              }
                            }}
                            placeholder="Add subtask and press Enter..."
                            className={`flex-1 px-2.5 py-1 text-xs rounded-lg border ${t.input}`}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!newSubtaskText.trim()) return;
                              onUpdateTask(task.id, {
                                subtasks: [...(task.subtasks || []), { id: uid('sub'), text: newSubtaskText.trim(), done: false }],
                              });
                              setNewSubtaskText('');
                            }}
                            className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-indigo-600 text-white"
                          >
                            Add
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function PriorityBadge({ priority, isDark }) {
  const styles = {
    high: isDark ? 'bg-rose-950/70 text-rose-300' : 'bg-rose-50 text-rose-700',
    medium: isDark ? 'bg-amber-950/70 text-amber-300' : 'bg-amber-50 text-amber-700',
    low: isDark ? 'bg-emerald-950/70 text-emerald-300' : 'bg-emerald-50 text-emerald-700',
  };
  return (
    <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase ${styles[priority] || styles.medium}`}>
      {priority}
    </span>
  );
}

// =============================================================================
// MODULE C: HABIT TRACKING (Custom Schedules, Longest Streak, Missed Days)
// =============================================================================

function HabitsView({ t, isDark, habits, habitLogs, goals, todayKey, onAddHabit, onUpdateHabit, onToggleHabitLog, onDeleteHabit }) {
  const [name, setName] = useState('');
  const [type, setType] = useState('build');
  const [schedule, setSchedule] = useState('daily');
  const [customDays, setCustomDays] = useState([1, 3, 5]);
  const [goalId, setGoalId] = useState('');
  const [reminderTime, setReminderTime] = useState('');
  const [filter, setFilter] = useState('all');

  const last7Days = useMemo(() => {
    const arr = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      arr.push({ key: formatDateKey(d), label: i === 0 ? 'Today' : WEEKDAY_LABELS[d.getDay()], dayNum: d.getDate(), dateObj: d });
    }
    return arr;
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAddHabit({ name, type, schedule, customDays, goalId, reminderTime });
    setName('');
    setReminderTime('');
  };

  const filtered = habits.filter((h) => (filter === 'all' ? true : h.type === filter));

  return (
    <div className="space-y-5">
      {/* Add Habit Form */}
      <form onSubmit={handleSubmit} className={`p-4 rounded-2xl border space-y-3 ${t.surface}`}>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className={`inline-flex p-1 rounded-xl shrink-0 ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}>
            {['build', 'quit'].map((ht) => (
              <button
                key={ht}
                type="button"
                onClick={() => setType(ht)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize ${
                  type === ht ? t.pillActive : t.mutedText
                }`}
              >
                {ht}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={type === 'build' ? 'Habit to build (e.g., Read 20m)...' : 'Habit to quit (e.g., No late sugar)...'}
            className={`flex-1 px-3.5 py-2 text-sm rounded-xl border ${t.input}`}
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shrink-0">
            Add
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select value={schedule} onChange={(e) => setSchedule(e.target.value)} className={`px-2.5 py-1.5 text-xs rounded-lg border ${t.input}`}>
            <option value="daily">Schedule: Daily</option>
            <option value="weekdays">Schedule: Weekdays (Mon–Fri)</option>
            <option value="weekends">Schedule: Weekends</option>
            <option value="custom">Schedule: Custom Days</option>
          </select>
          <select value={goalId} onChange={(e) => setGoalId(e.target.value)} className={`px-2.5 py-1.5 text-xs rounded-lg border ${t.input}`}>
            <option value="">Link to Goal (optional)</option>
            {goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          </select>
          <input type="time" value={reminderTime} onChange={(e) => setReminderTime(e.target.value)} title="Daily reminder time" className={`px-2.5 py-1.5 text-xs rounded-lg border ${t.input}`} />
        </div>

        {schedule === 'custom' && (
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAY_LABELS.map((lbl, idx) => {
              const active = customDays.includes(idx);
              return (
                <button
                  key={lbl}
                  type="button"
                  onClick={() =>
                    setCustomDays((prev) =>
                      prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx]
                    )
                  }
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                    active ? 'bg-indigo-600 text-white' : t.pillBg
                  }`}
                >
                  {lbl}
                </button>
              );
            })}
          </div>
        )}
      </form>

      {/* Filter */}
      <div className="flex items-center justify-between">
        <div className={`inline-flex p-1 rounded-xl ${isDark ? 'bg-slate-900 border border-slate-800' : 'bg-slate-200/70'}`}>
          {['all', 'build', 'quit'].map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1 rounded-lg text-xs font-medium capitalize ${filter === f ? t.pillActive : t.mutedText}`}
            >
              {f}
            </button>
          ))}
        </div>
        <span className={`text-xs ${t.mutedText}`}>{filtered.length} habits</span>
      </div>

      {/* Habit Cards */}
      {filtered.length === 0 ? (
        <div className={`p-10 rounded-2xl border text-center ${t.surface}`}>
          <p className={`text-sm font-semibold ${t.headingText}`}>No habits yet</p>
          <p className={`text-xs mt-1 ${t.mutedText}`}>Add a habit above to begin building real consistency history.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((habit) => {
            const stats = computeHabitStats(habit, habitLogs);
            const isBuild = habit.type === 'build';
            return (
              <div key={habit.id} className={`p-4 rounded-2xl border space-y-3 ${t.surface}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                          isBuild ? 'bg-emerald-500/15 text-emerald-500' : 'bg-rose-500/15 text-rose-500'
                        }`}
                      >
                        {habit.type}
                      </span>
                      <p className={`text-sm font-semibold truncate ${t.headingText}`}>{habit.name}</p>
                    </div>
                    <div className={`flex flex-wrap gap-3 mt-1.5 text-xs ${t.mutedText}`}>
                      <span>Current: <strong className="text-amber-500">{stats.currentStreak}d</strong></span>
                      <span>Best: <strong className={t.headingText}>{stats.longestStreak}d</strong></span>
                      <span>7d: <strong className={t.headingText}>{stats.weeklyPct}%</strong></span>
                      <span>30d: <strong className={t.headingText}>{stats.monthlyPct}%</strong></span>
                      <span>Missed (30d): <strong className={t.headingText}>{stats.missedLast30}</strong></span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteHabit(habit.id)}
                    aria-label="Delete habit"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className={`pt-3 border-t ${t.divider} grid grid-cols-7 gap-1.5`}>
                  {last7Days.map((day) => {
                    const checked = habitLogs.some((l) => l.habitId === habit.id && l.dateKey === day.key);
                    const scheduled = isHabitScheduledOnDate(habit, day.dateObj);
                    return (
                      <button
                        key={day.key}
                        type="button"
                        onClick={() => onToggleHabitLog(habit.id, day.key)}
                        className={`flex flex-col items-center py-1.5 rounded-xl text-xs transition ${
                          checked
                            ? isBuild
                              ? 'bg-emerald-500 text-white'
                              : 'bg-rose-500 text-white'
                            : !scheduled
                              ? 'opacity-40 border border-dashed border-slate-500/40'
                              : isDark
                                ? 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
                        }`}
                      >
                        <span className="text-[10px]">{day.label}</span>
                        <span className="font-semibold mt-0.5">{checked ? '✓' : day.dayNum}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// =============================================================================
// MODULE D: FOCUS TIMER & TIME MANAGEMENT
// =============================================================================

function FocusTimerView({
  t,
  isDark,
  timer,
  setTimer,
  tasks,
  focusSessions,
  settings,
  onUpdateSettings,
  onCompleteEarly,
  onEnterFullscreen,
}) {
  const todayKey = getDateKeyOffset(0);
  const weekCutoff = getDateKeyOffset(6);

  const todayMinutes = focusSessions
    .filter((s) => s.mode === 'focus' && s.dateKey === todayKey)
    .reduce((sum, s) => sum + s.actualMinutes, 0);

  const weekMinutes = focusSessions
    .filter((s) => s.mode === 'focus' && s.dateKey >= weekCutoff)
    .reduce((sum, s) => sum + s.actualMinutes, 0);

  const switchMode = (mode) => {
    const mins =
      mode === 'focus'
        ? settings.focusDuration
        : mode === 'shortBreak'
          ? settings.shortBreakDuration
          : settings.longBreakDuration;
    setTimer((prev) => ({
      ...prev,
      mode,
      status: 'idle',
      durationSec: mins * 60,
      remainingSec: mins * 60,
      targetEndTime: null,
      startedAt: null,
    }));
  };

  const progressPct =
    timer.durationSec > 0 ? Math.min(100, Math.round(((timer.durationSec - timer.remainingSec) / timer.durationSec) * 100)) : 0;

  return (
    <div className="space-y-5">
      {/* Main Timer Card */}
      <section className={`p-6 rounded-2xl border space-y-5 ${t.surface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className={`inline-flex p-1 rounded-xl ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}>
            {[
              { id: 'focus', label: `Focus (${settings.focusDuration}m)` },
              { id: 'shortBreak', label: `Short Break (${settings.shortBreakDuration}m)` },
              { id: 'longBreak', label: `Long Break (${settings.longBreakDuration}m)` },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => switchMode(m.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  timer.mode === m.id ? t.pillActive : t.mutedText
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
              title="Toggle completion sound"
              className={`p-2 rounded-xl ${t.navItemIdle}`}
            >
              {settings.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onEnterFullscreen}
              title="Distraction-free focus screen"
              className={`p-2 rounded-xl ${t.navItemIdle}`}
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Clock Display */}
        <div className="text-center py-4 space-y-3">
          <p className={`text-6xl sm:text-7xl font-bold tracking-tight tabular-nums ${t.headingText}`}>
            {formatTimerClock(timer.remainingSec)}
          </p>
          <div className={`max-w-md mx-auto h-2 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}>
            <div className="h-full bg-indigo-500 transition-all duration-300" style={{ width: `${progressPct}%` }} />
          </div>
          <p className={`text-xs ${t.mutedText}`}>
            Cycle {timer.completedCycles % 4} of 4 · Timestamp-accurate across page refreshes
          </p>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {timer.status === 'running' ? (
            <button
              type="button"
              onClick={() => setTimer((p) => ({ ...p, status: 'paused', targetEndTime: null }))}
              className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <Pause className="w-4 h-4" /> Pause
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                setTimer((p) => ({
                  ...p,
                  status: 'running',
                  startedAt: p.startedAt || Date.now(),
                  targetEndTime: Date.now() + p.remainingSec * 1000,
                }))
              }
              className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <Play className="w-4 h-4" /> {timer.status === 'paused' ? 'Resume' : 'Start'}
            </button>
          )}

          <button
            type="button"
            onClick={() => switchMode(timer.mode)}
            className={`px-4 py-2.5 rounded-xl border text-sm font-semibold inline-flex items-center gap-1.5 ${t.surface} ${t.cardHover}`}
          >
            <RotateCcw className="w-4 h-4" /> Reset
          </button>

          {timer.status !== 'idle' && (
            <button
              type="button"
              onClick={onCompleteEarly}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" /> Finish & Log
            </button>
          )}
        </div>

        {/* Task Link & Session Notes */}
        <div className={`pt-4 border-t ${t.divider} grid grid-cols-1 sm:grid-cols-2 gap-3`}>
          <select
            value={timer.taskId}
            onChange={(e) => setTimer((p) => ({ ...p, taskId: e.target.value }))}
            className={`px-3 py-2 text-xs rounded-xl border ${t.input}`}
          >
            <option value="">Link to a task (optional)</option>
            {tasks.filter((x) => !x.completed && !x.archived).map((task) => (
              <option key={task.id} value={task.id}>{task.title}</option>
            ))}
          </select>
          <input
            type="text"
            value={timer.notes}
            onChange={(e) => setTimer((p) => ({ ...p, notes: e.target.value }))}
            placeholder="Session intention or notes..."
            className={`px-3 py-2 text-xs rounded-xl border ${t.input}`}
          />
        </div>
      </section>

      {/* Summaries & Duration Customizer */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className={`p-5 rounded-2xl border space-y-3 ${t.surface}`}>
          <h2 className={`text-sm font-bold ${t.headingText}`}>Focus Totals</h2>
          <div className="grid grid-cols-2 gap-3">
            <div className={`p-3.5 rounded-xl border ${t.surfaceSubtle}`}>
              <p className={`text-[11px] font-semibold uppercase ${t.mutedText}`}>Today</p>
              <p className={`text-2xl font-bold mt-1 ${t.headingText}`}>{todayMinutes}m</p>
            </div>
            <div className={`p-3.5 rounded-xl border ${t.surfaceSubtle}`}>
              <p className={`text-[11px] font-semibold uppercase ${t.mutedText}`}>Last 7 Days</p>
              <p className={`text-2xl font-bold mt-1 ${t.headingText}`}>{weekMinutes}m</p>
            </div>
          </div>
        </section>

        <section className={`p-5 rounded-2xl border space-y-3 ${t.surface}`}>
          <h2 className={`text-sm font-bold ${t.headingText}`}>Custom Durations (Minutes)</h2>
          <div className="grid grid-cols-3 gap-2.5">
            {[
              { key: 'focusDuration', label: 'Focus' },
              { key: 'shortBreakDuration', label: 'Short Break' },
              { key: 'longBreakDuration', label: 'Long Break' },
            ].map((item) => (
              <label key={item.key} className="flex flex-col gap-1">
                <span className={`text-[11px] ${t.mutedText}`}>{item.label}</span>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={settings[item.key]}
                  onChange={(e) => {
                    const val = Math.max(1, Math.min(120, Number(e.target.value) || 1));
                    onUpdateSettings({ [item.key]: val });
                    if (timer.status === 'idle' && ((item.key === 'focusDuration' && timer.mode === 'focus') || (item.key === 'shortBreakDuration' && timer.mode === 'shortBreak') || (item.key === 'longBreakDuration' && timer.mode === 'longBreak'))) {
                      setTimer((p) => ({ ...p, durationSec: val * 60, remainingSec: val * 60 }));
                    }
                  }}
                  className={`px-2.5 py-1.5 text-sm rounded-xl border text-center ${t.input}`}
                />
              </label>
            ))}
          </div>
        </section>
      </div>

      {/* Session History */}
      <section className={`p-5 rounded-2xl border ${t.surface}`}>
        <h2 className={`text-sm font-bold mb-3 ${t.headingText}`}>Recent Focus History</h2>
        {focusSessions.length === 0 ? (
          <p className={`text-xs py-4 text-center ${t.mutedText}`}>No recorded focus sessions yet.</p>
        ) : (
          <ul className={`divide-y ${t.divider}`}>
            {focusSessions.slice(0, 8).map((s) => {
              const linkedTask = tasks.find((x) => x.id === s.taskId);
              return (
                <li key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className={`font-semibold ${t.headingText}`}>
                      {s.mode === 'focus' ? 'Focus' : 'Break'} · {s.actualMinutes}m
                      {linkedTask ? ` — ${linkedTask.title}` : ''}
                    </p>
                    {s.notes && <p className={t.mutedText}>{s.notes}</p>}
                  </div>
                  <span className={t.subtleText}>{s.dateKey}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

// =============================================================================
// MODULE E: DAILY PLANNER & CALENDAR (Daily / Weekly / Monthly + Conflict Check)
// =============================================================================

function PlannerView({ t, isDark, events, tasks, todayKey, onAddEvent, onUpdateEvent, onDeleteEvent }) {
  const [viewMode, setViewMode] = useState('daily'); // daily | weekly | monthly
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [title, setTitle] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [taskId, setTaskId] = useState('');
  const [description, setDescription] = useState('');

  const dayEvents = useMemo(() => {
    return events
      .filter((e) => e.dateKey === selectedDate)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [events, selectedDate]);

  // Detect overlapping time blocks on the selected day
  const conflictIds = useMemo(() => {
    const ids = new Set();
    for (let i = 0; i < dayEvents.length; i++) {
      for (let j = i + 1; j < dayEvents.length; j++) {
        const aStart = timeToMinutes(dayEvents[i].startTime);
        const aEnd = timeToMinutes(dayEvents[i].endTime);
        const bStart = timeToMinutes(dayEvents[j].startTime);
        const bEnd = timeToMinutes(dayEvents[j].endTime);
        if (aStart < bEnd && bStart < aEnd) {
          ids.add(dayEvents[i].id);
          ids.add(dayEvents[j].id);
        }
      }
    }
    return ids;
  }, [dayEvents]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const linked = tasks.find((x) => x.id === taskId);
    const finalTitle = title.trim() || (linked ? linked.title : '');
    if (!finalTitle) return;
    onAddEvent({ title: finalTitle, dateKey: selectedDate, startTime, endTime, taskId, description });
    setTitle('');
    setDescription('');
    setTaskId('');
  };

  // Weekly dates around selectedDate
  const weekDays = useMemo(() => {
    const base = parseDateKey(selectedDate);
    const start = new Date(base);
    start.setDate(base.getDate() - base.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return { key: formatDateKey(d), label: WEEKDAY_LABELS[i], num: d.getDate() };
    });
  }, [selectedDate]);

  // Monthly calendar cells
  const monthDays = useMemo(() => {
    const base = parseDateKey(selectedDate);
    const first = new Date(base.getFullYear(), base.getMonth(), 1);
    const startOffset = first.getDay();
    const daysInMonth = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(base.getFullYear(), base.getMonth(), d);
      cells.push({ key: formatDateKey(dt), num: d });
    }
    return cells;
  }, [selectedDate]);

  const shiftDate = (days) => {
    const d = parseDateKey(selectedDate);
    d.setDate(d.getDate() + days);
    setSelectedDate(formatDateKey(d));
  };

  return (
    <div className="space-y-5">
      {/* Calendar Controls */}
      <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${t.surface}`}>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => shiftDate(viewMode === 'monthly' ? -30 : viewMode === 'weekly' ? -7 : -1)} className={`p-2 rounded-xl ${t.navItemIdle}`}>
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className={`text-sm font-bold ${t.headingText}`}>
            {parseDateKey(selectedDate).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}
          </span>
          <button type="button" onClick={() => shiftDate(viewMode === 'monthly' ? 30 : viewMode === 'weekly' ? 7 : 1)} className={`p-2 rounded-xl ${t.navItemIdle}`}>
            <ChevronRight className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => setSelectedDate(todayKey)} className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${t.pillBg}`}>
            Today
          </button>
        </div>

        <div className={`inline-flex p-1 rounded-xl ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}>
          {['daily', 'weekly', 'monthly'].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setViewMode(m)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize ${viewMode === m ? t.pillActive : t.mutedText}`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {/* Add Time Block Form */}
      <form onSubmit={handleSubmit} className={`p-4 rounded-2xl border space-y-3 ${t.surface}`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Event or time block title..."
            className={`px-3.5 py-2 text-sm rounded-xl border ${t.input}`}
          />
          <select value={taskId} onChange={(e) => setTaskId(e.target.value)} className={`px-3 py-2 text-xs rounded-xl border ${t.input}`}>
            <option value="">Or schedule an existing task...</option>
            {tasks.filter((x) => !x.completed && !x.archived).map((task) => (
              <option key={task.id} value={task.id}>{task.title}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={`px-2.5 py-1.5 text-xs rounded-lg border ${t.input}`} />
          <span className={`text-xs ${t.mutedText}`}>to</span>
          <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className={`px-2.5 py-1.5 text-xs rounded-lg border ${t.input}`} />
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Notes (optional)"
            className={`flex-1 min-w-[140px] px-3 py-1.5 text-xs rounded-lg border ${t.input}`}
          />
          <button type="submit" className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">
            Schedule
          </button>
        </div>
      </form>

      {/* View Modes */}
      {viewMode === 'daily' && (
        <section className={`p-5 rounded-2xl border space-y-3 ${t.surface}`}>
          {conflictIds.size > 0 && (
            <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-500 text-xs font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Scheduling conflict detected: {conflictIds.size} overlapping time blocks on {selectedDate}.
            </div>
          )}

          {dayEvents.length === 0 ? (
            <p className={`text-xs py-8 text-center ${t.mutedText}`}>No time blocks scheduled for {selectedDate}.</p>
          ) : (
            <ul className="space-y-2.5">
              {dayEvents.map((ev) => {
                const isConflict = conflictIds.has(ev.id);
                return (
                  <li
                    key={ev.id}
                    className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 ${
                      isConflict ? 'border-amber-500/60 bg-amber-500/5' : t.surfaceSubtle
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => onUpdateEvent(ev.id, { completed: !ev.completed })}
                        className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          ev.completed ? 'bg-emerald-500 border-emerald-500 text-white' : isDark ? 'border-slate-600' : 'border-slate-300'
                        }`}
                      >
                        {ev.completed && <Check className="w-3 h-3" />}
                      </button>
                      <div className="min-w-0">
                        <p className={`text-sm font-semibold ${ev.completed ? `line-through ${t.subtleText}` : t.headingText}`}>
                          {ev.title}
                        </p>
                        <p className={`text-xs ${t.mutedText}`}>
                          {ev.startTime} – {ev.endTime}
                          {ev.description ? ` · ${ev.description}` : ''}
                        </p>
                      </div>
                    </div>
                    <button type="button" onClick={() => onDeleteEvent(ev.id)} className="p-1.5 text-slate-400 hover:text-rose-500">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {viewMode === 'weekly' && (
        <div className="grid grid-cols-1 sm:grid-cols-7 gap-2">
          {weekDays.map((wd) => {
            const items = events.filter((e) => e.dateKey === wd.key).sort((a, b) => a.startTime.localeCompare(b.startTime));
            return (
              <div
                key={wd.key}
                onClick={() => {
                  setSelectedDate(wd.key);
                  setViewMode('daily');
                }}
                className={`p-3 rounded-2xl border cursor-pointer min-h-[120px] space-y-2 ${
                  wd.key === selectedDate ? 'border-indigo-500' : t.surface
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className={t.mutedText}>{wd.label}</span>
                  <span className={wd.key === todayKey ? 'text-indigo-500' : t.headingText}>{wd.num}</span>
                </div>
                <div className="space-y-1">
                  {items.map((e) => (
                    <div key={e.id} className="px-2 py-1 rounded-lg bg-indigo-500/15 text-indigo-400 text-[10px] font-medium truncate">
                      {e.startTime} {e.title}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {viewMode === 'monthly' && (
        <div className={`p-4 rounded-2xl border ${t.surface}`}>
          <div className="grid grid-cols-7 gap-1 mb-2 text-center text-[11px] font-semibold text-slate-400">
            {WEEKDAY_LABELS.map((w) => <span key={w}>{w}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {monthDays.map((cell, idx) =>
              !cell ? (
                <div key={`empty-${idx}`} className="h-14" />
              ) : (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() => {
                    setSelectedDate(cell.key);
                    setViewMode('daily');
                  }}
                  className={`h-14 p-1.5 rounded-xl border text-left flex flex-col justify-between transition ${
                    cell.key === selectedDate ? 'border-indigo-500 bg-indigo-500/10' : t.surfaceSubtle
                  }`}
                >
                  <span className={`text-xs font-semibold ${cell.key === todayKey ? 'text-indigo-500' : t.headingText}`}>
                    {cell.num}
                  </span>
                  {events.filter((e) => e.dateKey === cell.key).length > 0 && (
                    <span className="text-[10px] font-semibold text-indigo-500">
                      {events.filter((e) => e.dateKey === cell.key).length} blk
                    </span>
                  )}
                </button>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// =============================================================================
// MODULE F: GOAL TRACKING (Short/Long-Term, Milestones, Linked Tasks)
// =============================================================================

function calculateGoalProgress(goal, tasks) {
  const milestones = goal.milestones || [];
  const linkedTasks = tasks.filter((x) => x.goalId === goal.id && !x.archived);
  const totalUnits = milestones.length + linkedTasks.length;
  if (totalUnits === 0) return goal.status === 'completed' ? 100 : 0;
  const doneUnits = milestones.filter((m) => m.done).length + linkedTasks.filter((x) => x.completed).length;
  return Math.round((doneUnits / totalUnits) * 100);
}

function GoalsView({ t, isDark, goals, tasks, habits, onAddGoal, onUpdateGoal, onDeleteGoal }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [horizon, setHorizon] = useState('short');
  const [category, setCategory] = useState('Personal');
  const [deadline, setDeadline] = useState('');
  const [milestoneInputs, setMilestoneInputs] = useState({});

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddGoal({ title, description, horizon, category, deadline });
    setTitle('');
    setDescription('');
    setDeadline('');
  };

  return (
    <div className="space-y-5">
      <form onSubmit={handleSubmit} className={`p-4 sm:p-5 rounded-2xl border space-y-3 ${t.surface}`}>
        <div className="flex gap-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Define a personal or professional goal..."
            className={`flex-1 px-4 py-2.5 text-sm rounded-xl border ${t.input}`}
          />
          <button type="submit" className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shrink-0">
            Add Goal
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select value={horizon} onChange={(e) => setHorizon(e.target.value)} className={`px-2.5 py-1.5 text-xs rounded-lg border ${t.input}`}>
            <option value="short">Short-Term Goal</option>
            <option value="long">Long-Term Goal</option>
          </select>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={`px-2.5 py-1.5 text-xs rounded-lg border ${t.input}`}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} title="Target deadline" className={`px-2.5 py-1.5 text-xs rounded-lg border ${t.input}`} />
        </div>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Why does this goal matter? (optional)"
          className={`w-full px-3 py-1.5 text-xs rounded-xl border ${t.input}`}
        />
      </form>

      {goals.length === 0 ? (
        <div className={`p-10 rounded-2xl border text-center ${t.surface}`}>
          <p className={`text-sm font-semibold ${t.headingText}`}>No goals created yet</p>
          <p className={`text-xs mt-1 ${t.mutedText}`}>Add milestones and link tasks or habits to measure real progress.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {goals.map((goal) => {
            const pct = calculateGoalProgress(goal, tasks);
            const linkedTasks = tasks.filter((x) => x.goalId === goal.id);
            const linkedHabits = habits.filter((h) => h.goalId === goal.id);
            const mText = milestoneInputs[goal.id] || '';

            return (
              <div key={goal.id} className={`p-5 rounded-2xl border space-y-3.5 ${t.surface}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-violet-500/15 text-violet-500">
                        {goal.horizon}-term
                      </span>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-medium ${t.pillBg}`}>{goal.category}</span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase ${
                          goal.status === 'completed'
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : goal.status === 'paused'
                              ? 'bg-amber-500/15 text-amber-500'
                              : 'bg-indigo-500/15 text-indigo-500'
                        }`}
                      >
                        {goal.status}
                      </span>
                    </div>
                    <h3 className={`text-base font-bold mt-1.5 ${t.headingText}`}>{goal.title}</h3>
                    {goal.description && <p className={`text-xs mt-0.5 ${t.mutedText}`}>{goal.description}</p>}
                    {goal.deadline && <p className={`text-[11px] mt-1 ${t.subtleText}`}>Deadline: {goal.deadline}</p>}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <select
                      value={goal.status}
                      onChange={(e) =>
                        onUpdateGoal(goal.id, {
                          status: e.target.value,
                          completedAt: e.target.value === 'completed' ? Date.now() : null,
                        })
                      }
                      className={`px-2 py-1 text-xs rounded-lg border ${t.input}`}
                    >
                      <option value="active">Active</option>
                      <option value="paused">Paused</option>
                      <option value="completed">Completed</option>
                    </select>
                    <button type="button" onClick={() => onDeleteGoal(goal.id)} className="p-1.5 text-slate-400 hover:text-rose-500">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className={t.mutedText}>
                      {(goal.milestones || []).filter((m) => m.done).length}/{(goal.milestones || []).length} milestones · {linkedTasks.length} linked tasks · {linkedHabits.length} linked habits
                    </span>
                    <span className={`font-bold ${t.headingText}`}>{pct}%</span>
                  </div>
                  <div className={`w-full h-2 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}>
                    <div className="h-full bg-indigo-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>

                {/* Milestones */}
                <div className={`pt-3 border-t ${t.divider} space-y-2`}>
                  {(goal.milestones || []).map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-2 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={m.done}
                          onChange={() =>
                            onUpdateGoal(goal.id, {
                              milestones: goal.milestones.map((x) => (x.id === m.id ? { ...x, done: !x.done } : x)),
                            })
                          }
                        />
                        <span className={m.done ? `line-through ${t.subtleText}` : t.headingText}>{m.title}</span>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateGoal(goal.id, { milestones: goal.milestones.filter((x) => x.id !== m.id) })
                        }
                        className="text-slate-400 hover:text-rose-500"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={mText}
                      onChange={(e) => setMilestoneInputs((p) => ({ ...p, [goal.id]: e.target.value }))}
                      placeholder="Add milestone..."
                      className={`flex-1 px-3 py-1.5 text-xs rounded-lg border ${t.input}`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!mText.trim()) return;
                        onUpdateGoal(goal.id, {
                          milestones: [...(goal.milestones || []), { id: uid('ms'), title: mText.trim(), done: false }],
                        });
                        setMilestoneInputs((p) => ({ ...p, [goal.id]: '' }));
                      }}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// =============================================================================
// MODULE G: ADVANCED PRODUCTIVITY ANALYTICS (100% Genuine Stored Records)
// =============================================================================

function AnalyticsView({ t, isDark, workspace }) {
  const [range, setRange] = useState('14d'); // 7d | 14d | 30d
  const daysCount = range === '7d' ? 7 : range === '14d' ? 14 : 30;

  const trendData = useMemo(() => {
    const rows = [];
    for (let i = daysCount - 1; i >= 0; i--) {
      const dk = getDateKeyOffset(i);
      const label = parseDateKey(dk).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      const tasksDone = workspace.taskCompletions.filter((c) => c.dateKey === dk).length;
      const habitsDone = workspace.habitLogs.filter((l) => l.dateKey === dk).length;
      const focusMin = workspace.focusSessions
        .filter((s) => s.dateKey === dk && s.mode === 'focus')
        .reduce((sum, s) => sum + s.actualMinutes, 0);
      rows.push({ date: label, tasks: tasksDone, habits: habitsDone, focusMin });
    }
    return rows;
  }, [workspace.taskCompletions, workspace.habitLogs, workspace.focusSessions, daysCount]);

  const categoryData = useMemo(() => {
    return CATEGORIES.map((cat) => {
      const total = workspace.tasks.filter((x) => x.category === cat && !x.archived).length;
      const completed = workspace.tasks.filter((x) => x.category === cat && x.completed && !x.archived).length;
      return { category: cat, completed, pending: Math.max(0, total - completed) };
    }).filter((row) => row.completed + row.pending > 0);
  }, [workspace.tasks]);

  const totalTasks = workspace.tasks.filter((x) => !x.archived).length;
  const completedTasks = workspace.tasks.filter((x) => x.completed && !x.archived).length;
  const taskCompletionRate = totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);
  const totalFocusMins = workspace.focusSessions
    .filter((s) => s.mode === 'focus')
    .reduce((sum, s) => sum + s.actualMinutes, 0);
  const completedGoals = workspace.goals.filter((g) => g.status === 'completed').length;

  // 16-week Consistency Heatmap
  const heatmapWeeks = useMemo(() => {
    const WEEKS = 16;
    const map = {};
    workspace.habitLogs.forEach((l) => { map[l.dateKey] = (map[l.dateKey] || 0) + 1; });
    workspace.taskCompletions.forEach((c) => { map[c.dateKey] = (map[c.dateKey] || 0) + 1; });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const endOfWeek = new Date(today);
    endOfWeek.setDate(today.getDate() + (6 - today.getDay()));
    const start = new Date(endOfWeek);
    start.setDate(endOfWeek.getDate() - (WEEKS * 7 - 1));

    const cols = [];
    for (let w = 0; w < WEEKS; w++) {
      const days = [];
      for (let d = 0; d < 7; d++) {
        const dt = new Date(start);
        dt.setDate(start.getDate() + w * 7 + d);
        const key = formatDateKey(dt);
        days.push({ key, count: map[key] || 0, isFuture: dt > today });
      }
      cols.push(days);
    }
    return cols;
  }, [workspace.habitLogs, workspace.taskCompletions]);

  const levelColor = (c) => {
    if (c <= 0) return isDark ? 'bg-slate-800' : 'bg-slate-100';
    if (c === 1) return isDark ? 'bg-emerald-950' : 'bg-emerald-200';
    if (c === 2) return isDark ? 'bg-emerald-800' : 'bg-emerald-400';
    if (c === 3) return isDark ? 'bg-emerald-600' : 'bg-emerald-500';
    return isDark ? 'bg-emerald-400' : 'bg-emerald-700';
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className={`p-4 rounded-2xl border ${t.surface}`}>
          <p className={`text-[11px] font-semibold uppercase ${t.mutedText}`}>Task Rate</p>
          <p className={`text-2xl font-bold mt-1 ${t.headingText}`}>{taskCompletionRate}%</p>
          <p className={`text-[11px] ${t.subtleText}`}>{completedTasks}/{totalTasks} tasks</p>
        </div>
        <div className={`p-4 rounded-2xl border ${t.surface}`}>
          <p className={`text-[11px] font-semibold uppercase ${t.mutedText}`}>Habit Check-ins</p>
          <p className="text-2xl font-bold mt-1 text-emerald-500">{workspace.habitLogs.length}</p>
          <p className={`text-[11px] ${t.subtleText}`}>Recorded logs</p>
        </div>
        <div className={`p-4 rounded-2xl border ${t.surface}`}>
          <p className={`text-[11px] font-semibold uppercase ${t.mutedText}`}>Total Focus</p>
          <p className="text-2xl font-bold mt-1 text-amber-500">{totalFocusMins}m</p>
          <p className={`text-[11px] ${t.subtleText}`}>{(totalFocusMins / 60).toFixed(1)} hours</p>
        </div>
        <div className={`p-4 rounded-2xl border ${t.surface}`}>
          <p className={`text-[11px] font-semibold uppercase ${t.mutedText}`}>Goals Done</p>
          <p className="text-2xl font-bold mt-1 text-indigo-500">{completedGoals}/{workspace.goals.length}</p>
          <p className={`text-[11px] ${t.subtleText}`}>Completed</p>
        </div>
      </div>

      {/* Completion Trend Chart */}
      <section className={`p-5 rounded-2xl border space-y-4 ${t.surface}`}>
        <div className="flex items-center justify-between">
          <div>
            <h2 className={`text-sm font-bold ${t.headingText}`}>Tasks & Habits Trend</h2>
            <p className={`text-xs ${t.mutedText}`}>Calculated from genuine completion records</p>
          </div>
          <div className={`inline-flex p-1 rounded-xl ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}>
            {['7d', '14d', '30d'].map((r) => (
              <button key={r} type="button" onClick={() => setRange(r)} className={`px-2.5 py-1 text-xs font-semibold rounded-lg ${range === r ? t.pillActive : t.mutedText}`}>
                {r}
              </button>
            ))}
          </div>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trendData}>
              <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: isDark ? '#0f172a' : '#ffffff',
                  borderColor: isDark ? '#334155' : '#e2e8f0',
                  borderRadius: '12px',
                  fontSize: '12px',
                }}
              />
              <Area type="monotone" dataKey="tasks" name="Tasks" stroke="#6366f1" fill="#6366f1" fillOpacity={0.2} />
              <Area type="monotone" dataKey="habits" name="Habits" stroke="#10b981" fill="#10b981" fillOpacity={0.2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Focus Trend & Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className={`p-5 rounded-2xl border space-y-3 ${t.surface}`}>
          <h2 className={`text-sm font-bold ${t.headingText}`}>Focus Minutes ({range})</h2>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                    borderColor: isDark ? '#334155' : '#e2e8f0',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="focusMin" name="Focus (min)" fill="#f59e0b" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className={`p-5 rounded-2xl border space-y-3 ${t.surface}`}>
          <h2 className={`text-sm font-bold ${t.headingText}`}>Category Analysis</h2>
          {categoryData.length === 0 ? (
            <p className={`text-xs py-16 text-center ${t.mutedText}`}>Add tasks to view category breakdown.</p>
          ) : (
            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                  <XAxis dataKey="category" tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#0f172a' : '#ffffff',
                      borderColor: isDark ? '#334155' : '#e2e8f0',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="completed" name="Completed" stackId="a" fill="#10b981" />
                  <Bar dataKey="pending" name="Pending" stackId="a" fill="#6366f1" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Consistency Heatmap */}
      <section className={`p-5 rounded-2xl border space-y-3 ${t.surface}`}>
        <h2 className={`text-sm font-bold ${t.headingText}`}>16-Week Activity Heatmap</h2>
        <div className="overflow-x-auto pb-1">
          <div className="flex gap-1">
            {heatmapWeeks.map((col, idx) => (
              <div key={idx} className="grid grid-rows-7 gap-1 shrink-0">
                {col.map((cell) =>
                  cell.isFuture ? (
                    <span key={cell.key} className="w-3.5 h-3.5" />
                  ) : (
                    <span
                      key={cell.key}
                      title={`${cell.key}: ${cell.count} activities`}
                      className={`w-3.5 h-3.5 rounded-[3px] ${levelColor(cell.count)}`}
                    />
                  )
                )}
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

// =============================================================================
// MODULE H: AI PRODUCTIVITY ASSISTANT (Consent Gate + Confirmation Before Write)
// =============================================================================

function AIAssistantView({ t, isDark, workspace, todayKey, onGrantConsent, onApplyTask, onApplyEvent, onApplyGoal, showToast }) {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'I can analyze your pending & overdue tasks, break down goals, suggest a daily schedule, or draft tasks from plain English. Every suggested change requires your confirmation before being saved.',
      suggestions: [],
    },
  ]);

  if (!workspace.settings.aiConsentGranted) {
    return (
      <div className={`max-w-lg mx-auto p-6 rounded-2xl border space-y-4 ${t.surface}`}>
        <div className="flex items-center gap-2.5">
          <Shield className="w-5 h-5 text-indigo-500" />
          <h2 className={`text-base font-bold ${t.headingText}`}>AI Privacy & Consent</h2>
        </div>
        <p className={`text-xs leading-relaxed ${t.mutedText}`}>
          To generate personalized schedules, summaries, and task breakdowns, the AI Assistant needs permission to read your tasks, habits, focus sessions, and goals.
        </p>
        <ul className={`text-xs space-y-1.5 list-disc pl-5 ${t.mutedText}`}>
          <li>No private API keys are stored in the browser.</li>
          <li>When no server-side endpoint is configured, a local on-device analysis engine runs privately in your browser.</li>
          <li>AI never modifies or deletes your data without explicit confirmation.</li>
        </ul>
        <button
          type="button"
          onClick={() => onGrantConsent(true)}
          className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
        >
          Allow AI Assistant Access
        </button>
      </div>
    );
  }

  /** Local deterministic fallback engine + optional secure server-side API call */
  const handleAsk = async (customPrompt) => {
    const text = (customPrompt ?? prompt).trim();
    if (!text) return;
    setPrompt('');
    const userMsg = { id: uid('m'), role: 'user', text };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      // If user configured a secure server-side AI endpoint (e.g., Vercel /api/ai)
      if (workspace.settings.aiEndpoint) {
        const res = await fetch(workspace.settings.aiEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: text,
            context: {
              pendingTasks: workspace.tasks.filter((x) => !x.completed && !x.archived).slice(0, 20),
              habitsCount: workspace.habits.length,
              goals: workspace.goals.slice(0, 10),
            },
          }),
        });
        if (!res.ok) throw new Error(`AI endpoint returned ${res.status}`);
        const data = await res.json();
        setMessages((prev) => [
          ...prev,
          { id: uid('m'), role: 'assistant', text: data.reply || 'Received response.', suggestions: data.suggestions || [] },
        ]);
        setLoading(false);
        return;
      }

      // Built-in Private Local Productivity Engine (works offline with zero API keys)
      const lower = text.toLowerCase();
      const pending = workspace.tasks.filter((x) => !x.completed && !x.archived);
      const overdue = pending.filter((x) => x.dueDate && x.dueDate < todayKey);
      const highPri = pending.filter((x) => x.priority === 'high');
      const suggestions = [];
      let reply = '';

      if (lower.includes('overdue') || lower.includes('summar') || lower.includes('pending')) {
        reply = `You currently have ${pending.length} pending tasks (${highPri.length} high priority, ${overdue.length} overdue).`;
        if (overdue.length > 0) {
          reply += ` Overdue items: ${overdue.map((o) => o.title).join(', ')}.`;
        }
      } else if (lower.includes('schedule') || lower.includes('plan')) {
        const top3 = [...pending].slice(0, 3);
        reply =
          top3.length > 0
            ? `Here is a focused daily schedule based on your top ${top3.length} tasks. Confirm any block below to add it to your Planner:`
            : 'You have no pending tasks to schedule. Add a task first or ask me to draft one.';
        top3.forEach((tk, idx) => {
          const startH = 9 + idx * 2;
          suggestions.push({
            id: uid('sug'),
            type: 'event',
            applied: false,
            label: `Schedule "${tk.title}" (${String(startH).padStart(2, '0')}:00–${String(startH + 1).padStart(2, '0')}:00)`,
            payload: {
              title: tk.title,
              dateKey: todayKey,
              startTime: `${String(startH).padStart(2, '0')}:00`,
              endTime: `${String(startH + 1).padStart(2, '0')}:00`,
              taskId: tk.id,
            },
          });
        });
      } else if (lower.includes('goal') || lower.includes('break')) {
        const topic = text.replace(/break down|goal|into tasks/gi, '').trim() || 'Personal Project';
        reply = `Here is a suggested breakdown for "${topic}". Confirm any suggestion below to save it:`;
        suggestions.push(
          {
            id: uid('sug'),
            type: 'goal',
            applied: false,
            label: `Create Goal: ${topic}`,
            payload: { title: topic, horizon: 'short', category: 'Personal' },
          },
          {
            id: uid('sug'),
            type: 'task',
            applied: false,
            label: `Task: Define scope & milestones for ${topic}`,
            payload: { title: `Define scope & milestones for ${topic}`, priority: 'high', category: 'Personal', dueDate: todayKey },
          },
          {
            id: uid('sug'),
            type: 'task',
            applied: false,
            label: `Task: Complete first 25m focus sprint on ${topic}`,
            payload: { title: `Complete first 25m focus sprint on ${topic}`, priority: 'medium', category: 'Personal', dueDate: getDateKeyOffset(-1) },
          }
        );
      } else {
        reply = `I drafted a task from your request. Click Confirm to add it to your Tasks:`;
        suggestions.push({
          id: uid('sug'),
          type: 'task',
          applied: false,
          label: `Create Task: "${text}" (High Priority, Due Today)`,
          payload: { title: text, priority: 'high', category: 'General', dueDate: todayKey },
        });
      }

      setMessages((prev) => [...prev, { id: uid('m'), role: 'assistant', text: reply, suggestions }]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: uid('m'),
          role: 'assistant',
          text: `Could not reach the configured AI server (${err.message}). Check your endpoint in Settings or clear it to use the local engine.`,
          suggestions: [],
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const applySuggestion = (msgId, sug) => {
    if (sug.type === 'task') onApplyTask(sug.payload);
    if (sug.type === 'event') onApplyEvent(sug.payload);
    if (sug.type === 'goal') onApplyGoal(sug.payload);

    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? { ...m, suggestions: m.suggestions.map((s) => (s.id === sug.id ? { ...s, applied: true } : s)) }
          : m
      )
    );
    showToast('AI suggestion saved to your workspace.', 'success');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {[
          'Summarize pending and overdue tasks',
          'Plan my daily schedule',
          'Break down goal: Launch portfolio website',
        ].map((quick) => (
          <button
            key={quick}
            type="button"
            onClick={() => handleAsk(quick)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-medium ${t.surface} ${t.cardHover}`}
          >
            {quick}
          </button>
        ))}
      </div>

      <div className={`p-4 rounded-2xl border space-y-3 min-h-[340px] max-h-[55vh] overflow-y-auto ${t.surface}`}>
        {messages.map((m) => (
          <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div
              className={`max-w-[85%] px-4 py-2.5 rounded-2xl text-xs sm:text-sm ${
                m.role === 'user' ? 'bg-indigo-600 text-white' : `${t.surfaceSubtle} border ${t.headingText}`
              }`}
            >
              {m.text}
            </div>
            {m.suggestions && m.suggestions.length > 0 && (
              <div className="mt-2 space-y-1.5 w-full max-w-[85%]">
                {m.suggestions.map((sug) => (
                  <div key={sug.id} className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${t.surfaceSubtle}`}>
                    <span className={t.headingText}>{sug.label}</span>
                    {sug.applied ? (
                      <span className="text-emerald-500 font-semibold shrink-0">Saved ✓</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => applySuggestion(m.id, sug)}
                        className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-semibold shrink-0"
                      >
                        Confirm & Save
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
        {loading && <p className={`text-xs ${t.mutedText}`}>Analyzing...</p>}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleAsk();
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Ask AI to plan your day, break down a goal, or draft a task..."
          className={`flex-1 px-4 py-2.5 text-sm rounded-xl border ${t.input}`}
        />
        <button type="submit" disabled={loading} className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold inline-flex items-center gap-1.5">
          <Send className="w-4 h-4" /> Send
        </button>
      </form>
    </div>
  );
}

// =============================================================================
// MODULE I: REMINDERS & NOTIFICATIONS
// =============================================================================

function RemindersView({ t, reminders, settings, todayKey, onAddReminder, onToggleReminder, onDeleteReminder, onUpdateSettings, showToast }) {
  const [title, setTitle] = useState('');
  const [dateKey, setDateKey] = useState(todayKey);
  const [time, setTime] = useState('09:00');
  const [permState, setPermState] = useState(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const requestPermission = async () => {
    if (typeof Notification === 'undefined') {
      showToast('Browser notifications are not supported here. In-app alerts will still work.', 'warn');
      return;
    }
    const res = await Notification.requestPermission();
    setPermState(res);
    onUpdateSettings({ notificationsEnabled: res === 'granted' });
    showToast(res === 'granted' ? 'Notifications enabled!' : 'Permission denied. Using in-app alerts.', res === 'granted' ? 'success' : 'warn');
  };

  return (
    <div className="space-y-5">
      <section className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${t.surface}`}>
        <div>
          <p className={`text-sm font-bold ${t.headingText}`}>Web Notifications</p>
          <p className={`text-xs ${t.mutedText}`}>Status: {permState} · Duplicate alerts automatically prevented</p>
        </div>
        <button
          type="button"
          onClick={requestPermission}
          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
        >
          {permState === 'granted' ? 'Enabled ✓' : 'Enable Browser Notifications'}
        </button>
      </section>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          onAddReminder({ title, dateKey, time, targetType: 'custom' });
          setTitle('');
        }}
        className={`p-4 rounded-2xl border flex flex-wrap gap-2 ${t.surface}`}
      >
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Reminder title..."
          className={`flex-1 min-w-[180px] px-3.5 py-2 text-sm rounded-xl border ${t.input}`}
        />
        <input type="date" value={dateKey} onChange={(e) => setDateKey(e.target.value)} className={`px-2.5 py-2 text-xs rounded-xl border ${t.input}`} />
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={`px-2.5 py-2 text-xs rounded-xl border ${t.input}`} />
        <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold">
          Add Reminder
        </button>
      </form>

      <section className={`rounded-2xl border overflow-hidden ${t.surface}`}>
        {reminders.length === 0 ? (
          <p className={`text-xs py-10 text-center ${t.mutedText}`}>No reminders configured.</p>
        ) : (
          <ul className={`divide-y ${t.divider}`}>
            {reminders.map((r) => (
              <li key={r.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className={`text-sm font-medium ${r.enabled ? t.headingText : `line-through ${t.subtleText}`}`}>{r.title}</p>
                  <p className={`text-xs ${t.mutedText}`}>
                    {r.dateKey || 'Daily'} at {r.time} · {r.targetType}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleReminder(r.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${r.enabled ? 'bg-emerald-500/15 text-emerald-500' : t.pillBg}`}
                  >
                    {r.enabled ? 'On' : 'Off'}
                  </button>
                  <button type="button" onClick={() => onDeleteReminder(r.id)} className="p-1.5 text-slate-400 hover:text-rose-500">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// =============================================================================
// MODULE J & K: PROFILE, SETTINGS, CLOUD SYNC CONFIG, IMPORT/EXPORT & RESET
// =============================================================================

function ProfileSettingsView({ t, isDark, workspace, isOnline, onUpdateWorkspace, onReplaceWorkspace, showToast }) {
  const [nameInput, setNameInput] = useState(workspace.profile.name);
  const [dobInput, setDobInput] = useState(workspace.profile.dob);
  const [aiEndpoint, setAiEndpoint] = useState(workspace.settings.aiEndpoint || '');
  const [supaUrl, setSupaUrl] = useState(workspace.settings.supabaseUrl || '');
  const [supaKey, setSupaKey] = useState(workspace.settings.supabaseAnonKey || '');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resetText, setResetText] = useState('');

  const fileInputRef = useRef(null);
  const importInputRef = useRef(null);

  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 200;
        canvas.height = 200;
        const ctx = canvas.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - minSide) / 2, (img.height - minSide) / 2, minSide, minSide, 0, 0, 200, 200);
        onUpdateWorkspace((p) => ({ ...p, profile: { ...p.profile, photo: canvas.toDataURL('image/jpeg', 0.82) } }));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(workspace, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `productivity-hub-backup-${getDateKeyOffset(0)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Full workspace exported as JSON.', 'success');
  };

  const handleImport = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(ev.target.result);
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.tasks) || !Array.isArray(parsed.habits)) {
          showToast('Invalid backup file format.', 'warn');
          return;
        }
        const merged = { ...createDefaultWorkspace(), ...parsed };
        onReplaceWorkspace(merged);
        showToast('Backup validated and imported successfully!', 'success');
      } catch {
        showToast('Could not parse JSON file.', 'warn');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      {/* Profile Card */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onUpdateWorkspace((p) => ({
            ...p,
            profile: { ...p.profile, name: nameInput.trim() || 'Friend', dob: dobInput },
          }));
          showToast('Profile saved!', 'success');
        }}
        className={`p-5 rounded-2xl border space-y-4 ${t.surface}`}
      >
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-indigo-600 text-white text-xl font-bold flex items-center justify-center overflow-hidden shrink-0">
            {workspace.profile.photo ? (
              <img src={workspace.profile.photo} alt={workspace.profile.name} className="w-full h-full object-cover" />
            ) : (
              getInitials(workspace.profile.name)
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => fileInputRef.current?.click()} className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${t.pillBg}`}>
              Change Photo
            </button>
            <input ref={fileInputRef} type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
            {workspace.profile.photo && (
              <button
                type="button"
                onClick={() => onUpdateWorkspace((p) => ({ ...p, profile: { ...p.profile, photo: '' } }))}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-rose-500"
              >
                Remove
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className={`text-xs font-semibold ${t.mutedText}`}>Name</span>
            <input type="text" value={nameInput} onChange={(e) => setNameInput(e.target.value)} className={`mt-1 w-full px-3 py-2 text-sm rounded-xl border ${t.input}`} />
          </label>
          <label className="block">
            <span className={`text-xs font-semibold ${t.mutedText}`}>Date of Birth</span>
            <input type="date" value={dobInput} onChange={(e) => setDobInput(e.target.value)} className={`mt-1 w-full px-3 py-2 text-sm rounded-xl border ${t.input}`} />
          </label>
        </div>

        <div className="flex justify-end">
          <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">
            Save Profile
          </button>
        </div>
      </form>

      {/* Appearance & Preferences */}
      <section className={`p-5 rounded-2xl border space-y-4 ${t.surface}`}>
        <h2 className={`text-sm font-bold ${t.headingText}`}>Appearance & Privacy</h2>
        <div className="flex items-center justify-between">
          <div>
            <p className={`text-sm font-medium ${t.headingText}`}>Theme</p>
            <p className={`text-xs ${t.mutedText}`}>Switch between Light and Dark mode</p>
          </div>
          <div className={`inline-flex p-1 rounded-xl ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}>
            <button
              type="button"
              onClick={() => onUpdateWorkspace((p) => ({ ...p, settings: { ...p.settings, theme: 'light' } }))}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 ${!isDark ? t.pillActive : t.mutedText}`}
            >
              <Sun className="w-3.5 h-3.5" /> Light
            </button>
            <button
              type="button"
              onClick={() => onUpdateWorkspace((p) => ({ ...p, settings: { ...p.settings, theme: 'dark' } }))}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 ${isDark ? t.pillActive : t.mutedText}`}
            >
              <Moon className="w-3.5 h-3.5" /> Dark
            </button>
          </div>
        </div>

        <div className={`pt-3 border-t ${t.divider} flex items-center justify-between`}>
          <div>
            <p className={`text-sm font-medium ${t.headingText}`}>AI Data Access Consent</p>
            <p className={`text-xs ${t.mutedText}`}>Revoke or grant AI access to workspace data</p>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateWorkspace((p) => ({
                ...p,
                settings: { ...p.settings, aiConsentGranted: !p.settings.aiConsentGranted },
              }))
            }
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
              workspace.settings.aiConsentGranted ? 'bg-indigo-600 text-white' : t.pillBg
            }`}
          >
            {workspace.settings.aiConsentGranted ? 'Granted' : 'Revoked'}
          </button>
        </div>
      </section>

      {/* Cloud Sync & Server-Side AI Configuration */}
      <section className={`p-5 rounded-2xl border space-y-3 ${t.surface}`}>
        <div className="flex items-center justify-between">
          <h2 className={`text-sm font-bold ${t.headingText}`}>Cloud Sync & Backend Integration</h2>
          <span className={`text-[11px] font-semibold ${isOnline ? 'text-emerald-500' : 'text-amber-500'}`}>
            {isOnline ? 'Online' : 'Offline'} · {workspace.sync.pendingChanges} local edits
          </span>
        </div>
        <p className={`text-xs ${t.mutedText}`}>
          Connect your own Supabase project (URL + public Anon Key) and server-side AI proxy endpoint (e.g. <code>/api/ai</code>). Never place secret service keys in client settings.
        </p>
        <div className="space-y-2">
          <input
            type="url"
            value={supaUrl}
            onChange={(e) => setSupaUrl(e.target.value)}
            placeholder="Supabase Project URL (https://xxx.supabase.co)"
            className={`w-full px-3 py-2 text-xs rounded-xl border ${t.input}`}
          />
          <input
            type="password"
            value={supaKey}
            onChange={(e) => setSupaKey(e.target.value)}
            placeholder="Supabase Public Anon Key"
            className={`w-full px-3 py-2 text-xs rounded-xl border ${t.input}`}
          />
          <input
            type="url"
            value={aiEndpoint}
            onChange={(e) => setAiEndpoint(e.target.value)}
            placeholder="Server-side AI Endpoint (optional, e.g. https://your-app.vercel.app/api/ai)"
            className={`w-full px-3 py-2 text-xs rounded-xl border ${t.input}`}
          />
        </div>
        <button
          type="button"
          onClick={() => {
            onUpdateWorkspace((p) => ({
              ...p,
              settings: { ...p.settings, supabaseUrl: supaUrl.trim(), supabaseAnonKey: supaKey.trim(), aiEndpoint: aiEndpoint.trim() },
            }));
            showToast('Integration endpoints saved locally.', 'success');
          }}
          className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
        >
          Save Integration Config
        </button>
      </section>

      {/* Data Export, Import & Safe Reset */}
      <section className={`p-5 rounded-2xl border space-y-3 ${t.surface}`}>
        <h2 className={`text-sm font-bold ${t.headingText}`}>Data Backup, Import & Reset</h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={handleExport} className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${t.surface} ${t.cardHover}`}>
            <Download className="w-3.5 h-3.5" /> Export JSON
          </button>
          <button type="button" onClick={() => importInputRef.current?.click()} className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${t.surface} ${t.cardHover}`}>
            <Upload className="w-3.5 h-3.5" /> Import JSON
          </button>
          <input ref={importInputRef} type="file" accept="application/json" onChange={handleImport} className="hidden" />
          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="px-3.5 py-2 rounded-xl border border-rose-500/40 text-rose-500 text-xs font-semibold"
          >
            Delete Local Data
          </button>
        </div>

        {confirmResetOpen && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-2.5">
            <p className="text-xs font-semibold text-rose-500">
              Type DELETE to permanently erase all local tasks, habits, sessions, and goals.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={resetText}
                onChange={(e) => setResetText(e.target.value)}
                placeholder="Type DELETE"
                className={`flex-1 px-3 py-1.5 text-xs rounded-lg border ${t.input}`}
              />
              <button
                type="button"
                disabled={resetText !== 'DELETE'}
                onClick={() => {
                  onReplaceWorkspace(createDefaultWorkspace());
                  setConfirmResetOpen(false);
                  setResetText('');
                  showToast('Workspace reset to empty state.', 'info');
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold disabled:opacity-40"
              >
                Confirm
              </button>
              <button type="button" onClick={() => setConfirmResetOpen(false)} className={`px-3 py-1.5 rounded-lg text-xs ${t.navItemIdle}`}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}