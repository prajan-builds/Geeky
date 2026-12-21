import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { supabase } from './src/lib/supabase';
import { loadCloudWorkspace, saveCloudWorkspace } from './src/lib/workspaceSync';
import {
  LayoutDashboard,
  CheckSquare,
  Timer,
  Calendar,
  Flame,
  Settings,
  Plus,
  Trash2,
  Edit3,
  Check,
  X,
  Play,
  Pause,
  RotateCcw,
  RefreshCw,
  Sun,
  Moon,
  Search,
  Maximize2,
  Minimize2,
  Cloud,
  CloudOff,
  LogOut,
  User,
  Sparkles,
  AlertTriangle,
  Clock,
  ChevronLeft,
  ChevronRight,
  Award,
  TrendingUp,
} from 'lucide-react';

// ============================================================================
// Constants, Storage Keys & Motivational Quote Deck
// ============================================================================
const STORAGE_KEY = 'geeky_workspace_linear_v3';
const QUOTE_DECK_KEY = 'geeky_quote_deck_v3';
const AUTH_SESSION_KEY = 'geeky_auth_session_v3';

const MOTIVATIONAL_QUOTES = [
  { text: 'Small daily improvements over time lead to stunning results.', author: 'Robin Sharma' },
  { text: 'We are what we repeatedly do. Excellence, then, is not an act, but a habit.', author: 'Will Durant' },
  { text: 'Success is the sum of small efforts, repeated day in and day out.', author: 'Robert Collier' },
  { text: 'You do not rise to the level of your goals. You fall to the level of your systems.', author: 'James Clear' },
  { text: 'Focus on being productive instead of busy.', author: 'Tim Ferriss' },
  { text: 'The secret of getting ahead is getting started.', author: 'Mark Twain' },
  { text: 'Discipline is choosing between what you want now and what you want most.', author: 'Abraham Lincoln' },
  { text: 'A year from now you may wish you had started today.', author: 'Karen Lamb' },
  { text: 'Action is the foundational key to all success.', author: 'Pablo Picasso' },
  { text: 'Consistency beats intensity when intensity cannot be sustained.', author: 'GEEKY.' },
  { text: 'Done is better than perfect.', author: 'Sheryl Sandberg' },
  { text: 'Simplicity is about subtracting the obvious and adding the meaningful.', author: 'John Maeda' },
  { text: 'What gets measured gets managed.', author: 'Peter Drucker' },
  { text: 'Amateurs sit and wait for inspiration; the rest of us just get up and go to work.', author: 'Stephen King' },
  { text: 'Start where you are. Use what you have. Do what you can.', author: 'Arthur Ashe' },
  { text: 'Energy and persistence conquer all things.', author: 'Benjamin Franklin' },
  { text: 'Your future is created by what you do today, not tomorrow.', author: 'Robert Kiyosaki' },
  { text: 'Either you run the day, or the day runs you.', author: 'Jim Rohn' },
  { text: 'Do the hard jobs first. The easy jobs will take care of themselves.', author: 'Dale Carnegie' },
  { text: 'Starve your distractions, feed your focus.', author: 'Daniel Goleman' },
  { text: 'Clarity precedes mastery.', author: 'Robin Sharma' },
  { text: 'The best way to predict the future is to create it.', author: 'Peter Drucker' },
  { text: 'Never miss twice. One slip is an accident; two is the start of a new habit.', author: 'James Clear' },
  { text: 'Make each day your masterpiece.', author: 'John Wooden' },
  { text: 'Progress, not perfection, is what moves the needle.', author: 'GEEKY.' },
  { text: 'Protect your attention like your most valuable asset.', author: 'Cal Newport' },
  { text: 'Deep work is rare, valuable, and meaningful.', author: 'Cal Newport' },
  { text: 'Momentum is built one completed task at a time.', author: 'GEEKY.' },
  { text: 'Reduce the noise until only the essential work remains.', author: 'GEEKY.' },
  { text: 'Show up even when the motivation fades.', author: 'GEEKY.' },
];

const CATEGORIES = ['General', 'Work', 'Personal', 'Health', 'Learning'];
const PRIORITIES = ['high', 'medium', 'low'];
const SCHEDULES = ['daily', 'weekly', 'monthly', 'custom'];

// Safe ES2015 public env reader (avoids import.meta warnings)
function readPublicEnv(key) {
  try {
    if (typeof window !== 'undefined' && window.__GEEKY_ENV__ && window.__GEEKY_ENV__[key]) {
      return window.__GEEKY_ENV__[key];
    }
    if (typeof process !== 'undefined' && process.env && process.env[key]) {
      return process.env[key];
    }
  } catch {
    // Ignore env read errors
  }
  return '';
}

// ============================================================================
// Date & Streak Utilities (Local Timezone Safe)
// ============================================================================
function formatDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDateKeyOffset(daysAgo) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return formatDateKey(d);
}

function parseDateKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function getTimeGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function getLast7Days() {
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const arr = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    arr.push({
      key: formatDateKey(d),
      short: i === 0 ? 'Today' : names[d.getDay()],
      num: d.getDate(),
      isToday: i === 0,
    });
  }
  return arr;
}

/**
 * Returns the local YYYY-MM-DD start date for a habit.
 */
function getHabitStartDate(habit) {
  if (habit.startDate) return habit.startDate;
  const created = habit.createdAt ? new Date(habit.createdAt) : new Date();
  created.setHours(0, 0, 0, 0);
  return formatDateKey(created);
}

/**
 * Returns all positive/on-track dates for a habit:
 * - Build habits: explicitly checked-in completedDates.
 * - Quit habits: every day from startDate through today (capped at 365d) NOT in slipDates.
 */
function getHabitCleanDates(habit) {
  if (habit.type !== 'quit') {
    return Array.from(new Set(Array.isArray(habit.completedDates) ? habit.completedDates : [])).sort();
  }

  const slips = new Set(Array.isArray(habit.slipDates) ? habit.slipDates : []);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const minLookback = new Date(today);
  minLookback.setDate(today.getDate() - 365);

  const rawStart = parseDateKey(getHabitStartDate(habit));
  const start = rawStart < minLookback ? minLookback : rawStart;

  const clean = [];
  const cursor = new Date(start);
  while (cursor <= today) {
    const key = formatDateKey(cursor);
    if (!slips.has(key)) clean.push(key);
    cursor.setDate(cursor.getDate() + 1);
  }
  return clean;
}

/**
 * Computes current streak, longest streak, and 30-day consistency for a habit.
 */
function computeHabitStats(habit) {
  const unique = getHabitCleanDates(habit);
  if (unique.length === 0) {
    return { currentStreak: 0, longestStreak: 0, consistency30: 0, totalCheckins: 0 };
  }
  const set = new Set(unique);
  const todayKey = getDateKeyOffset(0);
  const yesterdayKey = getDateKeyOffset(1);

  // For quit habits, slipping today immediately resets the active streak to 0.
  // For build habits, streak stays alive if yesterday was completed and today isn't checked yet.
  let offset = -1;
  if (habit.type === 'quit') {
    offset = set.has(todayKey) ? 0 : -1;
  } else {
    offset = set.has(todayKey) ? 0 : set.has(yesterdayKey) ? 1 : -1;
  }

  let currentStreak = 0;
  if (offset !== -1) {
    while (set.has(getDateKeyOffset(offset))) {
      currentStreak += 1;
      offset += 1;
    }
  }

  let longestStreak = 0;
  let running = 0;
  let prevDate = null;
  for (const key of unique) {
    const curDate = parseDateKey(key);
    if (prevDate) {
      const diffDays = Math.round((curDate - prevDate) / 86400000);
      running = diffDays === 1 ? running + 1 : 1;
    } else {
      running = 1;
    }
    if (running > longestStreak) longestStreak = running;
    prevDate = curDate;
  }

  let count30 = 0;
  let trackedDays30 = 30;
  if (habit.type === 'quit') {
    const startKey = getHabitStartDate(habit);
    trackedDays30 = 0;
    for (let i = 0; i < 30; i++) {
      const k = getDateKeyOffset(i);
      if (k >= startKey) {
        trackedDays30 += 1;
        if (set.has(k)) count30 += 1;
      }
    }
    trackedDays30 = Math.max(1, trackedDays30);
  } else {
    for (let i = 0; i < 30; i++) {
      if (set.has(getDateKeyOffset(i))) count30 += 1;
    }
  }

  return {
    currentStreak,
    longestStreak,
    consistency30: Math.round((count30 / trackedDays30) * 100),
    totalCheckins: unique.length,
  };
}

// ============================================================================
// Shuffled Non-Repeating Quote Deck (Fisher-Yates)
// ============================================================================
function createShuffledQuoteDeck(length, avoidFirstIndex = -1) {
  const order = Array.from({ length }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (order.length > 1 && order[0] === avoidFirstIndex) {
    const swapIdx = 1 + Math.floor(Math.random() * (order.length - 1));
    [order[0], order[swapIdx]] = [order[swapIdx], order[0]];
  }
  return { order, cursor: 0 };
}

function loadQuoteDeck() {
  try {
    const raw = localStorage.getItem(QUOTE_DECK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (
        Array.isArray(parsed.order) &&
        parsed.order.length === MOTIVATIONAL_QUOTES.length &&
        typeof parsed.cursor === 'number'
      ) {
        return parsed;
      }
    }
  } catch {
    // Fallback to new deck
  }
  return createShuffledQuoteDeck(MOTIVATIONAL_QUOTES.length);
}

// ============================================================================
// Initial Workspace State & Safe Persistence
// ============================================================================
function getDefaultWorkspace() {
  const today = getDateKeyOffset(0);
  return {
    profile: {
      name: 'Friend',
      dob: '',
      photo: '',
    },
    settings: {
      theme: 'dark',
      showQuotes: true,
      focusMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
    },
    tasks: [
      {
        id: 't-1',
        title: 'Plan top 3 priorities for today',
        priority: 'high',
        category: 'Work',
        schedule: 'daily',
        dueDate: today,
        completed: false,
        completedDates: [],
        createdAt: Date.now() - 3600000,
      },
      {
        id: 't-2',
        title: 'Review weekly goals & schedule',
        priority: 'medium',
        category: 'Personal',
        schedule: 'weekly',
        dueDate: today,
        completed: false,
        completedDates: [],
        createdAt: Date.now() - 1800000,
      },
    ],
    habits: [
      {
        id: 'h-1',
        name: 'Deep work — 45 mins',
        type: 'build',
        completedDates: [getDateKeyOffset(2), getDateKeyOffset(1), today],
        createdAt: Date.now() - 86400000 * 5,
      },
      {
        id: 'h-2',
        name: 'Drink 8 glasses of water',
        type: 'build',
        completedDates: [getDateKeyOffset(1), today],
        createdAt: Date.now() - 86400000 * 4,
      },
      {
        id: 'h-3',
        name: 'No phone before bed',
        type: 'quit',
        startDate: getDateKeyOffset(3),
        completedDates: [],
        slipDates: [],
        createdAt: Date.now() - 86400000 * 3,
      },
    ],
    focusSessions: [
      {
        id: 'fs-1',
        date: today,
        durationMinutes: 25,
        mode: 'focus',
        taskId: 't-1',
        taskTitle: 'Plan top 3 priorities for today',
        completedAt: Date.now() - 7200000,
      },
    ],
    plannerEvents: [
      {
        id: 'pe-1',
        date: today,
        startTime: '09:00',
        endTime: '10:30',
        title: 'Morning deep work block',
        taskId: 't-1',
        completed: false,
      },
      {
        id: 'pe-2',
        date: today,
        startTime: '14:00',
        endTime: '15:00',
        title: 'Admin & inbox review',
        taskId: '',
        completed: false,
      },
    ],
  };
}

/**
 * Normalize cloud workspace data using the same defaults as local storage.
 * This keeps older or partial cloud records compatible with the current app.
 */
function normalizeWorkspace(value) {
  const defaults = getDefaultWorkspace();
  const parsed = value && typeof value === 'object' ? value : {};
  return {
    profile: { ...defaults.profile, ...(parsed.profile || {}) },
    settings: { ...defaults.settings, ...(parsed.settings || {}) },
    tasks: Array.isArray(parsed.tasks) ? parsed.tasks : defaults.tasks,
    habits: Array.isArray(parsed.habits) ? parsed.habits : defaults.habits,
    focusSessions: Array.isArray(parsed.focusSessions) ? parsed.focusSessions : [],
    plannerEvents: Array.isArray(parsed.plannerEvents) ? parsed.plannerEvents : [],
  };
}

function loadWorkspace() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const defaults = getDefaultWorkspace();
      return {
        profile: { ...defaults.profile, ...(parsed.profile || {}) },
        settings: { ...defaults.settings, ...(parsed.settings || {}) },
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : defaults.tasks,
        habits: Array.isArray(parsed.habits) ? parsed.habits : defaults.habits,
        focusSessions: Array.isArray(parsed.focusSessions) ? parsed.focusSessions : [],
        plannerEvents: Array.isArray(parsed.plannerEvents) ? parsed.plannerEvents : [],
      };
    }
  } catch {
    // Ignore parse errors
  }
  return getDefaultWorkspace();
}

function loadAuthSession() {
  try {
    const raw = localStorage.getItem(AUTH_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// ============================================================================
// Reusable Sub-Component: 18-Week Dashboard Contribution Heatmap
// ============================================================================
function DashboardHeatmap({ ui, isDark, workspace }) {
  const [source, setSource] = useState('all'); // all | habits | tasks | focus
  const [selectedDay, setSelectedDay] = useState(null);

  const { weeks, monthLabels, stats, todayKey } = useMemo(() => {
    const map = {};
    const ensure = (k) => {
      if (!map[k]) map[k] = { habits: 0, tasks: 0, focus: 0, total: 0 };
      return map[k];
    };

    workspace.habits.forEach((h) => {
      getHabitCleanDates(h).forEach((d) => {
        const e = ensure(d);
        e.habits += 1;
        e.total += 1;
      });
    });

    workspace.tasks.forEach((t) => {
      (t.completedDates || []).forEach((d) => {
        const e = ensure(d);
        e.tasks += 1;
        e.total += 1;
      });
    });

    workspace.focusSessions.forEach((s) => {
      if (s.date) {
        const e = ensure(s.date);
        e.focus += 1;
        e.total += 1;
      }
    });

    const getCount = (entry) => {
      if (!entry) return 0;
      if (source === 'habits') return entry.habits;
      if (source === 'tasks') return entry.tasks;
      if (source === 'focus') return entry.focus;
      return entry.total;
    };

    const WEEKS = 18;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tKey = formatDateKey(today);

    const endOfWeek = new Date(today);
    endOfWeek.setDate(today.getDate() + (6 - today.getDay()));
    const startDate = new Date(endOfWeek);
    startDate.setDate(endOfWeek.getDate() - (WEEKS * 7 - 1));

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    let lastMonth = -1;
    const mLabels = [];
    const weekCols = [];

    let totalActivity = 0;
    let activeDays = 0;
    let bestStreak = 0;
    let run = 0;

    for (let w = 0; w < WEEKS; w++) {
      const ws = new Date(startDate);
      ws.setDate(startDate.getDate() + w * 7);
      const m = ws.getMonth();
      mLabels.push(m !== lastMonth ? monthNames[m] : '');
      lastMonth = m;

      const days = [];
      for (let d = 0; d < 7; d++) {
        const cd = new Date(startDate);
        cd.setDate(startDate.getDate() + w * 7 + d);
        const key = formatDateKey(cd);
        const isFuture = cd > today;
        const entry = map[key] || { habits: 0, tasks: 0, focus: 0, total: 0 };
        const count = isFuture ? 0 : getCount(entry);

        if (!isFuture) {
          if (count > 0) {
            totalActivity += count;
            activeDays += 1;
            run += 1;
            if (run > bestStreak) bestStreak = run;
          } else {
            run = 0;
          }
        }

        days.push({
          key,
          dateLabel: cd.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
          isFuture,
          isToday: key === tKey,
          count,
          entry,
        });
      }
      weekCols.push(days);
    }

    // Current streak up to today or yesterday
    let offset = getCount(map[tKey]) > 0 ? 0 : getCount(map[getDateKeyOffset(1)]) > 0 ? 1 : -1;
    let currentStreak = 0;
    if (offset !== -1) {
      while (getCount(map[getDateKeyOffset(offset)]) > 0) {
        currentStreak += 1;
        offset += 1;
      }
    }

    return {
      weeks: weekCols,
      monthLabels: mLabels,
      stats: { totalActivity, activeDays, currentStreak, bestStreak },
      todayKey: tKey,
    };
  }, [workspace.habits, workspace.tasks, workspace.focusSessions, source]);

  const levelClass = (count) => {
    if (count <= 0) return isDark ? 'bg-zinc-900 border border-zinc-800' : 'bg-zinc-100 border border-zinc-200/80';
    if (count === 1) return isDark ? 'bg-emerald-950 border border-emerald-900' : 'bg-emerald-200 border border-emerald-300/60';
    if (count === 2) return isDark ? 'bg-emerald-800 border border-emerald-700' : 'bg-emerald-400 border border-emerald-500/40';
    if (count === 3) return isDark ? 'bg-emerald-600 border border-emerald-500' : 'bg-emerald-500 border border-emerald-600/40';
    return isDark ? 'bg-emerald-400 border border-emerald-300' : 'bg-emerald-700 border border-emerald-800/40';
  };

  return (
    <div className={`${ui.card} p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className={`text-sm font-semibold ${ui.text}`}>Consistency Graph</h3>
          <p className={`text-xs ${ui.textMuted}`}>
            {stats.totalActivity} contributions · {stats.currentStreak}d active streak · {stats.bestStreak}d best
          </p>
        </div>
        <div className={`inline-flex p-0.5 rounded-lg border ${ui.border} ${isDark ? 'bg-zinc-950' : 'bg-zinc-100'}`}>
          {[
            { id: 'all', label: 'All' },
            { id: 'habits', label: 'Habits' },
            { id: 'tasks', label: 'Tasks' },
            { id: 'focus', label: 'Focus' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSource(opt.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                source === opt.id
                  ? isDark
                    ? 'bg-zinc-800 text-zinc-100'
                    : 'bg-white text-zinc-900 shadow-sm'
                  : ui.textMuted
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="inline-block min-w-full">
          <div className="flex items-center pl-7 mb-1.5 gap-[3px] text-[10px] font-medium text-zinc-400">
            {monthLabels.map((m, idx) => (
              <span key={idx} className="w-3.5 shrink-0 whitespace-nowrap overflow-visible">
                {m}
              </span>
            ))}
          </div>

          <div className="flex items-start gap-1.5">
            <div className="grid grid-rows-7 gap-[3px] text-[10px] text-zinc-400 w-5 shrink-0 select-none">
              <span className="h-3.5" />
              <span className="h-3.5 leading-[14px]">M</span>
              <span className="h-3.5" />
              <span className="h-3.5 leading-[14px]">W</span>
              <span className="h-3.5" />
              <span className="h-3.5 leading-[14px]">F</span>
              <span className="h-3.5" />
            </div>
            <div className="flex gap-[3px]">
              {weeks.map((col, wIdx) => (
                <div key={wIdx} className="grid grid-rows-7 gap-[3px] shrink-0">
                  {col.map((cell) =>
                    cell.isFuture ? (
                      <span key={cell.key} className="w-3.5 h-3.5 rounded-[3px] bg-transparent" />
                    ) : (
                      <button
                        key={cell.key}
                        type="button"
                        onMouseEnter={() => setSelectedDay(cell)}
                        onFocus={() => setSelectedDay(cell)}
                        onClick={() => setSelectedDay(cell)}
                        aria-label={`${cell.dateLabel}: ${cell.count} contributions`}
                        className={`w-3.5 h-3.5 rounded-[3px] transition-transform hover:scale-125 ${levelClass(cell.count)} ${
                          cell.isToday ? 'ring-1 ring-zinc-900 dark:ring-zinc-100' : ''
                        }`}
                      />
                    )
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className={`mt-3 pt-3 border-t ${ui.border} flex flex-wrap items-center justify-between gap-2 text-xs`}>
        <span className={ui.textMuted}>
          {selectedDay
            ? `${selectedDay.dateLabel} — ${selectedDay.entry.habits} habits, ${selectedDay.entry.tasks} tasks, ${selectedDay.entry.focus} focus`
            : `Today (${todayKey}): hover or tap any square for details`}
        </span>
        <div className="flex items-center gap-1 text-[11px] text-zinc-400">
          <span>Less</span>
          {[0, 1, 2, 3, 4].map((lvl) => (
            <span key={lvl} className={`w-2.5 h-2.5 rounded-[2px] ${levelClass(lvl)}`} />
          ))}
          <span>More</span>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Reusable Sub-Component: Full-Year (53-Week / 365-Day) Habit Heatmap
// ============================================================================
function YearlyHabitHeatmap({ ui, isDark, habits, onToggleHabit }) {
  const [filter, setFilter] = useState('all'); // 'all' | 'build' | 'quit' | habit.id
  const [selectedCell, setSelectedCell] = useState(null);

  const selectedHabitObj = useMemo(
    () => habits.find((h) => h.id === filter) || null,
    [habits, filter]
  );

  const isQuitSelected = Boolean(selectedHabitObj && selectedHabitObj.type === 'quit');

  const { weeks, monthLabels, totalCheckins, activeDays, bestStreak } = useMemo(() => {
    const targetHabits = habits.filter((h) => {
      if (filter === 'all') return true;
      if (filter === 'build') return h.type === 'build';
      if (filter === 'quit') return h.type === 'quit';
      return h.id === filter;
    });

    const dateMap = {};
    const slipMap = {};
    targetHabits.forEach((h) => {
      getHabitCleanDates(h).forEach((d) => {
        if (!dateMap[d]) dateMap[d] = [];
        dateMap[d].push(h.name);
      });
      if (h.type === 'quit') {
        (h.slipDates || []).forEach((d) => {
          if (!slipMap[d]) slipMap[d] = [];
          slipMap[d].push(h.name);
        });
      }
    });

    const WEEKS = 53;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayKey = formatDateKey(today);

    const endOfWeek = new Date(today);
    endOfWeek.setDate(today.getDate() + (6 - today.getDay()));
    const startDate = new Date(endOfWeek);
    startDate.setDate(endOfWeek.getDate() - (WEEKS * 7 - 1));

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    let lastMonth = -1;
    const mLabels = [];
    const cols = [];

    let total = 0;
    let active = 0;
    let best = 0;
    let run = 0;

    for (let w = 0; w < WEEKS; w++) {
      const ws = new Date(startDate);
      ws.setDate(startDate.getDate() + w * 7);
      const m = ws.getMonth();
      mLabels.push(m !== lastMonth ? monthNames[m] : '');
      lastMonth = m;

      const col = [];
      for (let d = 0; d < 7; d++) {
        const cd = new Date(startDate);
        cd.setDate(startDate.getDate() + w * 7 + d);
        const key = formatDateKey(cd);
        const isFuture = cd > today;
        const names = isFuture ? [] : dateMap[key] || [];
        const slips = isFuture ? [] : slipMap[key] || [];
        const count = names.length;

        if (!isFuture) {
          if (count > 0) {
            total += count;
            active += 1;
            run += 1;
            if (run > best) best = run;
          } else {
            run = 0;
          }
        }

        col.push({
          key,
          dateLabel: cd.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
          isFuture,
          isToday: key === todayKey,
          count,
          names,
          slips,
        });
      }
      cols.push(col);
    }

    return { weeks: cols, monthLabels: mLabels, totalCheckins: total, activeDays: active, bestStreak: best };
  }, [habits, filter]);

  const getCellClass = (count, hasSlip = false) => {
    if (hasSlip && (isQuitSelected || count === 0)) {
      return isDark ? 'bg-rose-500 border border-rose-400' : 'bg-rose-500 border border-rose-600';
    }
    if (count <= 0) return isDark ? 'bg-zinc-900 border border-zinc-800/80' : 'bg-zinc-100 border border-zinc-200/80';
    if (count === 1) return isDark ? 'bg-emerald-950 border border-emerald-900' : 'bg-emerald-200 border border-emerald-300/60';
    if (count === 2) return isDark ? 'bg-emerald-800 border border-emerald-700' : 'bg-emerald-400 border border-emerald-500/40';
    if (count === 3) return isDark ? 'bg-emerald-600 border border-emerald-500' : 'bg-emerald-500 border border-emerald-600/40';
    return isDark ? 'bg-emerald-400 border border-emerald-300' : 'bg-emerald-700 border border-emerald-800/40';
  };

  return (
    <div className={`${ui.card} p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className={`text-sm font-semibold ${ui.text}`}>Yearly Habit Consistency (365 Days)</h3>
          <p className={`text-xs ${ui.textMuted}`}>
            {totalCheckins} check-ins · {activeDays} active days · {bestStreak}d best streak
          </p>
        </div>

        <select
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setSelectedCell(null);
          }}
          aria-label="Filter yearly habit heatmap"
          className={`text-xs px-2.5 py-1.5 rounded-lg border ${ui.border} ${ui.input} focus:outline-none`}
        >
          <option value="all">All Habits</option>
          <option value="build">Build Habits</option>
          <option value="quit">Quit Habits</option>
          {habits.map((h) => (
            <option key={h.id} value={h.id}>
              {h.type === 'quit' ? '[Quit] ' : '[Build] '}
              {h.name}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="inline-block">
          <div className="flex items-center pl-6 mb-1 gap-[3px] text-[10px] font-medium text-zinc-400">
            {monthLabels.map((m, i) => (
              <span key={i} className="w-3 shrink-0 whitespace-nowrap overflow-visible">
                {m}
              </span>
            ))}
          </div>

          <div className="flex items-start gap-1.5">
            <div className="grid grid-rows-7 gap-[3px] text-[9px] text-zinc-400 w-4 shrink-0 select-none">
              <span className="h-3" />
              <span className="h-3 leading-[12px]">M</span>
              <span className="h-3" />
              <span className="h-3 leading-[12px]">W</span>
              <span className="h-3" />
              <span className="h-3 leading-[12px]">F</span>
              <span className="h-3" />
            </div>

            <div className="flex gap-[3px]">
              {weeks.map((col, wIdx) => (
                <div key={wIdx} className="grid grid-rows-7 gap-[3px] shrink-0">
                  {col.map((cell) =>
                    cell.isFuture ? (
                      <span key={cell.key} className="w-3 h-3 rounded-[2px] bg-transparent" />
                    ) : (
                      <button
                        key={cell.key}
                        type="button"
                        onMouseEnter={() => setSelectedCell(cell)}
                        onFocus={() => setSelectedCell(cell)}
                        onClick={() => {
                          setSelectedCell(cell);
                          if (selectedHabitObj) {
                            onToggleHabit(selectedHabitObj.id, cell.key);
                          }
                        }}
                        title={
                          selectedHabitObj
                            ? isQuitSelected
                              ? `${cell.dateLabel} — Click to toggle slip for ${selectedHabitObj.name}`
                              : `${cell.dateLabel} — Click to toggle ${selectedHabitObj.name}`
                            : `${cell.dateLabel}: ${cell.count} on-track`
                        }
                        className={`w-3 h-3 rounded-[2px] transition-transform hover:scale-125 ${getCellClass(cell.count, cell.slips.length > 0)} ${
                          cell.isToday ? 'ring-1 ring-zinc-900 dark:ring-zinc-100' : ''
                        }`}
                      />
                    )
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className={`mt-2 pt-3 border-t ${ui.border} flex flex-wrap items-center justify-between gap-2 text-xs`}>
        <span className={ui.textMuted}>
          {selectedCell
            ? selectedCell.slips.length > 0 && isQuitSelected
              ? `${selectedCell.dateLabel}: Slipped (${selectedCell.slips.join(', ')}) — click to clear`
              : selectedCell.count > 0
              ? `${selectedCell.dateLabel}: ${selectedCell.names.join(', ')}`
              : `${selectedCell.dateLabel}: No activity${selectedHabitObj ? ' (click square to toggle)' : ''}`
            : selectedHabitObj
            ? isQuitSelected
              ? `Green = clean days · Red = slips. Click any square to log or clear a slip.`
              : `Click any square to toggle "${selectedHabitObj.name}" on that day.`
            : 'Hover or tap any day to inspect on-track habits.'}
        </span>
        <div className="flex items-center gap-1 text-[11px] text-zinc-400">
          <span>Less</span>
          {[0, 1, 2, 3, 4].map((lvl) => (
            <span key={lvl} className={`w-2.5 h-2.5 rounded-[2px] ${getCellClass(lvl)}`} />
          ))}
          <span>More</span>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// View 1: Dashboard / Today
// ============================================================================
function DashboardView({
  ui,
  isDark,
  workspace,
  todayKey,
  quote,
  quoteLoading,
  onNextQuote,
  onToggleTask,
  onToggleHabit,
  onNavigate,
  timer,
}) {
  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const pendingTasks = workspace.tasks.filter((t) => !t.completed);
  const completedTodayTasks = workspace.tasks.filter((t) => t.completed).length;
  const habitsDoneToday = workspace.habits.filter((h) =>
    h.type === 'quit'
      ? !(h.slipDates || []).includes(todayKey)
      : (h.completedDates || []).includes(todayKey)
  ).length;
  const todayFocusMins = workspace.focusSessions
    .filter((s) => s.date === todayKey && s.mode === 'focus')
    .reduce((sum, s) => sum + (s.durationMinutes || 0), 0);

  const topTasks = [...pendingTasks]
    .sort((a, b) => {
      const rank = { high: 0, medium: 1, low: 2 };
      return (rank[a.priority] ?? 1) - (rank[b.priority] ?? 1);
    })
    .slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Greeting Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={`text-xs font-medium uppercase tracking-wider ${ui.textMuted}`}>{todayLabel}</p>
          <h1 className={`text-2xl font-semibold tracking-tight mt-0.5 ${ui.text}`}>
            {getTimeGreeting()}, {workspace.profile.name || 'Friend'}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('focus')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${ui.btnPrimary}`}
        >
          <Timer className="w-3.5 h-3.5" />
          {timer.isRunning ? `Focusing · ${timer.formatted}` : 'Start Focus'}
        </button>
      </div>

      {/* Motivational Quote Banner */}
      {workspace.settings.showQuotes && quote && (
        <div className={`${ui.card} px-4 py-3.5 flex items-start justify-between gap-3`}>
          <div className="flex items-start gap-2.5 min-w-0">
            <Sparkles className={`w-4 h-4 mt-0.5 shrink-0 ${ui.textMuted}`} />
            <div className="min-w-0">
              <p className={`text-sm leading-relaxed ${ui.text}`}>“{quote.text}”</p>
              <p className={`text-xs mt-1 ${ui.textMuted}`}>— {quote.author}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onNextQuote}
            disabled={quoteLoading}
            title="Next quote"
            aria-label="Show next motivational quote"
            className={`p-1.5 rounded-md ${ui.textMuted} hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0 disabled:opacity-50`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${quoteLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      )}

      {/* Daily Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('tasks')}
          className={`${ui.card} p-4 text-left hover:border-zinc-400 dark:hover:border-zinc-700 transition-colors`}
        >
          <p className={`text-xs ${ui.textMuted}`}>Tasks Completed</p>
          <p className={`text-xl font-semibold tabular-nums mt-1 ${ui.text}`}>
            {completedTodayTasks}
            <span className={`text-sm font-normal ${ui.textMuted}`}> / {workspace.tasks.length}</span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('habits')}
          className={`${ui.card} p-4 text-left hover:border-zinc-400 dark:hover:border-zinc-700 transition-colors`}
        >
          <p className={`text-xs ${ui.textMuted}`}>Habits Today</p>
          <p className={`text-xl font-semibold tabular-nums mt-1 ${ui.text}`}>
            {habitsDoneToday}
            <span className={`text-sm font-normal ${ui.textMuted}`}> / {workspace.habits.length}</span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('focus')}
          className={`${ui.card} p-4 text-left hover:border-zinc-400 dark:hover:border-zinc-700 transition-colors`}
        >
          <p className={`text-xs ${ui.textMuted}`}>Focus Time Today</p>
          <p className={`text-xl font-semibold tabular-nums mt-1 ${ui.text}`}>{todayFocusMins}m</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('planner')}
          className={`${ui.card} p-4 text-left hover:border-zinc-400 dark:hover:border-zinc-700 transition-colors`}
        >
          <p className={`text-xs ${ui.textMuted}`}>Planned Blocks</p>
          <p className={`text-xl font-semibold tabular-nums mt-1 ${ui.text}`}>
            {workspace.plannerEvents.filter((e) => e.date === todayKey).length}
          </p>
        </button>
      </div>

      {/* 18-Week GitHub-Style Contribution Heatmap */}
      <DashboardHeatmap ui={ui} isDark={isDark} workspace={workspace} />

      {/* Two-Column Today's Priorities & Quick Habit Check-in */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Today's Tasks */}
        <div className={`${ui.card} overflow-hidden`}>
          <div className={`px-4 py-3 border-b ${ui.border} flex items-center justify-between`}>
            <h2 className={`text-sm font-semibold ${ui.text}`}>Today's Priorities</h2>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className={`text-xs font-medium ${ui.textMuted} hover:underline`}
            >
              View all
            </button>
          </div>
          <div className={`divide-y ${ui.divide}`}>
            {topTasks.length === 0 ? (
              <p className={`p-6 text-center text-xs ${ui.textMuted}`}>All caught up! Add tasks in the Tasks tab.</p>
            ) : (
              topTasks.map((task) => (
                <div key={task.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onToggleTask(task.id)}
                    className="flex items-center gap-3 min-w-0 text-left flex-1"
                  >
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        task.completed
                          ? 'bg-zinc-900 border-zinc-900 text-white dark:bg-zinc-100 dark:border-zinc-100 dark:text-zinc-900'
                          : 'border-zinc-300 dark:border-zinc-700'
                      }`}
                    >
                      {task.completed && <Check className="w-3 h-3" />}
                    </span>
                    <span className={`text-sm truncate ${task.completed ? 'line-through opacity-50' : ui.text}`}>
                      {task.title}
                    </span>
                  </button>
                  <span
                    className={`text-[10px] font-medium px-2 py-0.5 rounded uppercase ${
                      task.priority === 'high'
                        ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                        : task.priority === 'medium'
                        ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                        : 'bg-zinc-500/10 text-zinc-500'
                    }`}
                  >
                    {task.priority}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Today's Habits */}
        <div className={`${ui.card} overflow-hidden`}>
          <div className={`px-4 py-3 border-b ${ui.border} flex items-center justify-between`}>
            <h2 className={`text-sm font-semibold ${ui.text}`}>Daily Habits</h2>
            <button
              type="button"
              onClick={() => onNavigate('habits')}
              className={`text-xs font-medium ${ui.textMuted} hover:underline`}
            >
              Manage
            </button>
          </div>
          <div className={`divide-y ${ui.divide}`}>
            {workspace.habits.length === 0 ? (
              <p className={`p-6 text-center text-xs ${ui.textMuted}`}>No habits yet. Create one in Habits.</p>
            ) : (
              workspace.habits.slice(0, 5).map((habit) => {
                const isQuit = habit.type === 'quit';
                const slipped = isQuit && (habit.slipDates || []).includes(todayKey);
                const onTrack = isQuit ? !slipped : (habit.completedDates || []).includes(todayKey);
                const stats = computeHabitStats(habit);
                return (
                  <div key={habit.id} className="px-4 py-3 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onToggleHabit(habit.id, todayKey)}
                      title={isQuit ? (slipped ? 'Marked slipped — click to restore clean' : 'Clean today — click only if you slipped') : 'Toggle today'}
                      className="flex items-center gap-3 min-w-0 text-left flex-1"
                    >
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                          slipped
                            ? 'bg-rose-500 border-rose-500 text-white'
                            : onTrack
                            ? 'bg-emerald-500 border-emerald-500 text-white'
                            : 'border-zinc-300 dark:border-zinc-700'
                        }`}
                      >
                        {slipped ? <X className="w-2.5 h-2.5" /> : onTrack && <Check className="w-2.5 h-2.5" />}
                      </span>
                      <span className={`text-sm truncate ${slipped ? 'text-rose-500 line-through' : ui.text}`}>
                        {habit.name}
                      </span>
                    </button>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-400 shrink-0 tabular-nums">
                      <Flame className="w-3.5 h-3.5" />
                      {stats.currentStreak}d
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// View 2: Tasks
// ============================================================================
function TasksView({ ui, isDark, tasks, todayKey, onAdd, onToggle, onUpdate, onDelete, onClearCompleted }) {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState('medium');
  const [category, setCategory] = useState('General');
  const [schedule, setSchedule] = useState('daily');
  const [dueDate, setDueDate] = useState(todayKey);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // all | active | completed
  const [scheduleFilter, setScheduleFilter] = useState('all');

  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAdd({ title: title.trim(), priority, category, schedule, dueDate });
    setTitle('');
  };

  const filtered = useMemo(() => {
    return tasks.filter((t) => {
      if (statusFilter === 'active' && t.completed) return false;
      if (statusFilter === 'completed' && !t.completed) return false;
      if (scheduleFilter !== 'all' && t.schedule !== scheduleFilter) return false;
      if (search.trim() && !t.title.toLowerCase().includes(search.trim().toLowerCase())) return false;
      return true;
    });
  }, [tasks, statusFilter, scheduleFilter, search]);

  const completedCount = tasks.filter((t) => t.completed).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className={`text-xl font-semibold tracking-tight ${ui.text}`}>Tasks</h1>
          <p className={`text-xs ${ui.textMuted}`}>
            {tasks.filter((t) => !t.completed).length} remaining · {completedCount} completed
          </p>
        </div>
        {completedCount > 0 && (
          <button
            type="button"
            onClick={onClearCompleted}
            className={`text-xs px-3 py-1.5 rounded-lg border ${ui.border} ${ui.textMuted} hover:text-rose-500 transition-colors`}
          >
            Clear completed
          </button>
        )}
      </div>

      {/* Add Task Form */}
      <form onSubmit={handleSubmit} className={`${ui.card} p-4 space-y-3`}>
        <div className="flex gap-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Add a new task..."
            className={`flex-1 px-3 py-2 text-sm rounded-lg border ${ui.border} ${ui.input} focus:outline-none focus:ring-1 focus:ring-zinc-400`}
          />
          <button type="submit" className={`px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-1.5 ${ui.btnPrimary}`}>
            <Plus className="w-4 h-4" />
            Add
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select value={priority} onChange={(e) => setPriority(e.target.value)} className={`px-2.5 py-1.5 rounded-md border ${ui.border} ${ui.input}`}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                Priority: {p.charAt(0).toUpperCase() + p.slice(1)}
              </option>
            ))}
          </select>

          <select value={category} onChange={(e) => setCategory(e.target.value)} className={`px-2.5 py-1.5 rounded-md border ${ui.border} ${ui.input}`}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select value={schedule} onChange={(e) => setSchedule(e.target.value)} className={`px-2.5 py-1.5 rounded-md border ${ui.border} ${ui.input}`}>
            {SCHEDULES.map((s) => (
              <option key={s} value={s}>
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className={`px-2.5 py-1.5 rounded-md border ${ui.border} ${ui.input}`}
          />
        </div>
      </form>

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${ui.textMuted}`} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks..."
            className={`w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border ${ui.border} ${ui.input} focus:outline-none`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className={`inline-flex p-0.5 rounded-lg border ${ui.border} ${isDark ? 'bg-zinc-950' : 'bg-zinc-100'}`}>
            {['all', 'daily', 'weekly', 'monthly'].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setScheduleFilter(s)}
                className={`px-2.5 py-1 text-xs rounded-md capitalize ${
                  scheduleFilter === s
                    ? isDark
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'bg-white text-zinc-900 shadow-sm'
                    : ui.textMuted
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          <div className={`inline-flex p-0.5 rounded-lg border ${ui.border} ${isDark ? 'bg-zinc-950' : 'bg-zinc-100'}`}>
            {['all', 'active', 'completed'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-xs rounded-md capitalize ${
                  statusFilter === st
                    ? isDark
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'bg-white text-zinc-900 shadow-sm'
                    : ui.textMuted
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Task List */}
      <div className={`${ui.card} divide-y ${ui.divide} overflow-hidden`}>
        {filtered.length === 0 ? (
          <div className={`p-10 text-center text-xs ${ui.textMuted}`}>No tasks match your current filters.</div>
        ) : (
          filtered.map((task) => {
            const isOverdue = !task.completed && task.dueDate && task.dueDate < todayKey;
            const isEditing = editingId === task.id;
            return (
              <div key={task.id} className="px-4 py-3 flex items-center gap-3 group">
                <button
                  type="button"
                  onClick={() => onToggle(task.id)}
                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                    task.completed
                      ? 'bg-zinc-900 border-zinc-900 text-white dark:bg-zinc-100 dark:border-zinc-100 dark:text-zinc-900'
                      : 'border-zinc-300 dark:border-zinc-700 hover:border-zinc-500'
                  }`}
                >
                  {task.completed && <Check className="w-3 h-3" />}
                </button>

                <div className="flex-1 min-w-0">
                  {isEditing ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && editTitle.trim()) {
                            onUpdate(task.id, { title: editTitle.trim() });
                            setEditingId(null);
                          }
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        autoFocus
                        className={`flex-1 px-2 py-1 text-sm rounded border ${ui.border} ${ui.input}`}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (editTitle.trim()) onUpdate(task.id, { title: editTitle.trim() });
                          setEditingId(null);
                        }}
                        className="p-1 text-emerald-500"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => setEditingId(null)} className={`p-1 ${ui.textMuted}`}>
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <p className={`text-sm break-words ${task.completed ? 'line-through opacity-50' : ui.text}`}>
                        {task.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px]">
                        <span
                          className={`font-medium uppercase ${
                            task.priority === 'high'
                              ? 'text-rose-500'
                              : task.priority === 'medium'
                              ? 'text-amber-500'
                              : ui.textMuted
                          }`}
                        >
                          {task.priority}
                        </span>
                        <span className={ui.textMuted}>· {task.category}</span>
                        <span className={ui.textMuted}>· {task.schedule}</span>
                        {task.dueDate && (
                          <span className={isOverdue ? 'text-rose-500 font-medium' : ui.textMuted}>
                            · {isOverdue ? 'Overdue: ' : 'Due '}
                            {task.dueDate}
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {!isEditing && (
                  <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(task.id);
                        setEditTitle(task.title);
                      }}
                      className={`p-1.5 rounded-md ${ui.textMuted} hover:text-zinc-900 dark:hover:text-zinc-100`}
                      aria-label="Edit task"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(task.id)}
                      className={`p-1.5 rounded-md ${ui.textMuted} hover:text-rose-500`}
                      aria-label="Delete task"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// ============================================================================
// View 3: Focus Timer (Timestamp-Accurate)
// ============================================================================
function FocusView({ ui, isDark, timer, tasks, sessions, todayKey, fullscreen, setFullscreen }) {
  const todayMins = sessions
    .filter((s) => s.date === todayKey && s.mode === 'focus')
    .reduce((sum, s) => sum + (s.durationMinutes || 0), 0);

  const weekMins = sessions
    .filter((s) => {
      if (s.mode !== 'focus' || !s.date) return false;
      const diff = (parseDateKey(todayKey) - parseDateKey(s.date)) / 86400000;
      return diff >= 0 && diff < 7;
    })
    .reduce((sum, s) => sum + (s.durationMinutes || 0), 0);

  const activeTasks = tasks.filter((t) => !t.completed);

  return (
    <div className={fullscreen ? `fixed inset-0 z-50 ${ui.bg} flex flex-col items-center justify-center p-6` : 'space-y-6'}>
      {!fullscreen && (
        <div className="flex items-center justify-between">
          <div>
            <h1 className={`text-xl font-semibold tracking-tight ${ui.text}`}>Focus Timer</h1>
            <p className={`text-xs ${ui.textMuted}`}>
              Today: {todayMins}m · Last 7 days: {weekMins}m
            </p>
          </div>
          <button
            type="button"
            onClick={() => setFullscreen(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border ${ui.border} ${ui.textMuted} hover:text-zinc-900 dark:hover:text-zinc-100`}
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Distraction-free
          </button>
        </div>
      )}

      <div className={`${ui.card} p-6 sm:p-10 text-center w-full ${fullscreen ? 'max-w-lg' : ''}`}>
        {fullscreen && (
          <div className="flex justify-end mb-4">
            <button
              type="button"
              onClick={() => setFullscreen(false)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border ${ui.border} ${ui.textMuted}`}
            >
              <Minimize2 className="w-3.5 h-3.5" />
              Exit
            </button>
          </div>
        )}

        {/* Mode Switcher */}
        <div className={`inline-flex p-1 rounded-lg border ${ui.border} ${isDark ? 'bg-zinc-950' : 'bg-zinc-100'} mb-8`}>
          {[
            { id: 'focus', label: 'Focus' },
            { id: 'short', label: 'Short Break' },
            { id: 'long', label: 'Long Break' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => timer.switchMode(m.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                timer.mode === m.id
                  ? isDark
                    ? 'bg-zinc-800 text-zinc-100'
                    : 'bg-white text-zinc-900 shadow-sm'
                  : ui.textMuted
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Countdown Display */}
        <div className={`text-6xl sm:text-7xl font-semibold tracking-tight tabular-nums ${ui.text} mb-6`}>
          {timer.formatted}
        </div>

        {/* Linked Task Selector */}
        <div className="max-w-xs mx-auto mb-8">
          <select
            value={timer.linkedTaskId}
            onChange={(e) => timer.setLinkedTaskId(e.target.value)}
            className={`w-full px-3 py-2 text-xs rounded-lg border ${ui.border} ${ui.input} focus:outline-none`}
          >
            <option value="">No linked task (General focus)</option>
            {activeTasks.map((t) => (
              <option key={t.id} value={t.id}>
                Task: {t.title}
              </option>
            ))}
          </select>
        </div>

        {/* Controls */}
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={timer.isRunning ? timer.pause : timer.start}
            className={`px-6 py-2.5 rounded-lg text-sm font-medium inline-flex items-center gap-2 ${ui.btnPrimary}`}
          >
            {timer.isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {timer.isRunning ? 'Pause' : 'Start'}
          </button>
          <button
            type="button"
            onClick={timer.reset}
            className={`p-2.5 rounded-lg border ${ui.border} ${ui.textMuted} hover:text-zinc-900 dark:hover:text-zinc-100`}
            aria-label="Reset timer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={timer.completeNow}
            className={`px-3.5 py-2.5 rounded-lg text-xs font-medium border ${ui.border} ${ui.textMuted} hover:text-emerald-500`}
          >
            Log & Finish
          </button>
        </div>
      </div>

      {/* Session History */}
      {!fullscreen && (
        <div className={`${ui.card} overflow-hidden`}>
          <div className={`px-4 py-3 border-b ${ui.border}`}>
            <h2 className={`text-sm font-semibold ${ui.text}`}>Recent Sessions</h2>
          </div>
          <div className={`divide-y ${ui.divide}`}>
            {sessions.length === 0 ? (
              <p className={`p-6 text-center text-xs ${ui.textMuted}`}>No focus sessions recorded yet.</p>
            ) : (
              sessions.slice(0, 8).map((s) => (
                <div key={s.id} className="px-4 py-3 flex items-center justify-between text-xs">
                  <div className="min-w-0">
                    <p className={`font-medium truncate ${ui.text}`}>{s.taskTitle || 'General Focus Session'}</p>
                    <p className={ui.textMuted}>
                      {s.date} · {s.mode}
                    </p>
                  </div>
                  <span className={`font-semibold tabular-nums ${ui.text}`}>{s.durationMinutes}m</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// View 4: Daily Planner (Time-Blocking + Conflict Detection)
// ============================================================================
function PlannerView({ ui, events, tasks, todayKey, onAdd, onToggle, onDelete }) {
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [title, setTitle] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [taskId, setTaskId] = useState('');

  const shiftDate = (days) => {
    const d = parseDateKey(selectedDate);
    d.setDate(d.getDate() + days);
    setSelectedDate(formatDateKey(d));
  };

  const dayEvents = useMemo(() => {
    return events
      .filter((e) => e.date === selectedDate)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [events, selectedDate]);

  // Detect overlapping time blocks
  const conflictIds = useMemo(() => {
    const ids = new Set();
    for (let i = 0; i < dayEvents.length; i++) {
      for (let j = i + 1; j < dayEvents.length; j++) {
        if (dayEvents[i].endTime > dayEvents[j].startTime && dayEvents[i].startTime < dayEvents[j].endTime) {
          ids.add(dayEvents[i].id);
          ids.add(dayEvents[j].id);
        }
      }
    }
    return ids;
  }, [dayEvents]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const linked = tasks.find((t) => t.id === taskId);
    const finalTitle = title.trim() || (linked ? linked.title : '');
    if (!finalTitle || startTime >= endTime) return;
    onAdd({ date: selectedDate, title: finalTitle, startTime, endTime, taskId });
    setTitle('');
    setTaskId('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className={`text-xl font-semibold tracking-tight ${ui.text}`}>Daily Planner</h1>
          <p className={`text-xs ${ui.textMuted}`}>
            {dayEvents.filter((e) => e.completed).length} of {dayEvents.length} blocks completed
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => shiftDate(-1)} className={`p-1.5 rounded-lg border ${ui.border} ${ui.textMuted}`}>
            <ChevronLeft className="w-4 h-4" />
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className={`px-2.5 py-1.5 text-xs rounded-lg border ${ui.border} ${ui.input}`}
          />
          <button type="button" onClick={() => shiftDate(1)} className={`p-1.5 rounded-lg border ${ui.border} ${ui.textMuted}`}>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Add Time Block */}
      <form onSubmit={handleSubmit} className={`${ui.card} p-4 space-y-3`}>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Activity or time block title..."
            className={`flex-1 min-w-[180px] px-3 py-2 text-sm rounded-lg border ${ui.border} ${ui.input} focus:outline-none`}
          />
          <input
            type="time"
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            className={`px-2.5 py-2 text-xs rounded-lg border ${ui.border} ${ui.input}`}
          />
          <input
            type="time"
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
            className={`px-2.5 py-2 text-xs rounded-lg border ${ui.border} ${ui.input}`}
          />
          <button type="submit" className={`px-4 py-2 rounded-lg text-sm font-medium ${ui.btnPrimary}`}>
            Schedule
          </button>
        </div>

        <select
          value={taskId}
          onChange={(e) => setTaskId(e.target.value)}
          className={`w-full sm:w-auto px-2.5 py-1.5 text-xs rounded-md border ${ui.border} ${ui.input}`}
        >
          <option value="">Optional: link an existing task</option>
          {tasks
            .filter((t) => !t.completed)
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
        </select>
      </form>

      {/* Time Block List */}
      <div className={`${ui.card} divide-y ${ui.divide} overflow-hidden`}>
        {dayEvents.length === 0 ? (
          <p className={`p-10 text-center text-xs ${ui.textMuted}`}>No time blocks scheduled for {selectedDate}.</p>
        ) : (
          dayEvents.map((ev) => {
            const hasConflict = conflictIds.has(ev.id);
            return (
              <div key={ev.id} className="px-4 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => onToggle(ev.id)}
                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                      ev.completed
                        ? 'bg-zinc-900 border-zinc-900 text-white dark:bg-zinc-100 dark:border-zinc-100 dark:text-zinc-900'
                        : 'border-zinc-300 dark:border-zinc-700'
                    }`}
                  >
                    {ev.completed && <Check className="w-3 h-3" />}
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-medium tabular-nums ${ui.textMuted}`}>
                        {ev.startTime} – {ev.endTime}
                      </span>
                      {hasConflict && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                          <AlertTriangle className="w-3 h-3" />
                          Overlap
                        </span>
                      )}
                    </div>
                    <p className={`text-sm mt-0.5 truncate ${ev.completed ? 'line-through opacity-50' : ui.text}`}>
                      {ev.title}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDelete(ev.id)}
                  className={`p-1.5 rounded-md ${ui.textMuted} hover:text-rose-500`}
                  aria-label="Delete event"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// ============================================================================
// View 5: Habit Tracker (Streaks + 7-Day Grid + Full-Year 365-Day Heatmap)
// ============================================================================
function HabitsView({ ui, isDark, habits, todayKey, onAdd, onToggleDate, onDelete }) {
  const [name, setName] = useState('');
  const [type, setType] = useState('build');
  const [filter, setFilter] = useState('all');

  const last7 = useMemo(() => getLast7Days(), []);

  const summary = useMemo(() => {
    let bestCurrent = 0;
    let bestLongest = 0;
    let doneToday = 0;
    habits.forEach((h) => {
      const s = computeHabitStats(h);
      if (s.currentStreak > bestCurrent) bestCurrent = s.currentStreak;
      if (s.longestStreak > bestLongest) bestLongest = s.longestStreak;
      const isOnTrackToday =
        h.type === 'quit'
          ? !(h.slipDates || []).includes(todayKey)
          : (h.completedDates || []).includes(todayKey);
      if (isOnTrackToday) doneToday += 1;
    });
    return { bestCurrent, bestLongest, doneToday };
  }, [habits, todayKey]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAdd({ name: name.trim(), type });
    setName('');
  };

  const filteredHabits = habits.filter((h) => (filter === 'all' ? true : h.type === filter));

  return (
    <div className="space-y-6">
      <div>
        <h1 className={`text-xl font-semibold tracking-tight ${ui.text}`}>Habit Tracker</h1>
        <p className={`text-xs ${ui.textMuted}`}>Build positive routines and track clean streaks on habits you want to quit.</p>
      </div>

      {/* 3-Card Streak Summary Row */}
      <div className="grid grid-cols-3 gap-3">
        <div className={`${ui.card} p-4`}>
          <div className="flex items-center gap-1.5 text-xs text-zinc-500">
            <Flame className="w-3.5 h-3.5 text-amber-500" />
            Top Active Streak
          </div>
          <p className={`text-xl font-semibold tabular-nums mt-1 ${ui.text}`}>{summary.bestCurrent}d</p>
        </div>

        <div className={`${ui.card} p-4`}>
          <div className="flex items-center gap-1.5 text-xs text-zinc-500">
            <Award className="w-3.5 h-3.5 text-emerald-500" />
            Best Ever Streak
          </div>
          <p className={`text-xl font-semibold tabular-nums mt-1 ${ui.text}`}>{summary.bestLongest}d</p>
        </div>

        <div className={`${ui.card} p-4`}>
          <div className="flex items-center gap-1.5 text-xs text-zinc-500">
            <TrendingUp className="w-3.5 h-3.5 text-indigo-500" />
            On Track Today
          </div>
          <p className={`text-xl font-semibold tabular-nums mt-1 ${ui.text}`}>
            {summary.doneToday}
            <span className={`text-sm font-normal ${ui.textMuted}`}> / {habits.length}</span>
          </p>
        </div>
      </div>

      {/* Full-Year 365-Day Habit Heatmap */}
      <YearlyHabitHeatmap ui={ui} isDark={isDark} habits={habits} onToggleHabit={onToggleDate} />

      {/* Add Habit Form */}
      <form onSubmit={handleSubmit} className={`${ui.card} p-4 flex flex-wrap items-center gap-2`}>
        <div className={`inline-flex p-0.5 rounded-lg border ${ui.border} ${isDark ? 'bg-zinc-950' : 'bg-zinc-100'}`}>
          <button
            type="button"
            onClick={() => setType('build')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              type === 'build'
                ? 'bg-emerald-500 text-white'
                : ui.textMuted
            }`}
          >
            Build
          </button>
          <button
            type="button"
            onClick={() => setType('quit')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              type === 'quit'
                ? 'bg-rose-500 text-white'
                : ui.textMuted
            }`}
          >
            Quit
          </button>
        </div>

        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={type === 'build' ? 'e.g., Read 20 minutes' : 'e.g., No late-night scrolling'}
          className={`flex-1 min-w-[180px] px-3 py-2 text-sm rounded-lg border ${ui.border} ${ui.input} focus:outline-none`}
        />
        <button type="submit" className={`px-4 py-2 rounded-lg text-sm font-medium ${ui.btnPrimary}`}>
          Add Habit
        </button>
      </form>

      {/* Filter Bar */}
      <div className={`inline-flex p-0.5 rounded-lg border ${ui.border} ${isDark ? 'bg-zinc-950' : 'bg-zinc-100'}`}>
        {['all', 'build', 'quit'].map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`px-3 py-1 text-xs font-medium rounded-md capitalize ${
              filter === f
                ? isDark
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'bg-white text-zinc-900 shadow-sm'
                : ui.textMuted
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Habit Cards */}
      <div className="space-y-3">
        {filteredHabits.length === 0 ? (
          <div className={`${ui.card} p-10 text-center text-xs ${ui.textMuted}`}>No habits in this category yet.</div>
        ) : (
          filteredHabits.map((habit) => {
            const isQuit = habit.type === 'quit';
            const startKey = getHabitStartDate(habit);
            const slipSet = new Set(habit.slipDates || []);
            const stats = computeHabitStats(habit);
            return (
              <div key={habit.id} className={`${ui.card} p-4 space-y-3`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded ${
                          isQuit
                            ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                            : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {habit.type}
                      </span>
                      <h3 className={`text-sm font-semibold ${ui.text}`}>{habit.name}</h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs">
                      <span className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400 tabular-nums">
                        <Flame className="w-3.5 h-3.5" />
                        {stats.currentStreak}d {isQuit ? 'clean' : 'current'}
                      </span>
                      <span className={`${ui.textMuted} tabular-nums`}>Best: {stats.longestStreak}d</span>
                      <span className={`${ui.textMuted} tabular-nums`}>30d: {stats.consistency30}%</span>
                      {isQuit && (
                        <span className={`text-[11px] ${ui.textMuted}`}>
                          · Auto-clean (tap a day only if you slipped)
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDelete(habit.id)}
                    className={`p-1.5 rounded-md ${ui.textMuted} hover:text-rose-500`}
                    aria-label={`Delete ${habit.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* 7-Day Interactive Grid */}
                <div className="grid grid-cols-7 gap-1.5">
                  {last7.map((d) => {
                    if (isQuit) {
                      const beforeStart = d.key < startKey;
                      const slipped = slipSet.has(d.key);
                      const isClean = !beforeStart && !slipped;
                      return (
                        <button
                          key={d.key}
                          type="button"
                          onClick={() => onToggleDate(habit.id, d.key)}
                          title={
                            slipped
                              ? `${d.key}: Slipped — click to mark clean`
                              : isClean
                              ? `${d.key}: Clean — click only if you slipped`
                              : `${d.key}: Before start date`
                          }
                          className={`py-2 rounded-lg border text-center transition-colors ${
                            slipped
                              ? 'bg-rose-500 border-rose-500 text-white'
                              : isClean
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-rose-500/15 hover:border-rose-500/40'
                              : `${ui.border} ${isDark ? 'bg-zinc-950 text-zinc-600' : 'bg-zinc-50 text-zinc-400'}`
                          }`}
                        >
                          <div className="text-[10px] opacity-80">{d.short}</div>
                          <div className="text-xs font-semibold mt-0.5">
                            {slipped ? '✕' : isClean ? '✓' : d.num}
                          </div>
                        </button>
                      );
                    }

                    const checked = (habit.completedDates || []).includes(d.key);
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => onToggleDate(habit.id, d.key)}
                        className={`py-2 rounded-lg border text-center transition-colors ${
                          checked
                            ? 'bg-emerald-500 border-emerald-500 text-white'
                            : `${ui.border} ${isDark ? 'bg-zinc-950 text-zinc-400 hover:bg-zinc-800' : 'bg-zinc-50 text-zinc-500 hover:bg-zinc-100'}`
                        }`}
                      >
                        <div className="text-[10px] opacity-80">{d.short}</div>
                        <div className="text-xs font-semibold mt-0.5">{checked ? '✓' : d.num}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// ============================================================================
// View 6: Settings & Account
// ============================================================================
function SettingsView({ ui, isDark, workspace, onUpdateProfile, onUpdateSettings, authSession, onOpenAuth, onSignOut }) {
  const [name, setName] = useState(workspace.profile.name || '');
  const [dob, setDob] = useState(workspace.profile.dob || '');
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSaveProfile = (e) => {
    e.preventDefault();
    onUpdateProfile({ name: name.trim() || 'Friend', dob });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className={`text-xl font-semibold tracking-tight ${ui.text}`}>Settings</h1>
        <p className={`text-xs ${ui.textMuted}`}>Manage your profile, appearance, timer durations, and cloud account.</p>
      </div>

      {/* Profile */}
      <form onSubmit={handleSaveProfile} className={`${ui.card} p-5 space-y-4`}>
        <h2 className={`text-sm font-semibold ${ui.text}`}>Profile</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={`block text-xs mb-1 ${ui.textMuted}`}>Display Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`w-full px-3 py-2 text-sm rounded-lg border ${ui.border} ${ui.input}`}
            />
          </div>
          <div>
            <label className={`block text-xs mb-1 ${ui.textMuted}`}>Date of Birth</label>
            <input
              type="date"
              value={dob}
              onChange={(e) => setDob(e.target.value)}
              className={`w-full px-3 py-2 text-sm rounded-lg border ${ui.border} ${ui.input}`}
            />
          </div>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-emerald-500">{savedNotice ? 'Profile saved.' : ''}</span>
          <button type="submit" className={`px-4 py-2 rounded-lg text-xs font-medium ${ui.btnPrimary}`}>
            Save Profile
          </button>
        </div>
      </form>

      {/* Appearance & Preferences */}
      <div className={`${ui.card} p-5 space-y-4`}>
        <h2 className={`text-sm font-semibold ${ui.text}`}>Preferences</h2>

        <div className="flex items-center justify-between gap-4">
          <div>
            <p className={`text-sm font-medium ${ui.text}`}>Theme</p>
            <p className={`text-xs ${ui.textMuted}`}>Linear light or deep-zinc dark mode</p>
          </div>
          <div className={`inline-flex p-0.5 rounded-lg border ${ui.border} ${isDark ? 'bg-zinc-950' : 'bg-zinc-100'}`}>
            <button
              type="button"
              onClick={() => onUpdateSettings({ theme: 'light' })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md ${
                !isDark ? 'bg-white text-zinc-900 shadow-sm' : ui.textMuted
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              Light
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ theme: 'dark' })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md ${
                isDark ? 'bg-zinc-800 text-zinc-100' : ui.textMuted
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              Dark
            </button>
          </div>
        </div>

        <div className={`pt-4 border-t ${ui.border} flex items-center justify-between gap-4`}>
          <div>
            <p className={`text-sm font-medium ${ui.text}`}>Motivational Quotes</p>
            <p className={`text-xs ${ui.textMuted}`}>Show quote banner on Dashboard</p>
          </div>
          <button
            type="button"
            onClick={() => onUpdateSettings({ showQuotes: !workspace.settings.showQuotes })}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${ui.border} ${
              workspace.settings.showQuotes ? ui.btnPrimary : ui.textMuted
            }`}
          >
            {workspace.settings.showQuotes ? 'Enabled' : 'Hidden'}
          </button>
        </div>

        <div className={`pt-4 border-t ${ui.border} grid grid-cols-3 gap-3`}>
          <div>
            <label className={`block text-xs mb-1 ${ui.textMuted}`}>Focus (min)</label>
            <input
              type="number"
              min="5"
              max="120"
              value={workspace.settings.focusMinutes}
              onChange={(e) => onUpdateSettings({ focusMinutes: Math.max(5, Number(e.target.value) || 25) })}
              className={`w-full px-2.5 py-1.5 text-sm rounded-lg border ${ui.border} ${ui.input}`}
            />
          </div>
          <div>
            <label className={`block text-xs mb-1 ${ui.textMuted}`}>Short Break</label>
            <input
              type="number"
              min="1"
              max="30"
              value={workspace.settings.shortBreakMinutes}
              onChange={(e) => onUpdateSettings({ shortBreakMinutes: Math.max(1, Number(e.target.value) || 5) })}
              className={`w-full px-2.5 py-1.5 text-sm rounded-lg border ${ui.border} ${ui.input}`}
            />
          </div>
          <div>
            <label className={`block text-xs mb-1 ${ui.textMuted}`}>Long Break</label>
            <input
              type="number"
              min="5"
              max="60"
              value={workspace.settings.longBreakMinutes}
              onChange={(e) => onUpdateSettings({ longBreakMinutes: Math.max(5, Number(e.target.value) || 15) })}
              className={`w-full px-2.5 py-1.5 text-sm rounded-lg border ${ui.border} ${ui.input}`}
            />
          </div>
        </div>
      </div>

      {/* Account & Cloud Sync */}
      <div className={`${ui.card} p-5 flex flex-wrap items-center justify-between gap-4`}>
        <div>
          <h2 className={`text-sm font-semibold ${ui.text}`}>Account & Cloud Sync</h2>
          <p className={`text-xs mt-0.5 ${ui.textMuted}`}>
            {authSession ? `Signed in as ${authSession.email}` : 'Working locally. Sign in to enable Supabase cloud sync.'}
          </p>
        </div>
        {authSession ? (
          <button
            type="button"
            onClick={onSignOut}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border ${ui.border} text-rose-500`}
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        ) : (
          <button type="button" onClick={onOpenAuth} className={`px-4 py-2 text-xs font-medium rounded-lg ${ui.btnPrimary}`}>
            Sign In / Sign Up
          </button>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// Auth Modal (Supabase Public Config Ready)
// ============================================================================
function AuthModal({ ui, onClose, onAuthSuccess }) {
  const [mode, setMode] = useState('login'); // login | signup | reset
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const supabaseUrl = readPublicEnv('VITE_SUPABASE_URL');
  const supabaseKey = readPublicEnv('VITE_SUPABASE_ANON_KEY');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    setLoading(true);
    setMessage('');

    try {
      if (!supabase) {
        setMessage('Cloud sync is not configured. Please check the Vercel Supabase environment variables.');
        return;
      }

      if (mode === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
        if (error) setMessage(error.message);
        else setMessage('Password reset email sent.');
        return;
      }

      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) {
          setMessage(error.message);
        } else if (data.session && data.user) {
          onAuthSuccess({ email: data.user.email || email.trim(), userId: data.user.id });
          onClose();
        } else {
          setMessage('Account created. Check your email to confirm your account, then sign in.');
          setMode('login');
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setMessage(error.message);
        } else if (data.user) {
          onAuthSuccess({ email: data.user.email || email.trim(), userId: data.user.id });
          onClose();
        }
      }
    } catch {
      setMessage('Network error while contacting Supabase.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className={`${ui.card} w-full max-w-sm p-6 space-y-4`}>
        <div className="flex items-center justify-between">
          <div>
            <p className={`text-xs font-bold tracking-widest uppercase ${ui.text}`}>GEEKY.</p>
            <h2 className={`text-base font-semibold mt-0.5 ${ui.text}`}>
              {mode === 'login' ? 'Sign in to your account' : mode === 'signup' ? 'Create account' : 'Reset password'}
            </h2>
          </div>
          <button type="button" onClick={onClose} className={`p-1 ${ui.textMuted}`}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className={`block text-xs mb-1 ${ui.textMuted}`}>Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className={`w-full px-3 py-2 text-sm rounded-lg border ${ui.border} ${ui.input}`}
            />
          </div>
          {mode !== 'reset' && (
            <div>
              <label className={`block text-xs mb-1 ${ui.textMuted}`}>Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className={`w-full px-3 py-2 text-sm rounded-lg border ${ui.border} ${ui.input}`}
              />
            </div>
          )}

          {message && <p className="text-xs text-amber-500">{message}</p>}

          <button type="submit" disabled={loading} className={`w-full py-2 rounded-lg text-sm font-medium ${ui.btnPrimary}`}>
            {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : mode === 'signup' ? 'Create Account' : 'Send Reset Link'}
          </button>
        </form>

        <div className={`pt-2 border-t ${ui.border} flex items-center justify-between text-xs ${ui.textMuted}`}>
          <button type="button" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')} className="hover:underline">
            {mode === 'login' ? 'Need an account?' : 'Back to sign in'}
          </button>
          {mode === 'login' && (
            <button type="button" onClick={() => setMode('reset')} className="hover:underline">
              Forgot password?
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Main Application Component: GEEKY.
// ============================================================================
export default function App() {
  const [workspace, setWorkspace] = useState(loadWorkspace);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [authSession, setAuthSession] = useState(loadAuthSession);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [syncStatus, setSyncStatus] = useState('local'); // local | syncing | synced | offline
  const [cloudReady, setCloudReady] = useState(false);
  const [quoteDeck, setQuoteDeck] = useState(loadQuoteDeck);
  const [aiQuote, setAiQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const recentQuotesRef = useRef([]);
  const [focusFullscreen, setFocusFullscreen] = useState(false);

  const todayKey = getDateKeyOffset(0);
  const isDark = workspace.settings.theme === 'dark';

  // Restore the authenticated Supabase session when the app opens.
  useEffect(() => {
    if (!supabase) return undefined;
    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active || error || !data.session?.user) return;
      setAuthSession({
        email: data.session.user.email || '',
        userId: data.session.user.id,
      });
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setAuthSession(
        session?.user
          ? { email: session.user.email || '', userId: session.user.id }
          : null
      );
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  // Load this account's cloud workspace before enabling cloud writes.
  useEffect(() => {
    const userId = authSession?.userId;
    if (!userId || !supabase) {
      setCloudReady(false);
      setSyncStatus('local');
      return undefined;
    }
    let active = true;
    setCloudReady(false);
    setSyncStatus('syncing');
    (async () => {
      try {
        const remote = await loadCloudWorkspace(userId);
        if (!active) return;
        if (remote?.workspace && typeof remote.workspace === 'object') {
          setWorkspace(normalizeWorkspace(remote.workspace));
        } else {
          await saveCloudWorkspace(userId, workspace);
          if (!active) return;
        }
        setSyncStatus('synced');
        setCloudReady(true);
      } catch (error) {
        if (!active) return;
        console.error('Could not load Geeky cloud workspace:', error);
        setSyncStatus('offline');
        setCloudReady(false);
      }
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authSession?.userId]);

  // Debounce cloud saves while retaining local storage for offline startup.
  useEffect(() => {
    const userId = authSession?.userId;
    if (!userId || !cloudReady) return undefined;
    setSyncStatus('syncing');
    const timer = window.setTimeout(async () => {
      try {
        await saveCloudWorkspace(userId, workspace);
        setSyncStatus('synced');
      } catch (error) {
        console.error('Could not save Geeky cloud workspace:', error);
        setSyncStatus('offline');
      }
    }, 700);
    return () => window.clearTimeout(timer);
  }, [workspace, authSession?.userId, cloudReady]);


  // Persist workspace & quote deck
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
    } catch {
      // Ignore quota errors
    }
  }, [workspace]);

  useEffect(() => {
    try {
      localStorage.setItem(QUOTE_DECK_KEY, JSON.stringify(quoteDeck));
    } catch {
      // Ignore storage errors
    }
  }, [quoteDeck]);

  // Timestamp-accurate Focus Timer State
  const [timerMode, setTimerMode] = useState('focus'); // focus | short | long
  const [secondsLeft, setSecondsLeft] = useState(workspace.settings.focusMinutes * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [linkedTaskId, setLinkedTaskId] = useState('');
  const endTimeRef = useRef(null);

  const getModeDurationSeconds = useCallback(
    (mode) => {
      if (mode === 'short') return workspace.settings.shortBreakMinutes * 60;
      if (mode === 'long') return workspace.settings.longBreakMinutes * 60;
      return workspace.settings.focusMinutes * 60;
    },
    [workspace.settings.focusMinutes, workspace.settings.shortBreakMinutes, workspace.settings.longBreakMinutes]
  );

  const logFocusSession = useCallback(
    (mode, minutes) => {
      if (minutes <= 0) return;
      const linked = workspace.tasks.find((t) => t.id === linkedTaskId);
      setWorkspace((prev) => ({
        ...prev,
        focusSessions: [
          {
            id: `fs-${Date.now()}`,
            date: getDateKeyOffset(0),
            durationMinutes: minutes,
            mode,
            taskId: linkedTaskId,
            taskTitle: linked ? linked.title : '',
            completedAt: Date.now(),
          },
          ...prev.focusSessions,
        ],
      }));
    },
    [linkedTaskId, workspace.tasks]
  );

  useEffect(() => {
    if (!isRunning) return undefined;
    const id = setInterval(() => {
      if (!endTimeRef.current) return;
      const remaining = Math.max(0, Math.round((endTimeRef.current - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0) {
        setIsRunning(false);
        endTimeRef.current = null;
        const mins = Math.round(getModeDurationSeconds(timerMode) / 60);
        logFocusSession(timerMode, mins);
      }
    }, 250);
    return () => clearInterval(id);
  }, [isRunning, timerMode, getModeDurationSeconds, logFocusSession]);

  const timer = {
    mode: timerMode,
    isRunning,
    linkedTaskId,
    setLinkedTaskId,
    formatted: `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`,
    start: () => {
      endTimeRef.current = Date.now() + secondsLeft * 1000;
      setIsRunning(true);
    },
    pause: () => {
      if (endTimeRef.current) {
        setSecondsLeft(Math.max(0, Math.round((endTimeRef.current - Date.now()) / 1000)));
      }
      endTimeRef.current = null;
      setIsRunning(false);
    },
    reset: () => {
      endTimeRef.current = null;
      setIsRunning(false);
      setSecondsLeft(getModeDurationSeconds(timerMode));
    },
    switchMode: (nextMode) => {
      endTimeRef.current = null;
      setIsRunning(false);
      setTimerMode(nextMode);
      setSecondsLeft(getModeDurationSeconds(nextMode));
    },
    completeNow: () => {
      const totalSecs = getModeDurationSeconds(timerMode);
      const elapsedMins = Math.max(1, Math.round((totalSecs - secondsLeft) / 60) || Math.round(totalSecs / 60));
      endTimeRef.current = null;
      setIsRunning(false);
      logFocusSession(timerMode, elapsedMins);
      setSecondsLeft(totalSecs);
    },
  };

  // Non-repeating quote handler (uses /api/quote when deployed, falls back to local shuffled deck)
  const handleNextQuote = useCallback(async () => {
    setQuoteLoading(true);
    try {
      const res = await fetch('/api/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recentQuotes: recentQuotesRef.current.slice(-15) }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data.text === 'string' && data.text.trim()) {
          const fresh = {
            text: data.text.trim(),
            author:
              typeof data.author === 'string' && data.author.trim()
                ? data.author.trim()
                : 'GEEKY AI',
          };
          recentQuotesRef.current = [...recentQuotesRef.current.slice(-14), fresh.text];
          setAiQuote(fresh);
          return;
        }
      }
    } catch {
      // Offline or no serverless endpoint available — fall back to local deck
    } finally {
      setQuoteLoading(false);
    }

    setAiQuote(null);
    setQuoteDeck((prev) => {
      const nextCursor = prev.cursor + 1;
      if (nextCursor < prev.order.length) {
        return { ...prev, cursor: nextCursor };
      }
      const lastQuoteIndex = prev.order[prev.cursor];
      return createShuffledQuoteDeck(MOTIVATIONAL_QUOTES.length, lastQuoteIndex);
    });
  }, []);

  const currentQuote = aiQuote || MOTIVATIONAL_QUOTES[quoteDeck.order[quoteDeck.cursor] ?? 0];

  // Task Mutations
  const addTask = (data) => {
    setWorkspace((prev) => ({
      ...prev,
      tasks: [
        {
          id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          ...data,
          completed: false,
          completedDates: [],
          createdAt: Date.now(),
        },
        ...prev.tasks,
      ],
    }));
  };

  const toggleTask = (id) => {
    setWorkspace((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => {
        if (t.id !== id) return t;
        const nextCompleted = !t.completed;
        const dates = new Set(t.completedDates || []);
        if (nextCompleted) dates.add(todayKey);
        else dates.delete(todayKey);
        return { ...t, completed: nextCompleted, completedDates: Array.from(dates) };
      }),
    }));
  };

  const updateTask = (id, patch) => {
    setWorkspace((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  };

  const deleteTask = (id) => {
    setWorkspace((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== id),
    }));
  };

  const clearCompletedTasks = () => {
    setWorkspace((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => !t.completed),
    }));
  };

  // Habit Mutations
  const addHabit = ({ name, type }) => {
    setWorkspace((prev) => ({
      ...prev,
      habits: [
        {
          id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name,
          type,
          startDate: todayKey,
          completedDates: [],
          slipDates: [],
          createdAt: Date.now(),
        },
        ...prev.habits,
      ],
    }));
  };

  const toggleHabitLog = (habitId, dateKey) => {
    setWorkspace((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => {
        if (h.id !== habitId) return h;
        if (h.type === 'quit') {
          const slips = new Set(h.slipDates || []);
          if (slips.has(dateKey)) slips.delete(dateKey);
          else slips.add(dateKey);
          const nextStart = h.startDate && dateKey < h.startDate ? dateKey : h.startDate || getHabitStartDate(h);
          return { ...h, startDate: nextStart, slipDates: Array.from(slips).sort() };
        }
        const set = new Set(h.completedDates || []);
        if (set.has(dateKey)) set.delete(dateKey);
        else set.add(dateKey);
        return { ...h, completedDates: Array.from(set).sort() };
      }),
    }));
  };

  const deleteHabit = (habitId) => {
    setWorkspace((prev) => ({
      ...prev,
      habits: prev.habits.filter((h) => h.id !== habitId),
    }));
  };

  // Planner Mutations
  const addPlannerEvent = (ev) => {
    setWorkspace((prev) => ({
      ...prev,
      plannerEvents: [
        ...prev.plannerEvents,
        { id: `pe-${Date.now()}`, ...ev, completed: false },
      ],
    }));
  };

  const togglePlannerEvent = (id) => {
    setWorkspace((prev) => ({
      ...prev,
      plannerEvents: prev.plannerEvents.map((e) => (e.id === id ? { ...e, completed: !e.completed } : e)),
    }));
  };

  const deletePlannerEvent = (id) => {
    setWorkspace((prev) => ({
      ...prev,
      plannerEvents: prev.plannerEvents.filter((e) => e.id !== id),
    }));
  };

  // Linear Minimal Theme Tokens
  const ui = {
    bg: isDark ? 'bg-[#09090B]' : 'bg-[#FAFAFA]',
    surface: isDark ? 'bg-[#111113]' : 'bg-white',
    card: isDark ? 'bg-[#111113] border border-zinc-800/90 rounded-xl' : 'bg-white border border-zinc-200/90 rounded-xl shadow-[0_1px_2px_rgba(0,0,0,0.03)]',
    border: isDark ? 'border-zinc-800/90' : 'border-zinc-200/90',
    divide: isDark ? 'divide-zinc-800/80' : 'divide-zinc-100',
    text: isDark ? 'text-zinc-100' : 'text-zinc-900',
    textMuted: isDark ? 'text-zinc-400' : 'text-zinc-500',
    input: isDark ? 'bg-zinc-950 text-zinc-100 placeholder-zinc-500' : 'bg-zinc-50/70 text-zinc-900 placeholder-zinc-400',
    btnPrimary: isDark
      ? 'bg-zinc-100 text-zinc-900 hover:bg-white transition-colors'
      : 'bg-zinc-900 text-white hover:bg-zinc-800 transition-colors',
  };

  const navItems = [
    { id: 'dashboard', label: 'Today', icon: LayoutDashboard },
    { id: 'tasks', label: 'Tasks', icon: CheckSquare },
    { id: 'focus', label: 'Focus', icon: Timer },
    { id: 'planner', label: 'Planner', icon: Calendar },
    { id: 'habits', label: 'Habits', icon: Flame },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className={`${isDark ? 'dark' : ''} min-h-screen ${ui.bg} ${ui.text} font-sans antialiased flex flex-col md:flex-row`}>
      {/* Desktop Sidebar */}
      <aside className={`hidden md:flex md:flex-col w-60 shrink-0 border-r ${ui.border} ${ui.surface} p-4`}>
        <div className="flex items-center justify-between px-2 mb-6">
          <span className="text-base font-bold tracking-widest">GEEKY.</span>
          <button
            type="button"
            onClick={() =>
              setWorkspace((prev) => ({
                ...prev,
                settings: { ...prev.settings, theme: isDark ? 'light' : 'dark' },
              }))
            }
            className={`p-1.5 rounded-md ${ui.textMuted} hover:text-zinc-900 dark:hover:text-zinc-100`}
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <nav className="space-y-1 flex-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? isDark
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'bg-zinc-100 text-zinc-900'
                    : `${ui.textMuted} hover:bg-zinc-100/70 dark:hover:bg-zinc-800/50`
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className={`pt-4 border-t ${ui.border}`}>
          <button
            type="button"
            onClick={() => setShowAuthModal(true)}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs border ${ui.border} ${ui.textMuted} hover:text-zinc-900 dark:hover:text-zinc-100`}
          >
            <span className="flex items-center gap-2 truncate">
              <User className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{authSession ? authSession.email : 'Sign in'}</span>
            </span>
            {syncStatus === 'synced' ? (
              <Cloud className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            ) : (
              <CloudOff className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className={`md:hidden sticky top-0 z-30 border-b ${ui.border} ${ui.surface} px-4 py-3 flex items-center justify-between`}>
        <span className="text-sm font-bold tracking-widest">GEEKY.</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAuthModal(true)}
            className={`p-1.5 rounded-md ${ui.textMuted}`}
            aria-label="Account"
          >
            <User className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              setWorkspace((prev) => ({
                ...prev,
                settings: { ...prev.settings, theme: isDark ? 'light' : 'dark' },
              }))
            }
            className={`p-1.5 rounded-md ${ui.textMuted}`}
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 md:p-8 pb-24 md:pb-10 max-w-5xl w-full mx-auto">
        {activeTab === 'dashboard' && (
          <DashboardView
            ui={ui}
            isDark={isDark}
            workspace={workspace}
            todayKey={todayKey}
            quote={currentQuote}
            quoteLoading={quoteLoading}
            onNextQuote={handleNextQuote}
            onToggleTask={toggleTask}
            onToggleHabit={toggleHabitLog}
            onNavigate={setActiveTab}
            timer={timer}
          />
        )}

        {activeTab === 'tasks' && (
          <TasksView
            ui={ui}
            isDark={isDark}
            tasks={workspace.tasks}
            todayKey={todayKey}
            onAdd={addTask}
            onToggle={toggleTask}
            onUpdate={updateTask}
            onDelete={deleteTask}
            onClearCompleted={clearCompletedTasks}
          />
        )}

        {activeTab === 'focus' && (
          <FocusView
            ui={ui}
            isDark={isDark}
            timer={timer}
            tasks={workspace.tasks}
            sessions={workspace.focusSessions}
            todayKey={todayKey}
            fullscreen={focusFullscreen}
            setFullscreen={setFocusFullscreen}
          />
        )}

        {activeTab === 'planner' && (
          <PlannerView
            ui={ui}
            events={workspace.plannerEvents}
            tasks={workspace.tasks}
            todayKey={todayKey}
            onAdd={addPlannerEvent}
            onToggle={togglePlannerEvent}
            onDelete={deletePlannerEvent}
          />
        )}

        {activeTab === 'habits' && (
          <HabitsView
            ui={ui}
            isDark={isDark}
            habits={workspace.habits}
            todayKey={todayKey}
            onAdd={addHabit}
            onToggleDate={toggleHabitLog}
            onDelete={deleteHabit}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            ui={ui}
            isDark={isDark}
            workspace={workspace}
            onUpdateProfile={(patch) =>
              setWorkspace((prev) => ({ ...prev, profile: { ...prev.profile, ...patch } }))
            }
            onUpdateSettings={(patch) =>
              setWorkspace((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }))
            }
            authSession={authSession}
            onOpenAuth={() => setShowAuthModal(true)}
            onSignOut={() => {
              setAuthSession(null);
              setSyncStatus('local');
              localStorage.removeItem(AUTH_SESSION_KEY);
            }}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className={`md:hidden fixed bottom-0 inset-x-0 z-30 border-t ${ui.border} ${ui.surface} px-2 py-1.5 grid grid-cols-6 gap-1`}>
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center py-1.5 rounded-lg text-[10px] font-medium ${
                active ? ui.text : ui.textMuted
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Auth Modal */}
      {showAuthModal && (
        <AuthModal
          ui={ui}
          onClose={() => setShowAuthModal(false)}
          onAuthSuccess={(session) => {
            setAuthSession(session);
            setSyncStatus(session.accessToken === 'local-preview' ? 'local' : 'synced');
            try {
              localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
            } catch {
              // Ignore storage errors
            }
          }}
        />
      )}
    </div>
  );
}