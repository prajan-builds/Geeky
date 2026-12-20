# Geeky — Initial Code and Architecture Audit

Audit target: `main` branch, `personal_productivity_hub_complete.tsx`  
Audit date: 2026-12-20  
Scope: repository structure and static source review. No build or runtime test was possible before project scaffolding was added.

## Executive summary

Geeky already has a substantial single-file React productivity UI and useful local-first features. It is not yet a complete deployable product: the repository had no package manifest, app entry point, build configuration, test suite, backend implementation, authentication flow, or native Android project.

The current implementation should be treated as a strong prototype that needs a proper application structure and reliable persistence before public release.

## Existing functionality found

- Dashboard with task, habit, focus and goal summaries.
- Task creation, editing, filtering, priorities, tags, subtasks, archiving and recurrence.
- Habit schedules, check-ins, streaks and consistency calculations.
- Pomodoro-style focus timer with fullscreen mode and local session history.
- Daily, weekly and monthly planner views.
- Goals, milestones and linked task/habit display.
- Analytics charts and a 16-week activity heatmap.
- AI assistant with a local deterministic fallback and optional configurable HTTP endpoint.
- In-app reminders and browser notification permission flow.
- Profile, light/dark theme, JSON import/export and local reset.
- Phase 1 localStorage migration with a backup copy.

## Findings and risks

### Critical — Cloud sync is not implemented

The UI stores Supabase URL and public key in workspace settings, but the inspected application code does not create a Supabase client, authenticate users, read/write a remote workspace, or reconcile offline changes. The `pendingChanges` value is a counter, not a sync queue. Online/offline listeners only update UI messages.

**Impact:** data remains in the current browser's localStorage. It does not follow the user to another browser or device.

### Critical — No runnable project scaffold existed

The repository contained only `README.md` and the large TSX source file. There was no package manifest, HTML entry, React bootstrap, bundler configuration, CSS/Tailwind configuration, or deployment configuration.

**Impact:** a fresh clone could not be installed and built using standard project commands.

### High — No authentication or account lifecycle

There is no sign-up, sign-in, sign-out, password reset, account ownership, or server-side access control in the application.

**Impact:** there is no safe multi-device user identity boundary.

### High — No Android application

The source is a browser-oriented React component using browser APIs such as localStorage, Notification, FileReader, window and document. No Expo/React Native project or native notification/storage layer exists.

**Impact:** this repository does not currently produce an Android APK/AAB.

### High — AI endpoint is only a client-side hook

The assistant can POST to a configurable endpoint, but no server route or provider integration exists in this repository. The endpoint response is trusted with minimal shape validation.

**Impact:** real AI functionality requires a server-side proxy, input/output validation, rate limiting and secret management. Provider secrets must never be stored in browser settings or VITE-prefixed variables.

### High — Focus duration can be overstated

The focus completion routine records `actualMinutes` as the planned duration. Completing a session early can therefore overstate actual focus time.

**Impact:** analytics may report more focus time than was actually completed.

### High — Task completion history can be removed by unchecking

For one-time tasks, toggling a completed task back to incomplete removes that day's completion record.

**Impact:** historical analytics can change when a user edits current task status.

### Medium — Goal progress does not include linked habits

The goal screen displays linked habits, but `calculateGoalProgress` calculates progress from milestones and linked tasks only.

**Impact:** displayed progress can be confusing when habits are linked to a goal.

### Medium — Reminder delivery is not guaranteed in the background

The reminder engine checks the current minute on a JavaScript interval. Browser tab suspension, device sleep, browser closure and notification permission behavior can delay or prevent delivery.

**Impact:** these are best-effort in-app/browser reminders, not reliable scheduled push notifications.

### Medium — Import validation is shallow

The JSON importer checks that tasks and habits are arrays, then shallow-merges the imported object with defaults. Nested records and other arrays are not fully validated or migrated by schema version.

**Impact:** malformed or older backup files may cause runtime errors or silently inconsistent data.

### Medium — Profile photo is stored as a data URL in localStorage

The uploaded image is resized, which helps, but the encoded image is still stored inside the entire workspace JSON.

**Impact:** storage quota can be reached and each workspace save rewrites the encoded image string.

### Medium — Personal data minimisation

The profile collects date of birth although it is not needed for the productivity features inspected.

**Impact:** avoid collecting it unless a clear feature requires it. Treat any existing date-of-birth value as personal data.

### Medium — Large single-file architecture

The application, persistence, domain logic and all UI modules live in one large TSX file with mostly untyped data shapes.

**Impact:** changes are harder to test, review and maintain; domain logic cannot be easily reused by a future mobile client.

### Medium — No automated quality gates

No unit tests, component tests, lint rules, CI workflow or documented verification process existed.

**Impact:** regressions can reach the main branch without automated detection.

## Work started on the feature branch

The `feature/geeky-audit-and-foundation` branch adds the initial Vite/React/Tailwind project scaffold and a Supabase workspace-storage migration with row-level security. These are foundations only; they do not mean cloud authentication or sync has been connected to the UI yet.

## Recommended implementation order

1. Establish a reproducible web build and CI checks.
2. Separate domain types, storage/migration, UI modules and platform services.
3. Implement Supabase authentication and per-user cloud persistence with row-level security.
4. Add safe local-first sync, conflict handling and migration from existing localStorage.
5. Add a server-side AI route with consent, validation, rate limiting and secrets kept server-side.
6. Fix focus-time accounting, completion-history semantics, goal progress and import validation.
7. Add automated unit/component tests and accessibility checks.
8. Create an Expo Android client using shared domain logic and the same backend.
9. Verify web deployment and Android builds on real test devices before release.

## Verification status

- Static source inspection: completed for the application structure and major modules.
- Build: not run in this audit environment.
- Unit/component tests: not present and not run.
- Supabase connection: not configured or tested.
- Android build: not present or tested.
- Production readiness: not yet established.
