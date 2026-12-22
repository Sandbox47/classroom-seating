# Schedulus

[![CI](https://github.com/Sandbox47/classroom-seating/actions/workflows/ci.yml/badge.svg)](https://github.com/Sandbox47/classroom-seating/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Sandbox47/classroom-seating?display_name=tag)](https://github.com/Sandbox47/classroom-seating/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

A fast, local-first weekly schedule, exam preparation timeline, and classroom seating planner for teachers, schools, and university students—combining timetable planning, conflict optimization, visual classroom editing, automated weekly seating plans, portable file storage, PDF export, and iCalendar (`.ics`) export in one lightweight app.

- **Live Web App:** [sandbox47.github.io/classroom-seating](https://sandbox47.github.io/classroom-seating/) *(works offline in your browser with zero account)*
- **Desktop Downloads:** [GitHub Releases](https://github.com/Sandbox47/classroom-seating/releases/latest) *(standalone portable executables for Windows, macOS, and Linux)*

---

## Key Features

### Classroom & Weekly Seating Planner
- **Visual `(nx + 2) × (ny + 2)` Classroom Grid Editor**: Build rooms from an `nx × ny` interior floor surrounded by a 1-cell outer wall ring (`Wall`, `Window`, `Door`, `Board`), pick the room's **Front Wall** (`Top`, `Bottom`, `Left`, `Right`), place `1×1` rotatable rectangular student desks with 4 facing directions (`0°`, `90°`, `180°`, `270°` with chair-side indicator) and a unique **Teacher Desk**. Desk attributes (`orientation`, row `distanceFromFront`, and `nextToWindow` for distance `< 1.5`) update automatically as you edit, with shrink warnings when resizing smaller and 1-click parametric presets (**Paired Rows**, **U-Shape**, **Group Pods**, **Exam Spaced**) for any room size (`2..20`).
- **Teacher & Student Profiles**: Manage workspace-wide teacher and student directories with bidirectional class assignment, multi-line **Batch Import** for student names, 4-level placement priorities (`Off`, `Nice to have`, `Important`, `Hard`) for window proximity, min/max distance from the front, and desk orientation, plus liked/disliked classmate rules where any dislike vetoes a one-way like and hard dislikes block direct desk-partner adjacency.
- **Multi-Class Timetables, Resource Conflicts & Term Templates**: Link classes directly to weekly timetable slots, filter the timetable by **Teacher**, **Classroom**, or **Student**, and let resource-aware conflict detection run parallel classes side-by-side—flagging overlaps only when a teacher, classroom, or enrolled student is double-booked. Navigate weeks by calendar date to inspect or generate a class's seating plan for any specific date directly from the timetable, and duplicate an existing term schedule as a template (keeping classes, rooms, teachers, and optional student rosters with fresh seating-plan history).
- **Weekly Seating Optimizer & Teacher's-POV PDF Export**: Multi-start Simulated Annealing + 2-Opt Swap Quadratic Assignment solver (`src/utils/seatingOptimizer.ts`) balances preferences and rotation via a continuous `0–100%` **Preferences ↔ Weekly Variety** slider across a 4-week decaying memory (rotating both seats and direct partners). Fine-tune with drag-and-drop or click-to-swap manual edits, pin students to desks across weeks, toggle the `180°` **Teacher's Perspective** view, and export print-ready vector **A4 / US Letter** seating chart PDFs (`src/utils/seatingPdfExport.ts`).

### Weekly Timetable & Modules
- **Multiple Saved Schedules**: Create, duplicate, switch, and manage separate semester schedules.
- **Configurable University Time Slots**: Start each schedule with built-in presets (90-min *c.t.*, 60-min hourly, 75-min US blocks, 45-min school periods), an auto-generator, or custom time slots.
- **1-Click Quick-Place & Drag-and-Drop**: Select a module to enter Quick-Place mode and drop lectures, exercises, tutorials, labs, or seminars into time slots with a single click—or drag modules and events directly onto the grid.
- **Arbitrary Non-Slot Events**: Add manual custom-time events anywhere on the continuous proportional time axis.
- **Toggleable Color-Coded Modules & Descriptions**: Group sessions under modules, store course contents and exam formalities in module notes, and toggle modules on/off with checkboxes to compare plans.

### Conflict Detection & Schedule Optimizer
- **Live Overlap Highlighting**: Colliding visible events split side-by-side with rose rings, diagonal stripes, and an overlap inspector in the header (showing teacher, room, and shared-student conflict reasons for linked classes).
- **Exact Conflict Resolver / Optimizer**: Uses a Branch-and-Bound Maximum Independent Set solver to find the largest conflict-free combination of modules (maximizing module count or credits/ECTS), with mandatory module pinning, standalone-event avoidance, tied alternatives, and conflict explanations.

### Exam Calendar & Preparation Time
- **Exam Dates per Module**: Attach one or more exam dates (`Midterm`, `Final Exam`, `Oral Exam`, `Retake`) with optional start time, duration, and room.
- **Slide-Switch Exam Overview**: Toggle between **Timetable**, **Exams**, and **Classroom** to view a monthly exam calendar and chronological **Prep Timeline** showing exact full preparation days between consecutive exams for all active modules.

### Portability, Exports & Regional Settings
- **Zero-Cloud Portable Storage (`schedulus-data.json`)**: Automatically syncs schedules, classrooms, teacher/student profiles, weekly seating plans, and settings to `schedulus-data.json` beside the executable (with automatic `.backup.json` snapshots and `localStorage` fallback), making USB or file transfer effortless. Single-schedule `.schedulus.json` exports also bundle referenced classroom data cleanly.
- **Vector PDF Export**: Export clean **A4** or **US Letter** landscape PDFs for weekly timetables, exam preparation timelines, and classroom seating charts (both standard and `180°` teacher's perspective).
- **Calendar (`.ics`) Export**: Generate standard RFC 5545 `.ics` files for Apple Calendar, Google Calendar, Outlook, and Thunderbird—complete with semester start/end dates, **single-day & multi-day holiday exclusions**, and active exam events.
- **Regional & Academic Settings**: One-click **European** (`DD.MM.YYYY`, 24h, Monday, A4, ECTS) and **American (US)** (`MM/DD/YYYY`, 12h, Sunday, US Letter, Credits) presets, plus Light / Dark / System theme and customizable exam prep thresholds.

---

## Using Schedulus (No Coding Required)

### Option 1: Use Directly in Your Browser
Open [sandbox47.github.io/classroom-seating](https://sandbox47.github.io/classroom-seating/). Your schedules, classrooms, student/teacher profiles, and seating plans stay strictly local in your browser and can be exported/imported anytime via the schedule menu (`Export All (schedulus-data.json)` / `Import / Merge File (.json)`).

### Option 2: Download the Standalone Portable Executable
Download the archive for your operating system from the [Releases page](https://github.com/Sandbox47/classroom-seating/releases/latest):

- **Windows (`schedulus-windows-x64.zip`)**:
  1. Extract the `.zip` archive to any folder (or USB drive).
  2. Double-click `schedulus.exe`.
  3. *Note:* Because the binary is unsigned, Windows SmartScreen may show a prompt on first launch—click **More info → Run anyway**.
- **macOS (`schedulus-macos-arm64.tar.gz`)**:
  1. Extract the archive and open Terminal in that folder.
  2. Run `chmod +x ./schedulus && ./schedulus` (if blocked by Gatekeeper on first run, run `xattr -d com.apple.quarantine ./schedulus` or Right-click → **Open**).
- **Linux (`schedulus-linux-x64.tar.gz`)**:
  1. Extract the archive and open a terminal in that folder.
  2. Run `chmod +x ./schedulus && ./schedulus`.

When launched, the executable starts a local server (`http://127.0.0.1:5173`), opens your browser, and saves all schedules, classroom data, and seating plans to `schedulus-data.json` in the same folder.

---

## Development Setup

### Prerequisites
- [Node.js](https://nodejs.org/) **v24+** (required for Single Executable Application packaging via `build:exe`) and `npm`

### Local Setup
```bash
git clone https://github.com/Sandbox47/classroom-seating.git
cd classroom-seating
npm install
npm run dev
```

In development mode, `vite.config.ts` mounts `/api/data` backed by [server/fileStore.mjs](server/fileStore.mjs), persisting changes locally to `schedulus-data.json`.

### Available Scripts
| Script | Description |
| :--- | :--- |
| `npm run dev` | Start Vite dev server with local `schedulus-data.json` persistence |
| `npm run typecheck` | Run strict TypeScript checking (`tsc --noEmit`) |
| `npm run test` | Run all Vitest unit tests |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run build` | Typecheck and build static production bundle in `dist/` |
| `npm run preview` | Preview the production bundle locally |
| `npm run build:exe` | Build `dist/` and package a standalone executable in `release/` |

---

## Architecture & Tech Stack
- **Frontend**: React 19, TypeScript (strict), Vite 7, Tailwind CSS v4, Lucide icons
- **Exports**: `jspdf` (vector A4/Letter PDF generation for timetables, exams, and seating charts) and a custom zero-dependency RFC 5545 `.ics` generator
- **Algorithms**: Exact Branch-and-Bound Maximum Independent Set schedule optimizer (`src/utils/optimizer.ts`), multi-start Simulated Annealing + 2-Opt Swap Quadratic Assignment seating optimizer (`src/utils/seatingOptimizer.ts`), sweep-line resource-aware overlap column layout (`src/utils/overlap.ts`), and classroom wall-ring geometry & parametric presets (`src/utils/classroomGeometry.ts`, `src/utils/classroomPresets.ts`)
- **Testing**: Vitest unit test suite covering time math, overlap & resource-aware conflict layout, exam prep intervals, schedule optimizer correctness, classroom geometry & presets, date-to-week mapping, weekly seating optimizer, `.ics` generation, timetable/exam/seating PDF generation, storage merging, and `server/fileStore.mjs` persistence
- **Packaging**: Node.js Single Executable Applications (SEA) + `postject` (`scripts/build-portable.mjs`)

---

## Publishing a Release (Maintainers)

1. **One-time GitHub Pages setup**: In your repository on GitHub, go to **Settings → Pages** and set **Source** to **GitHub Actions**. Every push to `main` will then automatically deploy the live web app.
2. **Cut a cross-platform release**: Tag a version and push the tag—GitHub Actions will build, smoke-test, and attach Windows, macOS, and Linux archives automatically:
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```

---

## Roadmap (`v1.1`)
- **Alternative Exercise Groups**: Define selectable tutorial/exercise options within a module (e.g., *Pick 1 of Group A / B / C*) so the Optimizer picks the best group automatically.
- **Bi-Weekly (A/B Week) Sessions**: Alternating-week support for labs and tutorials in overlap detection, timetable display, and `.ics` export.

## License & Legal
[MIT License](./LICENSE) © 2026 bjoheimer, Sandbox47 • [Impressum](./IMPRESSUM.md) • Forked from [bjoheimer/schedulus](https://github.com/bjoheimer/schedulus)
