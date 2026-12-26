import { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  ArrowLeftRight, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown,
  Copy, Delete, Download, Dumbbell, FileText, GripVertical, Info, Minus,
  MoreHorizontal, Moon, Pencil, Plus, Search, Settings, Share, Smartphone, Sun,
  Trash2, TrendingUp, Trophy, Undo2, Upload, X,
} from "lucide-react";
import * as XLSX from "xlsx";

// ═══════════════════════════════════════════════════════════════════════════
// THEME
// Two families of surface. Tiles are solid color and mean something: red, blue and
// yellow are the three days, green is progress. Everything else is a quiet neutral,
// so the color stays special. Tokens are CSS variables, so light and
// dark switch without re-rendering.
// ═══════════════════════════════════════════════════════════════════════════
const c = {
  bg: "var(--bg)", surface: "var(--surface)", sunken: "var(--sunken)",
  line: "var(--line)", hair: "var(--hair)",
  ink: "var(--ink)", ink2: "var(--ink-2)", ink3: "var(--ink-3)", mid: "var(--mid)", ink4: "var(--ink-4)",
  good: "var(--good)", danger: "var(--danger)", caution: "var(--caution)",
  solid: "var(--solid)", prog: "var(--prog)",
};
const a = (color, pct) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

// Where every screen starts. Opened from the Home Screen, a page runs up under the clock, and
// iOS blurs whatever is within about 35px of it, so there the first row starts clear of that.
const barTop = "calc(var(--in-top) + min(var(--in-top), 22px) + 12px)";

// This app is upright only. An iPhone turns the screen whatever a web app asks for, so when it
// does the whole app turns back the other way (.stage, useUpright) and stays put on the phone.
// The screen's across is then the page's down, so anything that reads a finger or measures
// the screen goes through finger, boxOf, viewW and viewH.
const SIDEWAYS = "(orientation: landscape) and (max-height: 500px) and (min-width: 520px) and (pointer: coarse)";
const sideways = () => { try { return window.matchMedia(SIDEWAYS).matches; } catch { return false; } };
let TURN = 0; // 0 upright. On its side: 90 with the top of the phone to the left, -90 to the right
const viewW = () => (TURN ? window.innerHeight : window.innerWidth);
const viewH = () => (TURN ? window.innerWidth : window.innerHeight);
// A Pro Max has room to spare up and down, so what you press mid-set gets bigger there
const tall = () => viewH() >= 880;
// A chart's height, as a share of the screen
const chartH = share => Math.round(Math.max(144, Math.min(210, viewH() * share)));
// How much of the bottom the phone keeps for its home bar
const homeBar = () => {
  const e = document.createElement("div");
  e.style.cssText = "position:absolute;height:var(--in-bottom)";
  document.body.append(e);
  const h = e.offsetHeight;
  e.remove();
  return h;
};
const stageBox = () => document.querySelector(".stage").getBoundingClientRect();
const finger = e => {
  if (!TURN) return { x: e.clientX, y: e.clientY };
  const s = stageBox();
  return TURN > 0 ? { x: s.bottom - e.clientY, y: e.clientX - s.left } : { x: e.clientY - s.top, y: s.right - e.clientX };
};
const boxOf = el => {
  const r = el.getBoundingClientRect();
  if (!TURN) return r;
  const s = stageBox(), left = TURN > 0 ? s.bottom - r.bottom : r.top - s.top, top = TURN > 0 ? r.left - s.left : s.right - r.right;
  return { left, top, right: left + r.height, bottom: top + r.width, width: r.height, height: r.width };
};

// Colors for things drawn on a canvas, which can't read CSS variables
const PANEL = {
  push: { bg: "#D6382A", on: "#FFFFFF" },
  pull: { bg: "#1F5FD1", on: "#FFFFFF" },
  legs: { bg: "#F0B41E", on: "#231800" },
  prog: { bg: "#157A49", on: "#FFFFFF" },
};
const PANEL_DARK = { push: "#CC3A2E", pull: "#2A62CC", legs: "#E9B02A", prog: "#18774A" };
const panelOf = id => PANEL[id] || PANEL.prog;
// Progress, in the same shape as a day
const PROG = { id: "prog", color: "var(--prog)", on: "var(--prog-on)", ink: "var(--prog-ink)", deep: "var(--prog-deep)" };

const FONT_UI = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', Inter, 'Segoe UI', Roboto, system-ui, sans-serif";
const FONT_NUM = "'Lift Condensed', 'Roboto Condensed', 'Arial Narrow', -apple-system, sans-serif";

function GlobalCSS() {
  return (
    <style>{`
      @font-face { font-family: 'Lift Condensed'; font-weight: 900; font-display: block; src: url(data:font/woff;base64,${LIFT_FONT}) format('woff'); }

      :root, [data-theme="light"] {
        color-scheme: light;
        --bg: #F2F3F5;       --surface: #FFFFFF;  --sunken: #F0F1F4;
        --line: #DBDEE3;     --hair: #E9EBEE;
        --ink: #15181C;      --ink-2: #4C525B;    --ink-3: #6A717B;   --ink-4: #AEB4BC;
        --mid: #8A919B;      --pop: #FFFFFF;      --del: #D93A2C;
        --good: #157A49;     --danger: #C5352A;   --caution: #A86200;
        --solid: #2B3037;    --thumb: #FFFFFF;    --bar: rgba(255,255,255,0.88);
        --lift: 0 1px 1px rgba(21,24,28,0.03), 0 8px 24px -12px rgba(21,24,28,0.12);
        --float: 0 10px 34px -8px rgba(21,24,28,0.22), 0 2px 6px rgba(21,24,28,0.06);
        --sheet: none; --body: #DEE2E7;     --body-line: #FFFFFF;
        --push: #D6382A;  --push-on: #FFFFFF; --push-ink: #B92D20; --push-deep: #B92D20;
        --pull: #1F5FD1;  --pull-on: #FFFFFF; --pull-ink: #1B52B4; --pull-deep: #1B52B4;
        --legs: #F0B41E;  --legs-on: #231800; --legs-ink: #8A6100; --legs-deep: #4A3500;
        --prog: #157A49;  --prog-on: #FFFFFF; --prog-ink: #157A49; --prog-deep: #11653C;
      }
      [data-theme="dark"] {
        color-scheme: dark;
        --bg: #111316;       --surface: #1B1E22;  --sunken: #262A2F;
        --line: #373C43;     --hair: #2A2E34;
        --ink: #F1F2F4;      --ink-2: #C0C5CC;    --ink-3: #8D949E;   --ink-4: #5D646E;
        --mid: #767D88;      --pop: #2C3137;      --del: #D1402F;
        --good: #4FC28A;     --danger: #F0705F;   --caution: #E6A23E;
        --solid: #434A53;    --thumb: #41474F;    --bar: rgba(38,42,48,0.88);
        --lift: none;
        --float: 0 12px 36px -8px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.05);
        --sheet: 0 -1px 0 rgba(255,255,255,0.09); --body: #333840;     --body-line: #1B1E22;
        --push: #CC3A2E;  --push-on: #FFFFFF; --push-ink: #FF8E81; --push-deep: #B92D20;
        --pull: #2A62CC;  --pull-on: #FFFFFF; --pull-ink: #8FB4FB; --pull-deep: #1B52B4;
        --legs: #E9B02A;  --legs-on: #231800; --legs-ink: #F0C75C; --legs-deep: #4A3500;
        --prog: #18774A;  --prog-on: #FFFFFF; --prog-ink: #4FC28A; --prog-deep: #11653C;
      }

      *, *::before, *::after { box-sizing: border-box; -webkit-font-smoothing: antialiased; }
      html { overflow-x: clip; background: var(--bg); }
      body { margin: 0; background: transparent; color: var(--ink); font-family: ${FONT_UI}; font-size: 16px; line-height: 1.35; -webkit-text-size-adjust: 100%; }
      button { border: none; background: none; padding: 0; margin: 0; cursor: pointer; font: inherit; color: inherit; text-align: inherit; touch-action: manipulation; -webkit-tap-highlight-color: transparent; -webkit-touch-callout: none; user-select: none; -webkit-user-select: none; }
      button:disabled { cursor: default; }
      input { font: inherit; color: inherit; outline: none; }
      h1, h2, h3, p { margin: 0; }
      :focus-visible { outline: 2px solid var(--ink-3); outline-offset: 2px; border-radius: 8px; }
      input:focus-visible { outline-offset: -2px; border-radius: 14px; } /* inside the field, where nothing cuts it off */
      ::-webkit-scrollbar { display: none; }

      /* The room there is: how tall the page can be, and what the clock and the home bar cover */
      :root { --tall: 100vh; --vw: 1vw; --in-top: env(safe-area-inset-top); --in-bottom: env(safe-area-inset-bottom); }
      @supports (height: 100dvh) { :root { --tall: 100dvh; } }
      /* The phone's on its side, so the app turns back to stay upright on it */
      :root[data-turn] { --tall: 100vw; --vw: 1vh; }
      :root[data-turn="90"] { --in-top: env(safe-area-inset-left); --in-bottom: min(34px, env(safe-area-inset-right)); }
      :root[data-turn="-90"] { --in-top: env(safe-area-inset-right); --in-bottom: min(34px, env(safe-area-inset-left)); }
      [data-turn], [data-turn] body { height: 100%; overflow: hidden; }
      [data-turn] .stage { position: fixed; top: 0; left: 0; width: 100vh; width: 100dvh; height: 100vw; min-height: 0; overflow: hidden; transform-origin: 0 0; transform: rotate(-90deg) translateX(-100%); }
      [data-turn="-90"] .stage { transform: rotate(90deg) translateY(-100%); }
      @media ${SIDEWAYS} { :root:not([data-turn]) .stage { visibility: hidden; } }

      .full { min-height: var(--tall); }
      /* Anything that scrolls. What's in it is always a hair taller than its room, so it gives
         at both ends and springs back, even when it all fits */
      .roll { overflow-y: auto; overflow-x: hidden; overscroll-behavior-y: contain; -webkit-overflow-scrolling: touch; }
      .fill { min-height: calc(100% + 2px); touch-action: pan-y; }
      .screen { height: var(--tall); }
      [data-turn] .doc { height: var(--tall); overflow-y: auto; overflow-x: hidden; overscroll-behavior-y: contain; -webkit-overflow-scrolling: touch; }
      [data-turn] .doc > .full { min-height: calc(100% + 2px); }
      [data-turn] .stage * { touch-action: none !important; } /* useSideScroll scrolls it */
      .num { font-variant-numeric: tabular-nums; }
      .d { font-family: ${FONT_NUM}; font-weight: 900; line-height: 0.95; letter-spacing: -0.004em; font-variant-numeric: tabular-nums; }
      .card { background: var(--surface); border-radius: 22px; box-shadow: var(--lift); }
      .tap { transition: transform 180ms cubic-bezier(0.2, 0.8, 0.3, 1), opacity 140ms ease; }
      .tap:active:not(:disabled) { transform: scale(0.97); opacity: 0.8; transition-duration: 60ms; }
      .nt { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; column-gap: clamp(8px, calc(var(--vw) * 2.8), 12px); }
      .nt > * { grid-column: 1 / -1; display: grid; grid-template-columns: minmax(0, 1fr) 84px 104px; column-gap: clamp(8px, calc(var(--vw) * 2.8), 12px); align-items: center; width: 100%; }
      @supports (grid-template-columns: subgrid) { .nt > * { grid-template-columns: subgrid; } }
      .cover { position: absolute; inset: 0; z-index: 1; border-radius: 16px; transition: background 140ms ease; }
      .cover:active { background: color-mix(in srgb, var(--ink) 6%, transparent); }
      [data-sliding] .tap:active { transform: none; opacity: 1; }
      [data-sliding] .cover:active { background: none; }
      .clip { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .clip2 { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }

      @keyframes fadeIn { from { opacity: 0; } }
      @keyframes rise { from { opacity: 0; transform: translateY(12px); } }
      @keyframes sheetUp { from { transform: translateY(100%); } }
      @keyframes draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
      @keyframes popIn { 0% { transform: scale(0.4); opacity: 0; } 65% { transform: scale(1.18); opacity: 1; } 100% { transform: scale(1); } }
      @keyframes ring { from { box-shadow: 0 0 0 0 currentColor; opacity: 0.55; } to { box-shadow: 0 0 0 13px currentColor; opacity: 0; } }
      @keyframes tabR { from { opacity: 0; transform: translateX(34px); } }
      @keyframes tabL { from { opacity: 0; transform: translateX(-34px); } }
      @keyframes fromR { from { opacity: 0; transform: translateX(56px); } }
      @keyframes fromL { from { opacity: 0; transform: translateX(-56px); } }
      .fade { animation: fadeIn 180ms ease backwards; }
      .rise { animation: rise 420ms cubic-bezier(0.16, 1, 0.3, 1) backwards; }
      .sheet-up { animation: sheetUp 320ms cubic-bezier(0.16, 1, 0.3, 1) backwards; }
      .pop { animation: popIn 360ms cubic-bezier(0.3, 1.4, 0.5, 1) backwards; }
      .ring { animation: ring 1000ms ease-out 3 both; }
      .tab-r { animation: tabR 340ms cubic-bezier(0.16, 1, 0.3, 1) backwards; }
      .tab-l { animation: tabL 340ms cubic-bezier(0.16, 1, 0.3, 1) backwards; }
      .from-r { animation: fromR 300ms cubic-bezier(0.16, 1, 0.3, 1) backwards; }
      .from-l { animation: fromL 300ms cubic-bezier(0.16, 1, 0.3, 1) backwards; }
      @keyframes flood { from { clip-path: circle(0px at var(--x) var(--y)); } to { clip-path: circle(150% at var(--x) var(--y)); } }
      @keyframes up { from { transform: translateY(115%); } }
      @keyframes fold { from { clip-path: inset(0px 0px 0px 0px round 0px); } to { clip-path: inset(var(--t) var(--r) var(--b) var(--l) round 15px); } }
      @keyframes tuck { from { transform: translate(var(--x0), var(--y0)); } to { transform: translate(var(--x1), var(--y1)) scale(var(--k)); } }
      @keyframes rollIn { from { transform: translateX(calc(var(--vw) * 120)); } }
      .flood { animation: flood 640ms cubic-bezier(0.5, 0, 0.15, 1) backwards; }
      .up { display: block; animation: up 760ms cubic-bezier(0.16, 1, 0.3, 1) backwards; }
      .roll-in { animation: rollIn 900ms cubic-bezier(0.12, 0.9, 0.2, 1) backwards; }
      .chart-line { stroke-dasharray: 1; animation: draw 900ms cubic-bezier(0.5, 0, 0.1, 1) backwards; }
      .chart-area { animation: fadeIn 600ms ease 420ms backwards; }
      .chart-marks { animation: fadeIn 300ms ease 700ms backwards; }
      .late { animation-delay: 170ms; }
      .no-enter *, .no-enter { animation: none !important; }

      /* Screens slide over each other like a native app */
      @keyframes vtInR { from { transform: translateX(100%); } }
      @keyframes vtOutL { to { transform: translateX(-28%); filter: brightness(0.86); } }
      @keyframes vtInL { from { transform: translateX(-28%); filter: brightness(0.86); } }
      @keyframes vtOutR { to { transform: translateX(100%); } }
      @keyframes vtDown { to { transform: translateY(100%); } }
      @keyframes vtUnder { from { transform: scale(0.95); filter: brightness(0.9); } }
      ::view-transition-group(root) { animation-duration: 340ms; }
      ::view-transition-old(root), ::view-transition-new(root) { mix-blend-mode: normal; animation-duration: 340ms; animation-timing-function: cubic-bezier(0.22, 0.9, 0.24, 1); animation-fill-mode: both; }
      [data-nav="push"]::view-transition-old(root) { animation-name: vtOutL; }
      [data-nav="push"]::view-transition-new(root) { animation-name: vtInR; }
      [data-nav="pop"]::view-transition-old(root) { animation-name: vtOutR; z-index: 2; }
      [data-nav="pop"]::view-transition-new(root) { animation-name: vtInL; z-index: 1; }
      [data-nav="down"]::view-transition-old(root) { animation-name: vtDown; z-index: 2; border-radius: 34px 34px 0 0; overflow: clip; box-shadow: 0 -10px 44px rgba(12,14,17,0.2); }
      [data-nav="down"]::view-transition-new(root) { animation-name: vtUnder; z-index: 1; }

      @media (prefers-reduced-motion: reduce) {
        *, *::before, *::after { animation-duration: 0.01ms !important; animation-delay: 0ms !important; transition-duration: 0.01ms !important; }
      }
    `}</style>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// PROGRAM
// Day colors follow competition plate coding: red, blue, yellow.
// Names match earlier versions where the exercise is unchanged, so history,
// "last time" and progression suggestions carry over.
// `bw: true` marks a bodyweight exercise: the weight field logs ADDED load.
// ═══════════════════════════════════════════════════════════════════════════
const BASE_DAYS = [
  {
    id: "push", n: 1, label: "Push", sub: "Chest, shoulders, triceps",
    color: "var(--push)", on: "var(--push-on)", ink: "var(--push-ink)", deep: "var(--push-deep)",
    exercises: [
      { name: "Barbell Bench Press",       sets: 4, reps: "8–12", rest: "2 min" },
      { name: "Dumbbell Shoulder Press",   sets: 3, reps: "8–12", rest: "90 s"  },
      { name: "Incline DB Press",          sets: 3, reps: "8–12", rest: "90 s"  },
      { name: "Lateral Raises (Dumbbell)", sets: 3, reps: "8–12", rest: "60 s"  },
      { name: "Technogym Chest Press",     sets: 3, reps: "8–12", rest: "90 s"  },
      { name: "Tricep Pushdown",           sets: 3, reps: "8–12", rest: "60 s"  },
      { name: "Fly Machine",               sets: 3, reps: "8–12", rest: "60 s"  },
      { name: "Overhead Tricep Extension", sets: 3, reps: "8–12", rest: "60 s"  },
    ],
  },
  {
    id: "pull", n: 2, label: "Pull", sub: "Back, biceps, rear delts",
    color: "var(--pull)", on: "var(--pull-on)", ink: "var(--pull-ink)", deep: "var(--pull-deep)",
    exercises: [
      { name: "Pull-ups",              sets: 3, reps: "8–12", rest: "2 min", bw: true },
      { name: "Technogym Low Row",     sets: 3, reps: "8–12", rest: "90 s"  },
      { name: "Rear Delt Fly Machine", sets: 3, reps: "8–12", rest: "60 s"  },
      { name: "Cable Rear Delt Fly",   sets: 3, reps: "8–12", rest: "60 s"  },
      { name: "Preacher EZ Bar Curl",  sets: 3, reps: "8–12", rest: "60 s"  },
      { name: "Hammer Curl",           sets: 3, reps: "8–12", rest: "60 s"  },
    ],
  },
  {
    id: "legs", n: 3, label: "Legs", sub: "Quads, hamstrings, calves",
    color: "var(--legs)", on: "var(--legs-on)", ink: "var(--legs-ink)", deep: "var(--legs-deep)",
    exercises: [
      { name: "Barbell Back Squat",  sets: 3, reps: "8–12", rest: "2 min" },
      { name: "Technogym Leg Press", sets: 3, reps: "8–12", rest: "2 min" },
      { name: "Standing Calf Raise", sets: 3, reps: "8–12", rest: "60 s"  },
      { name: "Leg Curl",            sets: 3, reps: "8–12", rest: "60 s"  },
      { name: "Leg Extension",       sets: 3, reps: "8–12", rest: "60 s"  },
      { name: "Hip Abductor Machine", sets: 3, reps: "8–12", rest: "60 s" },
    ],
  },
];
// The live program: base days with any edits from the routine editor applied
let DAYS = BASE_DAYS;
function rebuildDays() {
  const r = SETTINGS.routine;
  DAYS = BASE_DAYS.map(d => (r && Array.isArray(r[d.id])) ? { ...d, exercises: r[d.id] } : d);
}
// Exercises added in an update. If you've edited a day's routine, your version
// wins over BASE_DAYS, so new exercises are added to it once here.
const ROUTINE_REV = 1;
function upgradeRoutine() {
  if ((SETTINGS.routineRev || 0) >= ROUTINE_REV) return false;
  const r = { ...(SETTINGS.routine || {}) };
  const has = re => Object.values(r).some(l => Array.isArray(l) && l.some(e => re.test(e.name)));
  const add = (dayId, re, name, after) => {
    if (!Array.isArray(r[dayId]) || has(re)) return;
    const list = [...r[dayId]];
    const i = after ? list.findIndex(e => after.test(e.name)) : -1;
    list.splice(i >= 0 ? i + 1 : list.length, 0, { name, sets: 3, reps: "8–12", rest: "60 s" });
    r[dayId] = list;
  };
  add("pull", /cable.*rear delt|rear delt.*cable/i, "Cable Rear Delt Fly", /rear delt/i);
  add("legs", /abduct/i, "Hip Abductor Machine");
  SETTINGS = { ...SETTINGS, routine: SETTINGS.routine ? r : null, routineRev: ROUTINE_REV };
  return true;
}
const findDay = id => DAYS.find(d => d.id === id);

// Exercise library — common exercises grouped by category, with sensible defaults.
const EXERCISE_LIBRARY = [
  { category: "Chest", items: [
    { name: "Bench Press", sets: 4, reps: "8–10", rest: "2 min" },
    { name: "Incline DB Press", sets: 3, reps: "8–12", rest: "90 s" },
    { name: "Technogym Chest Press", sets: 3, reps: "8–12", rest: "90 s" },
    { name: "Fly Machine", sets: 3, reps: "8–12", rest: "60 s" },
    { name: "Decline Bench Press", sets: 3, reps: "8–10", rest: "90 s" },
    { name: "Dumbbell Fly", sets: 3, reps: "12–15", rest: "60 s" },
    { name: "Cable Fly", sets: 3, reps: "12–15", rest: "60 s" },
    { name: "Push-ups", sets: 3, reps: "AMRAP", rest: "60 s" },
    { name: "Dips (Chest)", sets: 3, reps: "8–12", rest: "90 s" },
  ]},
  { category: "Back", items: [
    { name: "Pull-ups", sets: 3, reps: "8–12", rest: "2 min" },
    { name: "Chin-ups", sets: 3, reps: "8–12", rest: "2 min" },
    { name: "Lat Pulldown", sets: 3, reps: "8–12", rest: "90 s" },
    { name: "Technogym Low Row", sets: 3, reps: "8–12", rest: "90 s" },
    { name: "Seated Cable Row", sets: 3, reps: "8–12", rest: "90 s" },
    { name: "Single-Arm Cable Row", sets: 3, reps: "8–12", rest: "90 s" },
    { name: "Chest-Supported Row", sets: 3, reps: "8–12", rest: "90 s" },
    { name: "Barbell Row", sets: 4, reps: "8–10", rest: "2 min" },
    { name: "Dumbbell Row (Single Arm)", sets: 3, reps: "8–12", rest: "90 s" },
    { name: "T-Bar Row", sets: 3, reps: "8–10", rest: "90 s" },
    { name: "Deadlift", sets: 3, reps: "5–8", rest: "3 min" },
    { name: "Face Pull", sets: 3, reps: "15–20", rest: "60 s" },
    { name: "Straight-Arm Pulldown", sets: 3, reps: "12–15", rest: "60 s" },
  ]},
  { category: "Shoulders", items: [
    { name: "Overhead Press (Barbell)", sets: 4, reps: "6–8", rest: "2 min" },
    { name: "Dumbbell Shoulder Press", sets: 3, reps: "8–12", rest: "90 s" },
    { name: "Arnold Press", sets: 3, reps: "10–12", rest: "90 s" },
    { name: "Lateral Raises (Dumbbell)", sets: 3, reps: "8–12", rest: "60 s" },
    { name: "Lateral Raises (Cable)", sets: 3, reps: "8–12", rest: "60 s" },
    { name: "Rear Delt Fly Machine", sets: 3, reps: "8–12", rest: "60 s" },
    { name: "Cable Rear Delt Fly", sets: 3, reps: "8–12", rest: "60 s" },
    { name: "Front Raise", sets: 3, reps: "12–15", rest: "60 s" },
    { name: "Upright Row", sets: 3, reps: "10–12", rest: "60 s" },
    { name: "Shrugs", sets: 3, reps: "12–15", rest: "60 s" },
  ]},
  { category: "Arms", items: [
    { name: "Barbell Curl", sets: 3, reps: "8–10", rest: "60 s" },
    { name: "EZ Bar Curl", sets: 3, reps: "10–12", rest: "60 s" },
    { name: "Preacher EZ Bar Curl", sets: 3, reps: "8–12", rest: "60 s" },
    { name: "Dumbbell Curl", sets: 3, reps: "10–12", rest: "60 s" },
    { name: "Hammer Curl", sets: 3, reps: "8–12", rest: "60 s" },
    { name: "Cable Curl", sets: 3, reps: "12–15", rest: "60 s" },
    { name: "Tricep Pushdown", sets: 3, reps: "8–12", rest: "60 s" },
    { name: "Overhead Tricep Extension", sets: 3, reps: "8–12", rest: "60 s" },
    { name: "Skull Crushers", sets: 3, reps: "10–12", rest: "60 s" },
    { name: "Close-Grip Bench Press", sets: 3, reps: "8–10", rest: "90 s" },
    { name: "Dips (Triceps)", sets: 3, reps: "8–12", rest: "90 s" },
  ]},
  { category: "Legs", items: [
    { name: "Barbell Back Squat", sets: 3, reps: "8–12", rest: "2 min" },
    { name: "Front Squat", sets: 4, reps: "6–8", rest: "2 min" },
    { name: "Bulgarian Split Squat", sets: 3, reps: "8–10", rest: "90 s" },
    { name: "Romanian Deadlift", sets: 3, reps: "8–10", rest: "2 min" },
    { name: "Technogym Leg Press", sets: 3, reps: "8–12", rest: "2 min" },
    { name: "Leg Extension", sets: 3, reps: "8–12", rest: "60 s" },
    { name: "Leg Curl", sets: 3, reps: "8–12", rest: "60 s" },
    { name: "Walking Lunges", sets: 3, reps: "10 each", rest: "90 s" },
    { name: "Standing Calf Raise", sets: 3, reps: "8–12", rest: "60 s" },
    { name: "Seated Calf Raise", sets: 3, reps: "15–20", rest: "60 s" },
    { name: "Hip Abductor Machine", sets: 3, reps: "8–12", rest: "60 s" },
    { name: "Hip Thrust", sets: 3, reps: "8–12", rest: "90 s" },
  ]},
  { category: "Core", items: [
    { name: "Plank", sets: 3, reps: "45–60 s", rest: "45 s" },
    { name: "Hanging Leg Raise", sets: 3, reps: "10–15", rest: "60 s" },
    { name: "Cable Crunch", sets: 3, reps: "15–20", rest: "45 s" },
    { name: "Ab Wheel Rollout", sets: 3, reps: "8–12", rest: "60 s" },
    { name: "Dead Bug", sets: 3, reps: "10 each", rest: "45 s" },
  ]},
];
// ═══════════════════════════════════════════════════════════════════════════
// STORAGE
// Five records: finished workouts, the open one you're in, any others you haven't
// finished yet, settings, and what you've deleted in the last 30 days.
// Saved to Claude's persistent artifact storage when it's available (survives
// app updates and cleared browser data), and mirrored to this device.
// Older versions kept one key per workout in localStorage; that data is
// migrated automatically on first load.
// ═══════════════════════════════════════════════════════════════════════════
const K_WORKOUTS = "tac_workouts_v2";
const K_ACTIVE = "tac_active_v2";
const K_OPEN = "tac_open_v2";
const K_SETTINGS = "tac_settings_v2";
const K_DELETED = "tac_deleted_v2";
const K_PLACE = "tac_place_v1"; // where you were in a workout, on this device only
const DEFAULT_SETTINGS = {
  bodyweight: 0, target: 3, theme: "system",
  notes: {}, perSide: {}, bars: {}, steps: {}, aliases: {}, routine: null,
  eased: {}, held: {}, recapSeen: null, lastBackup: 0, tipDismissed: false, goals: {}, name: "Peter",
};
let SETTINGS = { ...DEFAULT_SETTINGS };
let STORE_MODE = "device"; // becomes "claude" once artifact storage accepts a write

const hasCloud = () => {
  try { return typeof window !== "undefined" && !!window.storage && typeof window.storage.get === "function"; }
  catch { return false; }
};
function lsGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch {} }
function lsDel(k) { try { localStorage.removeItem(k); } catch {} }
async function cloudGet(k) {
  if (!hasCloud()) return null;
  try { const r = await window.storage.get(k, false); return r && typeof r.value === "string" ? r.value : null; }
  catch { return null; }
}
async function cloudSet(k, v) {
  if (!hasCloud()) return false;
  try { return !!(await window.storage.set(k, v, false)); } catch { return false; }
}
async function cloudDel(k) {
  if (!hasCloud()) return;
  try { await window.storage.delete(k, false); } catch {}
}

// Writes to the same key run in order, so an older save can't land after a newer one
const writeChains = {};
function writeKey(k, value) {
  if (value === null) lsDel(k); else lsSet(k, value);
  const prev = writeChains[k] || Promise.resolve();
  const next = prev
    .then(() => (value === null ? cloudDel(k).then(() => null) : cloudSet(k, value)))
    .then(ok => { if (ok) STORE_MODE = "claude"; })
    .catch(() => {});
  writeChains[k] = next;
  return next;
}
function parseJSON(raw, fallback) {
  if (raw === null || raw === undefined) return fallback;
  try { const v = JSON.parse(raw); return v === null || v === undefined ? fallback : v; } catch { return fallback; }
}

function readLegacy() {
  const workouts = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("workout_")) {
        const w = parseJSON(localStorage.getItem(k), null);
        if (w && w.id) workouts.push(w);
      }
    }
  } catch {}
  const s = {};
  const bw = Number(lsGet("bodyweight_lb")); if (bw) s.bodyweight = bw;
  const t = Number(lsGet("weekly_target")); if (t) s.target = t;
  const th = lsGet("theme_pref"); if (th) s.theme = th;
  const n = parseJSON(lsGet("exercise_notes"), null); if (n) s.notes = n;
  const ps = parseJSON(lsGet("per_side_entry"), null); if (ps) s.perSide = ps;
  const rs = lsGet("recap_seen_month"); if (rs) s.recapSeen = rs;
  const lb = Number(lsGet("last_backup_at")); if (lb) s.lastBackup = lb;
  return { workouts, active: parseJSON(lsGet("active_workout"), null), settings: s };
}

function applySettingsGlobals() {
  CURRENT_BW = Number(SETTINGS.bodyweight) || 0;
  rebuildDays();
}
function saveSettings(patch) {
  SETTINGS = { ...SETTINGS, ...patch };
  applySettingsGlobals();
  return writeKey(K_SETTINGS, JSON.stringify(SETTINGS));
}
function saveWorkouts(list) { return writeKey(K_WORKOUTS, JSON.stringify(list)); }
function saveOpen(list) { return writeKey(K_OPEN, list.length ? JSON.stringify(list) : null); }
// Deleted workouts stay for 30 days, so one deleted by mistake can come back:
//   [{ at, open, w }], newest first. `open` means it wasn't finished yet.
const freshDeleted = list => (Array.isArray(list) ? list : []).filter(x => x && x.w && x.w.id && Date.now() - x.at < 30 * 86400000).slice(0, 30);
function saveDeleted(list) { const l = freshDeleted(list); writeKey(K_DELETED, l.length ? JSON.stringify(l) : null); return l; }
async function persistActive(w) { return writeKey(K_ACTIVE, JSON.stringify(w)); }
async function clearActiveStorage() { return writeKey(K_ACTIVE, null); }
// The phone can close the app while it's put away between sets. This is what it takes to
// open again on the same lift with the rest clock still going: { id, lift, rest, on }.
const savePlace = p => (p ? lsSet(K_PLACE, JSON.stringify(p)) : lsDel(K_PLACE));
function lastPlace(w) {
  const p = parseJSON(lsGet(K_PLACE), null);
  return p && w && p.id === w.id && isLive(w) ? { ...p, rest: p.rest && p.rest.endsAt > Date.now() - 15 * 60000 ? p.rest : null } : null;
}

async function loadStore() {
  const [cw, ca, co, cs, cd] = await Promise.all([K_WORKOUTS, K_ACTIVE, K_OPEN, K_SETTINGS, K_DELETED].map(cloudGet));
  if (cw !== null || cs !== null) STORE_MODE = "claude";
  let workouts = parseJSON(cw !== null ? cw : lsGet(K_WORKOUTS), null);
  let active = parseJSON(ca !== null ? ca : lsGet(K_ACTIVE), null);
  let open = parseJSON(co !== null ? co : lsGet(K_OPEN), []);
  let settings = parseJSON(cs !== null ? cs : lsGet(K_SETTINGS), null);

  let needsUpload = cw === null && Array.isArray(workouts) && workouts.length > 0;
  if (!workouts && !settings) {
    const legacy = readLegacy();
    if (legacy.workouts.length || legacy.active || Object.keys(legacy.settings).length) {
      workouts = legacy.workouts;
      active = active || legacy.active;
      settings = legacy.settings;
      needsUpload = true;
    }
  }
  SETTINGS = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  const upgraded = upgradeRoutine();
  applySettingsGlobals();
  workouts = (Array.isArray(workouts) ? workouts : []).map(normalizeWorkout).sort(newestFirst);
  active = active ? normalizeWorkout(active) : null;
  open = (Array.isArray(open) ? open : []).filter(w => w && w.id && (!active || w.id !== active.id)).map(normalizeWorkout).sort(newestFirst);

  if (needsUpload) {
    saveWorkouts(workouts);
    writeKey(K_SETTINGS, JSON.stringify(SETTINGS));
    if (active) persistActive(active);
    if (open.length) saveOpen(open);
  } else if (hasCloud() && STORE_MODE !== "claude") {
    // First run with artifact storage available: confirm it accepts writes
    await writeKey(K_SETTINGS, JSON.stringify(SETTINGS));
  }
  if (upgraded) writeKey(K_SETTINGS, JSON.stringify(SETTINGS));
  // Ask the browser not to clear this app's data when the phone runs low on space
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch {}
  const deleted = freshDeleted(parseJSON(cd !== null ? cd : lsGet(K_DELETED), [])).map(x => ({ ...x, w: normalizeWorkout(x.w) }));
  return { workouts, active, open, deleted };
}
const newestFirst = (x, y) => y.startedAt - x.startedAt;

// Old exercise names mapped to current ones, applied whenever data loads.
const NAME_ALIASES = {
  "Lateral Raises (Cable)": "Lateral Raises (Dumbbell)",
};
function resolveName(name) {
  const map = { ...NAME_ALIASES, ...(SETTINGS.aliases || {}) };
  let n = name, guard = 0;
  while (map[n] && map[n] !== n && guard++ < 10) n = map[n];
  return n;
}
function normalizeWorkout(w) {
  if (!w || !Array.isArray(w.exercises)) return w;
  return { ...w, exercises: w.exercises.map(ex => { const n = resolveName(ex.name); return n !== ex.name ? { ...ex, name: n } : ex; }) };
}

// ═══════════════════════════════════════════════════════════════════════════
// BODYWEIGHT — each finished workout stores a snapshot so old volume
// numbers don't shift when bodyweight changes later.
// ═══════════════════════════════════════════════════════════════════════════
let CURRENT_BW = 0;
function saveBodyweight(v) {
  saveSettings({ bodyweight: Number(v) || 0 });
  return CURRENT_BW;
}
// ═══════════════════════════════════════════════════════════════════════════
// UTILITIES
// ═══════════════════════════════════════════════════════════════════════════
// One formatter each, kept: making a new one per date is slow enough to feel
const dates = opts => { const f = new Intl.DateTimeFormat("en-US", opts); return t => f.format(new Date(t)); };
const fmtDate = dates({ month: "short", day: "numeric" });
const fmtLong = dates({ weekday: "long", month: "long", day: "numeric" });
const fmtDay = dates({ weekday: "short", month: "short", day: "numeric" });
const fmtFull = dates({ weekday: "short", month: "short", day: "numeric", year: "numeric" });
const fmtWeekday = dates({ weekday: "short" });
const fmtDayName = dates({ weekday: "long" });
const fmtMon = dates({ month: "short" });
const fmtMonth = dates({ month: "long" });
const fmtMonthYear = dates({ month: "long", year: "numeric" });
const monthOf = dates({ month: "short", year: "numeric" });
const fmtDur  = ms => { const m = Math.floor(ms / 60000); return m < 60 ? `${m}m` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`; };
// Rounded to five minutes, for "About 1h 25m"
const fmtAbout = ms => fmtDur(Math.max(5, Math.round(ms / 300000) * 5) * 60000);
const fmtNum  = n  => n >= 1e6 ? `${+(n/1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1000 ? `${+(n/1000).toFixed(n >= 1e4 ? 0 : 1)}k` : String(Math.round(n));
const ymd     = ts => { const d = new Date(ts); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-"); }; // your date, not UTC's
const greet   = ()  => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };
const BODYWEIGHT_KEYWORDS = ["pull-up", "pullup", "chin-up", "chinup", "push-up", "pushup", "dip", "plank", "hanging"];

function isBodyweight(name) {
  const n = name.toLowerCase();
  return BODYWEIGHT_KEYWORDS.some(k => n.includes(k));
}
// Explicit flag wins; older saved workouts fall back to the name heuristic.
function exIsBW(ex) {
  if (!ex) return false;
  return typeof ex.bw === "boolean" ? ex.bw : isBodyweight(ex.name || "");
}

// Effective load for volume: bodyweight exercises count bodyweight + added.
function setLoad(set, bw, bodyweight) {
  const added = Number(set.weight) || 0;
  return bw ? (Number(bodyweight) || 0) + added : added;
}

// Plain-text load label: "BW", "BW + 25 lb", or "185 lb"
function fmtLoadText(weight, bw) {
  const n = Number(weight) || 0;
  if (bw) return n > 0 ? `BW + ${n} lb` : "BW";
  return `${weight === "" || weight === undefined ? "—" : weight} lb`;
}

const workoutVolume = w => {
  const bwLb = w.bodyweight || CURRENT_BW;
  return (w.exercises || []).reduce((s, ex) => {
    const bw = exIsBW(ex);
    return s + ex.sets.reduce((s2, set) => set.warmup ? s2 : s2 + setLoad(set, bw, bwLb) * (Number(set.reps) || 0), 0);
  }, 0);
};
// Working sets only; warm-ups are logged but don't count toward sets, volume or PRs
const workoutSets = w => (w.exercises || []).reduce((s, ex) => s + ex.sets.filter(x => x.done && !x.warmup).length, 0);

// Estimated one-rep max (Epley). Only meaningful up to ~12 reps, which covers the program.
function e1rm(load, reps) {
  const r = Number(reps) || 0;
  const l = Number(load) || 0;
  if (r <= 0 || l <= 0) return 0;
  return r === 1 ? l : l * (1 + r / 30);
}
// Load used for e1RM: bodyweight moves need a known bodyweight
function e1rmLoad(set, bw, bodyweight) {
  if (bw) return bodyweight ? bodyweight + (Number(set.weight) || 0) : 0;
  return Number(set.weight) || 0;
}

// Returns the full array of completed sets from the MOST RECENT session
// for this exercise, so we can prepopulate them in the next session.
function findLastSessionSets(history, exerciseName) {
  for (const w of history) {
    const ex = (w.exercises || []).find(e => e.name === exerciseName);
    if (!ex) continue;
    const done = ex.sets.filter(s => s.done && s.weight !== "" && s.reps !== "");
    if (done.length) return done.map(s => ({ weight: String(s.weight), reps: String(s.reps), warmup: !!s.warmup }));
  }
  return null;
}

// Parse target reps like "8–10", "10-12", "AMRAP", "15" — returns { min, max } or null
function parseRepTarget(repsStr) {
  if (!repsStr || typeof repsStr !== "string") return null;
  // Match "N-M" or "N–M" (regular or em-dash)
  const range = repsStr.match(/(\d+)\s*[-–]\s*(\d+)/);
  if (range) return { min: Number(range[1]), max: Number(range[2]) };
  const single = repsStr.match(/(\d+)/);
  if (single) return { min: Number(single[1]), max: Number(single[1]) };
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// NEXT-SESSION TARGETS — one model used everywhere (Today, the workout,
// the lift page), so the app never shows two different numbers for a lift.
//   • Each set aims to beat that same set from last time by one rep, capped
//     at the top of the rep range.
//   • Once every set at your top weight hit the top of the range, the top
//     weight goes up one step (2.5 lb) at the bottom of the range.
//   • Coming back from 3+ weeks off: every set about 10% lighter, same reps,
//     the first time you repeat each lift. Always at least one step lighter.
//   • A stuck lift you've chosen to take down: about 10% lighter with three more
//     reps, once, then it climbs again from there.
// The "top" target is the one for last time's best set. `more` is how many reps the
// day asks for on top of last time, and `inc` how far the weight goes up.
// ═══════════════════════════════════════════════════════════════════════════
const COMEBACK_DAYS = 21;

// Returns { weeks, last, sessionsBack } while you're coming back from 3+ weeks off:
// `last` is the final session before the break. It lasts until 21 days after your
// first session back, and only affects lifts you haven't repeated since.
// `now` is when the workout happens, for ones you're filling in later.
function comebackInfo(history, now = Date.now()) {
  if (!history.length) return null;
  const gapNow = (now - history[0].startedAt) / 86400000;
  if (gapNow >= COMEBACK_DAYS) return { weeks: Math.floor(gapNow / 7), sessionsBack: 0, last: history[0].startedAt };
  for (let i = 0; i < history.length - 1; i++) {
    if (now - history[i].startedAt > COMEBACK_DAYS * 86400000) break;
    const gap = (history[i].startedAt - history[i + 1].startedAt) / 86400000;
    if (gap >= COMEBACK_DAYS) return { weeks: Math.floor(gap / 7), sessionsBack: i + 1, last: history[i + 1].startedAt };
  }
  return null;
}
function lastTrainedAt(history, name) {
  const w = history.find(x => (x.exercises || []).some(e => e.name === name && e.sets.some(s => s.done)));
  return w ? w.startedAt : 0;
}
// The comeback info for one lift, in weeks since you last did it: null once
// you've done it again since the break
function liftComeback(history, name, now = Date.now()) {
  const cb = comebackInfo(history, now), last = lastTrainedAt(history, name);
  if (!cb || last > cb.last) return null;
  return last ? { ...cb, weeks: Math.floor((now - last) / (7 * 86400000)) } : cb;
}

// How far one tap moves a weight, and how much it goes up once you've earned it:
// 2.5 lb unless you've picked another step for that lift. A bar typed per side
// moves 2.5 a side.
const STEP_OPTIONS = [2.5, 5, 10];
const getStep = name => Number((SETTINGS.steps || {})[name]) || STEP_OPTIONS[0];
function setStep(name, lb) { saveSettings({ steps: { ...(SETTINGS.steps || {}), [name]: lb } }); }
const typedPerSide = name => isBarbell(name) && getPerSide(name);
const loadStep = name => getStep(name) * (typedPerSide(name) ? 2 : 1);
// To the nearest weight you can load
function roundLoad(w, name) {
  const step = loadStep(name), from = typedPerSide(name) ? getBar(name) % step : 0;
  return Math.max(0, Math.round((w - from) / step) * step + from);
}

// Taking a lift down is kept as the session it comes after, so it's for the next one only
const easedAt = name => Number((SETTINGS.eased || {})[name]) || 0;
function setEased(history, name, on) {
  const eased = { ...(SETTINGS.eased || {}) };
  if (on) eased[name] = lastTrainedAt(history, name); else delete eased[name];
  saveSettings({ eased });
}
const easing = (history, name) => { const t = easedAt(name); return !!t && lastTrainedAt(history, name) === t; };
// About a tenth off, and never less than one step. On a bodyweight lift that's a tenth of you
// and what you add together, so most of what you add comes off.
function tenthOff(w, name, bw) {
  const you = bw ? CURRENT_BW : 0;
  return Math.max(0, Math.min(roundLoad((you + w) * 0.9 - you, name), w - loadStep(name)));
}

function nextTargets(history, name, repsText, bw, now) {
  const last = findLastSessionSets(history, name);
  if (!last || !last.length) return null;
  const work = last.filter(s => !s.warmup);
  if (!work.length) return null;
  const num = x => Number(x) || 0;
  const t = parseRepTarget(repsText || "8–12");
  const inc = loadStep(name);
  const cb = liftComeback(history, name, now), ease = !cb && easing(history, name);
  const topW = Math.max(...work.map(s => num(s.weight)));
  const minTopReps = Math.min(...work.filter(s => num(s.weight) === topW).map(s => num(s.reps)));
  const increase = !cb && !ease && !!t && minTopReps >= t.max;

  const sets = last.map(s => {
    if (s.warmup) return { weight: cb ? String(roundLoad(num(s.weight) * 0.9, name)) : s.weight, reps: s.reps, warmup: true };
    if (cb) return { weight: String(tenthOff(num(s.weight), name, bw)), reps: s.reps };
    if (ease) return { weight: String(tenthOff(num(s.weight), name, bw)), reps: String(t ? Math.max(num(s.reps), Math.min(num(s.reps) + 3, t.max)) : num(s.reps)) };
    if (increase && num(s.weight) === topW) return { weight: String(topW + inc), reps: String(t.min) };
    const r = num(s.reps) + 1;
    return { weight: s.weight, reps: String(t ? Math.min(r, t.max) : r) };
  });

  // Last time's best working set → its target is the headline number
  let bestIdx = -1;
  last.forEach((s, i) => {
    if (s.warmup) return;
    if (bestIdx < 0) { bestIdx = i; return; }
    const b = last[bestIdx];
    if (num(s.weight) > num(b.weight) || (num(s.weight) === num(b.weight) && num(s.reps) > num(b.reps))) bestIdx = i;
  });
  const top = sets[bestIdx];
  const rationale = cb
    ? `back after ${cb.weeks} weeks, about 10% lighter`
    : ease ? "10% lighter, then build back up"
    : increase
      ? `+${inc} lb, every top set hit ${t.max} last time`
      : "beat each set by a rep";
  const more = sets.reduce((n, s, i) => n + (s.warmup || s.weight !== last[i].weight ? 0 : num(s.reps) - num(last[i].reps)), 0);
  return { increase, comeback: !!cb, ease, sets, top, rationale, more, inc };
}

// Headline target for a lift: { increase, comeback, ease, weight, reps, rationale, more, inc }
function recommendNextSet(history, exerciseName, targetRepsStr, bw, now) {
  const n = nextTargets(history, exerciseName, targetRepsStr, bw, now);
  if (!n || !n.top) return null;
  return { ...n, weight: n.top.weight, reps: n.top.reps };
}

// One point per session of a lift, oldest first. Every lift is worked out in one
// pass and kept until the log changes, because most screens ask for it.
const SERIES = new WeakMap(); // workouts → Map(lift → points)
function exerciseTimeSeries(workouts, name) {
  let all = SERIES.get(workouts);
  if (!all || all.bw !== CURRENT_BW) {
    all = new Map();
    all.bw = CURRENT_BW;
    for (const w of [...workouts].sort((x, y) => x.startedAt - y.startedAt)) {
      const seen = new Set();
      for (const ex of w.exercises || []) {
        if (seen.has(ex.name)) continue;
        seen.add(ex.name);
        const bw = exIsBW(ex), bwLb = w.bodyweight || CURRENT_BW;
        const done = ex.sets.filter(s => s.done && !s.warmup && Number(s.reps) > 0 && s.weight !== "");
        if (!done.length) continue;
        const top = Math.max(...done.map(s => Number(s.weight) || 0));
        const topReps = Math.max(...done.filter(s => (Number(s.weight) || 0) === top).map(s => Number(s.reps)));
        const vol = done.reduce((s, x) => s + setLoad(x, bw, bwLb) * Number(x.reps), 0);
        const best = done.map(s => ({ w: Number(s.weight) || 0, r: Number(s.reps), e: e1rm(e1rmLoad(s, bw, bwLb), s.reps) })).reduce((x, y) => (y.e > x.e ? y : x));
        if (!all.has(ex.name)) all.set(ex.name, []);
        all.get(ex.name).push({ date: w.startedAt, top, topReps, vol, bw, best, e1rm: Math.round(best.e) || null });
      }
    }
    SERIES.set(workouts, all);
  }
  return all.get(name) || [];
}

// PRs rank by weight (added weight for bodyweight moves), then reps.
function computePRs(workouts) {
  const map = new Map();
  const sorted = [...workouts].sort((a, b) => a.startedAt - b.startedAt);
  for (const w of sorted) {
    for (const ex of (w.exercises || [])) {
      const bw = exIsBW(ex);
      const bwLb = w.bodyweight || CURRENT_BW;
      for (const set of ex.sets) {
        if (!set.done || set.warmup || set.weight === "" || !set.reps) continue;
        const wt = Number(set.weight) || 0;
        const rp = Number(set.reps);
        const est = Math.round(e1rm(e1rmLoad(set, bw, bwLb), rp));
        const cur = map.get(ex.name);
        if (!cur || wt > cur.top || (wt === cur.top && rp > cur.reps)) {
          map.set(ex.name, { top: wt, reps: rp, date: w.startedAt, bw, e1rm: Math.max(est, cur ? cur.e1rm : 0) });
        } else if (est > cur.e1rm) {
          cur.e1rm = est;
        }
      }
    }
  }
  return Array.from(map.entries()).map(([name, d]) => ({ name, ...d }));
}

function nextDay(workouts) {
  const last = workouts.find(w => w.dayId);
  if (!last) return "push";
  const order = ["push", "pull", "legs"];
  return order[(order.indexOf(last.dayId) + 1) % 3];
}

// ═══════════════════════════════════════════════════════════════════════════
// WEEKS, TARGETS, RECAPS
// ═══════════════════════════════════════════════════════════════════════════
function mondayOf(ts) {
  const d = new Date(ts);
  const dow = d.getDay();
  d.setDate(d.getDate() - (dow === 0 ? 6 : dow - 1));
  d.setHours(0, 0, 0, 0);
  return d;
}
function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}
function sessionsBetween(workouts, start, end) {
  return workouts.filter(w => w.startedAt >= start.getTime() && w.startedAt < end.getTime()).length;
}

// Consecutive weeks hitting the target. The current week only counts once
// it's hit, so an in-progress week never breaks the streak.
function weekStreak(workouts, target) {
  if (!target) return 0;
  let start = mondayOf(Date.now());
  let streak = sessionsBetween(workouts, start, addDays(start, 7)) >= target ? 1 : 0;
  for (let i = 0; i < 520; i++) {
    start = addDays(start, -7);
    if (sessionsBetween(workouts, start, addDays(start, 7)) >= target) streak++;
    else break;
  }
  return streak;
}

// ═══════════════════════════════════════════════════════════════════════════
// MUSCLE GROUPS — direct sets per muscle (primary mover only)
// ═══════════════════════════════════════════════════════════════════════════
const MUSCLES = ["Chest", "Back", "Shoulders", "Biceps", "Triceps", "Quads", "Hamstrings", "Calves", "Abductors"];
// Direct (1) and indirect (0.5) sets per exercise. Counting secondary movers
// at half a set is the convention in recent volume research.
const MUSCLE_WEIGHTS = {
  "Barbell Bench Press": { Chest: 1, Triceps: 0.5, Shoulders: 0.5 },
  "Incline DB Press": { Chest: 1, Shoulders: 0.5, Triceps: 0.5 },
  "Technogym Chest Press": { Chest: 1, Triceps: 0.5, Shoulders: 0.5 },
  "Fly Machine": { Chest: 1 },
  "Dumbbell Shoulder Press": { Shoulders: 1, Triceps: 0.5 },
  "Lateral Raises (Dumbbell)": { Shoulders: 1 },
  "Rear Delt Fly Machine": { Shoulders: 1, Back: 0.5 },
  "Cable Rear Delt Fly": { Shoulders: 1, Back: 0.5 },
  "Hip Abductor Machine": { Abductors: 1 },
  "Tricep Pushdown": { Triceps: 1 },
  "Overhead Tricep Extension": { Triceps: 1 },
  "Pull-ups": { Back: 1, Biceps: 0.5 },
  "Technogym Low Row": { Back: 1, Biceps: 0.5, Shoulders: 0.5 },
  "Preacher EZ Bar Curl": { Biceps: 1 },
  "Hammer Curl": { Biceps: 1 },
  "Barbell Back Squat": { Quads: 1 },
  "Technogym Leg Press": { Quads: 1 },
  "Leg Extension": { Quads: 1 },
  "Leg Curl": { Hamstrings: 1 },
  "Standing Calf Raise": { Calves: 1 },
};
function muscleFor(name) {
  if (MUSCLE_WEIGHTS[name]) return Object.keys(MUSCLE_WEIGHTS[name])[0];
  const n = name.toLowerCase();
  const has = (...ks) => ks.some(k => n.includes(k));
  if (has("calf")) return "Calves";
  if (has("abduct")) return "Abductors";
  if (has("leg curl", "romanian", "rdl", "hip thrust")) return "Hamstrings";
  if (has("squat", "leg press", "leg extension", "lunge")) return "Quads";
  if (has("tricep", "pushdown", "skull", "close-grip")) return "Triceps";
  if (has("curl")) return "Biceps";
  if (has("rear delt", "lateral", "shoulder", "overhead press", "arnold", "front raise", "upright", "shrug", "face pull")) return "Shoulders";
  if (has("row", "pull", "chin", "deadlift")) return "Back";
  if (has("bench", "chest", "fly", "push-up", "dip")) return "Chest";
  return null;
}
function muscleWeights(name) {
  if (MUSCLE_WEIGHTS[name]) return MUSCLE_WEIGHTS[name];
  const m = muscleFor(name);
  if (!m) return {};
  const n = name.toLowerCase();
  if (m === "Chest" && /press|dip|push-up/.test(n)) return { Chest: 1, Triceps: 0.5, Shoulders: 0.5 };
  if (m === "Shoulders" && /press/.test(n)) return { Shoulders: 1, Triceps: 0.5 };
  if (m === "Back" && /row|pull|chin/.test(n)) return { Back: 1, Biceps: 0.5 };
  if (m === "Quads" && /squat|lunge/.test(n)) return { Quads: 1 };
  return { [m]: 1 };
}
const fmtSets = v => (Number.isInteger(v) ? String(v) : v.toFixed(1));

function setsByMuscle(workouts, start, end) {
  const out = Object.fromEntries(MUSCLES.map(m => [m, 0]));
  for (const w of workouts) {
    if (w.startedAt < start.getTime() || w.startedAt >= end.getTime()) continue;
    for (const ex of (w.exercises || [])) {
      const n = ex.sets.filter(s => s.done && !s.warmup).length;
      if (!n) continue;
      const wts = muscleWeights(ex.name);
      for (const m in wts) if (m in out) out[m] += n * wts[m];
    }
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════════════════
// IN-GYM HELPERS
// ═══════════════════════════════════════════════════════════════════════════
// "2 min" → 120, "90 s" → 90, "1:30" → 90
function parseRestSeconds(rest) {
  if (!rest || typeof rest !== "string") return 0;
  const mmss = rest.match(/(\d+):(\d{2})/);
  if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2]);
  const n = parseFloat(rest);
  if (!n) return 0;
  return /min|\bm\b/i.test(rest) ? Math.round(n * 60) : Math.round(n);
}

// Fresh sets for an exercise. They start empty: the numbers shown come from
// planFor(), so they're always today's target. Warm-ups carry over from last time.
// Last time's warm-ups come back too, on top of the sets in your routine. Each set
// remembers its place (k), so adding a warm-up or deleting a set never shifts which
// set of last time the others are up against.
function buildSets(history, name, n) {
  const last = findLastSessionSets(history, name) || [];
  const len = Math.min(n + last.filter(s => s.warmup).length, Math.max(n, last.length));
  return Array.from({ length: len }, (_, k) => ({ weight: "", reps: "", done: false, k, ...(last[k] && last[k].warmup ? { warmup: true } : {}) }));
}
const placeOf = (s, i) => (s.k === undefined ? i : s.k);
const nextPlace = sets => 1 + Math.max(-1, ...sets.map(placeOf));

// What last time and today's targets have in store for a set
function aimFor(ex, targets, i) {
  const s = ex.sets[i], t = targets ? (targets.sets[placeOf(s, i)] || targets.sets[targets.sets.length - 1]) : null;
  return t && !!t.warmup !== !!s.warmup ? (s.warmup ? null : targets.top) : t;
}
// Change the weight of one set and the ones after it that were planned at the same weight
// follow, with the reps you got
function ledBy(ex, targets, i) {
  const aim = aimFor(ex, targets, i);
  if (!aim || ex.sets[i].warmup) return null;
  for (let j = i - 1; j >= 0; j--) {
    const s = ex.sets[j], was = s.warmup ? null : aimFor(ex, targets, j);
    if (!was || !(s.done || s.edited) || Number(was.weight) !== Number(aim.weight)) continue;
    return s.weight !== "" && Number(s.reps) > 0 && Number(s.weight) !== Number(was.weight) ? s : null;
  }
  return null;
}

// The numbers an open set would be logged with: yours if you've edited it, then the
// set you changed before it, then this set's target, then what you just did. Null if
// there's nothing to go on.
function planFor(ex, lastSets, targets, bw, i) {
  const s = ex.sets[i];
  const doneSets = ex.sets.filter(x => x.done && !x.warmup);
  const lastDone = doneSets[doneSets.length - 1];
  const k = placeOf(s, i), src = lastSets ? (lastSets[k] || lastSets[lastSets.length - 1]) : null;
  const filled = s.reps !== "" && (bw || s.weight !== "");
  // Sets saved by older versions came prefilled with last time's numbers
  const untouched = !s.edited && (!filled || (src && s.weight === src.weight && s.reps === src.reps));
  const t = untouched ? ledBy(ex, targets, i) || aimFor(ex, targets, i) : null;
  const p = t || (filled ? s : s.edited ? null : lastDone);
  if (!p || !Number(p.reps)) return null;
  return { i, weight: p.weight === "" ? "0" : String(p.weight), reps: String(p.reps), warmup: !!s.warmup };
}
// Every open set's plan, or null if any of them has no numbers yet
function planSets(ex, lastSets, targets, bw, min = 2) {
  const out = [];
  for (let i = 0; i < ex.sets.length; i++) {
    if (ex.sets[i].done) continue;
    const p = planFor(ex, lastSets, targets, bw, i);
    if (!p) return null;
    out.push(p);
  }
  return out.length >= min ? out : null;
}

// ═══════════════════════════════════════════════════════════════════════════
// COPY FOR CLAUDE — plain-text session summary to paste into a chat
// ═══════════════════════════════════════════════════════════════════════════
function fmtSetShort(weight, bw) {
  const n = Number(weight) || 0;
  if (bw) return n > 0 ? `BW+${n}` : "BW";
  return String(weight);
}

function fmtSetForText(s, bw) {
  const rir = s.rir !== undefined && s.rir !== null ? ` RIR${Number(s.rir) >= 3 ? "3+" : s.rir}` : "";
  return `${s.warmup ? "warm-up " : ""}${fmtSetShort(s.weight, bw)}×${s.reps}${rir}`;
}

function buildSessionText(w, prior, newPRs) {
  const day = findDay(w.dayId);
  const date = fmtFull(w.startedAt);
  const lines = [];
  lines.push(`${day ? day.label : "Workout"} day, ${date}`);
  const meta = [];
  if (w.completedAt) meta.push(fmtDur(sessionMs(w)));
  meta.push(`${workoutSets(w)} sets`, `${fmtNum(workoutVolume(w))} lb volume`);
  if (w.bodyweight) meta.push(`bodyweight ${w.bodyweight} lb`);
  lines.push(meta.join(", "));
  lines.push("Loads in lb; BW = bodyweight, BW+10 = 10 lb added; RIR = reps left in reserve (0 = failure).");
  lines.push("");
  for (const ex of (w.exercises || [])) {
    const bw = exIsBW(ex);
    const done = ex.sets.filter(s => s.done);
    if (!done.length) continue;
    const swapped = ex.swappedFrom ? ` (swapped in for ${ex.swappedFrom})` : "";
    lines.push(`${ex.name}${swapped}, target ${ex.targetSets}×${ex.targetReps}`);
    lines.push(`  Today: ${done.map(s => fmtSetForText(s, bw)).join(", ")}`);
    const last = findLastSessionSets(prior, ex.name);
    if (last) lines.push(`  Last time: ${last.map(s => fmtSetForText(s, bw)).join(", ")}`);
    const note = getNote(ex.name);
    if (note) lines.push(`  Setup: ${note}`);
  }
  if (newPRs && newPRs.length) {
    lines.push("");
    lines.push(`New PRs: ${newPRs.map(p => `${p.name} ${fmtLoadText(p.weight, p.bw)} × ${p.reps} (${PR_LABEL[p.kind]})`).join("; ")}`);
  }
  lines.push("");
  lines.push("I run push/pull/legs with double progression in the 8–12 range. Review this session: where am I progressing, where am I stalling, and what should I change next time?");
  return lines.join("\n");
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// EXCEL EXPORT
// ═══════════════════════════════════════════════════════════════════════════
function exportToExcel(workouts) {
  if (!workouts || !workouts.length) return;

  const sorted = [...workouts].sort((a, b) => a.startedAt - b.startedAt);

  const setsData = [["Date", "Day", "Exercise", "Set", "Load", "Weight / Added (lb)", "Reps", "Volume (lb)", "Completed"]];
  for (const w of sorted) {
    const day = findDay(w.dayId);
    const bwLb = w.bodyweight || CURRENT_BW;
    for (const ex of (w.exercises || [])) {
      const bw = exIsBW(ex);
      ex.sets.forEach((s, i) => {
        const weight = Number(s.weight) || 0;
        const reps = Number(s.reps) || 0;
        setsData.push([
          ymd(w.startedAt),
          day ? day.label : w.dayId,
          ex.name,
          i + 1,
          fmtLoadText(s.weight, bw),
          weight,
          reps,
          setLoad(s, bw, bwLb) * reps,
          s.done ? "Yes" : "No",
        ]);
      });
    }
  }

  const summaryData = [["Date", "Day", "Duration (min)", "Sets Done", "Total Volume (lb)", "Bodyweight (lb)"]];
  for (const w of sorted) {
    const day = findDay(w.dayId);
    summaryData.push([
      ymd(w.startedAt),
      day ? day.label : w.dayId,
      Math.round(sessionMs(w) / 60000),
      workoutSets(w),
      workoutVolume(w),
      w.bodyweight || "",
    ]);
  }

  const prsData = [["Exercise", "Top Load", "Reps at Top", "Date"]];
  const prs = computePRs(workouts).sort((a, b) => b.top - a.top);
  for (const pr of prs) {
    prsData.push([pr.name, fmtLoadText(pr.top, pr.bw), pr.reps, ymd(pr.date)]);
  }

  const historyData = [["Exercise", "Date", "Top Load", "Top Reps", "Volume (lb)"]];
  const allNames = new Set();
  workouts.forEach(w => (w.exercises || []).forEach(e => allNames.add(e.name)));
  const sortedNames = Array.from(allNames).sort();
  for (const name of sortedNames) {
    const series = exerciseTimeSeries(workouts, name);
    for (const r of series) {
      historyData.push([name, ymd(r.date), fmtLoadText(r.top, r.bw), r.topReps, r.vol]);
    }
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(setsData), "Sets");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryData), "Workouts");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(prsData), "Personal Records");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(historyData), "Exercise History");

  const wbout = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  const blob = new Blob([wbout], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `tac-training-${ymd(Date.now())}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ═══════════════════════════════════════════════════════════════════════════
// BACKUP / RESTORE — a JSON file you keep somewhere safe
// ═══════════════════════════════════════════════════════════════════════════
const BACKUP_VERSION = 2;

function exportBackup(workouts, open = []) {
  const payload = { version: BACKUP_VERSION, exportedAt: Date.now(), bodyweight: CURRENT_BW || null, settings: SETTINGS, workouts, open };
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `tac-backup-${ymd(Date.now())}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  saveSettings({ lastBackup: Date.now() });
}

// Validate that a parsed backup is structurally sound
function validateBackup(parsed) {
  if (!parsed || typeof parsed !== "object") return false;
  if (!Array.isArray(parsed.workouts) || (parsed.open !== undefined && !Array.isArray(parsed.open))) return false;
  for (const w of [...parsed.workouts, ...(parsed.open || [])]) {
    if (!w || typeof w !== "object") return false;
    if (typeof w.id !== "string") return false;
    if (typeof w.dayId !== "string") return false;
    if (typeof w.startedAt !== "number") return false;
    if (!Array.isArray(w.exercises)) return false;
    for (const ex of w.exercises) {
      if (!ex || typeof ex !== "object") return false;
      if (typeof ex.name !== "string") return false;
      if (!Array.isArray(ex.sets)) return false;
    }
  }
  return true;
}

// Replaces all workouts (and settings, if the backup has them). Returns the new list,
// and any workouts that were still open.
function applyBackup(parsed) {
  try {
    const patch = parsed.settings && typeof parsed.settings === "object" ? { ...parsed.settings } : {};
    if (!patch.bodyweight && parsed.bodyweight) patch.bodyweight = parsed.bodyweight;
    patch.lastBackup = Date.now();
    if (parsed.settings) patch.routineRev = Number(parsed.settings.routineRev) || 0;
    saveSettings(patch);
    if (upgradeRoutine()) saveSettings({});
    const list = parsed.workouts.map(normalizeWorkout).sort(newestFirst);
    saveWorkouts(list);
    return { list, open: (parsed.open || []).map(normalizeWorkout) };
  } catch (e) {
    console.error("[applyBackup]", e);
    return null;
  }
}

// Days since last backup — Infinity if never
function daysSinceBackup() {
  const ts = Number(SETTINGS.lastBackup);
  if (!ts) return Infinity;
  return Math.floor((Date.now() - ts) / 86400000);
}

// ═══════════════════════════════════════════════════════════════════════════
// MORE HELPERS
// ═══════════════════════════════════════════════════════════════════════════
// Sentence-friendly relative time: "today", "yesterday", "3 days ago", "on Aug 18"
function ago(ts) {
  const d = Math.floor((mondayOfDay(Date.now()) - mondayOfDay(ts)) / 86400000);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 7) return `${d} days ago`;
  if (d < 28) { const w = Math.floor(d / 7); return `${w} week${w === 1 ? "" : "s"} ago`; }
  return `on ${fmtDate(ts)}`;
}
// Midnight of the given day (used for whole-day differences)
function mondayOfDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function firstOpenSet(ex) {
  return ex.sets.findIndex(s => !s.done);
}
function isExerciseDone(ex) {
  return ex.sets.length > 0 && ex.sets.every(s => s.done);
}

// A workout's clock stops at two hours, however long it stays open. Finishing is up
// to you: it can wait until the next day, or until after your next workout.
const SESSION_CAP = 2 * 3600000;
const sessionMs = w => Math.max(0, Math.min(SESSION_CAP, (w.completedAt || 0) - w.startedAt));
const clockOf = (w, now = Date.now()) => Math.max(0, Math.min(SESSION_CAP, now - w.startedAt));
const isLive = w => clockOf(w) < SESSION_CAP;
const doneCount = w => w.exercises.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0);
const setCount = w => w.exercises.reduce((n, e) => n + e.sets.length, 0);
// Just the sets you did, which is all a finished workout keeps, and how many were left
const doneOnly = w => w.exercises.map(ex => { const sets = ex.sets.filter(s => s.done); return { ...ex, sets, left: ex.sets.length - sets.length }; }).filter(ex => ex.sets.length);
// An open workout as the rest of the app reads it
const asSession = w => ({ ...w, open: true, completedAt: null, exercises: doneOnly(w) });
// When a workout ended. If you only forgot to tap Finish, that's your last set; if you
// were still adding sets after the clock stopped, it's the full two hours.
function endOf(w, now) {
  const stop = w.startedAt + SESSION_CAP;
  if (now <= stop) return now;
  const at = w.exercises.flatMap(e => e.sets.filter(s => s.done && s.at).map(s => s.at));
  return at.length && Math.max(...at) < stop ? Math.max(...at) + 60000 : stop;
}
// A finished workout opened back up: what you did, then whatever was planned and never
// logged, in the order of that day's routine
function reopen(w, prior) {
  const day = findDay(w.dayId), left = [...w.exercises];
  const fill = ex => {
    const n = ex.left !== undefined ? ex.left : Math.max(0, (Number(ex.targetSets) || 0) - ex.sets.length), at = nextPlace(ex.sets);
    return { ...ex, sets: [...ex.sets, ...Array.from({ length: n }, (_, i) => ({ weight: "", reps: "", done: false, k: at + i }))] };
  };
  const planned = day ? draftExercises(prior, day).map(e => {
    const i = left.findIndex(x => x.name === e.name || x.swappedFrom === e.name);
    return i < 0 ? e : fill(left.splice(i, 1)[0]);
  }) : [];
  return { ...w, exercises: [...planned, ...left.map(fill)] };
}

// How long a day usually takes: the middle of its last six, leaving out any that ran
// into the two-hour stop
function typicalDuration(history, dayId) {
  const ds = history
    .filter(w => w.dayId === dayId && w.completedAt)
    .map(w => w.completedAt - w.startedAt)
    .filter(d => d > 5 * 60000 && d < SESSION_CAP)
    .slice(0, 6)
    .sort((x, y) => x - y);
  if (!ds.length) return null;
  const mid = Math.floor(ds.length / 2);
  return ds.length % 2 ? ds[mid] : (ds[mid - 1] + ds[mid]) / 2;
}

// ═══════════════════════════════════════════════════════════════════════════
// FULL EXPORT FOR CLAUDE — every workout as one plain-text file
// ═══════════════════════════════════════════════════════════════════════════
function buildFullExportText(workouts, { bodyweight, target }) {
  const sorted = [...workouts].sort((x, y) => x.startedAt - y.startedAt);
  const d = fmtFull;
  const L = [];

  L.push("TRAINING LOG EXPORT");
  L.push(`Exported ${d(Date.now())}`);
  if (sorted.length) {
    L.push(`${sorted.length} sessions from ${d(sorted[0].startedAt)} to ${d(sorted[sorted.length - 1].startedAt)}`);
  }
  if (bodyweight) L.push(`Current bodyweight: ${bodyweight} lb`);
  L.push(`Weekly target: ${target} sessions`);
  L.push("Loads in lb. BW = bodyweight only, BW+10 = bodyweight plus 10 lb. Only completed sets are listed; warm-up sets are marked and excluded from volume and PRs. RIR = reps left in reserve (0 = failure). Est. 1RM uses the Epley formula.");
  L.push("");

  L.push("CURRENT PROGRAM");
  for (const day of DAYS) {
    L.push(`${day.label}`);
    for (const e of day.exercises) L.push(`  ${e.name}: ${e.sets} × ${e.reps}, rest ${e.rest}`);
  }
  L.push("");

  L.push("SUMMARY BY EXERCISE");
  const names = [];
  const seen = new Set();
  for (const w of sorted) for (const e of (w.exercises || [])) {
    if (!seen.has(e.name)) { seen.add(e.name); names.push(e.name); }
  }
  const prMap = new Map(computePRs(workouts).map(p => [p.name, p]));
  for (const name of names) {
    const series = exerciseTimeSeries(workouts, name);
    if (!series.length) continue;
    const first = series[0];
    const last = series[series.length - 1];
    const bw = last.bw;
    const pr = prMap.get(name);
    const parts = [
      `${series.length} session${series.length === 1 ? "" : "s"}`,
      `first ${fmtSetShort(first.top, bw)}×${first.topReps} (${fmtDate(first.date)})`,
      `latest ${fmtSetShort(last.top, bw)}×${last.topReps} (${fmtDate(last.date)})`,
    ];
    if (pr) parts.push(`best ${fmtSetShort(pr.top, bw)}×${pr.reps}`);
    if (first.e1rm && last.e1rm) parts.push(`est. 1RM ${first.e1rm} to ${last.e1rm}`);
    const note = getNote(name);
    if (note) parts.push(`setup: ${note}`);
    L.push(`  ${name}: ${parts.join(", ")}`);
  }
  L.push("");

  L.push("WEEKLY SESSIONS AND SETS PER MUSCLE (last 8 weeks, newest first; secondary muscles count as half a set)");
  const mon = mondayOf(Date.now());
  for (let i = 0; i < 8; i++) {
    const start = addDays(mon, -7 * i);
    const end = addDays(start, 7);
    const n = sessionsBetween(workouts, start, end);
    const m = setsByMuscle(workouts, start, end);
    L.push(`  Week of ${fmtDate(start.getTime())}: ${n} session${n === 1 ? "" : "s"}; ${MUSCLES.map(k => `${k} ${fmtSets(m[k])}`).join(", ")}`);
  }
  L.push("");

  L.push("SESSIONS (oldest first)");
  for (const w of sorted) {
    const day = findDay(w.dayId);
    const meta = [d(w.startedAt), day ? day.label : w.dayId];
    if (w.completedAt) meta.push(fmtDur(sessionMs(w)));
    meta.push(`${workoutSets(w)} sets`, `${fmtNum(workoutVolume(w))} lb volume`);
    if (w.bodyweight) meta.push(`bodyweight ${w.bodyweight} lb`);
    L.push("");
    L.push(meta.join(", "));
    for (const ex of (w.exercises || [])) {
      const bw = exIsBW(ex);
      const done = ex.sets.filter(s => s.done);
      if (!done.length) continue;
      const note = ex.swappedFrom ? ` [swapped in for ${ex.swappedFrom}]` : "";
      L.push(`  ${ex.name}${note}: ${done.map(s => fmtSetForText(s, bw)).join(", ")}`);
    }
  }
  L.push("");
  L.push("I run a push/pull/legs split with double progression in the 8–12 rep range. Review my training: which lifts are progressing or stalling, whether weekly volume per muscle is balanced, and what you would change.");
  return L.join("\n");
}

// On phones, hand the file to the share sheet (Save to Files, AirDrop, Claude);
// elsewhere, download it.
async function shareOrDownload(text, filename, type = "text/plain") {
  const blob = new Blob([text], { type });
  try {
    const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    const file = new File([blob], filename, { type });
    if (coarse && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
      return "shared";
    }
  } catch (e) {
    if (e && e.name === "AbortError") return "cancelled";
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return "downloaded";
}

// ═══════════════════════════════════════════════════════════════════════════
// SETUP NOTES — one line per exercise (seat height, pins, grip)
// ═══════════════════════════════════════════════════════════════════════════
function getNote(name) { return (SETTINGS.notes || {})[name] || ""; }
function saveNote(name, text) {
  const t = (text || "").trim();
  const notes = { ...(SETTINGS.notes || {}) };
  if (t) notes[name] = t; else delete notes[name];
  saveSettings({ notes });
  return notes;
}

// ═══════════════════════════════════════════════════════════════════════════
// PERSONAL RECORDS
// A set is a PR if, against every earlier working set of that exercise, it's:
//   heaviest   – more weight (added weight for bodyweight moves)
//   est. 1RM   – higher Epley estimate
//   rep PR     – more reps than ever done at this weight or heavier
// First-ever sessions don't count, so PRs always mean you beat something.
// ═══════════════════════════════════════════════════════════════════════════
const PR_WORDS = { weight: "Heaviest set yet", e1rm: "Best estimated max", reps: "Most reps at this weight" };
const PR_LABEL = { weight: "heaviest", e1rm: "best est. 1RM", reps: "rep PR" };

// A jump this big from one session to the next is a change of units (per side to
// total, say), not a change of strength
function isUnitJump(name, e0, e1, w0, w1) {
  if ((SETTINGS.unitsOk || {})[name] || !e0 || !e1 || Math.abs(w1 - w0) < 12) return false;
  return e1 / e0 >= 1.6 || e1 / e0 <= 0.62;
}
// sets: [{ w, r, e }], every earlier working set of one lift
function statsOf(name, sets) {
  if (!sets.length) return null;
  return {
    name,
    topW: Math.max(...sets.map(x => x.w)),
    bestE: Math.max(...sets.map(x => x.e)),
    repsAtOrAbove: w => Math.max(0, ...sets.filter(x => x.w >= w).map(x => x.r)),
  };
}
function priorStats(history, name) {
  const brk = logBreak(name, exerciseTimeSeries(history, name));
  const sets = [];
  for (const w of history) {
    if (brk && w.startedAt < brk.t) continue; // logged in other units
    const ex = (w.exercises || []).find(e => e.name === name);
    if (!ex) continue;
    const bw = exIsBW(ex);
    const bwLb = w.bodyweight || CURRENT_BW;
    for (const s of ex.sets) {
      if (!s.done || s.warmup || !s.reps) continue;
      sets.push({ w: Number(s.weight) || 0, r: Number(s.reps) || 0, e: e1rm(e1rmLoad(s, bw, bwLb), s.reps) });
    }
  }
  return statsOf(name, sets);
}

function prKind(stats, set, bw, bodyweight) {
  if (!stats || !set || set.warmup) return null;
  const w = Number(set.weight) || 0;
  const r = Number(set.reps) || 0;
  if (r <= 0) return null;
  const e = e1rm(e1rmLoad(set, bw, bodyweight), r);
  if (isUnitJump(stats.name, stats.bestE, e, stats.topW, w) && e > stats.bestE) return null;
  if (w > stats.topW) return "weight";
  if (e > 0 && e > stats.bestE + 0.5) return "e1rm";
  const best = stats.repsAtOrAbove(w);
  if (best > 0 && r > best) return "reps";
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// PLATE MATH — 45 lb bar, standard plates, per side
// ═══════════════════════════════════════════════════════════════════════════
const PLATES = [45, 35, 25, 10, 5, 2.5, 1.25];
function isBarbell(name) {
  const n = name.toLowerCase();
  if (/dumbbell|\bdb\b|machine|technogym|cable|smith|leg press/.test(n)) return false;
  return /barbell|ez bar|bench press|squat|deadlift|overhead press|close-grip/.test(n);
}
function platesPerSide(total, bar = 45) {
  const t = Number(total);
  if (!t || t < bar) return null;
  let side = (t - bar) / 2;
  if (side === 0) return [];
  const out = [];
  for (const p of PLATES) {
    while (side >= p - 1e-9) { out.push(p); side -= p; }
  }
  return side > 0.01 ? null : out;
}

// Per-side entry preference for barbell lifts, remembered per exercise
function getPerSide(name) { return !!(SETTINGS.perSide || {})[name]; }
function setPerSide(name, on) {
  const perSide = { ...(SETTINGS.perSide || {}) };
  if (on) perSide[name] = true; else delete perSide[name];
  saveSettings({ perSide });
}
// Bar weight per exercise: 45 lb Olympic by default, 25 lb for EZ bars
const BAR_OPTIONS = [45, 35, 25];
function getBar(name) {
  const b = (SETTINGS.bars || {})[name];
  if (b) return b;
  return /ez bar/i.test(name) ? 25 : 45;
}
function setBar(name, bar) {
  saveSettings({ bars: { ...(SETTINGS.bars || {}), [name]: bar } });
}
// total ↔ per side, rounded to the nearest half pound
function totalToSide(t, bar = 45) {
  if (t === "" || t === undefined || t === null) return "";
  const n = (Number(t) - bar) / 2;
  return n <= 0 ? "0" : String(Math.round(n * 100) / 100);
}
function sideToTotal(v, bar = 45) {
  if (v === "" || v === undefined) return "";
  return String(Math.round((bar + 2 * (Number(v) || 0)) * 2) / 2);
}

// Live clock: "4:07", "12:30", "1:05:09"
function fmtClock(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  const ss = String(sec).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
// ═══════════════════════════════════════════════════════════════════════════
// SESSION HEADLINES
// ═══════════════════════════════════════════════════════════════════════════
// One-line headline for a session: its first lift's best working set
function shortLiftName(name) {
  return name.replace(/^(Barbell|Technogym|Dumbbell) /, "").replace(/ \((Dumbbell|Single Arm|Seated)\)$/, "").replace(/^Overhead Tricep /, "Overhead ");
}
function sessionHeadline(w) {
  for (const ex of w.exercises || []) {
    const work = ex.sets.filter(s => s.done && !s.warmup && s.reps !== "");
    if (!work.length) continue;
    const bw = exIsBW(ex);
    const top = work.reduce((b, s) => {
      const sw = Number(s.weight) || 0, bwt = Number(b.weight) || 0;
      return sw > bwt || (sw === bwt && Number(s.reps) > Number(b.reps)) ? s : b;
    }, work[0]);
    return `${shortLiftName(ex.name)} ${fmtSetShort(top.weight, bw)} × ${top.reps}`;
  }
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// GAINS — the math behind the Progress tab
// ═══════════════════════════════════════════════════════════════════════════
const avg = arr => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : 0);

// Rolling average of the last k points (smooths out one-off good/bad days)
function smoothSeries(values, k = 3) {
  return values.map((_, i) => avg(values.slice(Math.max(0, i - k + 1), i + 1)));
}

// Lifts with an estimated-1RM history, in routine order (first lift of each day first)
function trackedLifts(history, minSessions = 2) {
  const order = [];
  const seen = new Set();
  const push = n => { if (!seen.has(n)) { seen.add(n); order.push(n); } };
  // Main lifts = the first two of each day (your compounds), then everything else
  DAYS.forEach(d => d.exercises[0] && push(d.exercises[0].name));
  DAYS.forEach(d => d.exercises[1] && push(d.exercises[1].name));
  DAYS.forEach(d => d.exercises.forEach(e => push(e.name)));
  const out = [];
  for (const name of order) {
    const series = comparableSeries(name, exerciseTimeSeries(history, name)).filter(s => s.e1rm);
    if (series.length >= minSessions) {
      const day = DAYS.find(d => d.exercises.some(e => e.name === name));
      out.push({ name, series, day });
    }
  }
  return out;
}

// How many sessions in a row a lift hasn't moved: no more weight, and at the same weight no
// more reps, in one set or in all of them. Counted afresh after a long break, after a change
// of units, and from when you last took it down or chose to leave it. { n, weight } once
// that's four or more.
const STUCK = 4;
function setHeld(history, name) { saveSettings({ held: { ...(SETTINGS.held || {}), [name]: lastTrainedAt(history, name) } }); }
function stuckOn(history, name) {
  const brk = logBreak(name, exerciseTimeSeries(history, name)), eased = easedAt(name), held = Number((SETTINGS.held || {})[name]) || 0;
  let best = null, n = 0, before = 0;
  for (const w of [...history].reverse()) {
    if (brk && w.startedAt < brk.t) continue;
    const ex = (w.exercises || []).find(e => e.name === name), work = ex ? ex.sets.filter(s => s.done && !s.warmup && Number(s.reps) > 0) : [];
    if (!work.length) continue;
    if (before && (w.startedAt - before >= COMEBACK_DAYS * 86400000 || (before <= eased && w.startedAt > eased))) { best = null; n = 0; }
    before = w.startedAt;
    const top = Math.max(...work.map(s => Number(s.weight) || 0)), reps = work.filter(s => (Number(s.weight) || 0) === top).map(s => Number(s.reps));
    const all = reps.reduce((k, r) => k + r, 0), one = Math.max(...reps), same = best && top === best.top;
    if (!best || top > best.top || (same && (all > best.all || one > best.one))) { best = { top, all: Math.max(all, same ? best.all : 0), one: Math.max(one, same ? best.one : 0) }; n = 0; }
    else if (w.startedAt > held) n++;
  }
  return n >= STUCK && !easing(history, name) && !liftComeback(history, name) ? { n, weight: best.top } : null;
}
// Every lift in the routine that's stuck, longest first
function stuckLifts(history) {
  const names = [...new Set(DAYS.flatMap(d => d.exercises.map(e => e.name)))];
  return names.map(name => ({ name, ...stuckOn(history, name) })).filter(x => x.n).sort((x, y) => y.n - x.n);
}

// How a lift's sets stand once they're logged: the weight they were at, the next one up, and
// how many reps short of it they are. None short, and that's the weight next time.
function jumpAfter(ex) {
  const work = (ex.sets || []).filter(s => s.done && !s.warmup && Number(s.reps) > 0), t = parseRepTarget(ex.targetReps || "8–12");
  if (!work.length || !t) return null;
  const from = Math.max(...work.map(s => Number(s.weight) || 0));
  const toGo = work.filter(s => (Number(s.weight) || 0) === from).reduce((n, s) => n + Math.max(0, t.max - Number(s.reps)), 0);
  return { from, to: from + loadStep(ex.name), max: t.max, min: t.min, toGo };
}
const earnedBy = ex => { const j = jumpAfter(ex); return j && !j.toGo ? j : null; };
// A weight in words: "55 lb", "+12.5 lb" on top of you, "bodyweight"
const inLb = (w, bw) => (!bw ? `${w} lb` : Number(w) > 0 ? `+${w} lb` : "bodyweight");

// How much a lift has gone up. Every percentage in the app is worked out this way:
// the best set of the latest sessions against the best set of the first ones, up to
// three of each, so it always comes down to two sets you did.
const edgeSize = series => Math.min(3, Math.floor(series.length / 2) || 1);
const bestOf = list => list.reduce((x, y) => (y.best.e > x.best.e ? y : x));
function liftChange(series) {
  if (series.length < 2) return 0;
  const k = edgeSize(series), from = bestOf(series.slice(0, k)).best.e;
  return from ? (bestOf(series.slice(-k)).best.e / from - 1) * 100 : 0;
}

// Which slice of history the Progress tab measures: the last 12 weeks when
// there's enough there, otherwise everything since you started (so older
// logs never leave the screen blank).
// weeks = 0 means everything.
function progressWindow(history, weeks = 12) {
  const start12 = addDays(mondayOf(Date.now()), -7 * (weeks - 1));
  const recent = history.filter(w => w.startedAt >= start12.getTime());
  if (weeks && trackedLifts(recent, 2).length) {
    return { list: recent, start: start12, label: weeks === 26 ? "last 6 months" : `last ${weeks} weeks` };
  }
  if (!history.length) return { list: [], start: start12, label: "" };
  const first = Math.min(...history.map(w => w.startedAt));
  return { list: history, start: mondayOf(first), label: `since ${fmtDate(first)}` };
}

// Strength Index: average e1RM gain across your main lifts, 100 = where you started
function strengthIndex(history, weeks = 12) {
  const win = progressWindow(history, weeks);
  let lifts = trackedLifts(win.list, 2);
  if (lifts.length < 1) return null;
  lifts = lifts.slice(0, 6);
  const size = new Map(lifts.map(l => [l, edgeSize(l.series)])), base = new Map(lifts.map(l => [l, bestOf(l.series.slice(0, size.get(l))).best.e]));
  const change = avg(lifts.map(l => liftChange(l.series)));
  // The line stops at your last session; a gap isn't drawn as a plateau
  const lastAt = Math.max(...lifts.map(l => l.series[l.series.length - 1].date));
  const nWeeks = Math.min(260, Math.max(1, Math.ceil((lastAt + 1 - win.start.getTime()) / (7 * 86400000))));
  // One point per week, starting at zero. Three weeks or more without training leave a gap,
  // and the point after it says how long you were off. From there only what you've done since
  // counts, once there's enough of it.
  const back = new Map(lifts.map(l => [l, l.series.map((s, i) => i).filter(i => i && l.series[i].date - l.series[i - 1].date >= COMEBACK_DAYS * 86400000 && l.series.length - i >= size.get(l))]));
  const points = [];
  let idle = 0;
  for (let i = 0; i < nWeeks; i++) {
    const from = addDays(win.start, 7 * i).getTime(), end = addDays(win.start, 7 * (i + 1)).getTime();
    if (!win.list.some(w => w.startedAt >= from && w.startedAt < end)) { idle++; continue; }
    const ratios = [];
    for (const l of lifts) {
      const n = l.series.filter(s => s.date < end).length, k = size.get(l);
      if (n) ratios.push(n <= k ? 1 : bestOf(l.series.slice(Math.max(n - k, 0, ...back.get(l).filter(i => i < n)), n)).best.e / base.get(l));
    }
    if (ratios.length) points.push({ t: from, v: 100 * avg(ratios), ...(idle >= 3 && points.length ? { off: idle } : {}) });
    idle = 0;
  }
  return { points, change, lifts, label: win.label, short: points.length < 2, lastAt };
}

// Goals: a working weight at the bottom of the rep range, projected from the e1RM trend
function goalFor(name) { return (SETTINGS.goals || {})[name] || null; }
function setGoal(name, weight) {
  const goals = { ...(SETTINGS.goals || {}) };
  if (weight) goals[name] = Number(weight); else delete goals[name];
  saveSettings({ goals });
}
function goalProgress(name, series, repsText, bw) {
  const goal = goalFor(name);
  if (!goal || !series.length) return null;
  const t = parseRepTarget(repsText || "8–12");
  const reps = t ? t.min : 8;
  const load = bw ? (CURRENT_BW ? CURRENT_BW + goal : 0) : goal;
  if (!load) return { goal, reps, status: "needs-bw" };
  const targetE = e1rm(load, reps);
  const pts = series.slice(-8).filter(s => s.e1rm);
  const cur = pts.length ? avg(pts.slice(-3).map(s => s.e1rm)) : 0;
  if (cur >= targetE) return { goal, reps, status: "reached" };
  const toGo = bw ? goal - Math.max(0, Math.round((cur / (1 + reps / 30)) - CURRENT_BW)) : Math.round(goal - cur / (1 + reps / 30));
  if (pts.length < 3) return { goal, reps, status: "early", toGo };
  // least-squares slope of e1RM per day
  const xs = pts.map(p => p.date / 86400000), ys = pts.map(p => p.e1rm);
  const mx = avg(xs), my = avg(ys);
  const num = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0);
  const den = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  const slope = den ? num / den : 0;
  if (slope <= 0.02) return { goal, reps, status: "flat", toGo };
  const days = (targetE - cur) / slope;
  if (days > 540) return { goal, reps, status: "far", toGo };
  return { goal, reps, status: "pace", toGo, date: Date.now() + days * 86400000, targetE: Math.round(targetE) };
}
// The goal in words: what it is, and how it's going
function goalText(g) {
  const togo = plural(Math.max(1, g.toGo || 0), "lb", "lb");
  return {
    title: `Goal ${g.goal} × ${g.reps}`,
    status: g.status === "reached" ? "Reached" : g.status === "pace" ? `On pace for ${fmtDate(g.date)}` : g.status === "needs-bw" ? "Add your bodyweight in Setup" : g.status === "flat" ? `${togo} to go, trend is flat` : `${togo} to go`,
  };
}

// Last week's recap for the Monday card
function weekRecap(history, weekStart) {
  const ws = history.filter(w => w.startedAt >= weekStart.getTime() && w.startedAt < addDays(weekStart, 7).getTime());
  if (!ws.length) return null;
  const byId = factsFor(history), sum = k => ws.reduce((n, w) => n + byId.get(w.id)[k], 0);
  const compared = sum("compared");
  return { sessions: ws.length, prs: ws.reduce((n, w) => n + byId.get(w.id).prs.length, 0), beatPct: compared ? (sum("beat") / compared) * 100 : null, volume: ws.reduce((s, w) => s + workoutVolume(w), 0) };
}

// Keep numeric text clean: comma decimals (some keyboards) become dots, one dot max
function cleanNum(v, decimals = true) {
  let s = String(v ?? "").replace(/,/g, ".").replace(decimals ? /[^0-9.]/g : /[^0-9]/g, "");
  if (decimals) {
    const i = s.indexOf(".");
    if (i >= 0) s = s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, "");
  }
  return s.slice(0, 7);
}
// "+11%", "+5.7%", "0%"
function fmtPct(x) {
  if (!isFinite(x) || Math.abs(x) < 0.05) return "0%";
  return `${x > 0 ? "+" : ""}${x.toFixed(Math.abs(x) < 10 ? 1 : 0)}%`;
}

// ═══════════════════════════════════════════════════════════════════════════
// TODAY — what's at stake in the next session
// ═══════════════════════════════════════════════════════════════════════════
// Only when this week could break a streak of 2+ weeks
function streakAtRisk(history, target) {
  const mon = mondayOf(Date.now());
  const done = sessionsBetween(history, mon, addDays(mon, 7));
  if (done >= target) return null;
  const past = weekStreak(history, target);
  if (past < 2) return null;
  const daysLeft = 7 - ((new Date().getDay() + 6) % 7); // including today
  const need = target - done;
  if (daysLeft > need + 1 || need > daysLeft) return null; // only when it's close and still savable
  return { need, streak: past, daysLeft };
}

// ═══════════════════════════════════════════════════════════════════════════
// NEXT JUMP — how close a lift is to earning its next weight
// Double progression: every set at your top weight has to reach the top of
// the rep range. Reps still missing across those sets = reps to go.
// ═══════════════════════════════════════════════════════════════════════════
function nextJump(history, name, repsText, bw) {
  const last = findLastSessionSets(history, name);
  const t = parseRepTarget(repsText || "8–12");
  if (!last || !t) return null;
  const work = last.filter(s => !s.warmup);
  if (!work.length) return null;
  const num = x => Number(x) || 0;
  const W = Math.max(...work.map(s => num(s.weight)));
  const sets = work.filter(s => num(s.weight) === W).map(s => ({ reps: num(s.reps), max: t.max }));
  const toGo = sets.reduce((n, s) => n + Math.max(0, s.max - s.reps), 0);
  const worst = Math.max(...sets.map(s => Math.max(0, s.max - s.reps)));
  const inc = loadStep(name);
  // At about a rep per set per session, the slowest set sets the pace
  return { weight: W, next: W + inc, sets, toGo, ready: toGo === 0, sessionsAway: worst, bw, max: t.max };
}
// ═══════════════════════════════════════════════════════════════════════════
// THEN AND NOW — the two sets behind a lift's gain
// ═══════════════════════════════════════════════════════════════════════════
function liftThenNow(history, name) {
  const series = comparableSeries(name, exerciseTimeSeries(history, name)).filter(s => s.e1rm);
  if (series.length < 2 || series[series.length - 1].date - series[0].date < 14 * 86400000) return null;
  const k = edgeSize(series), [then, now] = [series.slice(0, k), series.slice(-k)].map(l => { const s = bestOf(l); return { ...s.best, t: s.date }; });
  return { name, bw: series[0].bw, then, now, pct: liftChange(series) };
}
const thenNowDates = tn => (monthOf(tn.then.t) === monthOf(tn.now.t) ? [fmtDate(tn.then.t), fmtDate(tn.now.t)] : [monthOf(tn.then.t), monthOf(tn.now.t)]);

// ═══════════════════════════════════════════════════════════════════════════
// YEAR IN REVIEW
// ═══════════════════════════════════════════════════════════════════════════
function reviewYears(history) {
  return Array.from(new Set(history.map(w => new Date(w.startedAt).getFullYear()))).sort((x, y) => y - x);
}
// In January you want last year's review, not two workouts' worth of this one
function defaultReviewYear(history) {
  const now = new Date(), ys = reviewYears(history);
  if (now.getMonth() === 0 && ys.includes(now.getFullYear() - 1)) return now.getFullYear() - 1;
  return ys[0];
}
function yearReview(history, year) {
  const ws = history.filter(w => new Date(w.startedAt).getFullYear() === year);
  if (!ws.length) return null;
  const count = (n, of) => { const out = Array(n).fill(0); ws.forEach(w => out[of(new Date(w.startedAt))]++); return out; };
  const months = count(12, d => d.getMonth()), week = count(7, d => (d.getDay() + 6) % 7);
  const byId = factsFor(history), prs = ws.flatMap(w => byId.get(w.id).prs);
  const tally = names => { const m = new Map(); names.forEach(n => m.set(n, (m.get(n) || 0) + 1)); return Array.from(m.entries()).sort((x, y) => y[1] - x[1]); };
  const gains = tally(ws.flatMap(w => Array.from(new Set((w.exercises || []).map(e => e.name))))).filter(([, n]) => n >= 3)
    .map(([n]) => liftThenNow(ws, n)).filter(g => g && g.pct > 0.5)
    .sort((x, y) => y.pct - x.pct).slice(0, 5);
  // Longest run of weeks with at least one workout
  const mondays = Array.from(new Set(ws.map(w => mondayOf(w.startedAt).getTime()))).sort((x, y) => x - y);
  let run = 0, streak = 0;
  mondays.forEach((t, i) => { run = i && addDays(mondays[i - 1], 7).getTime() === t ? run + 1 : 1; streak = Math.max(streak, run); });
  // From the first month with a workout to the end of the year, or this month
  const now = new Date(), current = year === now.getFullYear(), most = Math.max(...months), name = i => new Date(year, i, 1);
  const span = months.map((n, i) => ({ i, n, top: n === most, label: fmtMon(name(i)), name: fmtMonth(name(i)) })).slice(months.findIndex(Boolean), current ? now.getMonth() + 1 : 12);
  return {
    year, current, gains, week, streak, months: span, topMonth: span.find(m => m.top), sessions: ws.length, prs: prs.length,
    mostPrs: tally(prs.map(p => p.name))[0] || ["", 0],
    split: DAYS.map(d => ({ day: d, n: ws.filter(w => w.dayId === d.id).length })),
    sets: ws.reduce((s, w) => s + workoutSets(w), 0),
    volume: ws.reduce((s, w) => s + workoutVolume(w), 0),
    hours: Math.round(ws.reduce((s, w) => s + sessionMs(w), 0) / 3600000),
  };
}

// ─── What the review has to say for itself ──────────────────────────────────
// Every line is worked out from the log: it can be rude, but it has to be true.
const inWords = n => ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"][n] || String(n);
const listOf = l => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
const STREETCAR = 106263; // lb. A TTC Flexity, empty: 48,200 kg

function coverLine(r, now = new Date()) {
  if (!r.current) return "Signed, sealed, sore.";
  const left = Math.round((new Date(r.year, 11, 31) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
  if (!left) return "Last day of it. Make it count.";
  if (left > 60) return `It's only ${fmtMonth(now)}. Plenty of time to pad the stats.`;
  return `${left < 7 ? cap(plural(left, "day").replace(/^\d+/, inWords)) : left < 11 ? "A week" : `${cap(inWords(Math.round(left / 7)))} weeks`} to go. Still time to pad the stats.`;
}
function splitLine({ split }) {
  const ns = split.map(x => x.n), lo = Math.min(...ns), hi = Math.max(...ns), low = split.filter(x => x.n === lo), high = split.filter(x => x.n === hi);
  if (lo === hi) return "Dead even. Suspiciously organized.";
  if (high.length === 1 && high[0].day.id === "legs") return "Legs came first. Who are you?";
  if (low.length === 1) return { legs: lo ? "Legs came last. Shocker." : "Not one leg day. Bold.", pull: "Pull came last. Your posture noticed.", push: "Push came last. The bench misses you." }[low[0].day.id];
  return high[0].day.id === "push" ? "Push came first. Of course it did." : "Pull came first. Nice back.";
}
function monthsLine({ months, current }) {
  const over = current ? months.slice(0, -1) : months, off = over.filter(m => !m.n), names = off.map(m => m.name);
  if (!off.length) return over.length < 3 ? "Good start. Don't get comfortable." : "Not one month off. Show-off.";
  if (off.length === 1) return `${names[0]} was a rest day. All of it.`;
  if (off.length > 3) return `${cap(inWords(off.length))} months off. Rest days count, apparently.`;
  return off[off.length - 1].i - off[0].i === off.length - 1 ? `${listOf(names)} were one long rest day.` : `${listOf(names)} were rest days. Long ones.`;
}
const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
function weekLine({ week }) {
  const lo = Math.min(...week), worst = [4, 5, 0, 6, 2, 3, 1].find(i => week[i] === lo);
  return `${lo ? `${WEEK[worst]}s came last.` : `Never once on a ${WEEK[worst]}.`} ${["Relatable.", "Suspicious.", "Suspicious.", "Suspicious.", "You had plans.", "You had plans.", "Fair enough."][worst]}`;
}
function weightLine({ volume }) {
  const n = volume / STREETCAR;
  if (n < 0.2) return "A TTC streetcar is 106k. Get pushing.";
  if (n < 0.95) return n < 0.29 ? "That's a quarter of a TTC streetcar. The front quarter." : n < 0.42 ? "That's a third of a TTC streetcar. The front third." : n < 0.6 ? "That's half a TTC streetcar. The front half." : "That's most of a TTC streetcar. The back can wait.";
  return n < 1.05 ? "That's a whole TTC streetcar. They'd like it back." : `That's ${+n.toFixed(n < 10 ? 1 : 0)} TTC streetcars. They'd like them back.`;
}
const recordsLine = ({ prs }) => (prs >= 10 ? "The old you never stood a chance." : "The old you is getting nervous.");
const gainLine = ({ gains: [g] }) => ({
  Chest: "Shirt buttons, beware.", Back: "Your jackets are on notice.", Shoulders: "Doorways are getting nervous.", Biceps: "Your sleeves are on notice.", Triceps: "Your sleeves are on notice.",
  Quads: "Good luck finding jeans.", Hamstrings: "Good luck finding jeans.", Abductors: "Good luck finding jeans.", Calves: "Calves that grew. Somebody call science.",
}[muscleFor(g.name)] || "Not bad. Not bad at all.");
// ═══════════════════════════════════════════════════════════════════════════
// UNIT SWITCHES — a lift logged per side (or per hand) for a while, then as a
// total, looks like a huge jump. Until it's sorted out, stats only use the
// sessions after the switch, so a change of units never reads as strength.
// ═══════════════════════════════════════════════════════════════════════════
// series: exerciseTimeSeries output, oldest first
function logBreak(name, series) {
  if ((SETTINGS.unitsOk || {})[name]) return null;
  for (let i = series.length - 1; i > 0; i--) {
    const p = series[i - 1], q = series[i];
    const x = p.e1rm || p.top, y = q.e1rm || q.top;
    if (!x || !y || Math.abs(q.top - p.top) < 12) continue;
    const r = y / x;
    if (r >= 1.6 || r <= 0.62) return { i, before: p, after: q, t: q.date };
  }
  return null;
}
function comparableSeries(name, series) {
  const b = logBreak(name, series);
  return b ? series.slice(b.i) : series;
}
const UNIT_FIX = {
  side: { label: bar => `Per side, ${bar} lb bar`, fn: (w, bar) => bar + 2 * w },
  double: { label: () => "One side or hand", fn: w => 2 * w },
  half: { label: () => "Both hands added up", fn: w => w / 2 },
  bodyweight: { label: () => "Bodyweight included", fn: w => Math.max(0, w - (CURRENT_BW || 0)) },
};
const roundHalf = v => String(Math.round(v * 2) / 2);
// Every lift with a switch, with the conversion that best lines up the two sides of it
function unitSwitches(history) {
  const names = new Set();
  history.forEach(w => (w.exercises || []).forEach(e => names.add(e.name)));
  const out = [];
  for (const name of names) {
    const series = exerciseTimeSeries(history, name);
    const b = logBreak(name, series);
    if (!b) continue;
    const up = (b.after.e1rm || b.after.top) > (b.before.e1rm || b.before.top);
    const bar = getBar(name);
    const modes = b.after.bw ? (up ? [] : ["bodyweight"]) : up ? [...(isBarbell(name) ? ["side"] : []), "double"] : ["half"];
    const goal = e1rm(b.after.top, b.after.topReps);
    let mode = "keep", err = 0.4; // more than ~40% off: don't suggest anything
    for (const m of modes) {
      const d = b.after.bw ? 0 : Math.abs(Math.log(e1rm(UNIT_FIX[m].fn(b.before.top, bar), b.before.topReps) / goal));
      if (d < err) { mode = m; err = d; }
    }
    out.push({ name, bar, modes, mode, ...b });
  }
  return out;
}
// ═══════════════════════════════════════════════════════════════════════════
// MUSCLE MAP
// ═══════════════════════════════════════════════════════════════════════════
// Half of each figure (x ≥ 0 is the right side); it's mirrored to make the whole.
// null = part of the body, but not a muscle the app tracks.
const BODY_FRONT = [
  [null, "M0 7 C11 7 17 15 17 27 C17 39 11 51 0 53 Z"],
  [null, "M0 55 C4 54 8 52 11 48 C11 58 13 64 20 68 C27 71 33 73 38 75 C26 76 11 77 0 82 Z"],
  ["Shoulders", "M41 76 C53 75 63 84 65 98 C66 108 64 116 61 122 C55 116 48 109 43 101 C38 93 37 82 41 76 Z"],
  ["Chest", "M2 85 C12 79 26 77 37 79 C35 89 38 99 45 108 C43 119 33 127 20 127 C11 127 5 124 2 118 Z"],
  ["Biceps", "M48 110 C55 115 61 122 63 131 C66 143 65 155 61 164 C54 160 49 149 47 137 C45 126 45 117 48 110 Z"],
  [null, "M60 167 C66 160 71 167 74 179 C77 193 77 207 76 219 L67 221 C62 207 56 184 60 167 Z"],
  [null, "M67 224 L77 222 C81 229 82 240 79 249 C76 253 71 252 69 246 C66 239 65 231 67 224 Z"],
  [null, "M2 124 C7 129 11 130 16 130 C17 135 17 140 16 144 L2 145 Z"],
  [null, "M2 148 L16 147 C17 153 17 158 16 162 L2 163 Z"],
  [null, "M2 166 L16 165 C17 171 16 177 15 181 L2 183 Z"],
  [null, "M2 186 L15 184 C14 194 9 204 2 210 Z"],
  [null, "M20 131 C31 131 40 125 45 114 C45 131 38 145 36 158 C35 170 37 180 39 188 C33 195 26 197 18 198 C21 180 21 155 20 131 Z"],
  ["Quads", "M40 192 C50 212 52 242 47 266 C45 276 41 285 36 290 C31 270 30 230 37 200 Z"],
  ["Quads", "M18 203 C24 203 30 201 35 199 C28 228 28 262 33 289 C27 294 21 289 19 279 C15 255 14 226 18 203 Z"],
  ["Quads", "M14 236 C14 256 15 270 19 287 C17 296 9 295 6 286 C3 270 6 252 14 236 Z"],
  [null, "M3 211 C8 207 12 205 15 204 C13 218 12 230 8 246 C4 236 2 223 3 211 Z"],
  [null, "M12 297 C18 294 27 294 32 297 C34 303 33 309 30 312 C25 315 18 315 14 312 C11 308 11 302 12 297 Z"],
  ["Calves", "M25 317 C31 314 35 320 37 330 C39 345 35 358 30 372 C26 356 24 336 25 317 Z"],
  ["Calves", "M13 316 C10 328 9 340 13 354 C15 362 17 368 18 374 C20 354 20 334 18 317 Z"],
  [null, "M20 317 L23 317 C22 340 24 360 28 377 L27 392 L17 392 C20 370 22 342 20 317 Z"],
  [null, "M16 395 L28 395 C33 400 38 405 36 409 C30 412 19 412 14 409 C13 404 14 399 16 395 Z"],
];
const BODY_BACK = [
  [null, "M0 7 C11 7 17 15 17 27 C17 38 13 46 10 51 C7 53 4 54 0 54 Z"],
  ["Back", "M1 57 C5 57 9 55 11 53 C12 62 16 67 23 70 C30 73 36 74 41 76 C29 84 19 97 13 113 C9 124 5 133 1 138 Z"],
  ["Shoulders", "M43 77 C54 76 63 85 65 98 C66 107 64 115 61 121 C54 112 45 104 32 95 C35 88 38 82 43 77 Z"],
  ["Back", "M30 97 C38 102 46 107 51 113 C40 119 27 122 15 123 C18 113 23 104 30 97 Z"],
  ["Back", "M13 127 C27 126 39 123 49 117 C49 134 42 149 36 161 C30 168 23 173 16 177 C12 160 10 143 13 127 Z"],
  [null, "M1 143 C5 138 8 135 10 132 C8 146 11 162 14 178 C10 184 5 188 1 190 Z"],
  ["Triceps", "M54 116 C60 122 65 131 66 141 C67 149 66 156 64 161 C58 156 54 146 53 136 C52 128 52 121 54 116 Z"],
  ["Triceps", "M50 121 C49 134 51 148 60 162 C54 162 48 154 46 145 C45 136 46 128 50 121 Z"],
  [null, "M60 167 C66 161 71 167 74 179 C77 193 77 207 76 219 L67 221 C62 207 56 184 60 167 Z"],
  [null, "M67 224 L77 222 C81 229 82 240 79 249 C76 253 71 252 69 246 C66 239 65 231 67 224 Z"],
  ["Abductors", "M17 180 C25 176 32 171 36 166 C39 175 41 186 42 197 C34 190 24 188 13 189 C14 186 15 183 17 180 Z"],
  [null, "M2 195 C14 190 32 192 42 203 C45 215 41 227 29 231 C16 234 5 229 2 219 Z"],
  ["Hamstrings", "M26 235 C35 234 42 229 46 222 C50 245 47 272 38 293 C30 288 26 262 26 235 Z"],
  ["Hamstrings", "M5 229 C11 234 17 236 23 236 C22 260 26 280 24 296 C14 294 6 268 5 229 Z"],
  ["Calves", "M24 302 C34 302 39 316 39 330 C39 344 34 354 28 358 C24 342 23 322 24 302 Z"],
  ["Calves", "M21 302 C11 303 8 318 9 333 C11 348 17 357 25 361 C22 342 21 322 21 302 Z"],
  [null, "M18 362 C22 366 28 365 31 361 C29 372 28 382 28 393 L18 393 C19 382 19 372 18 362 Z"],
  [null, "M16 396 L29 396 C33 401 36 406 33 410 L17 410 C14 406 14 400 16 396 Z"],
];

// The Mondays of your latest weeks with training in them, newest first. This week counts
// once it's over, unless it's all there is.
function trainingWeeks(history, n) {
  const now = mondayOf(Date.now()).getTime(), all = [...new Set(history.map(w => mondayOf(w.startedAt).getTime()))].sort((x, y) => y - x), past = all.filter(t => t !== now);
  return (past.length ? past : all).slice(0, n);
}
function muscleOverview(history, weeks = 12) {
  const win = progressWindow(history, weeks);
  const lifts = trackedLifts(win.list, 2);
  const weekly = trainingWeeks(history, 4).map(t => setsByMuscle(history, new Date(t), addDays(t, 7)));
  return Object.fromEntries(MUSCLES.map(m => {
    const ls = lifts.filter(l => muscleFor(l.name) === m).map(l => ({ name: l.name, pct: liftChange(l.series) })).sort((x, y) => y.pct - x.pct);
    return [m, { strength: ls.length ? avg(ls.map(l => l.pct)) : null, weekly: avg(weekly.map(x => x[m])), lifts: ls }];
  }));
}
// ═══════════════════════════════════════════════════════════════════════════
// WHAT EACH WORKOUT DID
// ═══════════════════════════════════════════════════════════════════════════
// How good a set was: its estimated max, with your bodyweight counted on pull-ups
const setValue = (s, bw, bwLb) => e1rm((bw ? bwLb || CURRENT_BW || 160 : 0) + (Number(s.weight) || 0), s.reps);
const bestSet = (sets, bw, bwLb) => sets.reduce((b, s) => (!b || setValue(s, bw, bwLb) > setValue(b, bw, bwLb) ? s : b), null);

const lbDiff = d => ({ dir: Math.sign(d), text: `${d > 0 ? "+" : "−"}${Math.round(Math.abs(d) * 10) / 10} lb` });
const repDiff = d => ({ dir: Math.sign(d), text: `${d > 0 ? "+" : "−"}${plural(Math.abs(d), "rep")}` });
// How a set compares with the same set last time: { dir, text }
function setDiff(s, p) {
  if (!p) return { dir: 0, text: "" };
  const dw = (Number(s.weight) || 0) - (Number(p.weight) || 0), dr = (Number(s.reps) || 0) - (Number(p.reps) || 0);
  return dw ? lbDiff(dw) : dr ? repDiff(dr) : { dir: 0, text: "Same" };
}
// A whole lift against last time: its top weight if that changed, then the reps in
// total, then how many of the lighter sets moved
function liftDiff(work, prev) {
  if (!work.length || !prev || !prev.length) return null;
  const top = l => Math.max(...l.map(s => Number(s.weight) || 0)), n = Math.min(work.length, prev.length);
  const reps = l => l.slice(0, n).reduce((k, s) => k + (Number(s.reps) || 0), 0);
  const dw = top(work) - top(prev), dr = reps(work) - reps(prev);
  if (dw || dr) return dw ? lbDiff(dw) : repDiff(dr);
  const moved = d => work.filter((s, i) => setDiff(s, prev[i]).dir === d).length, up = moved(1), down = moved(-1);
  return up > down ? { dir: 1, text: `${plural(up, "set")} up` } : down > up ? { dir: -1, text: `${plural(down, "set")} down` } : { dir: 0, text: "Same" };
}

// How many working sets beat the same one last time, out of how many there were to beat,
// and how many came in under it
const beatOf = (work, prev) => { const dirs = work.filter((s, i) => prev[i]).map((s, i) => setDiff(s, prev[i]).dir); return [dirs.filter(d => d > 0).length, dirs.length, dirs.filter(d => d < 0).length]; };

// Everything worth knowing about each session, worked out in one pass from the
// first workout to the latest. Map of session id → { lifts, prs, beat, compared, back }:
//   lifts         [{ name, bw, best, diff }], the best set and how the lift compares with last time
//   prs           the records it broke
//   beat/compared how many sets beat the same set last time, out of how many
//   under         how many came in below it
//   back          weeks since any of its lifts were last done, if that's three or more
let FACTS = { history: null };
function factsFor(history) {
  if (FACTS.history === history && FACTS.bw === CURRENT_BW) return FACTS.byId;
  const byId = new Map(), seen = new Map();
  for (const w of [...history].sort((x, y) => x.startedAt - y.startedAt)) {
    const bwLb = w.bodyweight || CURRENT_BW;
    const out = { lifts: [], prs: [], beat: 0, compared: 0, under: 0, back: 0 };
    let gap = Infinity;
    for (const ex of w.exercises || []) {
      const bw = exIsBW(ex);
      const work = ex.sets.filter(s => s.done && !s.warmup && Number(s.reps) > 0);
      if (!work.length) continue;
      const best = bestSet(work, bw, bwLb), topE = setValue(best, bw, bwLb), topW = Math.max(...work.map(s => Number(s.weight) || 0));
      let L = seen.get(ex.name);
      if (L && isUnitJump(ex.name, L.lastE, topE, L.lastW, topW)) L = null; // new units, new start
      let pr = null;
      const order = { weight: 0, e1rm: 1, reps: 2 };
      for (const s of work) {
        const k = prKind(L && L.stats, s, bw, bwLb);
        if (k && (!pr || order[k] < order[pr.kind])) pr = { name: ex.name, bw, kind: k, weight: s.weight, reps: s.reps };
      }
      if (pr) out.prs.push(pr);
      if (L) {
        gap = Math.min(gap, w.startedAt - L.t);
        const [beat, of, under] = beatOf(work, L.lastWork);
        out.beat += beat;
        out.compared += of;
        out.under += under;
      }
      out.lifts.push({ name: ex.name, bw, best: { weight: best.weight, reps: best.reps }, diff: L ? liftDiff(work, L.lastWork) : null });
      const all = [...(L ? L.all : []), ...work.map(s => ({ w: Number(s.weight) || 0, r: Number(s.reps), e: e1rm(e1rmLoad(s, bw, bwLb), s.reps) }))];
      seen.set(ex.name, { t: w.startedAt, all, stats: statsOf(ex.name, all), lastE: topE, lastW: topW, lastWork: work });
    }
    if (gap >= COMEBACK_DAYS * 86400000 && gap < Infinity) out.back = Math.floor(gap / (7 * 86400000));
    byId.set(w.id, out);
  }
  FACTS = { history, bw: CURRENT_BW, byId };
  return byId;
}
const NO_FACTS = { lifts: [], prs: [], beat: 0, compared: 0, under: 0, back: 0 };
// "9 of 24 sets beat last time". After time off the weights are lighter on purpose, so say that instead.
const beatLine = f => (!f.compared ? "" : !f.beat && f.back ? `First time back on these lifts in ${f.back} weeks` : `${f.beat} of ${f.compared} sets beat last time`);

// A day's exercises as a workout would open them
function draftExercises(history, day) {
  return day.exercises.map(ex => ({
    name: ex.name, bw: !!ex.bw, targetSets: ex.sets, targetReps: ex.reps, rest: ex.rest,
    sets: buildSets(history, ex.name, ex.sets),
  }));
}
// Every lift of a day or an open workout: the top set last time, and the one to hit today
function dayPlan(history, exercises, now) {
  return exercises.map(e => {
    const bw = exIsBW(e), reps = e.targetReps || e.reps, open = Array.isArray(e.sets);
    const last = findLastSessionSets(history, e.name);
    const rec = recommendNextSet(history, e.name, reps, bw, now);
    return {
      name: e.name, bw, reps, rec,
      last: last ? bestSet(last.filter(s => !s.warmup), bw) : null,
      sets: open ? e.sets.length : e.sets, done: open ? e.sets.filter(s => s.done).length : 0,
      pr: !!rec && !rec.comeback && !!prKind(priorStats(history, e.name), rec, bw, CURRENT_BW),
    };
  });
}

// The best lifts to show off: name, then, now and % for every lift with a real trend
function gainsList(history) {
  const names = new Set();
  history.forEach(w => (w.exercises || []).forEach(e => names.add(e.name)));
  return Array.from(names).map(n => liftThenNow(history, n)).filter(g => g && g.pct > 0.5).sort((x, y) => y.pct - x.pct);
}

// A typical week lately against a typical week before that. Weeks off don't count,
// and neither does this week until it's over.
function workCompare(history) {
  const byId = factsFor(history), weeks = new Map(), now = mondayOf(Date.now()).getTime();
  for (const w of history) {
    const t = mondayOf(w.startedAt).getTime(), f = byId.get(w.id);
    if (t === now) continue;
    const k = weeks.get(t) || { t, n: 0, sets: 0, vol: 0, beat: 0, compared: 0 };
    k.n++; k.sets += workoutSets(w); k.vol += workoutVolume(w); k.beat += f.beat; k.compared += f.compared;
    weeks.set(t, k);
  }
  const list = Array.from(weeks.values()).sort((x, y) => y.t - x.t), size = Math.min(4, Math.floor(list.length / 2));
  if (!size) return null;
  const typical = l => {
    const sum = k => l.reduce((n, x) => n + x[k], 0);
    return { n: sum("n") / l.length, sets: sum("sets") / l.length, vol: sum("vol") / l.length, beat: sum("compared") ? (sum("beat") / sum("compared")) * 100 : null };
  };
  return { size, now: typical(list.slice(0, size)), before: typical(list.slice(size, 2 * size)) };
}

// All-time totals, and for workouts and pounds lifted: the last round number you passed,
// when you did, and the next one.  next: [{ to, left, was, at, lb }]
function milestones(history) {
  const list = [...history].sort((x, y) => x.startedAt - y.startedAt), sum = f => list.reduce((s, w) => s + f(w), 0);
  const road = (f, steps, lb) => {
    const total = sum(f), to = steps.find(x => x > total), was = steps[steps.indexOf(to) - 1] || 0;
    let run = 0;
    const hit = was ? list.find(w => (run += f(w)) >= was) : null;
    return to ? { to, left: to - total, was, at: hit && hit.startedAt, lb } : null;
  };
  return {
    n: list.length, vol: sum(workoutVolume), sets: sum(workoutSets), hours: Math.round(sum(sessionMs) / 3600000), since: list.length ? list[0].startedAt : 0,
    next: [road(() => 1, [10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000]), road(workoutVolume, [5e4, 1e5, 2.5e5, 5e5, 7.5e5, 1e6, 1.5e6, 2e6, 3e6, 5e6, 7.5e6, 1e7], true)].filter(Boolean),
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// MONTH BY MONTH
// ═══════════════════════════════════════════════════════════════════════════
const monthKey = t => { const d = new Date(t); return d.getFullYear() * 12 + d.getMonth(); };
const monthDate = k => new Date(Math.floor(k / 12), k % 12, 1);

// What went up in each month: a lift's best set by the end of it, against its best from
// before, or from its first session if that's the month it began. Biggest gain first.
//   Map of month → [{ name, bw, set, pct }]
let MONTHS = { history: null };
function monthGains(history) {
  if (MONTHS.history === history && MONTHS.bw === CURRENT_BW) return MONTHS.byMonth;
  const byMonth = new Map(), names = new Set(history.flatMap(w => (w.exercises || []).map(e => e.name)));
  for (const name of names) {
    let month = null, base = null, best = null, prev = null;
    const close = () => {
      if (best && best.e > base.e * 1.005) { if (!byMonth.has(month)) byMonth.set(month, []); byMonth.get(month).push({ name, bw: prev.bw, set: best, pct: (best.e / base.e - 1) * 100 }); }
    };
    for (const p of exerciseTimeSeries(history, name)) {
      if (!p.e1rm) continue;
      const k = monthKey(p.date), units = prev && isUnitJump(name, prev.e1rm, p.e1rm, prev.top, p.top);
      if (k !== month || units) { close(); month = k; if (units) best = null; base = best || p.best; }
      if (!best || p.best.e > best.e) best = p.best;
      prev = p;
    }
    close();
  }
  byMonth.forEach(l => l.sort((x, y) => y.pct - x.pct));
  MONTHS = { history, bw: CURRENT_BW, byMonth };
  return byMonth;
}
// ═══════════════════════════════════════════════════════════════════════════
// FEEL — haptics, screen slides, rolling numbers
// ═══════════════════════════════════════════════════════════════════════════
// The light tap you feel. An iPhone only gives it to a web page when a finger lands on the label
// of a switch, so a button meant to be felt carries one (Tick): clear, over its whole face, with
// the switch inside it hidden. Elsewhere it's a short buzz.
function haptic() { try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(8); } catch {} }
const CAN_TICK = typeof HTMLInputElement !== "undefined" && "switch" in HTMLInputElement.prototype;
const Tick = () => (CAN_TICK ? <label data-tick="" aria-hidden="true" style={{ position: "absolute", inset: 0, borderRadius: "inherit" }}><input type="checkbox" switch="" onClick={e => e.stopPropagation()} style={{ position: "absolute", visibility: "hidden" }} /></label> : null);
// For a press that takes its own button away: it's felt first, then it happens. `now` is
// anything that can't wait.
const felt = (fn, now) => (CAN_TICK ? () => { if (now) now(); setTimeout(fn, 0); } : fn);

// Rest is up: two soft notes. They play along with your music and stay quiet on silent.
// A phone only lets a page make sound after a tap, so logging a set gets it ready.
let SOUND = null, soundOff = 0;
function wakeSound() {
  clearTimeout(soundOff);
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx || SETTINGS.chime === false) return;
    if (navigator.audioSession) navigator.audioSession.type = "ambient";
    if (!SOUND || SOUND.state === "closed") SOUND = new Ctx();
    SOUND.resume().catch(() => {});
  } catch {}
}
const hush = () => { if (SOUND && SOUND.state === "running") SOUND.suspend().catch(() => {}); };
function chime() {
  try {
    if (!SOUND || SOUND.state !== "running" || SETTINGS.chime === false) return;
    const t0 = SOUND.currentTime + 0.02;
    [[659.25, 0], [987.77, 0.17]].forEach(([f, at]) => [[1, 0.3], [2, 0.05]].forEach(([k, loud]) => {
      const o = SOUND.createOscillator(), g = SOUND.createGain(), t = t0 + at;
      o.frequency.value = f * k;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(loud, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
      o.connect(g).connect(SOUND.destination);
      o.start(t);
      o.stop(t + 1.15);
    }));
    soundOff = setTimeout(hush, 1700); // nothing plays between sets, so it rests too
  } catch {}
}
const calmMotion = () => { try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };

// Every page scrolls in a box of its own (see .roll), so it gives at both ends wherever the
// app is running. Opened from the Home Screen the page itself scrolls instead: the phone
// does the same there, and a tap on the clock still goes to the top.
// On its side it's back to a box there too, since the page has been turned (.doc).
const INSTALLED = typeof navigator !== "undefined" && navigator.standalone === true;
const pageBox = () => ((!INSTALLED || TURN) && document.querySelector("[data-page]")) || document.scrollingElement || document.documentElement;
const pageY = () => Math.max(0, pageBox().scrollTop);
const pageTo = (y, smooth) => pageBox().scrollTo({ top: y, behavior: smooth ? "smooth" : "auto" });
const Page = ({ own, children }) => (own ? <div className="full">{children}</div> : <div data-page="" className={INSTALLED ? "doc" : "roll screen"}><div className={INSTALLED ? "full" : "fill"}>{children}</div></div>);

// Holds the app upright on the phone (see SIDEWAYS), and keeps your place on the page
function useUpright() {
  const [, redraw] = useState(0);
  useLayoutEffect(() => {
    const root = document.documentElement, timers = [];
    let kept = [], w = viewW();
    const keep = () => { if (!!TURN === sideways()) { const b = pageBox(); kept = [b, b.scrollTop]; } };
    // iOS can leave a web app's page sitting low after a turn. Writing the viewport tag again
    // makes it lay the page out afresh.
    const settle = () => {
      const m = document.querySelector('meta[name="viewport"]'), v = window.visualViewport;
      if (!m || !/viewport-fit/.test(m.content) || !(window.scrollY < 0 || (v && v.pageTop < 0) || root.clientHeight < window.innerHeight - 1)) return;
      const was = m.content;
      m.content = was.replace(/,?\s*viewport-fit=[a-z]+/, "");
      timers.push(setTimeout(() => { m.content = was; }, 50));
    };
    const turn = () => {
      const o = typeof window.orientation === "number" ? window.orientation : window.screen.orientation ? window.screen.orientation.angle : 90;
      const to = !sideways() ? 0 : o === -90 || o === 270 ? -90 : 90;
      if (to === TURN) return;
      const b = pageBox(), y = kept[0] === b ? kept[1] : b.scrollTop, moves = INSTALLED && !to !== !TURN; // something else scrolls now
      TURN = to;
      if (to) root.dataset.turn = to; else delete root.dataset.turn;
      if (moves) pageTo(y);
      if (viewW() !== w) { w = viewW(); redraw(n => n + 1); }
      window.dispatchEvent(new Event("resize")); // whatever measured itself mid-turn measures again
      [80, 400, 1100].forEach(ms => timers.push(setTimeout(settle, ms)));
    };
    turn();
    const mq = window.matchMedia ? window.matchMedia(SIDEWAYS) : null;
    window.addEventListener("scroll", keep, { capture: true, passive: true });
    window.addEventListener("resize", turn);
    window.addEventListener("orientationchange", turn);
    if (mq && mq.addEventListener) mq.addEventListener("change", turn);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("scroll", keep, true);
      window.removeEventListener("resize", turn);
      window.removeEventListener("orientationchange", turn);
      if (mq && mq.removeEventListener) mq.removeEventListener("change", turn);
    };
  }, []);
}

// The phone's own scrolling doesn't follow a page that's been turned, so on its side this
// stands in for it: the same drag, the same coasting, and the same give at the ends.
function useSideScroll() {
  useEffect(() => {
    const AXIS = { y: ["overflowY", "scrollHeight", "clientHeight", "scrollTop"], x: ["overflowX", "scrollWidth", "clientWidth", "scrollLeft"] };
    let d = null, on = null, raf = 0; // a finger down, what's being scrolled, and its coasting
    const longest = (b, k) => b[AXIS[k][1]] - b[AXIS[k][2]];
    const find = (el, k) => {
      for (; el && el.parentElement; el = el.parentElement) {
        const s = getComputedStyle(el);
        if (/auto|scroll/.test(s[AXIS[k][0]]) && longest(el, k) > 1) return el;
        if (s.position === "fixed") return null; // it isn't on the page behind it
      }
      return null;
    };
    // Past an end, room opens up there
    const put = v => {
      const { b, k, max } = on, first = b.firstElementChild, last = b.lastElementChild;
      on.at = v;
      if (k === "y") { first.style.marginTop = v < 0 ? `${-v}px` : ""; last.style.marginBottom = v > max ? `${v - max}px` : ""; }
      b[AXIS[k][3]] = k === "y" ? Math.max(0, v) : Math.max(0, Math.min(max, v));
    };
    const over = () => { if (!on) return; if (on.snap) on.b.style.scrollSnapType = on.snap; put(Math.max(0, Math.min(on.max, on.at))); on = null; };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };
    const run = step => { // until step says it's done, or hands over to something else
      let last = performance.now();
      const f = now => {
        const next = step(Math.min(34, now - last));
        last = now;
        if (next === true) { raf = requestAnimationFrame(f); return; }
        raf = 0;
        if (next) next(); else over();
      };
      raf = requestAnimationFrame(f);
    };
    // Springs to `to`, carrying the speed it had
    const spring = (to, v) => {
      let x = on.at - to, t = 0;
      const x0 = x, w = 1 / 85;
      run(dt => { t += dt; x = (x0 + (v + w * x0) * t) * Math.exp(-w * t); put(to + x); return Math.abs(x) > 0.4 || t < 60; });
    };
    const coast = v => run(dt => {
      const x = on.at + v * dt;
      if (x < 0 || x > on.max) { const to = x < 0 ? 0 : on.max; put(to); return () => spring(to, v * 0.7); }
      put(x);
      v *= Math.pow(0.998, dt);
      return Math.abs(v) > 0.02;
    });

    const start = e => {
      if (!TURN || e.touches.length !== 1) { d = null; return; }
      const f = finger(e.touches[0]), caught = !!raf;
      if (raf) { stop(); over(); }
      d = { x: f.x, y: f.y, el: e.target, caught, k: null, v: 0, last: 0, t: performance.now() };
    };
    const move = e => {
      if (!d) return;
      if (e.defaultPrevented || rowSliding || !TURN) { d = null; return; } // something else has it
      const f = finger(e.touches[0]), now = performance.now();
      if (!d.k) {
        const dx = f.x - d.x, dy = f.y - d.y;
        if (Math.hypot(dx, dy) < 8) return;
        const k = Math.abs(dy) >= Math.abs(dx) ? "y" : "x", b = d.el.closest("[data-grip]") ? null : find(d.el, k);
        if (!b) { d = null; return; }
        d.k = k;
        d.last = f[k];
        on = { b, k, max: longest(b, k), at: b[AXIS[k][3]], snap: k === "x" ? b.style.scrollSnapType : "" };
        if (on.snap) b.style.scrollSnapType = "none";
        d.from = on.at + f[k];
        // To what's under the finger, this ends the touch
        d.el.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, isPrimary: true, pointerType: "touch" }));
        document.documentElement.dataset.sliding = "";
      }
      if (e.cancelable) e.preventDefault();
      const to = d.from - f[d.k];
      put(to < 0 ? give(to) : to > on.max ? on.max + give(to - on.max) : to);
      d.v = d.v * 0.4 + ((d.last - f[d.k]) / Math.max(1, now - d.t)) * 0.6; // px/ms
      d.last = f[d.k];
      d.t = now;
    };
    const end = e => {
      const was = d;
      d = null;
      if (!was) return;
      if (!was.k) {
        if (!was.caught || e.type !== "touchend") return;
        // A touch that catches it doesn't press what's underneath
        const eat = ev => { ev.stopPropagation(); ev.preventDefault(); };
        window.addEventListener("click", eat, { capture: true, once: true });
        setTimeout(() => window.removeEventListener("click", eat, true), 400);
        return;
      }
      delete document.documentElement.dataset.sliding;
      const v = performance.now() - was.t > 80 ? 0 : was.v;
      if (on.at < 0 || on.at > on.max) { spring(on.at < 0 ? 0 : on.max, v * 0.3); return; }
      if (!on.snap) { if (Math.abs(v) > 0.05) coast(v); else over(); return; }
      const pad = parseFloat(getComputedStyle(on.b).scrollPaddingLeft) || 0, goal = on.at + v * 260; // rests with a card at the edge
      const stops = [...on.b.children].map(x => Math.max(0, Math.min(on.max, x.offsetLeft - on.b.offsetLeft - pad)));
      spring(stops.reduce((a, s) => (Math.abs(s - goal) < Math.abs(a - goal) ? s : a), stops[0] || 0), v);
    };
    window.addEventListener("touchstart", start, { passive: true });
    window.addEventListener("touchmove", move, { passive: false });
    window.addEventListener("touchend", end);
    window.addEventListener("touchcancel", end);
    return () => { stop(); window.removeEventListener("touchstart", start); window.removeEventListener("touchmove", move); window.removeEventListener("touchend", end); window.removeEventListener("touchcancel", end); };
  }, []);
}

// How far something gives when it's pulled past its end: less the further you go, by the
// same rule the phone uses
const give = (d, room = viewH()) => Math.sign(d) * room * (1 - 1 / ((Math.abs(d) * 0.55) / room + 1));
const SPRING = "cubic-bezier(0.2, 0.9, 0.25, 1)"; // letting go of it

// Lets a panel be pulled from anywhere on it. Down, it follows your finger, and far enough
// or with a flick it goes away. Up, it gives and springs back. A list in it scrolls first.
function usePull(panel, onAway, far = 110) {
  const away = useRef(onAway);
  away.current = onAway;
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    el.dataset.pull = "";
    let d = null, y = 0, ease = "", t = 0;
    const put = v => { y = v; el.style.transform = `translateY(${v}px)`; };
    const start = e => {
      const f = finger(e.touches[0]), l = e.target.closest(".roll");
      d = e.touches.length === 1 ? { x: f.x, y: f.y, from: f.y, list: el.contains(l) ? l : null, on: false, v: 0, last: f.y, at: performance.now() } : null;
    };
    const move = e => {
      if (!d) return;
      const f = finger(e.touches[0]), dx = f.x - d.x, dy = f.y - d.y, now = performance.now();
      if (!d.on) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        const l = d.list, long = l && l.scrollHeight - l.clientHeight > 2;
        if (!e.cancelable || rowSliding || Math.abs(dx) >= Math.abs(dy) || (long && (dy < 0 || l.scrollTop > 1))) { d = null; return; }
        d.on = true;
        d.y = f.y;
        clearTimeout(t);
        if (!ease) ease = el.style.transition || "none";
        Object.assign(el.style, { animation: "none", transition: "none" });
      }
      e.preventDefault();
      d.v = d.v * 0.5 + ((f.y - d.last) / Math.max(1, now - d.at)) * 0.5; // smoothed px/ms
      d.last = f.y;
      d.at = now;
      const by = f.y - d.y;
      put(by > 0 ? by : give(by));
    };
    const end = () => {
      const was = d;
      d = null;
      if (!was || !was.on) return;
      const v = performance.now() - was.at > 80 ? 0 : was.v, back = () => { el.style.transition = ease === "none" ? "" : ease; ease = ""; };
      if ((y > far && v > -0.15) || (v > 0.55 && was.last - was.from > 24)) { back(); away.current(); return; }
      el.style.transition = `transform 440ms ${SPRING}`;
      put(0);
      t = setTimeout(back, 450);
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => { clearTimeout(t); el.removeEventListener("touchstart", start); el.removeEventListener("touchmove", move); el.removeEventListener("touchend", end); el.removeEventListener("touchcancel", end); };
  }, []);
}
const Pulled = ({ box, onAway, ...rest }) => { usePull(box, onAway, 60); return <div ref={box} {...rest} />; };

// Slides between screens like a native app ("push" deeper, "pop" back, "down" to put a
// finished page away), landing at scroll position y. Browsers without view transitions just switch.
// App calls slide.commit once the new screen is in the page.
function slide(dir, fn, y = 0) {
  const swap = () => new Promise(res => {
    const finish = () => {
      if (slide.commit !== finish) { res(); return; }
      slide.commit = null;
      pageTo(y);
      res();
    };
    slide.commit = finish;
    setTimeout(finish, 250); // never leave the screen frozen
    fn();
  });
  if (!document.startViewTransition || calmMotion() || TURN) { swap(); return; }
  const root = document.documentElement;
  root.dataset.nav = dir;
  try {
    const t = document.startViewTransition(swap);
    const done = () => { if (slide.cur === t) delete root.dataset.nav; };
    slide.cur = t;
    t.ready.catch(() => {});
    t.updateCallbackDone.catch(() => {});
    t.finished.then(done, done);
  } catch { delete root.dataset.nav; swap(); }
}

// State that's still there when you leave a screen and come back
const KEPT = new Map();
function useKept(key, init) {
  const [v, set] = useState(() => (KEPT.has(key) ? KEPT.get(key) : typeof init === "function" ? init() : init));
  return [v, x => { KEPT.set(key, x); set(x); }];
}

// Rolls from the last value shown to the new one, so a number only moves when it changed
const ROLLED = new Map();
function CountUp({ id, value, format = v => Math.round(v), ms = 900 }) {
  const [v, setV] = useState(() => (calmMotion() ? value : ROLLED.has(id) ? ROLLED.get(id) : 0));
  useEffect(() => {
    const from = ROLLED.has(id) ? ROLLED.get(id) : 0;
    ROLLED.set(id, value);
    if (from === value || calmMotion()) { setV(value); return; }
    let raf;
    const t0 = performance.now();
    const tick = now => {
      const p = Math.min(1, Math.max(0, (now - t0) / ms));
      setV(p === 1 ? value : from + (value - from) * (1 - Math.pow(1 - p, 4)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [id, value]);
  return <>{format(v)}</>;
}


// True once an element has come into view, so its numbers roll when you get to them
function useSeen() {
  const ref = useRef(null), [seen, setSeen] = useState(() => calmMotion() || typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (seen || !ref.current) return;
    const io = new IntersectionObserver(l => { if (l.some(e => e.isIntersecting)) { setSeen(true); io.disconnect(); } }, { threshold: 0.35 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return [ref, seen];
}


// ═══════════════════════════════════════════════════════════════════════════
// CHART MATHS
// ═══════════════════════════════════════════════════════════════════════════
function niceTicks(lo, hi, n = 3) {
  const raw = (hi - lo) / n || 1;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) || raw;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}
// Smooth curve that never overshoots the points (monotone cubic)
function curvePath(P) {
  const n = P.length;
  if (n < 3) return P.map((p, i) => `${i ? "L" : "M"}${p[0]} ${p[1]}`).join(" ");
  const m = [], d = [];
  for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / Math.max(1e-6, P[i + 1][0] - P[i][0]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  let s = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (P[i + 1][0] - P[i][0]) / 3;
    s += ` C${(P[i][0] + h).toFixed(1)} ${(P[i][1] + m[i] * h).toFixed(1)} ${(P[i + 1][0] - h).toFixed(1)} ${(P[i + 1][1] - m[i + 1] * h).toFixed(1)} ${P[i + 1][0].toFixed(1)} ${P[i + 1][1].toFixed(1)}`;
  }
  return s;
}
// ═══════════════════════════════════════════════════════════════════════════
// PARTS — the pieces every screen is built from
// ═══════════════════════════════════════════════════════════════════════════
const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
const center = { display: "flex", alignItems: "center", justifyContent: "center" };
const cap = s => s.replace(/^./, ch => ch.toUpperCase());
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;

// Sheets slide away when closed, and can be pulled down from anywhere on them.
// The page behind stays put while any sheet is open.
let sheetsOpen = 0;
function useStillPage() {
  useEffect(() => {
    const s = document.documentElement.style;
    sheetsOpen++;
    s.overflow = "hidden";
    return () => { sheetsOpen--; if (!sheetsOpen) s.overflow = ""; };
  }, []);
}
function useSheet(onClose) {
  useStillPage();
  const panel = useRef(null), back = useRef(null), closing = useRef(false);
  const close = then => { // `then` runs once it's out of the way
    if (closing.current) return;
    closing.current = true;
    const gone = () => { onClose(); if (typeof then === "function") then(); };
    if (!panel.current) { gone(); return; }
    Object.assign(panel.current.style, { animation: "none", transition: "transform 220ms cubic-bezier(0.4, 0, 1, 1)", transform: "translateY(112%)" });
    if (back.current) Object.assign(back.current.style, { transition: "opacity 220ms ease", opacity: "0" });
    setTimeout(gone, 200);
  };
  usePull(panel, close);
  useEffect(() => {
    const onKey = e => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return { panel, back, close };
}
const Grabber = ({ color = c.line }) => <div aria-hidden="true" style={{ width: 38, height: 5, borderRadius: 3, background: color, margin: "0 auto" }} />;

// A sheet for reading and picking. The children can be a function, to be given the way to
// close it.
function Sheet({ title, sub, onClose, children, z = 900, still, flush }) {
  const s = useSheet(onClose), list = useRef(null);
  // When it all fits there's nothing for the phone to scroll, so the sheet moves as one
  useEffect(() => {
    const el = list.current, f = () => { el.style.touchAction = el.scrollHeight - el.clientHeight > 2 ? "auto" : "none"; };
    f();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(f);
    ro.observe(el);
    ro.observe(el.firstChild);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={s.back} className={still ? undefined : "fade"} onClick={s.close} style={{ position: "fixed", inset: 0, zIndex: z, background: "rgba(12,14,17,0.42)", display: "flex", alignItems: "flex-end", touchAction: "none" }}>
      <div
        ref={s.panel} role="dialog" aria-modal="true" aria-label={title} className={`sheet-up${still ? " no-enter" : ""}`} onClick={e => e.stopPropagation()}
        style={{ position: "relative", width: "100%", maxWidth: 480, margin: "0 auto", maxHeight: `min(calc(var(--tall) * 0.92), calc(var(--tall) - ${barTop}))`, display: "flex", flexDirection: "column", overflow: "hidden", background: c.bg, borderRadius: "30px 30px 0 0", boxShadow: `var(--sheet), 0 200px 0 ${c.bg}`, touchAction: "none" }}
      >
        <div style={{ flexShrink: 0, paddingTop: 9 }}>
          <Grabber />
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "10px 16px 14px 22px" }}>
            <div style={{ minWidth: 0 }}>
              <h2 className="clip" style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" }}>{title}</h2>
              {sub ? <div style={{ fontSize: 14, color: c.ink3, marginTop: 2, lineHeight: 1.4 }}>{sub}</div> : null}
            </div>
            <RoundBtn label="Close" onClick={s.close} size={36} lift><X size={18} strokeWidth={2.6} /></RoundBtn>
          </div>
        </div>
        <div ref={list} className="roll"><div style={{ display: "flow-root", padding: `0 ${flush ? 0 : 16}px calc(var(--in-bottom) + 22px)` }}>{typeof children === "function" ? children(s.close) : children}</div></div>
      </div>
    </div>
  );
}

// Menus and confirmations. `plain` is a menu of equal choices; otherwise the
// first normal action is the primary one. Cancel is always a quiet last row.
function Menu({ title, message, actions, onDismiss, plain, tone = PROG }) {
  const s = useSheet(onDismiss);
  const main = actions.filter(x => x.variant !== "cancel"), cancel = actions.find(x => x.variant === "cancel");
  const primary = main.findIndex(x => x.variant !== "danger");
  return (
    <div ref={s.back} className="fade" onClick={s.close} style={{ position: "fixed", inset: 0, zIndex: 999, background: "rgba(12,14,17,0.42)", display: "flex", alignItems: "flex-end", justifyContent: "center", padding: "0 10px calc(var(--in-bottom) + 10px)", touchAction: "none" }}>
      <div ref={s.panel} role="dialog" aria-modal="true" aria-label={title || "Options"} className="sheet-up" onClick={e => e.stopPropagation()} style={{ width: "100%", maxWidth: 460, background: c.surface, borderRadius: 30, boxShadow: "var(--sheet)", padding: "9px 12px 12px", touchAction: "none" }}>
        <div style={{ padding: "0 10px 14px" }}>
          <Grabber />
          {title ? <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em", marginTop: 16 }}>{title}</div> : null}
          {message ? <div style={{ fontSize: 15, color: c.ink2, marginTop: 5, lineHeight: 1.45 }}>{message}</div> : null}
        </div>
        {plain ? (
          <div style={{ borderRadius: 20, background: c.sunken, overflow: "hidden" }}>
            {main.map((x, i) => {
              const Icon = x.icon;
              return (
                <button key={i} onClick={x.fn} aria-pressed={x.on === undefined ? undefined : x.on} className="tap" style={{ position: "relative", width: "100%", minHeight: 54, display: "flex", alignItems: "center", gap: 14, padding: "8px 16px", fontSize: 16, fontWeight: 550, color: x.variant === "danger" ? c.danger : c.ink, borderTop: i ? `1px solid ${c.line}` : "none" }}>
                  {x.dot ? <DayDot day={x.dot} /> : Icon ? <Icon size={20} strokeWidth={2} style={{ flexShrink: 0, opacity: 0.8 }} /> : null}
                  <span style={{ flex: 1 }}>{x.label}</span>
                  {x.value ? <span style={{ color: c.ink3 }}>{x.value}</span> : null}
                  {x.on !== undefined ? <Switch on={x.on} /> : null}
                  {x.on !== undefined || x.value ? <Tick /> : null}
                </button>
              );
            })}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {main.map((x, i) => <Btn key={i} onClick={x.fn} kind={x.variant === "danger" ? "danger" : i === primary ? "solid" : "soft"} tone={tone}>{x.label}</Btn>)}
          </div>
        )}
        {cancel ? <Btn kind="plain" onClick={s.close} style={{ marginTop: 4, height: 50 }}>{cancel.label}</Btn> : null}
      </div>
    </div>
  );
}

// Says what just happened, with a way back, then goes by itself. `up` is how far above the
// bottom of the screen it sits.
function Toast({ text, undo, up, onClose }) {
  const [out, setOut] = useState(false);
  useEffect(() => { const t = setTimeout(() => setOut(true), 7000); return () => clearTimeout(t); }, []);
  useEffect(() => { if (!out) return; const t = setTimeout(onClose, 200); return () => clearTimeout(t); }, [out]);
  return (
    <div role="status" style={{ position: "fixed", zIndex: 960, left: 0, right: 0, bottom: `calc(var(--in-bottom) + ${up}px)`, display: "flex", justifyContent: "center", padding: "0 16px", pointerEvents: "none", transition: `bottom 260ms ${EASE}` }}>
      <div className="rise" style={{ pointerEvents: out ? "none" : "auto", display: "flex", alignItems: "center", gap: 14, minWidth: 0, height: 52, padding: "0 6px 0 20px", borderRadius: 99, background: "var(--pop)", boxShadow: "var(--float)", fontSize: 16, fontWeight: 600, opacity: out ? 0 : 1, transform: out ? "translateY(10px)" : "none", transition: "opacity 180ms ease, transform 180ms ease" }}>
        <span className="clip">{text}</span>
        <button onClick={() => { haptic(); undo(); setOut(true); }} className="tap" style={{ height: 40, padding: "0 18px", borderRadius: 99, background: c.sunken, fontWeight: 650, flexShrink: 0 }}>Undo</button>
      </div>
    </div>
  );
}

// `tone` sits on a colored tile, `lift` on the page itself
function RoundBtn({ label, onClick, children, tone, lift, tick, size = 40, style, ...rest }) {
  return (
    <button onClick={onClick} aria-label={label} title={label} className="tap" {...rest} style={{ ...center, position: "relative", width: size, height: size, borderRadius: 99, flexShrink: 0, background: tone ? a(tone.on, 15) : lift ? c.surface : c.sunken, color: tone ? tone.on : c.ink, boxShadow: lift ? "var(--lift)" : "none", ...style }}>
      <span aria-hidden="true" style={{ position: "absolute", inset: Math.min(0, (size - 44) / 2) }} />
      {children}
      {tick ? <Tick /> : null}
    </button>
  );
}

// solid: the one main action. onPanel: the same, sitting on a colored tile.
function Btn({ kind = "soft", tone = PROG, onClick, disabled, children, style, label, size = "l" }) {
  const look = {
    solid: { background: tone.color, color: tone.on },
    onPanel: { background: "#fff", color: tone.deep },
    ghostPanel: { background: a(tone.on, 15), color: tone.on },
    soft: { background: c.sunken, color: c.ink },
    card: { background: c.surface, color: c.ink, boxShadow: "var(--lift)" },
    danger: { background: a(c.danger, 11), color: c.danger },
    plain: { color: c.ink2 },
  }[kind];
  return (
    <button onClick={onClick} disabled={disabled} aria-label={label} className="tap" style={{ ...center, position: "relative", gap: 8, width: size === "s" ? "auto" : "100%", height: size === "l" ? 54 : size === "m" ? 48 : 40, padding: size === "s" ? "0 16px" : "0 14px", borderRadius: size === "s" ? 99 : 18, fontSize: size === "l" ? 17 : 15, fontWeight: 650, letterSpacing: "-0.01em", ...look, ...(disabled ? { background: c.sunken, color: c.ink4 } : null), ...style }}>{children}{disabled ? null : <Tick />}</button>
  );
}

function Segmented({ options, value, onChange, style, tone, tall }) {
  const i = Math.max(0, options.findIndex(o => o.value === value));
  return (
    <div style={{ position: "relative", display: "flex", background: tone ? a(tone.on, 14) : c.sunken, borderRadius: 14, padding: 3, ...style }}>
      <div aria-hidden="true" style={{ position: "absolute", top: 3, bottom: 3, left: 3, width: `calc((100% - 6px) / ${options.length})`, borderRadius: tall ? 15 : 11, background: tone ? a(tone.on, 22) : "var(--thumb)", boxShadow: tone ? "none" : "0 1px 3px rgba(0,0,0,0.12)", transform: `translateX(${i * 100}%)`, transition: `transform 320ms ${EASE}` }} />
      {options.map(o => (
        <button key={o.value} onClick={() => { if (o.value !== value) haptic(); onChange(o.value); }} aria-pressed={value === o.value} className="tap" style={{ ...center, gap: 7, position: "relative", flex: 1, minWidth: 0, height: tall ? 48 : 36, fontSize: 14, fontWeight: 650, whiteSpace: "nowrap", color: tone ? tone.on : value === o.value ? c.ink : c.ink3, opacity: tone && value !== o.value ? 0.78 : 1 }}>{o.icon ? <o.icon size={17} strokeWidth={2.2} /> : null}{o.label}<Tick /></button>
      ))}
    </div>
  );
}

// A small set of choices in a row (filters, ranges). Each carries its own color.
function Chips({ options, value, onChange, style, height = 38, label }) {
  return (
    <div role="group" aria-label={label} style={{ display: "flex", gap: 6, ...style }}>
      {options.map(o => {
        const on = o.value === value;
        return (
          <button key={o.value} onClick={() => { if (!on) haptic(); onChange(o.value); }} aria-pressed={on} className="tap" style={{ position: "relative", height, padding: "0 15px", borderRadius: 99, fontSize: 14, fontWeight: 650, whiteSpace: "nowrap", background: on ? (o.tone ? o.tone.color : c.ink2) : c.surface, color: on ? (o.tone ? o.tone.on : c.bg) : c.ink2, boxShadow: on ? "none" : "var(--lift)", transition: "background 180ms ease, color 180ms ease" }}>{o.label}<Tick /></button>
        );
      })}
    </div>
  );
}

const Switch = ({ on }) => (
  <span aria-hidden="true" style={{ width: 50, height: 30, borderRadius: 99, padding: 2, flexShrink: 0, background: on ? c.good : c.ink4, transition: "background 180ms ease" }}>
    <span style={{ display: "block", width: 26, height: 26, borderRadius: 99, background: "#fff", boxShadow: "0 1px 3px rgba(0,0,0,0.25)", transform: on ? "translateX(20px)" : "none", transition: `transform 220ms ${EASE}` }} />
  </span>
);

const H2 = ({ children, aside, onAside, style }) => (
  <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, margin: "34px 20px 12px", ...style }}>
    <h2 style={{ fontSize: 21, fontWeight: 700, letterSpacing: "-0.022em" }}>{children}</h2>
    {aside ? (onAside
      ? <button onClick={onAside} className="tap" style={{ fontSize: 15, fontWeight: 600, color: c.good, padding: "8px 0", margin: "-8px 0" }}>{aside}</button>
      : <span className="num" style={{ fontSize: 14, color: c.ink3, textAlign: "right" }}>{aside}</span>) : null}
  </div>
);
const Foot = ({ children, style }) => <p style={{ fontSize: 13, color: c.ink3, lineHeight: 1.45, margin: "10px 20px 0", textWrap: "balance", ...style }}>{children}</p>;

// One line in a grouped list
function Row({ icon: Icon, lead, title, sub, value, onClick, chevron = !!onClick, first, children, danger, style, label, tick }) {
  const inner = (
    <>
      {Icon ? <Icon size={21} strokeWidth={2} color={danger ? c.danger : c.ink3} style={{ flexShrink: 0 }} /> : lead || null}
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="clip" style={{ display: "block", fontSize: 16, fontWeight: 600, letterSpacing: "-0.01em", color: danger ? c.danger : "inherit" }}>{title}</span>
        {sub ? <span style={{ display: "block", fontSize: 14, color: c.ink3, marginTop: 1, lineHeight: 1.4 }}>{sub}</span> : null}
      </span>
      {value !== undefined ? <span className="num" style={{ fontSize: 15, color: c.ink3, flexShrink: 0 }}>{value}</span> : null}
      {children}
      {chevron ? <ChevronRight size={18} strokeWidth={2.2} color={c.ink4} style={{ flexShrink: 0, marginRight: -4 }} /> : null}
      {tick ? <Tick /> : null}
    </>
  );
  const css = { position: "relative", width: "100%", display: "flex", alignItems: "center", gap: 14, minHeight: 58, padding: "10px 16px", borderTop: first ? "none" : `1px solid ${c.hair}`, ...style };
  return onClick ? <button onClick={onClick} aria-label={label} className="tap" style={css}>{inner}</button> : <div style={css}>{inner}</div>;
}

function Stepper({ value, onChange, min, max, label }) {
  const b = on => ({ ...center, position: "relative", width: 44, height: 40, color: on ? c.ink : c.ink4 });
  return (
    <div style={{ display: "flex", alignItems: "center", background: c.sunken, borderRadius: 13, flexShrink: 0 }}>
      <button onClick={() => { haptic(); onChange(value - 1); }} disabled={value <= min} aria-label={`Lower ${label}`} className="tap" style={b(value > min)}><Minus size={18} strokeWidth={2.6} />{value > min ? <Tick /> : null}</button>
      <span className="num" style={{ minWidth: 24, textAlign: "center", fontSize: 17, fontWeight: 700 }}>{value}</span>
      <button onClick={() => { haptic(); onChange(value + 1); }} disabled={value >= max} aria-label={`Raise ${label}`} className="tap" style={b(value < max)}><Plus size={18} strokeWidth={2.6} />{value < max ? <Tick /> : null}</button>
    </div>
  );
}

const FIELD = { height: 46, padding: "0 14px", borderRadius: 14, border: "none", background: c.sunken, fontSize: 17, fontWeight: 600, width: "100%" };

function Empty({ title, sub, action, tone = PROG }) {
  return (
    <div className="card" style={{ margin: "0 16px", padding: "34px 24px 26px", textAlign: "center" }}>
      <p style={{ fontWeight: 700, fontSize: 19, letterSpacing: "-0.02em" }}>{title}</p>
      {sub ? <p style={{ margin: "6px auto 0", fontSize: 15, color: c.ink2, lineHeight: 1.45, maxWidth: 290 }}>{sub}</p> : null}
      {action ? <Btn kind="solid" tone={tone} onClick={action.fn} style={{ marginTop: 20 }}>{action.label}</Btn> : null}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// PAGE FURNITURE — the header of each screen, and the color tile under it
// ═══════════════════════════════════════════════════════════════════════════
const BAR_H = 52;

// The solid color tile: a day, or your progress. The same shape at every size.
const Tile = ({ tone, children, style }) => <section style={{ display: "flow-root", margin: "0 16px", padding: 20, borderRadius: 30, overflow: "hidden", background: tone.color, color: tone.on, ...style }}>{children}</section>;

// A day's name set big, the same size for all three, with room under it for the g in Legs
const DayName = ({ day, size, tag: Tag = "h1", style }) => <Tag className="d" style={{ fontSize: size, lineHeight: 1, letterSpacing: "-0.015em", marginLeft: "-0.045em", ...style }}>{day.label}</Tag>;

// The top of a tab: its name, and room for a control on the right
const PageHead = ({ title, sub, size = 32, children }) => (
  <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: `calc(${barTop} + 2px) 16px 14px 20px` }}>
    <div style={{ minWidth: 0 }}>
      <h1 className="clip" style={{ fontSize: size, fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1.2 }}>{title}</h1>
      {sub ? <div style={{ fontSize: 15, color: c.ink3, marginTop: 1 }}>{sub}</div> : null}
    </div>
    {children}
  </header>
);

function usePast(y) {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const f = () => { if (!SWIPE_LIFTED) setPast(pageY() > y); }, how = { capture: true, passive: true };
    f();
    window.addEventListener("scroll", f, how);
    return () => window.removeEventListener("scroll", f, how);
  }, [y]);
  return past;
}
// Back button and actions for screens you push into. It fills in as soon as the page starts
// to slide under it, and its title fades in once the big one on the page has scrolled away.
function TopBar({ title, onBack, back = "Back", right, at = 90 }) {
  const past = usePast(4), named = usePast(at);
  return (
    <div style={{ position: "sticky", top: 0, zIndex: 60, paddingTop: barTop, background: past ? a(c.bg, 92) : "transparent", backdropFilter: past ? "blur(22px) saturate(1.6)" : "none", WebkitBackdropFilter: past ? "blur(22px) saturate(1.6)" : "none", boxShadow: past ? `0 1px 0 ${c.hair}` : "none" }}>
      <div style={{ height: BAR_H, display: "flex", alignItems: "center", gap: 8, padding: "0 16px 8px" }}>
        <RoundBtn label={back} onClick={onBack} lift><ChevronLeft size={24} strokeWidth={2.4} style={{ marginLeft: -2 }} /></RoundBtn>
        <span className="clip" style={{ flex: 1, textAlign: "center", fontSize: 17, fontWeight: 650, letterSpacing: "-0.01em", opacity: named ? 1 : 0, transform: named ? "none" : "translateY(6px)", transition: "opacity 180ms ease, transform 180ms ease" }}>{title}</span>
        {right || <span style={{ width: 40 }} />}
      </div>
    </div>
  );
}
// Keeps the clock and battery readable once a tab has scrolled
function StatusScrim() {
  const past = usePast(24);
  return <div aria-hidden="true" style={{ position: "fixed", top: 0, left: 0, right: 0, height: "var(--in-top)", zIndex: 80, background: a(c.bg, 78), backdropFilter: "blur(18px)", WebkitBackdropFilter: "blur(18px)", opacity: past ? 1 : 0, transition: "opacity 180ms ease", pointerEvents: "none" }} />;
}

// The room inside an element, kept up to date
function useRoom() {
  const ref = useRef(null), [room, setRoom] = useState(null);
  useLayoutEffect(() => {
    const read = () => { const e = ref.current; if (e) setRoom({ w: e.clientWidth, h: e.clientHeight }); };
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  return [ref, room];
}
// How wide words are in the big face, in ems
let PEN = null;
const emsWide = t => {
  try { PEN = PEN || document.createElement("canvas").getContext("2d"); PEN.font = `900 100px ${FONT_NUM}`; return PEN.measureText(t).width / 100; } catch { return emsOf(t) * 1.05; }
};

// How wide words are in the everyday face, in px
const textWide = (t, size, weight) => {
  try { PEN = PEN || document.createElement("canvas").getContext("2d"); PEN.font = `${weight} ${size}px ${FONT_UI}`; return PEN.measureText(t).width; } catch { return t.length * size * 0.56; }
};

// Text set as big as the space allows, up to max
function FitText({ children, max, min = 28, style, className = "d", tag: Tag = "div" }) {
  const box = useRef(null), txt = useRef(null);
  const [size, setSize] = useState(max);
  const now = useRef(max);
  const fit = () => {
    if (!box.current || !txt.current) return;
    const w = boxOf(txt.current).width, room = box.current.clientWidth;
    if (!w || !room) return;
    const n = Math.max(min, Math.min(max, Math.floor((now.current * room) / w)));
    if (Math.abs(n - now.current) > 1.5) { now.current = n; setSize(n); }
  };
  useLayoutEffect(fit, [children]);
  useEffect(() => {
    let live = true;
    const refit = () => live && fit();
    try { document.fonts.ready.then(refit); document.fonts.addEventListener("loadingdone", refit); } catch {}
    window.addEventListener("resize", refit);
    return () => { live = false; window.removeEventListener("resize", refit); try { document.fonts.removeEventListener("loadingdone", refit); } catch {} };
  }, []);
  return <Tag ref={box} className={className} style={{ overflow: "visible", whiteSpace: "nowrap", fontSize: size, ...style }}><span ref={txt} style={{ display: "inline-block" }}>{children}</span></Tag>;
}

function Spark({ values, color, width = 72, height = 28, dot = true, fill }) {
  if (!values || values.length < 2) return <div style={{ width, height, flexShrink: 0 }} />;
  // Never zoomed in past 6%, so a small change looks small
  const min = Math.min(...values), max = Math.max(...values), span = Math.max(max - min, max * 0.06) || 1, lo = (min + max - span) / 2;
  const P = values.map((v, i) => [3 + (i / (values.length - 1)) * (width - 8), height - 4 - ((v - lo) / span) * (height - 9)]);
  const d = curvePath(P), e = P[P.length - 1];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" style={{ flexShrink: 0, overflow: "visible", display: "block" }}>
      {fill ? <path d={`${d} L${e[0]} ${height} L${P[0][0]} ${height} Z`} fill={color} opacity="0.12" /> : null}
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {dot ? <circle cx={e[0]} cy={e[1]} r="3.6" fill={color} /> : null}
    </svg>
  );
}

const DayDot = ({ day, size = 14 }) => <span aria-hidden="true" style={{ width: size, height: size, borderRadius: 99, background: day.color, flexShrink: 0 }} />;

// "130 × 5". The weight leads and the reps follow a size down (`plain` keeps them the
// same). In a column, `col` gives the reps a fixed width so every × lines up, and
// `wide` does the same for the weights, in ems. `short` drops the BW from BW+10.
const SetText = ({ w, r, bw, col, wide, plain, short }) => (
  <span style={{ whiteSpace: "nowrap" }}><span style={wide ? { display: "inline-block", minWidth: `${wide}em`, textAlign: "right" } : null}>{short ? overReps({ weight: w }, bw) : fmtSetShort(w === "" ? "0" : w, bw)}</span><span style={plain ? null : { fontSize: "0.76em", opacity: 0.75 }}> × <span style={col ? { display: "inline-block", minWidth: "2ch", textAlign: "left" } : null}>{r}</span></span></span>
);

// Sets side by side, a column each: weight over reps, lined up down the page. Sets at
// your top weight are dark and lighter ones sit back, so the eye lands on what
// counted; a record is green. A chain too long to fit carries on underneath, in the
// same columns.
//   rows: [{ key, title, sub, up, pr, trophy, sets, bw, tail, gap, label }]
const overReps = (s, bw) => { const n = Number(s.weight) || 0; return bw ? (n > 0 ? `+${n}` : "BW") : String(s.weight === "" ? 0 : s.weight); };
// How wide a number is in the condensed face, in ems, so columns can be sized up front
const emsOf = t => [...t].reduce((n, ch) => n + ({ ".": 0.3, "+": 0.46, B: 0.56, W: 0.74 }[ch] || 0.51), 0);
function SetGrid({ rows, tail, lead = 100, onPick, first }) {
  const most = Math.max(1, ...rows.map(r => r.sets.length)), tailW = tail ? 72 : 0, full = Math.min(480, viewW()) - 64 - tailW;
  // How wide each set's numbers run, in ems
  const each = Array.from({ length: most }, (_, i) => Math.max(1.35, ...rows.map(r => (r.sets[i] ? emsOf(overReps(r.sets[i], r.bw)) : 0)))), ems = Math.max(...each), all = each.reduce((n, x) => n + x, 0);
  // Names get one line whenever the phone is wide enough to leave the numbers a good size
  const names = 4 + Math.max(...rows.map(r => textWide(r.title, 16, 600) - 0.24 * r.title.length));
  let room = Math.floor(full - Math.max(lead, Math.min(names, full - 20 * all - 10 * most))), per = most;
  if (17 * all + 8 * most > room) { // too long for one line, so it goes on two of about the same length
    const beside = Math.floor((full - names) / (Math.ceil(20 * ems) + 10));
    if (beside >= 4) room = Math.floor(full - names);
    per = beside >= 4 ? Math.max(4, Math.ceil(most / Math.ceil(most / beside))) : Math.max(1, Math.min(most - 1, Math.floor(room / (Math.ceil(17 * ems) + 8))));
  }
  const wraps = most > per;
  // Columns are all alike when there's room. When it's tight, each takes what its own numbers
  // need and they share what's left, so long ones never run together.
  const col = Math.min(Math.floor(room / per), Math.max(46, Math.ceil(22 * ems) + 14)), alike = wraps || col >= 22 * ems + 11;
  const size = Math.min(22, Math.floor(alike ? (col - 8) / ems : (room - 11 * most) / all)), gap = Math.min(18, (room - size * all) / most);
  const across = { display: "grid", gridTemplateColumns: alike ? `repeat(${per}, ${col}px)` : each.map(x => `${Math.floor(size * x + gap)}px`).join(" "), textAlign: "right" };
  const cols = `minmax(0, 1fr) auto${tail ? ` ${tailW}px` : ""}`;
  const cell = (r, s, i, top) => {
    const on = !s.warmup && (Number(s.weight) || 0) === top;
    const best = r.pr && !s.warmup && String(s.weight) === String(r.pr.weight) && String(s.reps) === String(r.pr.reps);
    return (
      <span key={i} aria-label={`${s.warmup ? "warm-up " : ""}${fmtLoadText(s.weight, r.bw)} for ${s.reps}`} style={{ opacity: s.warmup ? 0.75 : 1 }}>
        <span className="d" style={{ display: "block", fontSize: size, color: best ? c.good : on ? c.ink : c.ink3 }}>{overReps(s, r.bw)}</span>
        <span style={{ display: "block", fontSize: 14, fontWeight: on ? 600 : 400, lineHeight: 1.2, marginTop: 3, color: best ? c.good : on ? c.ink2 : c.ink3 }}>× {s.reps}</span>
      </span>
    );
  };
  return (
    <div className="num">
      {wraps && !tail ? null : (
        <div aria-hidden="true" style={{ display: "grid", gridTemplateColumns: cols, padding: "11px 16px 7px", fontSize: 13, color: c.ink3 }}>
          <span>{wraps ? "" : first}</span>
          <span style={across}>{wraps ? null : Array.from({ length: per }, (_, i) => <span key={i}>{i + 1}</span>)}</span>
          {tail ? <span style={{ textAlign: "right" }}>{tail}</span> : null}
        </div>
      )}
      {rows.map((r, k) => {
        const top = Math.max(...r.sets.filter(s => !s.warmup).map(s => Number(s.weight) || 0));
        const inner = (
          <>
            <span style={{ minWidth: 0, paddingRight: 2 }}>
              <span className="clip2" style={{ fontSize: 16, fontWeight: 600, letterSpacing: "-0.015em", lineHeight: 1.22 }}>{r.title}</span>
              {r.sub ? <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 14, marginTop: 2, color: r.up ? c.good : c.ink3, fontWeight: r.up ? 600 : 400 }}>{r.pr && r.trophy ? <Trophy size={14} strokeWidth={2.5} color={c.good} aria-label="record" style={{ flexShrink: 0 }} /> : null}<span className="clip">{r.sub}</span></span> : null}
            </span>
            <span style={{ ...across, rowGap: 10 }}>{r.sets.map((s, i) => cell(r, s, i, top))}</span>
            {tail ? <span className="d" style={{ fontSize: 22, textAlign: "right" }}>{r.tail}</span> : null}
          </>
        );
        const css = { display: "grid", gridTemplateColumns: cols, alignItems: r.sets.length > per ? "start" : "center", width: "100%", minHeight: 66, padding: "10px 16px 11px", borderTop: k || !wraps || tail ? `1px solid ${c.hair}` : "none" };
        return (
          <div key={r.key}>
            {r.gap ? <div style={{ borderTop: `1px solid ${c.hair}`, padding: "9px 16px", fontSize: 14, color: c.ink3, background: c.sunken }}>{r.gap}</div> : null}
            {onPick ? <button onClick={() => onPick(r.key)} aria-label={r.label} className="tap" style={css}>{inner}</button> : <div style={css}>{inner}</div>}
          </div>
        );
      })}
    </div>
  );
}

// Three columns used all over the app: what it is, a number to compare with, and the
// number that matters. A trophy is a record.
function NumberTable({ rows, heads, note, onPick, more, onMore, headH = 36, rowH = 52 }) {
  const line = `1px solid ${c.hair}`, narrow = viewW() < 400, pad = { padding: "0 16px" }, end = { justifySelf: "end", whiteSpace: "nowrap" };
  return (
    <div className="nt num">
      <div style={{ ...pad, height: headH, fontSize: 13, color: c.ink3 }}><span className="clip">{note}</span><span aria-hidden="true" style={end}>{heads[0]}</span><span aria-hidden="true" style={end}>{heads[1]}</span></div>
      {rows.map(r => {
        const inner = (
          <>
            <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
              <span className="clip" style={{ fontSize: 16, fontWeight: 600, letterSpacing: "-0.015em" }}>{r.name}</span>
              {r.pr ? <span role="img" aria-label="record" style={{ display: "flex", flexShrink: 0, color: c.good }}><Trophy size={narrow ? 14 : 16} strokeWidth={2.4} /></span> : null}
            </span>
            <span style={{ ...end, fontSize: narrow ? 14 : 15, color: r.up ? c.good : c.ink3, fontWeight: r.up ? 650 : undefined }}>{r.mid}</span>
            <span className="d" style={{ ...end, fontSize: narrow ? 22 : 25, color: r.color }}>{r.big}</span>
          </>
        );
        const css = { ...pad, height: rowH, borderTop: line };
        return onPick ? <button key={r.key || r.name} onClick={() => onPick(r.key || r.name)} className="tap" style={css}>{inner}</button> : <div key={r.key || r.name} style={css}>{inner}</div>;
      })}
      {more ? <button onClick={onMore} className="tap" style={{ ...pad, display: "flex", alignItems: "center", justifyContent: "space-between", height: Math.min(rowH, 50), borderTop: line, fontSize: 16, fontWeight: 600 }}>{more}<ChevronRight size={18} strokeWidth={2.4} style={{ opacity: 0.8 }} /></button> : null}
    </div>
  );
}

// Copies text and says so
function CopyBtn({ getText, label = "Copy for Claude", kind = "soft", tone, style, icon }) {
  const [st, setSt] = useState(null);
  const go = async () => { const ok = await copyText(getText()); if (ok) haptic(); setSt(ok ? "ok" : "no"); setTimeout(() => setSt(null), 2200); };
  return (
    <Btn kind={kind} tone={tone} onClick={go} label={icon ? (st === "ok" ? "Copied" : label) : undefined} style={style}>
      {st === "ok" ? <Check size={19} strokeWidth={2.6} /> : <Copy size={18} strokeWidth={2.2} />}
      {icon ? null : st === "ok" ? "Copied, paste it into Claude" : st === "no" ? "Couldn't copy" : label}
    </Btn>
  );
}
// ═══════════════════════════════════════════════════════════════════════════
// iOS-style swipe back, built the way UIKit's interactive pop works:
// - 1:1 tracking from the left edge; the screen underneath parallaxes in from
//   30% and un-dims as you drag.
// - On release, Apple projects where the finger's momentum would carry the
//   page (UIScrollView deceleration, rate 0.998) and completes if that point
//   passes the midpoint, so a short fast flick still goes back.
// - The settle is a critically damped spring that starts at the finger's
//   release velocity, so there's no speed jump when you let go.
// - Interruptible: touch the page mid-animation and you catch it again.
// The page is a screen-sized layer, or lifted into one when the document is what scrolls, so
// it can move on the GPU; every frame is transform/opacity only.
let SWIPE_LIFTED = false; // true while the page is lifted for a swipe

function SwipeBack({ onBack, underRef, children }) {
  const ref = useRef(null);
  const cb = useRef({});
  cb.current = { onBack };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const PARALLAX = 30;       // % the screen underneath starts shifted left
    const DIM = 0.16;          // backdrop dim at rest
    const EDGE = 28;           // px from the left edge that starts a swipe
    const RESPONSE = 0.36;     // spring response (s); UIKit-like critically damped
    const DECEL = 0.998;       // UIScrollView.DecelerationRate.normal
    const W = () => window.innerWidth;

    let drag = null;           // active touch
    let x = 0;                 // current page offset (px)
    let lifted = false;
    let savedY = 0;
    let anim = 0;              // rAF id for the settle spring
    let frame = 0;             // rAF id for drag painting

    const under = () => {
      const u = underRef.current;
      return u ? { u, dim: u.querySelector("[data-dim]") } : null;
    };
    function paint() {
      frame = 0;
      const p = Math.min(1, Math.max(0, x / W()));
      el.style.transform = `translate3d(${x}px, 0, 0)`;
      const b = under();
      if (b) {
        b.u.style.transform = `translate3d(${-PARALLAX * (1 - p)}%, 0, 0)`;
        if (b.dim) b.dim.style.opacity = String(DIM * (1 - p));
      }
    }
    function lift() {
      if (lifted) return;
      lifted = true;
      SWIPE_LIFTED = true;
      el.style.willChange = "transform";
      if (INSTALLED) {
        savedY = window.scrollY;
        Object.assign(el.style, { position: "fixed", top: "0", left: "0", right: "0", bottom: "0", overflow: "hidden" });
        el.scrollTop = savedY;
      }
      const b = under();
      if (b) Object.assign(b.u.style, { visibility: "visible", willChange: "transform" });
      paint();
    }
    function drop() {
      if (!lifted) return;
      lifted = false;
      Object.assign(el.style, {
        position: "", top: "", left: "", right: "", bottom: "",
        overflow: "", willChange: "", transform: "",
      });
      if (INSTALLED) window.scrollTo(0, savedY);
      SWIPE_LIFTED = false;
      const b = under();
      if (b) Object.assign(b.u.style, { visibility: "hidden", willChange: "", transform: "" });
    }
    // Where momentum would carry the page (Apple's projection formula)
    const project = vPxPerMs => vPxPerMs * (DECEL / (1 - DECEL));

    function settle(target, v0PxPerMs, done) {
      cancelAnimationFrame(anim);
      const omega = (2 * Math.PI) / RESPONSE;   // critically damped: zeta = 1
      let v = v0PxPerMs * 1000;                 // px/s
      let last = performance.now();
      const step = now => {
        let dt = Math.min(0.032, (now - last) / 1000);
        last = now;
        // semi-implicit Euler in small substeps for stability
        const n = 4;
        for (let i = 0; i < n; i++) {
          const h = dt / n;
          const a = -omega * omega * (x - target) - 2 * omega * v;
          v += a * h;
          x += v * h;
        }
        if (target > 0 && x > target) { x = target; v = 0; } // never overshoot past the edge
        if (x < 0) { x = 0; v = 0; }
        paint();
        if (Math.abs(x - target) < 0.5 && Math.abs(v) < 20) {
          x = target;
          paint();
          anim = 0;
          done();
        } else {
          anim = requestAnimationFrame(step);
        }
      };
      anim = requestAnimationFrame(step);
    }

    function start(e) {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      if (anim) {
        // Catch the page mid-animation
        cancelAnimationFrame(anim);
        anim = 0;
        drag = { x0: t.clientX - x, y0: t.clientY, lock: "x", lastX: t.clientX, lastT: performance.now(), v: 0 };
        return;
      }
      if (t.clientX > EDGE || TURN || document.querySelector('[aria-modal="true"]')) return; // on its side, that edge belongs to the phone
      drag = { x0: t.clientX, y0: t.clientY, lock: null, lastX: t.clientX, lastT: performance.now(), v: 0 };
    }
    function move(e) {
      if (!drag) return;
      const t = e.touches[0];
      const dx = t.clientX - drag.x0;
      const dy = t.clientY - drag.y0;
      if (!drag.lock) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        if (dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.2) { drag.lock = "x"; lift(); }
        else { drag = null; return; }
      }
      if (e.cancelable) e.preventDefault();
      const now = performance.now();
      const dt = Math.max(1, now - drag.lastT);
      drag.v = drag.v * 0.5 + ((t.clientX - drag.lastX) / dt) * 0.5; // smoothed px/ms
      drag.lastX = t.clientX;
      drag.lastT = now;
      x = Math.max(0, dx);
      if (!frame) frame = requestAnimationFrame(paint);
    }
    function end() {
      if (!drag) return;
      const d = drag;
      drag = null;
      if (d.lock !== "x") return;
      if (frame) { cancelAnimationFrame(frame); frame = 0; }
      const v = performance.now() - d.lastT > 80 ? 0 : d.v; // paused before lifting
      const w = W();
      const go = x + project(v) > w / 2;
      settle(go ? w : 0, v, () => {
        if (go) { SWIPE_LIFTED = false; cb.current.onBack(); }
        else drop();
      });
    }
    // Listen on the window so a moving page can be caught wherever you touch
    window.addEventListener("touchstart", start, { passive: true });
    window.addEventListener("touchmove", move, { passive: false });
    window.addEventListener("touchend", end);
    window.addEventListener("touchcancel", end);
    return () => {
      cancelAnimationFrame(anim);
      cancelAnimationFrame(frame);
      window.removeEventListener("touchstart", start);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", end);
      SWIPE_LIFTED = false;
    };
  }, []);
  return (
    <div
      ref={ref}
      className="full"
      style={{
        position: "relative", zIndex: 1,
        background: c.bg,
        boxShadow: "-8px 0 24px rgba(0,0,0,0.12)",
        touchAction: "pan-y",
      }}
    >{children}</div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// SWIPE TO DELETE
// Pull a row left to uncover its delete button, then tap it. With `far`, pulling it most of
// the way across and letting go does it in one move. `fold` closes the gap it leaves. One
// row is open at a time, and touching anything else closes it.
// ═══════════════════════════════════════════════════════════════════════════
const SWIPE_W = 88;        // how far a row rests open
let closeSwiped = null;    // closes the row that's open
let rowSliding = false;    // true while one follows your finger, so a held button lets go
function SwipeRow({ onDelete, label, word, far, fold, children, style, ...rest }) {
  const row = useRef(null), body = useRef(null), under = useRef(null), icon = useRef(null), act = useRef(null), cb = useRef(onDelete);
  cb.current = onDelete;
  useEffect(() => {
    const el = row.current;
    let x = 0, from = null, lock = false, slid = false, v = 0, armed = false, busy = false, open = false;

    const paint = (to, ms = 0) => {
      const t = ms ? `${ms}ms ${EASE}` : "0s";
      x = to;
      if (body.current) Object.assign(body.current.style, { transition: `transform ${t}`, transform: `translate3d(${x}px, 0, 0)` });
      if (under.current) Object.assign(under.current.style, { transition: `width ${t}, opacity ${t}`, width: `${Math.max(0, -x - 16)}px`, opacity: x ? "1" : "0" });
    };
    const arm = on => {
      if (armed === on) return;
      armed = on;
      haptic();
      icon.current.style.transform = on ? "scale(1.3)" : "";
    };
    const swap = on => { // the button can only be reached while it shows
      open = on;
      under.current.setAttribute("aria-hidden", String(!on));
      closeSwiped = on ? close : closeSwiped === close ? null : closeSwiped;
      window[on ? "addEventListener" : "removeEventListener"]("pointerdown", outside, true);
    };
    const show = () => { paint(-SWIPE_W, 320); swap(true); };
    const close = () => { paint(0, 280); swap(false); };
    // Touching something else closes the row and does nothing more
    const outside = e => {
      if (el.contains(e.target)) return;
      close();
      const eat = ev => { ev.stopPropagation(); ev.preventDefault(); };
      window.addEventListener("click", eat, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", eat, true), 450);
    };
    const remove = () => {
      if (busy) return;
      busy = true;
      haptic();
      swap(false);
      paint(-el.offsetWidth - 20, 240);
      const done = () => {
        cb.current();
        setTimeout(() => { if (!el.isConnected || !body.current) return; busy = false; Object.assign(el.style, { transition: "", height: "", overflow: "" }); icon.current.style.transform = ""; armed = false; paint(0, 240); }, 160); // it's still here, so bring it back
      };
      if (!fold) { setTimeout(done, 150); return; }
      setTimeout(() => {
        el.style.height = `${el.offsetHeight}px`;
        el.getBoundingClientRect();
        Object.assign(el.style, { transition: `height 220ms ${EASE}`, height: "0px", overflow: "hidden" });
        setTimeout(done, 200);
      }, 140);
    };
    act.current = remove;

    const down = e => {
      slid = false;
      if (busy || !e.isPrimary || (e.pointerType === "mouse" ? e.button : finger(e).x < 28) || e.target.closest("[data-del], [data-grip]")) return; // the left edge goes back a screen
      const f = finger(e);
      from = { x: f.x, y: f.y, x0: x, lx: f.x, t: performance.now() };
      lock = false; v = 0;
    };
    const move = e => {
      if (!from) return;
      const f = finger(e), dx = f.x - from.x, dy = f.y - from.y;
      if (!lock) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dy) >= Math.abs(dx) || (dx > 0 && !open)) { from = null; return; } // scrolling, or nothing to uncover on that side
        lock = slid = rowSliding = true;
        el.dataset.sliding = "";
        from.x = f.x; // start from here, so it doesn't jump
        try { el.setPointerCapture(e.pointerId); } catch {}
        if (closeSwiped && closeSwiped !== close) closeSwiped();
      }
      const now = performance.now();
      v = v * 0.5 + ((f.x - from.lx) / Math.max(1, now - from.t)) * 0.5; // smoothed px/ms
      from.lx = f.x; from.t = now;
      const to = Math.min(0, from.x0 + f.x - from.x);
      if (far) arm(to < -el.offsetWidth * 0.52);
      paint(!far && to < -SWIPE_W ? -SWIPE_W + (to + SWIPE_W) * 0.3 : to);
    };
    const up = e => {
      if (!from) return;
      from = null;
      if (!lock) return;
      lock = rowSliding = false;
      delete el.dataset.sliding;
      setTimeout(() => { slid = false; }, 350);
      if (armed && e.type === "pointerup") remove();
      else if (x + v * 130 < -SWIPE_W * 0.5) show();
      else close();
    };
    // The tap that ends a swipe, or closes an open row, isn't a tap on what's in it
    const click = e => {
      if (e.target.closest("[data-del]") || !(slid || open || busy)) return;
      e.stopPropagation(); e.preventDefault();
      if (open && !slid) close();
      slid = false;
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("click", click, true);
    return () => { if (open) window.removeEventListener("pointerdown", outside, true); if (closeSwiped === close) closeSwiped = null; if (lock) rowSliding = false; };
  }, []);
  return (
    <div ref={row} {...rest} style={{ position: "relative", touchAction: "pan-y", userSelect: "none", WebkitUserSelect: "none", ...style }}>
      <div ref={body} style={{ height: "100%" }}>{children}</div>
      <div ref={under} aria-hidden="true" style={{ position: "absolute", top: 0, bottom: 0, right: 8, width: 0, opacity: 0, display: "flex", alignItems: "center", overflow: "hidden" }}>
        <button data-del="" tabIndex={-1} aria-label={label} onClick={() => act.current()} style={{ ...center, width: "100%", minWidth: 0, height: "calc(100% - 10px)", maxHeight: 88, borderRadius: 17, background: "var(--del)", color: "#fff" }}>
          <span ref={icon} style={{ ...center, flexDirection: "column", gap: 3, fontSize: 13, fontWeight: 650, transition: `transform 200ms ${EASE}` }}><Trash2 size={20} strokeWidth={2.2} />{word}</span>
        </button>
      </div>
    </div>
  );
}
// ═══════════════════════════════════════════════════════════════════════════
// TODAY
// The tile is the workout you're in, or the one up next, with what to lift right
// under it. Then how the week is going, what you've gained, and the other days.
// ═══════════════════════════════════════════════════════════════════════════
function DayHero({ day, kicker, meta, sub, prs, note, button, onButton, buttonLabel }) {
  const h = viewH();
  return (
    <Tile tone={day} style={{ padding: "16px 20px 18px" }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
        <span style={{ fontSize: 16, fontWeight: 650 }}>{kicker}</span>
        {meta ? <span className="num" style={{ fontSize: 15, fontWeight: 550, opacity: 0.9 }}>{meta}</span> : null}
      </div>
      <DayName day={day} tag="h2" size={h < 740 ? 88 : 100} style={{ marginBottom: 8 }} />
      <div className="num" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "3px 8px", fontSize: 16, fontWeight: 600, letterSpacing: "-0.018em" }}>
        <span>{sub}</span>
        {prs ? <span style={{ display: "flex", alignItems: "center", gap: 6 }}><Trophy size={16} strokeWidth={2.4} aria-hidden="true" />{prs}</span> : null}
      </div>
      {note ? <div style={{ fontSize: 15, fontWeight: 500, marginTop: 3, lineHeight: 1.4, textWrap: "balance" }}>{note}</div> : null}
      <Btn kind="onPanel" tone={day} onClick={onButton} label={buttonLabel} style={{ height: 54, marginTop: 14, fontSize: 18 }}>{button}</Btn>
    </Tile>
  );
}

// Each lift's set to hit today, and what that asks of you over last time: more weight, or
// more reps across its sets. A new lift shows its sets and reps.
const askOf = r => {
  const lb = r.rec && r.last ? Number(r.rec.weight) - Number(r.last.weight) : 0;
  return !r.rec ? "New" : lb ? lbDiff(lb).text : r.rec.more > 0 ? repDiff(r.rec.more).text : "Same";
};
const planRow = r => ({
  key: r.name, name: shortLiftName(r.name), pr: r.pr, mid: askOf(r), up: !!r.rec && r.rec.increase,
  big: r.rec ? <SetText col short w={r.rec.weight} r={r.rec.reps} bw={r.bw} /> : <span style={{ fontSize: 20 }}>{r.sets} × {r.reps}</span>,
});
// A finished lift: what changed since last time, then its best set
const liftRow = (l, prs) => ({
  key: l.name, name: shortLiftName(l.name), pr: prs.some(p => p.name === l.name),
  mid: l.diff ? l.diff.text : "First time", up: !!l.diff && l.diff.dir > 0, big: <SetText col short w={l.best.weight} r={l.best.reps} bw={l.bw} />,
});

// Today's first screen is the whole job: the workout, what to lift and the week, all in view
// above the tab bar. This works out how many lifts there's room for, and how tall each line is.
const TAB_H = 64, HEAD_H = 30;
function useFirstScreen(lifts) {
  const page = useRef(null), table = useRef(null), next = useRef(null), [fit, setFit] = useState({ show: Math.min(lifts, 4), h: 46 });
  const read = () => {
    const nav = document.querySelector('nav[aria-label="Main"]'), card = next.current && next.current.firstElementChild;
    if (!table.current || !nav || !card) return;
    const room = viewH() - TAB_H - parseFloat(getComputedStyle(nav).paddingBottom) - 12 - (boxOf(table.current).top - boxOf(page.current).top) - HEAD_H - 10 - card.offsetHeight;
    const lines = Math.max(4, Math.min(lifts, Math.floor(room / 44))), show = lines < lifts ? lines - 1 : lifts, h = Math.max(44, Math.min(54, Math.floor(room / lines)));
    if (show !== fit.show || h !== fit.h) setFit({ show, h });
  };
  const again = useRef(read);
  again.current = read;
  useLayoutEffect(read);
  useEffect(() => { // the phone turned, or what's under the lifts came or went
    const f = () => again.current(), seen = new ResizeObserver(f);
    seen.observe(next.current);
    window.addEventListener("resize", f);
    return () => { seen.disconnect(); window.removeEventListener("resize", f); };
  }, []);
  return { page, table, next, ...fit };
}

// `active` is today's workout, `waiting` any older ones that were never finished
function TodayScreen({ history, active, waiting, next, target, onTargetChange, onStart, onResume, onOpenWorkout, onDiscard, onDelete, onOpenSetup, onOpenExercise, onOpenSession, onOpenProgress, onBackup }) {
  const last = history[0];
  const done = !active && last && !last.open && mondayOfDay(last.startedAt) === mondayOfDay(Date.now()) ? last : null;
  const day = (active && findDay(active.dayId)) || (done && findDay(done.dayId)) || findDay(next);
  const [preview, setPreview] = useState(null);
  // Once its clock stops, today's workout is in the log too, so don't compare it with itself
  const plan = useMemo(() => (active ? dayPlan(history.filter(w => w.startedAt < active.startedAt), active.exercises, active.startedAt) : dayPlan(history, day.exercises)), [history, active, day.id]);

  const cb = active || done ? null : comebackInfo(history);
  const lastDay = history.find(w => w.dayId === day.id);
  const typical = typicalDuration(history, day.id);
  const f = done ? factsFor(history).get(done.id) : null;

  const near = plan.filter(r => r.pr).length;
  const back = !lastDay ? null
    : cb && cb.sessionsBack === 0 ? `First one back in ${cb.weeks} weeks, so it's about 10% lighter.`
    : cb && lastDay.startedAt <= cb.last ? "Still easing back, so it's about 10% lighter." : null;

  const lines = done ? f.lifts.length : plan.length, { page, table, next: below, show, h } = useFirstScreen(lines);
  const from = active ? Math.max(0, Math.min(plan.findIndex(r => r.done < r.sets), plan.length - show)) : 0;
  const lifts = props => <div ref={table} className="card" style={{ margin: "10px 16px 0", overflow: "hidden" }}><NumberTable headH={HEAD_H} rowH={h} onPick={onOpenExercise} more={show < lines ? `All ${lines} lifts` : null} {...props} /></div>;
  return (
    <div ref={page}>
      <StatusScrim />
      <PageHead size={25} title={`${greet()}${SETTINGS.name ? `, ${SETTINGS.name}` : ""}`} sub={fmtLong(Date.now())}>
        <RoundBtn label="Setup" lift onClick={onOpenSetup}><Settings size={20} strokeWidth={2.1} /></RoundBtn>
      </PageHead>
      {waiting.map(w => (
        <SwipeRow key={w.id} fold word="Delete" label={`Delete ${(findDay(w.dayId) || DAYS[0]).label}, ${fmtDate(w.startedAt)}`} onDelete={() => (doneCount(w) ? onDelete(w) : onDiscard(w))}>
          <StillOpen w={w} onOpen={() => onOpenWorkout(w)} />
        </SwipeRow>
      ))}

      {active ? (
        <>
          <DayHero day={day} kicker={isLive(active) ? "In progress" : "Still open"} meta={<Clock w={active} />} sub={`${doneCount(active)} of ${setCount(active)} sets logged`} button="Resume workout" onButton={() => { haptic(); onResume(); }} />
          {lifts({ heads: ["Target", "Logged"], onMore: () => { haptic(); onResume(); }, rows: plan.slice(from, from + show).map(r => ({ key: r.name, name: shortLiftName(r.name), mid: r.rec ? <SetText plain col short w={r.rec.weight} r={r.rec.reps} bw={r.bw} /> : `${r.sets} × ${r.reps}`, big: <span style={{ fontSize: 21 }}>{r.done} of {r.sets}</span> })) })}
        </>
      ) : done ? (
        <>
          <DayHero day={day} kicker="Done today" meta={fmtDur(sessionMs(done))} sub={`${plural(workoutSets(done), "set")}, ${fmtNum(workoutVolume(done))} lb lifted`} prs={f.prs.length ? plural(f.prs.length, "record") : null}
            note={beatLine(f) ? `${beatLine(f)}.` : null} button="See the workout" onButton={() => onOpenSession(done)} />
          {lifts({ heads: ["Vs last time", "Best set"], onMore: () => onOpenSession(done), rows: f.lifts.slice(0, show).map(l => liftRow(l, f.prs)) })}
        </>
      ) : (
        <>
          <DayHero day={day} kicker="Up next" meta={typical ? `About ${fmtAbout(typical)}` : null} sub={day.sub} prs={near ? `${plural(near, "record")} in reach` : null} note={back} button={`Start ${day.label}`} buttonLabel={`Start ${day.label} workout`} onButton={() => { haptic(); onStart(day.id); }} />
          {lifts({ note: lastDay && !back ? `Last done ${ago(lastDay.startedAt)}` : null, heads: ["Vs last time", "Today"], onMore: () => setPreview(day.id), rows: plan.slice(0, show).map(planRow) })}
        </>
      )}

      <div ref={below}>
        {!active ? <WeekRecapCard history={history} hide={!!done} /> : null}
        {!history.length && !active ? <FirstRun day={day} /> : null}
        <WeekCard history={history} target={target} onTargetChange={onTargetChange} onOpenSession={onOpenSession} active={active} />
      </div>
      <Gains history={history} onOpenExercise={onOpenExercise} onOpenProgress={onOpenProgress} />

      <H2>{done ? "Next days" : "Other days"}</H2>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, padding: "0 16px" }}>
        {DAYS.filter(d => d.id !== day.id).sort((x, y) => (y.id === next) - (x.id === next)).map(d => <DayTile key={d.id} day={d} history={history} next={!!done && d.id === next} onClick={() => setPreview(d.id)} />)}
      </div>
      <BackupNudge history={history} onBackup={onBackup} />
      {preview ? <DaySheet day={findDay(preview)} history={history} onStart={onStart} onOpenExercise={onOpenExercise} onClose={() => setPreview(null)} /> : null}
    </div>
  );
}

// A workout that was never finished. One tap goes back in to add the rest and wrap it up.
function StillOpen({ w, onOpen }) {
  const d = findDay(w.dayId) || DAYS[0], n = doneCount(w), days = Math.round((mondayOfDay(Date.now()) - mondayOfDay(w.startedAt)) / 86400000);
  const when = days === 0 ? "Today's" : days === 1 ? "Yesterday's" : days < 7 ? `${fmtDayName(w.startedAt)}'s` : `${fmtDate(w.startedAt)}'s`;
  return (
    <button onClick={() => { haptic(); onOpen(); }} className="card tap" style={{ display: "flex", alignItems: "center", gap: 14, width: "calc(100% - 32px)", margin: "0 16px 10px", padding: "13px 14px" }}>
      <span className="d" aria-hidden="true" style={{ ...center, width: 66, height: 52, borderRadius: 15, flexShrink: 0, background: d.color, color: d.on, fontSize: 25 }}>{d.label}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 17, fontWeight: 650, letterSpacing: "-0.015em", lineHeight: 1.25 }}>{when} {d.label} is still open</span>
        <span className="num" style={{ display: "block", fontSize: 15, color: c.ink2, marginTop: 1 }}>{!n ? "Nothing logged yet" : n === setCount(w) ? `All ${plural(n, "set")} logged` : `${n} of ${setCount(w)} sets logged`}</span>
      </span>
      <ChevronRight size={22} strokeWidth={2.4} color={c.ink4} style={{ flexShrink: 0 }} />
    </button>
  );
}

// The log lives on this phone, so once a month ask for a copy of it
function BackupNudge({ history, onBackup }) {
  const [saved, setSaved] = useState(false);
  const days = daysSinceBackup();
  if (STORE_MODE === "claude" || history.length < 10 || (days < 30 && !saved)) return null;
  return (
    <button onClick={() => { onBackup(); setSaved(true); }} disabled={saved} className="tap" style={{ ...center, gap: 8, width: "100%", minHeight: 44, marginTop: 22, fontSize: 15, color: c.ink2 }}>
      {saved ? <><Check size={17} strokeWidth={2.6} color={c.good} /> Backup saved</> : <><Download size={17} strokeWidth={2.2} /> {days === Infinity ? "No backup yet." : `Last backup was ${days} days ago.`} <b style={{ fontWeight: 650, color: c.good }}>Save one</b></>}
    </button>
  );
}

function useNow(ms, on = true) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms, on]);
  return now;
}
// A workout's clock. It stops at two hours, and the workout stays open.
function Clock({ w }) {
  const live = isLive(w);
  useNow(1000, live);
  return <>{fmtClock(clockOf(w))}</>;
}

// A week as seven tiles, each in the color of what you did. `fresh` pops in as you get to it.
function WeekTiles({ history, mon, onOpen, fresh, height = 50 }) {
  const [box, seen] = useSeen(), today = mondayOfDay(Date.now());
  return (
    <div ref={box} style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6 }}>
      {Array.from({ length: 7 }, (_, i) => {
        const s = addDays(mon, i).getTime(), e = addDays(mon, i + 1).getTime(), on = w => w.startedAt >= s && w.startedAt < e;
        const w = history.find(x => x.id === fresh && on(x)) || history.find(on), d = w ? findDay(w.dayId) : null, now = s === today;
        const box = { ...center, width: "100%", height, borderRadius: 13, fontSize: 12, fontWeight: 700 }, fill = d ? { background: d.color, color: d.on } : null;
        return (
          <div key={i}>
            <div style={{ borderRadius: 13, background: c.sunken, boxShadow: now && !d ? `inset 0 0 0 2px ${c.ink3}` : "none" }}>
              {!d ? <div style={box} /> : onOpen ? <button onClick={() => onOpen(w)} aria-label={`${d.label}, ${fmtLong(w.startedAt)}`} className="tap" style={{ ...box, ...fill }}>{d.label}</button>
                : <div key={String(seen)} className={w.id === fresh && seen ? "pop" : undefined} style={{ ...box, ...fill, visibility: w.id === fresh && !seen ? "hidden" : "visible", animationDelay: "240ms" }}>{d.label}</div>}
            </div>
            <div style={{ textAlign: "center", fontSize: 13, fontWeight: now ? 700 : 500, marginTop: 7, color: now ? c.ink : c.ink3 }}>{"MTWTFSS"[i]}</div>
          </div>
        );
      })}
    </div>
  );
}

function WeekCard({ history, target, onTargetChange, onOpenSession, active }) {
  const [edit, setEdit] = useState(false);
  const mon = mondayOf(Date.now());
  const n = sessionsBetween(history, mon, addDays(mon, 7));
  const streak = weekStreak(history, target), risk = streakAtRisk(history, target);
  const line = n >= target ? (streak > 1 ? `Target hit, ${streak} weeks running` : "Target hit")
    : risk && !active ? `${risk.need} more keeps your ${risk.streak}-week run`
    : streak > 1 ? `${streak} weeks in a row on target` : `${target - n} more to hit your target`;
  return (
    <>
      <div className="card" style={{ margin: "10px 16px 0", padding: "2px 14px 10px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, height: 40, padding: "0 2px" }}>
          <h2 style={{ fontSize: 16, fontWeight: 650, letterSpacing: "-0.015em", whiteSpace: "nowrap" }}>This week</h2>
          <span className="num clip" style={{ flex: 1, fontSize: 14, color: c.ink3 }}>{line}</span>
          <button onClick={() => { haptic(); setEdit(true); }} aria-label={`${n} of ${target}, change your weekly target`} className="tap num" style={{ height: 40, padding: "0 4px", margin: "0 -4px", fontSize: 15, fontWeight: 650, color: c.good, whiteSpace: "nowrap" }}>{n} of {target}</button>
        </div>
        <WeekTiles history={history} mon={mon} onOpen={onOpenSession} height={44} />
      </div>
      {edit ? (
        <Sheet title="Weekly target" onClose={() => setEdit(false)}>
          <p style={{ margin: "0 6px", fontSize: 15, color: c.ink2 }}>How many workouts you're aiming for each week. Hitting it builds your streak.</p>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 26, margin: "26px 0 28px" }}>
            <RoundBtn tick label="Lower weekly target" size={60} onClick={() => { haptic(); onTargetChange(target - 1); }} style={{ background: c.surface, opacity: target <= 1 ? 0.4 : 1 }}><Minus size={24} strokeWidth={2.4} /></RoundBtn>
            <span className="d" style={{ fontSize: 92, minWidth: 70, textAlign: "center" }}>{target}</span>
            <RoundBtn tick label="Raise weekly target" size={60} onClick={() => { haptic(); onTargetChange(target + 1); }} style={{ background: c.surface, opacity: target >= 7 ? 0.4 : 1 }}><Plus size={24} strokeWidth={2.4} /></RoundBtn>
          </div>
          <Btn kind="solid" onClick={() => setEdit(false)}>Done</Btn>
        </Sheet>
      ) : null}
    </>
  );
}

// What the training has done for you, one card per lift
function Gains({ history, onOpenExercise, onOpenProgress }) {
  const list = useMemo(() => gainsList(history).slice(0, 6), [history]);
  const idx = useMemo(() => strengthIndex(history, 0), [history]);
  if (!list.length && !(idx && !idx.short)) return null;
  const w = tileW(), card = { width: w, flexShrink: 0, scrollSnapAlign: "start", borderRadius: 24, padding: "16px 16px 14px", textAlign: "left", display: "flex", flexDirection: "column" };
  return (
    <>
      <H2 aside="Progress" onAside={onOpenProgress}>What you've gained</H2>
      <div style={{ display: "flex", gap: 10, overflowX: "auto", scrollSnapType: "x mandatory", scrollPaddingLeft: 16, padding: "0 16px 4px", overscrollBehaviorX: "contain" }}>
        {idx && !idx.short && idx.change > 0.5 ? (
          <button onClick={onOpenProgress} className="tap" style={{ ...card, background: PROG.color, color: PROG.on }}>
            <span style={{ fontSize: 15, fontWeight: 600 }}>Overall strength</span>
            <span className="d" style={{ fontSize: 48, marginTop: 10 }}>{fmtPct(idx.change)}</span>
            <span style={{ fontSize: 14, marginTop: 7, opacity: 0.88 }}>{plural(idx.lifts.length, "main lift")}, {idx.label}</span>
            <span style={{ marginTop: "auto", paddingTop: 14 }}><Spark values={idx.points.map(p => p.v)} color={PROG.on} width={w - 32} height={46} fill /></span>
          </button>
        ) : null}
        {list.map(g => {
          const d = DAYS.find(x => x.exercises.some(e => e.name === g.name));
          const [d1, d2] = thenNowDates(g);
          return (
            <button key={g.name} onClick={() => onOpenExercise(g.name)} className="card tap" style={{ ...card }}>
              <span className="clip" style={{ fontSize: 15, fontWeight: 600, maxWidth: "100%" }}>{shortLiftName(g.name)}</span>
              <span className="d" style={{ fontSize: 48, marginTop: 10, color: c.good }}>{fmtPct(g.pct)}</span>
              <span className="num" style={{ fontSize: 14, marginTop: 7, color: c.ink2 }}><SetText plain short w={g.then.w} r={g.then.r} bw={g.bw} /> to <b style={{ color: c.ink, fontWeight: 700 }}><SetText plain short w={g.now.w} r={g.now.r} bw={g.bw} /></b></span>
              <span style={{ fontSize: 13, color: c.ink3, marginTop: 1 }}>{d1.replace(/ \d{4}$/, "")} to {d2.replace(/ \d{4}$/, "")}</span>
              <span style={{ marginTop: "auto", paddingTop: 14 }}><Spark values={smoothSeries(comparableSeries(g.name, exerciseTimeSeries(history, g.name)).map(s => s.e1rm || s.top), 2)} color={d ? d.color : c.ink3} width={w - 32} height={46} fill /></span>
            </button>
          );
        })}
      </div>
    </>
  );
}

// Tiles in a row that slides: two fit across the phone, with the edge of a third
const tileW = () => Math.max(178, Math.floor((Math.min(480, viewW()) - 60) / 2));

function DayTile({ day, history, next, onClick }) {
  const last = history.find(w => w.dayId === day.id), ex = day.exercises[0];
  const rec = ex ? recommendNextSet(history, ex.name, ex.reps, !!ex.bw) : null;
  return (
    <button onClick={onClick} className="tap" aria-label={`${day.label} day`} style={{ background: day.color, color: day.on, borderRadius: 26, padding: "17px 18px 16px", minWidth: 0 }}>
      <DayName day={day} tag="span" size={50} style={{ display: "block" }} />
      <span style={{ display: "block", fontSize: 14, fontWeight: 550, marginTop: 6 }}>{next ? "Up next" : last ? cap(ago(last.startedAt)).replace(/^On /, "Last on ") : "Not done yet"}</span>
      {ex ? (
        <span style={{ display: "block", marginTop: 20 }}>
          <span className="clip" style={{ display: "block", fontSize: 14, opacity: 0.88 }}>{shortLiftName(ex.name)}</span>
          <span className="d" style={{ display: "block", fontSize: 30, marginTop: 5, whiteSpace: "nowrap" }}>{rec ? <SetText w={rec.weight} r={rec.reps} bw={!!ex.bw} /> : `${ex.sets} × ${ex.reps}`}</span>
        </span>
      ) : null}
    </button>
  );
}

function DaySheet({ day, history, onStart, onOpenExercise, onClose }) {
  const plan = useMemo(() => dayPlan(history, day.exercises), [history, day]);
  const last = history.find(w => w.dayId === day.id), typical = typicalDuration(history, day.id), prs = plan.filter(r => r.pr).length;
  return (
    <Sheet title={`${day.label} day`} sub={`${last ? `Last done ${ago(last.startedAt)}.` : `${day.sub}.`} ${plural(plan.reduce((n, r) => n + r.sets, 0), "set")}${typical ? `, about ${fmtAbout(typical)}` : ""}.`} onClose={onClose}>
      <div className="card" style={{ overflow: "hidden" }}><NumberTable heads={["Vs last time", "Today"]} rows={plan.map(planRow)} onPick={n => { onClose(); onOpenExercise(n); }} /></div>
      {prs ? <Foot style={{ display: "flex", alignItems: "center", gap: 6, margin: "10px 6px 0" }}><Trophy size={14} strokeWidth={2.4} color={c.good} /> Hit it and it's a new record.</Foot> : null}
      <Btn kind="solid" tone={day} onClick={() => { onClose(); onStart(day.id); }} style={{ marginTop: 14, height: 58 }}>Start {day.label}</Btn>
    </Sheet>
  );
}

// Monday and Tuesday: how last week went
function WeekRecapCard({ history, hide }) {
  const lastMon = addDays(mondayOf(Date.now()), -7), key = `w${lastMon.getTime()}`;
  const [seen, setSeen] = useState(SETTINGS.recapSeen);
  const r = useMemo(() => weekRecap(history, lastMon), [history, key]);
  const dow = new Date().getDay();
  if (hide || !r || seen === key || (dow !== 1 && dow !== 2)) return null;
  const close = () => { saveSettings({ recapSeen: key }); setSeen(key); };
  const cells = [
    [r.sessions, r.sessions === 1 ? "workout" : "workouts"],
    [r.prs, r.prs === 1 ? "record" : "records"],
    r.beatPct !== null ? [`${Math.round(r.beatPct)}%`, "beat last time"] : [fmtNum(r.volume), "lb lifted"],
  ];
  return (
    <div style={{ position: "relative", margin: "10px 16px 0", padding: "14px 18px 17px", borderRadius: 24, background: PROG.color, color: PROG.on }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontSize: 17, fontWeight: 650 }}>Last week</span>
        <RoundBtn label="Dismiss" tone={PROG} size={32} onClick={close}><X size={16} strokeWidth={2.6} /></RoundBtn>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginTop: 14 }}>
        {cells.map(([v, l]) => <div key={l}><div className="d" style={{ fontSize: 40 }}>{v}</div><div style={{ fontSize: 14, marginTop: 5, opacity: 0.88 }}>{l}</div></div>)}
      </div>
    </div>
  );
}

function FirstRun({ day }) {
  const [off, setOff] = useState(!!SETTINGS.tipDismissed);
  if (off) return null;
  const steps = [
    ["Start a day", "Each lift opens with the weight and reps to aim for."],
    ["Log each set", "Nudge the numbers, tap Log. Rest starts by itself."],
    ["Beat it next time", "The app remembers every set and asks for a little more."],
  ];
  return (
    <>
      <H2 aside="Hide" onAside={() => { setOff(true); saveSettings({ tipDismissed: true }); }}>How it works</H2>
      <div className="card" style={{ margin: "0 16px", overflow: "hidden" }}>
        {steps.map(([t, s], i) => <Row key={t} first={!i} lead={<span className="d" style={{ fontSize: 30, color: day.ink, width: 18 }}>{i + 1}</span>} title={t} sub={s} />)}
      </div>
    </>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// TAB BAR — floats over the content; while a workout is open, it's one tap away
// ═══════════════════════════════════════════════════════════════════════════
const TABS = [["home", "Today", Dumbbell], ["history", "History", CalendarDays], ["progress", "Progress", TrendingUp]];
const TAB_W = 98;
// The pill's way from one place to another: a spring, stretching with its speed
function springFrames(from, to) {
  const out = [], w = 17, z = 0.78, wd = w * Math.sqrt(1 - z * z), far = to - from;
  for (let t = 0; t <= 0.5; t += 1 / 60) {
    const e = Math.exp(-z * w * t), s = 1 - e * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t)), v = e * (w * w / wd) * Math.sin(wd * t);
    out.push({ transform: `translateX(${(from + far * s).toFixed(2)}px) scaleX(${(1 + Math.min(0.26, (Math.abs(far * v) / TAB_W) * 0.028)).toFixed(3)})` });
  }
  return [...out, { transform: `translateX(${to}px) scaleX(1)` }];
}
function TabBar({ tab, onSwitch, active, rest, onResume }) {
  const at = TABS.findIndex(t => t[0] === tab);
  const [on, setOn] = useState(at); // the pill leaves right away, before the next screen is built
  const bar = useRef(null), pill = useRef(null), x = useRef(at * TAB_W), grab = useRef(null), taps = useRef(0);
  const glide = i => {
    const to = i * TAB_W, el = pill.current;
    let from = x.current;
    if (el && el.getAnimations && el.getAnimations().length) { try { from = new DOMMatrix(getComputedStyle(el).transform).m41; } catch {} }
    x.current = to;
    if (!el) return;
    if (el.getAnimations) el.getAnimations().forEach(k => k.cancel());
    el.style.transform = `translateX(${to}px)`;
    if (from !== to && el.animate && !calmMotion()) el.animate(springFrames(from, to), { duration: 517, easing: "linear" });
  };
  useLayoutEffect(() => { setOn(at); if (x.current !== at * TAB_W) glide(at); }, [at]);
  useEffect(() => () => { taps.current = -1; }, []);
  const go = i => {
    const n = ++taps.current; // only the last tap counts
    setOn(i);
    glide(i);
    if (i === at) { onSwitch(TABS[i][0]); return; }
    haptic();
    requestAnimationFrame(() => setTimeout(() => { if (taps.current === n) onSwitch(TABS[i][0]); }, 0));
  };
  // Hold it and slide along the bar, and the pill comes with you
  const spot = e => Math.max(0, Math.min((TABS.length - 1) * TAB_W, finger(e).x - boxOf(bar.current).left - 5 - TAB_W / 2));
  const drag = {
    onPointerDown: e => { grab.current = { x: finger(e).x, id: e.pointerId, moved: false }; },
    onPointerMove: e => {
      const g = grab.current;
      if (!g || (!g.moved && Math.abs(finger(e).x - g.x) < 9)) return;
      if (!g.moved) { g.moved = true; try { bar.current.setPointerCapture(g.id); } catch {} pill.current.getAnimations && pill.current.getAnimations().forEach(k => k.cancel()); }
      x.current = spot(e);
      pill.current.style.transform = `translateX(${x.current}px)`;
      setOn(Math.round(x.current / TAB_W));
    },
    onPointerUp: () => { const g = grab.current; grab.current = null; if (g && g.moved) { bar.current.dataset.slid = "1"; setTimeout(() => { if (bar.current) delete bar.current.dataset.slid; }, 60); go(Math.round(x.current / TAB_W)); } },
    onPointerCancel: () => { const g = grab.current; grab.current = null; if (g && g.moved) { setOn(at); glide(at); } },
  };
  return (
    <nav aria-label="Main" style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 200, padding: "28px 16px max(12px, calc(var(--in-bottom) - 6px))", background: `linear-gradient(to top, ${c.bg} 54%, ${a(c.bg, 82)} 72%, ${a(c.bg, 40)} 87%, ${a(c.bg, 0)})`, pointerEvents: "none" }}>
      <div style={{ maxWidth: 448, margin: "0 auto", display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
        {active && tab !== "home" ? <ResumeBar active={active} rest={rest} onResume={onResume} /> : null}
        <div ref={bar} {...drag} style={{ position: "relative", pointerEvents: "auto", display: "flex", padding: 5, borderRadius: 99, background: "var(--bar)", backdropFilter: "blur(24px) saturate(1.8)", WebkitBackdropFilter: "blur(24px) saturate(1.8)", boxShadow: "var(--float)", touchAction: "pan-y" }}>
          <span ref={pill} aria-hidden="true" style={{ position: "absolute", top: 5, left: 5, width: TAB_W, height: 54, borderRadius: 99, background: a(c.ink, 9), transform: `translateX(${x.current}px)`, willChange: "transform" }} />
          {TABS.map(([id, label, Icon], i) => (
            <button key={id} onClick={() => { if (!bar.current.dataset.slid) go(i); }} aria-current={tab === id ? "page" : undefined} className="tap" style={{ ...center, position: "relative", flexDirection: "column", gap: 3, width: TAB_W, height: 54, borderRadius: 99, color: on === i ? c.ink : c.ink3, transition: "color 220ms ease, transform 180ms cubic-bezier(0.2, 0.8, 0.3, 1)" }}>
              <Icon size={22} strokeWidth={2.15} />
              <span style={{ fontSize: 12, fontWeight: 650 }}>{label}</span>
              {i === at ? null : <Tick />}
            </button>
          ))}
        </div>
      </div>
    </nav>
  );
}
function ResumeBar({ active, rest, onResume }) {
  const now = useNow(500);
  const day = findDay(active.dayId) || DAYS[0];
  const left = rest ? rest.endsAt - now : 0;
  return (
    <button onClick={onResume} className="tap" style={{ pointerEvents: "auto", width: "100%", display: "flex", alignItems: "center", gap: 12, height: 56, padding: "0 8px 0 18px", borderRadius: 99, background: day.color, color: day.on, boxShadow: "var(--float)" }}>
      <span className="num" style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 16, fontWeight: 650 }}>{day.label}, {fmtClock(clockOf(active, now))}</span>
        <span style={{ display: "block", fontSize: 13, opacity: 0.88 }}>{left > 0 ? `Resting, ${fmtClock(left + 999)} left` : `${doneCount(active)} of ${setCount(active)} sets`}</span>
      </span>
      <span style={{ ...center, height: 40, padding: "0 18px", borderRadius: 99, background: "#fff", color: day.deep, fontSize: 15, fontWeight: 650 }}>Resume</span>
    </button>
  );
}
// ═══════════════════════════════════════════════════════════════════════════
// WORKOUT — the whole day on one page: every lift, with what to aim for. The one you're on
// opens in place to show its sets, and the set you're on opens inside that, so you enter
// its numbers right where they stay.
// ═══════════════════════════════════════════════════════════════════════════
// Whatever is marked data-glide travels from where it was to where it ends up, along with
// the thing it sits in, and numbers (data-num) grow or shrink on the way. The set that opens
// (data-live) unrolls as the rows below make room. Call what this returns right before the
// change. `place` scrolls, as part of the same move.
function useGlide(box, place) {
  const was = useRef(null), running = useRef([]);
  const all = () => (box.current ? [...box.current.querySelectorAll("[data-glide]")] : []);
  const tint = el => getComputedStyle(el).color;
  useLayoutEffect(() => {
    const at = was.current;
    was.current = null;
    if (!at) return;
    running.current.forEach(x => x.cancel());
    running.current = [];
    place();
    if (calmMotion()) return;
    const moved = new Map(), now = all().map(el => [el, boxOf(el)]); // measured before anything starts moving
    for (const [el, to] of now) {
      const from = at.get(el.dataset.glide), num = "num" in el.dataset;
      if (!from || !el.animate) continue;
      const up = el.parentElement.closest("[data-glide]"), along = (up && moved.get(up)) || { x: 0, y: 0 };
      const d = { x: num ? from.x - to.left : 0, y: from.y - to.top }, x = d.x - along.x, y = d.y - along.y, k = num ? from.h / to.height : 1;
      const grew = el.hasAttribute("data-live") ? Math.max(0, to.height - from.h) : 0;
      moved.set(el, d);
      if (num && from.text !== el.textContent) continue; // a different number, so it isn't the same thing moving
      if (Math.abs(x) < 1 && Math.abs(y) < 1 && Math.abs(k - 1) < 0.02 && !grew) continue;
      const start = { transform: `translate(${x}px, ${y}px) scale(${k})` }, end = { transform: "none" };
      if (num) { start.color = from.color; end.color = tint(el); el.style.transformOrigin = "0 0"; }
      if (grew) { start.clipPath = `inset(0 0 ${grew}px 0 round 20px)`; end.clipPath = "inset(0 0 0 0 round 20px)"; }
      running.current.push(el.animate([start, end], { duration: 380, easing: EASE }));
    }
  });
  return () => { was.current = new Map(all().map(el => { const r = boxOf(el); return [el.dataset.glide, { x: r.left, y: r.top, h: r.height, text: el.textContent, color: tint(el) }]; })); };
}

// A name for each set, and each lift, that stays the same while others come and go around it
const nth = keys => { const n = {}; return keys.map(k => { n[k] = (n[k] || 0) + 1; return n[k] > 1 ? `${k}.${n[k]}` : String(k); }); };
const idsOf = sets => nth(sets.map(placeOf));
const setH = () => (tall() ? 47 : 44); // a set's line

// `history` is what came before this workout. `past` means you're adding to one that's
// already finished, or one you forgot: no clock, and it saves as you go. `first` is the
// lift to open on. `onUndo(text, fn)` offers a way back: fn puts right the workout it's
// given. `onEmpty` is for when you delete the last thing you logged in a finished one.
function WorkoutScreen({
  workout, history, past, first, bodyweight, onBodyweightChange, notes, onNoteChange,
  rest, onStartRest, onAdjustRest, onClearRest, onUpdate, onUndo, onEmpty, onFinish, onDiscard, onBack, onLift,
}) {
  const day = findDay(workout.dayId) || DAYS[0];
  const list = workout.exercises, at = workout.startedAt, live = !past && isLive(workout);
  const [cur, setCur] = useState(() => { const i = first ? list.findIndex(ex => ex.name === first) : -1; return i >= 0 ? i : Math.max(0, list.findIndex(ex => !isExerciseDone(ex))); });
  const [sel, setSel] = useState(null);       // a set picked by hand, else the first open one
  const [pad, setPad] = useState(null);       // "weight" | "reps" while the number pad is up
  const [sheet, setSheet] = useState(null);   // lift | weights | trend | swap | add | note | rest | left
  const [ask, setAsk] = useState(null);       // the set just logged, for "reps left"
  const [rev, redraw] = useState(0);          // bumps when a lift's own settings change
  const [scrolled, setScrolled] = useState(false);
  const [rowH, setRowH] = useState(50);       // a row of the list, as tall as lets the whole day fit on one screen
  const page = useRef(null), padBox = useRef(null), padWas = useRef(null);
  const ei = Math.min(cur, Math.max(0, list.length - 1));
  const ex = list[ei] || null;

  // Keep the screen awake while you're training
  useEffect(() => {
    if (!live) return;
    let lock = null, off = false;
    const get = async () => {
      try {
        if (!("wakeLock" in navigator) || document.visibilityState !== "visible") return;
        lock = await navigator.wakeLock.request("screen");
        if (off) lock.release().catch(() => {});
      } catch {}
    };
    get();
    document.addEventListener("visibilitychange", get);
    return () => { off = true; document.removeEventListener("visibilitychange", get); if (lock) lock.release().catch(() => {}); };
  }, [live]);
  useEffect(() => {
    if (!ask) return;
    const t = setTimeout(() => setAsk(null), 30000);
    return () => clearTimeout(t);
  }, [ask]);

  useEffect(() => { if (onLift) onLift(ex ? ex.name : null); }, [ex && ex.name]);

  // Whatever the last undo was for, it's out of the way once something else opens
  useEffect(() => { if (pad || sheet) onUndo(null); }, [pad, sheet]);

  // The page stays still unless the lift you're on, or at least the set, would be cut off
  const place = () => {
    const box = page.current, el = box && box.querySelector("[data-live]");
    if (!el) return;
    const top = e => { let y = 0; for (; e && e !== box; e = e.offsetParent) y += e.offsetTop; return y; };
    const room = box.clientHeight - (pad && padBox.current ? padBox.current.offsetHeight : 0);
    let y = box.scrollTop;
    for (const [e, gap] of [[el.closest("section"), 10], [el, 14]]) {
      const from = top(e) - gap, to = top(e) + e.offsetHeight + gap;
      if (to > y + room) y = to - room;
      if (from < y) y = from;
    }
    box.scrollTop = y;
  };
  const glide = useGlide(page, place), movedAt = useRef(0), placeNow = useRef(place);
  placeNow.current = place;
  const hold = () => { movedAt.current = performance.now(); glide(); };
  useLayoutEffect(() => {
    const most = Math.max(1, ...list.map(e => e.sets.length)), card = 299 + setH() * (most - 1); // the tallest lift, opened
    const f = () => {
      if (page.current) setRowH(Math.max(46, Math.min(tall() ? 60 : 56, Math.floor((page.current.clientHeight - homeBar() - card) / Math.max(1, list.length - 1)))));
      placeNow.current();
    };
    f();
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  useLayoutEffect(() => { placeNow.current(); }, [rowH]);
  // A second tap while things are still moving would land on whatever took their place, so
  // it's ignored
  const tooSoon = e => { if (e.target.type !== "checkbox" && performance.now() - movedAt.current < 280) { e.preventDefault(); e.stopPropagation(); } };

  const go = i => {
    if (i === ei || i < 0 || i >= list.length) return;
    haptic(); hold();
    setCur(i); setSel(null); setPad(null); setAsk(null);
  };
  const showPad = x => { haptic(); glide(); setPad(x); };

  const total = setCount(workout), logged = doneCount(workout), allDone = total > 0 && logged === total;
  // The next lift with sets left, looking forward first
  const nextLift = (from => { for (let k = 1; k <= list.length; k++) { const j = (from + k) % list.length; if (j !== from && !isExerciseDone(list[j])) return j; } return -1; })(ei);
  const last = allDone || nextLift < 0;

  const bw = ex ? exIsBW(ex) : false;
  const lastSets = useMemo(() => (ex ? findLastSessionSets(history, ex.name) : null), [history, ex && ex.name]);
  const targets = useMemo(() => (ex ? nextTargets(history, ex.name, ex.targetReps, bw, at) : null), [history, ex && ex.name, ex && ex.targetReps, bw, rev]);
  const stats = useMemo(() => (ex ? priorStats(history, ex.name) : null), [history, ex && ex.name]);
  // A lift that hasn't moved in a while can come down 10% before you start it
  const stuck = useMemo(() => (ex && !past ? stuckOn(history, ex.name) : null), [history, ex && ex.name, rev]);
  const eased = !!targets && targets.ease && !past, offer = !!ex && !ex.sets.some(s => s.done) && (eased || (stuck && tenthOff(stuck.weight, ex.name, bw) < stuck.weight));
  const ease = on => { haptic(); hold(); setEased(history, ex.name, on); redraw(x => x + 1); };
  const barbell = !!ex && !bw && isBarbell(ex.name);
  const perSide = barbell && getPerSide(ex.name), barLb = ex ? getBar(ex.name) : 45;
  const ids = ex ? idsOf(ex.sets) : [], open = ex ? firstOpenSet(ex) : -1;
  const picked = sel !== null && ids.includes(sel), si = picked ? ids.indexOf(sel) : open;
  const set = ex && si >= 0 ? ex.sets[si] : null;
  const setName = i => (ex.sets[i].warmup ? "Warm-up" : `Set ${ex.sets.slice(0, i + 1).filter(s => !s.warmup).length}`);

  // What a set shows: what you logged, or what it would be logged with
  const shown = i => {
    const s = ex.sets[i];
    if (s.done) return { weight: s.weight, reps: s.reps };
    const p = planFor(ex, lastSets, targets, bw, i);
    return p ? { weight: p.weight, reps: p.reps } : { weight: s.weight, reps: s.reps };
  };
  const v = set ? shown(si) : null;
  const ready = !!v && Number(v.reps) > 0 && (bw || v.weight !== "");

  const mapEx = fn => ({ ...workout, exercises: list.map((e, i) => (i === ei ? fn(e) : e)) });
  const mapSet = (i, fn) => mapEx(e => ({ ...e, sets: e.sets.map((s, j) => (j === i ? fn(s) : s)) }));
  const patch = p => onUpdate(mapSet(si, s => ({ ...s, ...v, ...p, edited: true })), false);
  // The same lift in a later copy of this workout, for undoing something done to it
  const later = fn => w => {
    const i = w.exercises[ei] && w.exercises[ei].name === ex.name ? ei : w.exercises.findIndex(e => e.name === ex.name);
    hold();
    return { ...w, exercises: w.exercises.map((e, j) => (j === i ? fn(e) : e)) };
  };

  function afterLog(next, warmup) {
    if (next.exercises.every(isExerciseDone)) onClearRest(); // nothing left to rest for
    else if (live && !warmup) onStartRest(parseRestSeconds(ex.rest), ex.name);
    setSel(null); setPad(null);
  }
  function log() {
    if (!ready) { showPad(v && v.weight === "" && !bw ? "weight" : "reps"); return; }
    haptic(); hold();
    const next = mapSet(si, s => ({ ...s, weight: v.weight === "" ? "0" : v.weight, reps: v.reps, done: true, at: Date.now() }));
    onUpdate(next, true);
    setAsk(live && !set.warmup ? ids[si] : null);
    afterLog(next, set.warmup);
  }
  const plan = ex ? planSets(ex, lastSets, targets, bw) : null;
  function logAll() {
    haptic(); hold();
    const now = Date.now(), before = ex.sets;
    const next = mapEx(e => ({ ...e, sets: e.sets.map((s, i) => { const p = plan.find(x => x.i === i); return p ? { ...s, weight: p.weight, reps: p.reps, done: true, at: now } : s; }) }));
    onUpdate(next, true);
    onUndo(`${plural(plan.length, "set")} logged`, later(e => { onClearRest(); return { ...e, sets: e.sets.map((s, i) => (s.at === now ? before[i] || s : s)) }; }));
    setAsk(null);
    afterLog(next, false);
  }
  const setRir = r => { haptic(); onUpdate(mapSet(ids.indexOf(ask), s => ({ ...s, rir: r })), true); setAsk(null); };
  const addSet = () => {
    haptic(); hold();
    const l = ex.sets[ex.sets.length - 1];
    onUpdate(mapEx(e => ({ ...e, sets: [...e.sets, { weight: l ? l.weight : "", reps: l ? l.reps : "", done: false, k: nextPlace(e.sets) }] })), true);
    setSel(null);
  };
  // Every set keeps its place against last time while others come and go
  const held = sets => sets.map((s, i) => ({ ...s, k: placeOf(s, i) }));
  function deleteSet(j) {
    if (ex.sets.length === 1) { removeLift(ei); return; }
    const s = held(ex.sets)[j];
    if (past && s.done && logged === 1) { onEmpty(); return; }
    haptic(); hold();
    onUpdate(mapEx(e => ({ ...e, sets: held(e.sets).filter((_, i) => i !== j) })), true);
    onUndo(`${setName(j)} deleted`, later(e => { const l = [...e.sets]; l.splice(Math.min(j, l.length), 0, s); return { ...e, sets: l }; }));
    if (j === si) { setSel(null); setPad(null); }
  }
  function removeLift(i) {
    const gone = list[i], n = gone.sets.filter(s => s.done).length;
    if (past && n && n === logged) { onEmpty(); return; }
    haptic(); hold();
    if (i < ei) setCur(ei - 1); else if (i === ei) { setSel(null); setPad(null); setAsk(null); }
    onUpdate({ ...workout, exercises: list.filter((_, j) => j !== i) }, true);
    onUndo(`${shortLiftName(gone.name)} removed`, w => { hold(); const l = [...w.exercises]; l.splice(Math.min(i, l.length), 0, gone); return { ...w, exercises: l }; });
  }
  // Half of today's heaviest set, then three quarters if you add a second
  const addWarmup = () => {
    haptic(); hold();
    const heaviest = Math.max(0, ...ex.sets.map((s, i) => (s.warmup ? 0 : Number(shown(i).weight) || 0)));
    const n = ex.sets.filter(s => s.warmup).length, w = Math.max(barbell ? barLb : 0, roundLoad(heaviest * (n ? 0.75 : 0.5), ex.name));
    const s = { weight: heaviest || bw ? String(w) : "", reps: n ? "4" : "8", done: false, warmup: true, edited: true, k: -1 };
    onUpdate(mapEx(e => { const l = held(e.sets); return { ...e, sets: [...l.slice(0, open), s, ...l.slice(open)] }; }), true);
    setSel(null);
  };
  // One step up or down, landing on a weight you can load
  function stepWeight(d) {
    if (v.weight === "" && !bw) { patch({ weight: String(barbell ? barLb : 20) }); return; }
    const step = loadStep(ex.name), base = perSide ? barLb : 0, n = ((Number(v.weight) || 0) - base) / step;
    patch({ weight: String(base + step * Math.max(0, d > 0 ? Math.floor(n + 1e-6) + 1 : Math.ceil(n - 1e-6) - 1)) });
  }
  const nextStep = () => { haptic(); setStep(ex.name, STEP_OPTIONS[(STEP_OPTIONS.indexOf(getStep(ex.name)) + 1) % STEP_OPTIONS.length]); redraw(x => x + 1); };
  const stepReps = d => patch({ reps: String(Math.max(1, Math.min(99, (Number(v.reps) || (d > 0 ? 7 : 9)) + d))) });

  function pickExercise(item) {
    const name = item.name.trim();
    if (!name) return;
    const isBw = isBodyweight(name);
    hold();
    if (sheet === "swap") {
      const n = { name, bw: isBw, swappedFrom: ex.swappedFrom || ex.name, targetSets: ex.targetSets, targetReps: item.reps || ex.targetReps, rest: item.rest || ex.rest, sets: buildSets(history, name, ex.sets.length) };
      onUpdate(mapEx(() => n), true);
    } else {
      const n = Math.max(1, Math.min(10, Number(item.sets) || 3));
      onUpdate({ ...workout, exercises: [...list, { name, bw: isBw, targetSets: n, targetReps: item.reps || "8–12", rest: item.rest || "90 s", sets: buildSets(history, name, n) }] }, true);
      setCur(list.length);
    }
    setSel(null); setSheet(null); setAsk(null);
  }

  const note = ex ? notes[ex.name] || "" : "";
  const lastOf = i => (lastSets && !ex.sets[i].warmup ? lastSets[placeOf(ex.sets[i], i)] : null);
  const work = l => (l || []).filter(s => !s.warmup), [beat, against] = !ex || set ? [0, 0] : beatOf(work(ex.sets), work(lastSets));
  // One quiet line under the name: the plan, or how it went and what it's earned
  const after = ex && !set ? jumpAfter(ex) : null, up = after ? inLb(after.to, bw) : "";
  const about = !ex ? "" : !set ? (past ? "Tap to change, swipe left to delete"
    : after && !after.toGo ? `Every set hit ${after.max}. ${cap(up)} next time` : targets && targets.comeback ? "First time back, done"
    : after ? `${beat ? `${beat} of ${plural(against, "set")} up, ` : ""}${plural(after.toGo, "rep")} from ${up}` : beat ? `${beat} of ${plural(against, "set")} beat last time` : "Done")
    : `${plural(work(ex.sets).length, "set")} of ${ex.targetReps}${!lastSets ? ", first time" : targets && targets.comeback ? ", easing back in" : eased ? ", 10% lighter" : targets && targets.increase ? ", time to go up" : ""}`;
  // What each lift has in store today, for the list
  const keys = nth(list.map(e => e.name)), plans = list.map(e => `${e.name} ${e.targetReps}`).join("|");
  const aims = useMemo(() => list.map(e => recommendNextSet(history, e.name, e.targetReps, exIsBW(e), at)), [history, plans, rev]);

  // The open set's numbers keep one size for the whole lift, set by the widest they get
  const face = i => { const w = shown(i).weight; return bw ? overReps({ weight: w }, bw) : w; };
  const digits = ex ? Math.max(bw ? 1 : 2, ...ids.map((_, i) => (String(face(i)).match(/\d+/) || [""])[0].length)) : 2;
  const arrow = viewW() < 400 ? 38 : 46, roomW = (Math.min(480, viewW()) - 60) * 0.541 - 2 * arrow - 16;
  const size = Math.min(tall() ? 44 : 38, Math.floor(roomW / ((bw ? 0.46 : 0) + 0.51 * digits + 0.81)));
  const wide = ex ? Math.max(...ids.map((_, i) => emsOf(face(i) || "0"))) : 0;

  // The number pad comes up like a keyboard, and slides away with its last keys on it
  const padUp = useLinger(set ? pad : null, 260), side = perSide && pad === "weight";
  if (pad && set) {
    padWas.current = (
      <SetPad key={`${ei} ${ids[si]} ${pad}`} {...{ v, side }} last={lastSets ? lastSets[placeOf(set, si)] : null} bar={barLb} kind={pad === "reps" ? "reps" : bw ? "bw" : side ? "side" : "weight"} tone={day} step={getStep(ex.name)}
        onChange={patch} next={pad === "weight" ? "Next" : set.done ? "Done" : "Log"} ready={pad === "weight" || ready}
        onNext={felt(() => (pad === "weight" ? setPad("reps") : set.done ? (glide(), setSel(null), setPad(null)) : log()), wakeSound)} onClose={() => showPad(null)} />
    );
  }
  const caption = !set ? null : [set.warmup ? "Warm-up" : null,
    v.weight === "" && !bw ? "Tap a number to type it" : perSide ? (side ? `${v.weight} lb total` : `${totalToSide(v.weight, barLb)} lb a side`)
    : barbell && !bw ? platesText(v.weight, barLb) : null].filter(Boolean).map((x, i) => (i ? x[0].toLowerCase() + x.slice(1) : x)).join(", ");
  const unit = !set ? null : side ? "lb a side" : !bw ? "lb" : Number(v.weight) > 0 ? "lb added" : "bodyweight";
  const pill = { position: "relative", display: "flex", alignItems: "center", gap: 6, height: 36, padding: "0 14px", borderRadius: 99, fontSize: 15, fontWeight: 600 };
  const act = { height: tall() ? 58 : 52, borderRadius: 17 }, small = { ...act, width: 56, flexShrink: 0, padding: 0 };

  return (
    <div className="screen" onClickCapture={tooSoon} style={{ position: "relative", display: "flex", flexDirection: "column", overflow: "hidden", background: c.bg }}>
      <header style={{ position: "relative", zIndex: 2, flexShrink: 0, display: "flex", alignItems: "center", gap: 10, padding: `${barTop} 16px 10px`, background: c.bg, boxShadow: scrolled ? `0 1px 0 ${c.line}` : "none", transition: "box-shadow 180ms ease" }}>
        <RoundBtn label="Back" lift onClick={onBack}><ChevronLeft size={24} strokeWidth={2.4} style={{ marginLeft: -2 }} /></RoundBtn>
        <div style={{ flex: 1, minWidth: 0, paddingLeft: 2 }}>
          <h1 style={{ fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.2 }}>{day.label}</h1>
          <div className="num clip" style={{ fontSize: 14, color: c.ink3 }}>
            {past ? `${fmtDay(at)}, ${plural(logged, "set")}` : <>{logged} of {total} sets{rest ? null : <>, <span role="timer" aria-label={live ? "Workout time" : "Workout time, stopped at two hours"}><Clock w={workout} /></span></>}</>}
          </div>
        </div>
        {rest ? <RestPill rest={rest} day={day} onOpen={() => { haptic(); setSheet("rest"); }} onClear={onClearRest} /> : null}
        {past || logged ? <button onClick={onFinish} aria-label={past ? "Done" : "Finish workout"} className="tap" style={{ height: 40, padding: "0 18px", borderRadius: 99, flexShrink: 0, fontSize: 15, fontWeight: 650, background: allDone || past ? day.color : a(day.color, 13), color: allDone || past ? day.on : day.ink }}>{past ? "Done" : "Finish"}</button> : null}
      </header>

      <div ref={page} onClick={e => pad && !e.target.closest("[data-live]") && showPad(null)} onScroll={e => setScrolled(e.currentTarget.scrollTop > 4)} className="num roll" style={{ position: "relative", flex: 1, minHeight: 0 }}><div className="fill" style={{ paddingBottom: `calc(var(--in-bottom) + ${pad ? 346 : 14}px)` }}>
        {list.map((e, i) => i !== ei ? (
          <SwipeRow key={keys[i]} far label={`Remove ${shortLiftName(e.name)}`} onDelete={() => removeLift(i)} data-glide={`lift ${keys[i]}`} style={{ height: rowH, background: c.bg }}>
            <LiftRow ex={e} aim={aims[i]} day={day} line={i > 0 && i - 1 !== ei} onClick={() => go(i)} />
          </SwipeRow>
        ) : (
          <section key={keys[i]} aria-label={ex.name} data-glide={`lift ${keys[i]}`} style={{ position: "relative", padding: "3px 10px 7px", background: c.bg }}>
            <div className="card" style={{ padding: "12px 8px 2px", overflow: "hidden" }}>
              <div style={{ display: "flex", alignItems: "flex-start", padding: "0 2px 0 10px" }}>
                <h2 className="d" style={{ flex: 1, minWidth: 0, fontSize: 29, lineHeight: 1.02, padding: "4px 0 2px", textWrap: "balance" }}>{ex.name}</h2>
                <RoundBtn label={`${ex.name} trend`} size={38} onClick={() => { haptic(); setSheet("trend"); }} style={{ background: "none", color: c.ink3 }}><TrendingUp size={21} strokeWidth={2.2} /></RoundBtn>
                <RoundBtn label={`${ex.name} options`} size={38} onClick={() => { haptic(); setSheet("lift"); }} style={{ background: "none", color: c.ink3 }}><MoreHorizontal size={22} strokeWidth={2.4} /></RoundBtn>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "0 10px 7px", fontSize: 14, color: c.ink3 }}>
                <span style={!set && !past && (beat || (after && !after.toGo)) ? { color: c.good, fontWeight: 600 } : null}>{about}</span>{lastSets ? <span style={{ whiteSpace: "nowrap" }}>Last time</span> : null}
              </div>
              {ex.swappedFrom || note ? (
                <div style={{ padding: "0 10px 7px", marginTop: -3, fontSize: 15 }}>
                  {ex.swappedFrom ? <p style={{ color: c.ink3 }}>In place of {shortLiftName(ex.swappedFrom)} today</p> : null}
                  {note ? <button onClick={() => setSheet("note")} aria-label={`Setup note: ${note}`} className="tap clip" style={{ display: "block", maxWidth: "100%", fontWeight: 600, padding: "2px 0" }}>{note}</button> : null}
                </div>
              ) : null}
              {offer ? (
                <div className="fade" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 46, margin: "0 0 8px", padding: "6px 6px 6px 12px", borderRadius: 17, background: a(c.caution, 11), fontSize: 15, lineHeight: 1.3 }}>
                  <span>{eased ? "Lighter today, then build back up" : `Stuck at ${inLb(stuck.weight, bw)} for ${stuck.n} sessions`}</span>
                  <button onClick={() => ease(!eased)} className="tap" style={{ ...pill, height: 34, padding: "0 13px", flexShrink: 0, background: c.surface, whiteSpace: "nowrap" }}>{eased ? "Undo" : "Take 10% off"}<Tick /></button>
                </div>
              ) : null}
              {bw && !bodyweight ? <div style={{ padding: "0 4px 10px" }}><BodyweightAsk onSave={onBodyweightChange} tone={day} /></div> : null}
              {ex.sets.map((s, j) => {
                const on = j === si, id = `${keys[ei]} ${ids[j]}`, x = shown(j), name = setName(j), last = lastOf(j), asked = ask === ids[j];
                const label = `${name}, ${x.reps ? `${fmtLoadText(x.weight, bw)} for ${x.reps}` : "no numbers yet"}${s.done ? ", logged" : ""}`;
                return (
                  <SwipeRow key={ids[j]} far label={`Delete ${name.toLowerCase()}`} onDelete={() => deleteSet(j)} data-glide={`set ${id}`} {...(on ? { "data-live": "", role: "group", "aria-label": label } : null)} style={{ height: on ? undefined : setH() }}>
                    {on ? (
                      <OpenSet {...{ id, name, size, arrow, day, pad, last, bw, unit, stepWeight, stepReps }} aim={s.warmup ? null : ex.targetReps} weight={side ? totalToSide(x.weight, barLb) : face(j)} reps={x.reps} caption={pad && rest && !side ? <RestWords rest={rest} /> : caption} onPad={showPad}>
                        {picked ? <Btn kind="card" label={`Delete ${name.toLowerCase()}`} onClick={felt(() => deleteSet(j))} style={{ ...small, color: c.danger }}><Trash2 size={20} strokeWidth={2.1} /></Btn> : null}
                        {s.done ? <Btn kind="card" label={`Undo ${name.toLowerCase()}`} onClick={felt(() => { haptic(); hold(); onUpdate(mapSet(j, q => ({ ...q, done: false })), true); setSel(null); })} style={{ ...small, width: 84 }}>Undo</Btn> : null}
                        <Btn kind="solid" tone={day} onClick={felt(s.done ? () => { haptic(); hold(); setSel(null); } : log, wakeSound)} style={act}>{s.done ? "Done" : `Log ${name.toLowerCase()}`}</Btn>
                      </OpenSet>
                    ) : (
                      <SetRow {...{ s, id, day, wide, label, last, bw }} n={name.replace(/\D/g, "")} weight={face(j) || "0"} reps={x.reps} aim={ex.targetReps} fresh={asked}
                        pr={s.done ? prKind(stats, s, bw, bodyweight) : null} diff={s.done && !s.warmup ? setDiff(s, last) : null}
                        onAsk={asked && SETTINGS.askRir !== false ? () => { haptic(); setSheet("left"); } : null}
                        onOpen={() => { haptic(); hold(); setPad(null); setSel(j === open ? null : ids[j]); }} />
                    )}
                  </SwipeRow>
                );
              })}
              {!set ? <div data-live="" data-glide={`done ${keys[ei]}`} className="rise" style={{ padding: "6px 2px 0" }}><Btn kind="solid" tone={day} onClick={felt(() => (last ? onFinish() : go(nextLift)))} style={act}><span className="clip">{!last ? `Next: ${shortLiftName(list[nextLift].name)}` : past ? "Done" : "Finish workout"}</span></Btn></div> : null}
              <div data-glide={`foot ${keys[ei]}`} style={{ display: "flex", justifyContent: "space-between", padding: `${set ? 3 : 8}px 6px 6px` }}>
                <button onClick={addSet} className="tap" style={{ ...pill, paddingLeft: 11, background: KEY, color: c.ink }}><Plus size={17} strokeWidth={2.6} aria-hidden="true" />Add a set<Tick /></button>
                {!live && plan ? <button onClick={logAll} aria-label={`Log ${open > 0 ? "the other" : "all"} ${plan.length} as planned`} className="tap" style={{ ...pill, background: a(day.color, 12), color: day.ink }}>Log {open > 0 ? "the other" : "all"} {plan.length} as planned<Tick /></button> : null}
              </div>
            </div>
          </section>
        ))}
        {ex ? (
          <div data-glide="end" style={{ position: "relative", display: "flex", justifyContent: "space-between", margin: "0 20px", borderTop: `1px solid ${ei === list.length - 1 ? "transparent" : c.line}`, background: c.bg, fontSize: 16, fontWeight: 600 }}>
            <button onClick={() => { haptic(); setSheet("add"); }} className="tap" style={{ display: "flex", alignItems: "center", gap: 8, height: 52, color: c.ink2 }}><Plus size={19} strokeWidth={2.4} style={{ marginLeft: -2 }} />Add a lift</button>
            {past ? null : <button onClick={onDiscard} aria-label="Discard workout" className="tap" style={{ height: 52, color: c.danger }}>Discard</button>}
          </div>
        ) : <div style={{ paddingTop: 20 }}><Empty title="No lifts left" sub="Add one, or go back." tone={day} action={{ label: "Add a lift", fn: () => setSheet("add") }} /></div>}
      </div></div>

      {padUp ? (
        <Pulled box={padBox} onAway={() => showPad(null)} className="sheet-up" aria-hidden={!pad} style={{ touchAction: "none", position: "absolute", zIndex: 2, left: 0, right: 0, bottom: 0, padding: "14px 16px calc(var(--in-bottom) + 12px)", background: c.surface, borderRadius: "28px 28px 0 0", boxShadow: `0 -8px 30px -12px rgba(21,24,28,0.2), 0 200px 0 ${c.surface}`, transform: pad ? "none" : "translateY(103%)", transition: `transform 260ms ${EASE}`, pointerEvents: pad ? "auto" : "none" }}>{padWas.current}</Pulled>
      ) : null}

      {sheet === "lift" && ex ? (
        <Menu plain title={ex.name} message={`${plural(Number(ex.targetSets) || ex.sets.length, "set")} of ${ex.targetReps}, ${ex.rest} rest`} onDismiss={() => setSheet(null)} actions={[
          { label: note ? "Edit setup note" : "Add a setup note", icon: Pencil, fn: () => setSheet("note") },
          ...(open >= 0 ? [{ label: "Add a warm-up set", icon: Plus, fn: () => { addWarmup(); setSheet(null); } }] : []),
          ...(picked || (set && set.warmup) ? [{ label: "This set is a warm-up", icon: Minus, on: !!set.warmup, fn: () => { haptic(); onUpdate(mapSet(si, s => ({ ...s, ...(v.reps ? v : null), edited: true, warmup: !s.warmup })), true); } }] : []),
          ...(live && plan ? [{ label: `Log ${open > 0 ? "the other" : "all"} ${plan.length} as planned`, icon: Check, fn: () => { logAll(); setSheet(null); } }] : []),
          barbell ? { label: "Bar and weight steps", icon: Dumbbell, fn: () => setSheet("weights") } : { label: "Weight goes up by", icon: ChevronsUpDown, value: `${getStep(ex.name)} lb`, fn: nextStep },
          { label: "Swap for another lift", icon: ArrowLeftRight, fn: () => setSheet("swap") },
          { label: "Remove from today", icon: Trash2, variant: "danger", fn: () => { setSheet(null); removeLift(ei); } },
          { label: "Done", variant: "cancel", fn: () => setSheet(null) },
        ]} />
      ) : sheet === "weights" && ex ? (
        <Menu plain title="Bar and weight steps" message={ex.name} onDismiss={() => setSheet(null)} actions={[
          { label: "Weight goes up by", icon: ChevronsUpDown, value: `${getStep(ex.name)} lb${perSide ? " a side" : ""}`, fn: nextStep },
          { label: "Type weight per side", icon: Dumbbell, on: perSide, fn: () => { haptic(); setPerSide(ex.name, !perSide); redraw(x => x + 1); } },
          { label: "Bar weight", icon: Minus, value: `${barLb} lb`, fn: () => { haptic(); setBar(ex.name, BAR_OPTIONS[(BAR_OPTIONS.indexOf(barLb) + 1) % BAR_OPTIONS.length]); redraw(x => x + 1); } },
          { label: "Done", variant: "cancel", fn: () => setSheet(null) },
        ]} />
      ) : sheet === "rest" && rest ? (
        <RestSheet {...{ rest, day }} onAdjust={onAdjustRest} onClear={onClearRest} onClose={() => setSheet(null)}
          next={set ? { title: `Next, ${setName(si).toLowerCase()}`, sub: v.weight === "" && !bw ? shortLiftName(ex.name) : barbell ? platesText(v.weight, barLb) : shortLiftName(ex.name), w: v.weight, r: v.reps, bw }
            : last ? null : { title: `Next, ${shortLiftName(list[nextLift].name)}`, sub: plural(list[nextLift].sets.length, "set"), w: aims[nextLift] ? aims[nextLift].weight : "", r: aims[nextLift] ? aims[nextLift].reps : "", bw: exIsBW(list[nextLift]) }} />
      ) : sheet === "left" && ask ? (
        <Sheet title="Reps left" sub="How many more you had in you on that set." onClose={() => setSheet(null)}>
          {close => (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, paddingBottom: 4 }}>
              {[0, 1, 2, 3].map(n => <button key={n} onClick={() => { setRir(n); close(); }} aria-label={`${n === 3 ? "3 or more" : n} reps left in that set`} className="card tap d" style={{ ...center, position: "relative", height: 84, fontSize: 42 }}>{n === 3 ? "3+" : n}<Tick /></button>)}
            </div>
          )}
        </Sheet>
      ) : sheet === "note" && ex ? (
        <NoteSheet name={ex.name} note={note} tone={day} onSave={t => { onNoteChange(ex.name, t); setSheet(null); }} onClose={() => setSheet(null)} />
      ) : sheet === "trend" && ex ? (
        <LiftSheet name={ex.name} history={history} day={day} today={!past && !ex.sets.some(s => s.done)} onTarget={() => redraw(x => x + 1)} onClose={() => setSheet(null)} />
      ) : sheet === "swap" || sheet === "add" ? (
        <Sheet title={sheet === "swap" ? `Swap ${shortLiftName(ex.name)}` : "Add a lift"} sub={sheet === "swap" ? "Just for today. Your routine stays the same." : null} onClose={() => setSheet(null)}>
          <ExercisePicker onPick={pickExercise} prefer={sheet === "swap" ? categoryForMuscle(muscleFor(ex.name)) : DAY_CATEGORY[day.id]} tone={day} />
        </Sheet>
      ) : null}
    </div>
  );
}
// Keeps a value around for a moment after it's gone, so what it shows can slide away
function useLinger(value, ms) {
  const [kept, keep] = useState(value);
  useEffect(() => {
    if (value) { keep(value); return; }
    const t = setTimeout(() => keep(null), ms);
    return () => clearTimeout(t);
  }, [value]);
  return value || kept;
}

// A lift you're not on: how many sets and the one to aim for, or how it went
function LiftRow({ ex, aim, day, line, onClick }) {
  const bw = exIsBW(ex), n = ex.sets.filter(s => s.done).length, all = isExerciseDone(ex);
  const work = ex.sets.filter(s => s.done && !s.warmup), set = all && work.length ? bestSet(work, bw) : aim;
  return (
    <button onClick={onClick} aria-label={`${ex.name}, ${n} of ${ex.sets.length} sets`} className="tap" style={{ display: "block", width: "100%", height: "100%", padding: "0 20px" }}>
      <span style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto minmax(94px, auto)", alignItems: "center", gap: 10, height: "100%", borderTop: `1px solid ${line ? c.line : "transparent"}` }}>
        <span className="clip" style={{ fontSize: 17, fontWeight: 600, letterSpacing: "-0.015em", color: all ? c.ink3 : c.ink }}>{shortLiftName(ex.name)}</span>
        {all ? <Check size={18} strokeWidth={3.2} color={day.ink} /> : <span style={{ fontSize: 15, color: n ? day.ink : c.ink3, fontWeight: n ? 600 : 400 }}>{n ? `${n} of ${ex.sets.length}` : plural(ex.sets.length, "set")}</span>}
        <span className="d" style={{ textAlign: "right", fontSize: 23, color: all ? c.ink3 : c.ink }}>{set ? <SetText col short w={set.weight} r={set.reps} bw={bw} /> : <span style={{ fontSize: 18 }}>{ex.targetReps}</span>}</span>
      </span>
    </button>
  );
}

// A set you're not on, done or still to come, with last time beside it. Tap it to open it.
// Once it's logged, what it was worth is on the right straight away.
function SetRow({ s, n, id, weight, reps, day, wide, label, aim, fresh, pr, diff, last, bw, onAsk, onOpen }) {
  const tag = s.warmup ? "Warm-up" : s.rir !== undefined && s.rir !== null ? `${Number(s.rir) >= 3 ? "3+" : s.rir} left` : null;
  const won = { fontSize: 15, fontWeight: 600, color: c.good, whiteSpace: "nowrap" };
  return (
    <div style={{ position: "relative", display: "grid", gridTemplateColumns: "20px minmax(0, 1fr) auto", alignItems: "center", gap: 12, height: "100%", padding: "0 10px" }}>
      <button onClick={onOpen} aria-label={label} className="cover" />
      <span style={center}>{s.done ? <Check size={19} strokeWidth={3.2} color={day.ink} className={fresh ? "pop late" : undefined} style={{ flexShrink: 0 }} /> : <span style={{ fontSize: 15, color: c.mid }}>{n}</span>}</span>
      <span style={{ display: "flex", alignItems: "baseline", gap: 10, minWidth: 0 }}>
        {reps ? (
          <span className="d" style={{ fontSize: 26, whiteSpace: "nowrap", color: s.done ? c.ink : c.ink3 }}>
            <span style={{ display: "inline-block", minWidth: `${wide}em`, textAlign: "right" }}><span data-glide={`weight ${id}`} data-num="" style={{ display: "inline-block" }}>{weight}</span></span>
            <span style={{ fontSize: "0.76em", opacity: 0.78 }}> <span className="fade late" style={{ display: "inline-block" }}>×</span> <span data-glide={`reps ${id}`} data-num="" style={{ display: "inline-block" }}>{reps}</span></span>
          </span>
        ) : <span style={{ fontSize: 16, color: c.ink3 }}>{/[a-z]/i.test(aim) ? aim : `${aim} reps`}</span>}
        {onAsk ? <button onClick={onAsk} className="tap fade late" style={{ ...center, position: "relative", zIndex: 2, alignSelf: "center", height: 32, margin: "-5px 0", padding: "0 13px", borderRadius: 99, flexShrink: 0, background: KEY, fontSize: 14, fontWeight: 600, color: c.ink }}>Reps left?<Tick /></button>
          : tag ? <span style={{ fontSize: 14, color: c.ink3, whiteSpace: "nowrap" }}>{tag}</span> : null}
      </span>
      {pr ? <span aria-label={pr === "reps" ? "Rep record" : "New best"} style={{ ...won, display: "flex", alignItems: "center", gap: 6 }}><span className={fresh ? "pop late" : undefined} style={{ display: "flex" }}><Trophy size={17} strokeWidth={2.5} aria-hidden="true" /></span>{viewW() < 400 && onAsk ? null : <span className={fresh ? "fade late" : undefined}>{pr === "reps" ? "Rep record" : "New best"}</span>}</span>
        : diff && diff.dir > 0 ? <span className={fresh ? "fade late" : undefined} style={won}>{diff.text}</span>
        : last ? <span style={{ fontSize: 15, color: c.ink3 }}><SetText plain col short w={last.weight} r={last.reps} bw={bw} /></span> : null}
    </div>
  );
}

// Every gray button on this page is the same gray, so gray means you can press it
const KEY = a(c.ink3, 17);

// The set you're on. Weight and reps each get a field of their own: what it is under the
// number, a minus on its left and a plus on its right. Tap a number for the number pad.
function OpenSet({ id, weight, reps, name, size, arrow, day, pad, caption, unit, last, aim, bw, stepWeight, stepReps, onPad, children }) {
  const h = tall() ? 58 : 50, word = tall() ? 14 : 13;
  const field = (key, text, step, what) => {
    const on = pad === key, end = { width: arrow, height: h, flexShrink: 0, borderRadius: 13, background: KEY, color: c.ink };
    return (
      <div role="group" aria-label={key} style={{ display: "flex", alignItems: "center", minWidth: 0, padding: 4, borderRadius: 17, background: c.surface, boxShadow: on ? `inset 0 0 0 2px ${day.color}` : "none" }}>
        <HoldBtn label={`Lower ${key}`} onStep={() => step(-1)} style={end}><Minus size={20} strokeWidth={2.6} /></HoldBtn>
        <button onClick={() => onPad(on ? null : key)} aria-label={`${name} ${key}: ${text || "empty"}`} aria-pressed={on} className="tap" style={{ ...center, flexDirection: "column", flex: 1, minWidth: 0, height: h }}>
          <span className="d" data-glide={`${key} ${id}`} data-num="" style={{ display: "inline-block", fontSize: size, lineHeight: 0.92, color: text === "" ? c.ink4 : c.ink }}>{text === "" ? "0" : text}</span>
          <span className="fade late" style={{ fontSize: word, lineHeight: `${word + 1}px`, color: c.ink2, whiteSpace: "nowrap" }}>{what}</span>
        </button>
        <HoldBtn label={`Raise ${key}`} onStep={() => step(1)} style={end}><Plus size={20} strokeWidth={2.6} /></HoldBtn>
      </div>
    );
  };
  return (
    <div style={{ margin: "2px 0", padding: 6, borderRadius: 23, background: a(day.color, 9) }}>
      <div style={{ display: "grid", gridTemplateColumns: "1.18fr 1fr", gap: 6 }}>
        {field("weight", weight, stepWeight, unit)}
        {field("reps", reps, stepReps, reps === "1" ? "rep" : "reps")}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, minHeight: tall() ? 29 : 25, padding: "0 4px 0 10px", fontSize: word + 1, color: c.ink2 }}>
        <span className="clip">{caption}</span>{last ? <span style={{ whiteSpace: "nowrap" }}>Last time <SetText plain col short w={last.weight} r={last.reps} bw={bw} /></span> : aim ? <span style={{ whiteSpace: "nowrap" }}>{/[a-z]/i.test(aim) ? aim : `Aim for ${aim} reps`}</span> : null}
      </div>
      {pad ? null : <div style={{ display: "flex", gap: 6 }}>{children}</div>}
    </div>
  );
}

// The number pad for the field you tapped. Per side, it types one side and saves the total.
function SetPad({ v, last, side, bar, kind, onChange, ...pad }) {
  const [typed, setTyped] = useState(null); // what's typed so far for one side
  const reps = kind === "reps";
  return (
    <Keypad {...pad} kind={kind} value={reps ? v.reps : side ? (typed !== null ? typed : totalToSide(v.weight, bar)) : v.weight}
      last={last ? (reps ? last.reps : side ? totalToSide(last.weight, bar) : last.weight) : null}
      onChange={x => {
        if (reps) onChange({ reps: x === "0" ? "" : x });
        else if (side) { setTyped(x); onChange({ weight: sideToTotal(x, bar) }); }
        else onChange({ weight: x });
      }} />
  );
}

// Rest, counting down at the top where you can always see it. Once it's up it keeps counting
// in the day's color, so you can see how long you've really rested. Tap it to change it.
const useLeft = rest => { useNow(250); return rest.endsAt - Date.now(); };
const restText = left => (left > 0 ? fmtClock(left + 999) : `+${fmtClock(-left)}`);
function RestPill({ rest, day, onOpen, onClear }) {
  const left = useLeft(rest), over = left <= 0;
  useEffect(() => { if (over && left > -2000) haptic(); }, [over]);
  useEffect(() => { if (left < -15 * 60000) onClear(); }, [left < -15 * 60000]);
  return (
    <button onClick={onOpen} aria-label={over ? "Rest is up" : `Rest, ${Math.ceil(left / 1000)} seconds left`} className="tap num rise" style={{ position: "relative", display: "flex", alignItems: "center", gap: 7, height: 40, padding: "0 14px", borderRadius: 99, flexShrink: 0, background: over ? day.color : c.surface, color: over ? day.on : c.ink, boxShadow: over ? "none" : "var(--lift)", transition: "background 300ms ease, color 300ms ease" }}>
      {over && left > -4000 ? <span aria-hidden="true" className="ring" style={{ position: "absolute", inset: 0, borderRadius: 99, color: day.color }} /> : null}
      {viewW() < 400 ? null : <span style={{ fontSize: 14, opacity: over ? 0.9 : 0.65 }}>Rest</span>}
      <span className="d" style={{ fontSize: 24 }}>{restText(left)}</span>
    </button>
  );
}
function RestSheet({ rest, day, next, onAdjust, onClear, onClose }) {
  const left = useLeft(rest), over = left <= 0;
  return (
    <Sheet title={over ? "Rest is up" : "Rest"} onClose={onClose}>
      {close => (
        <>
          <div role="timer" className="d" style={{ fontSize: 132, textAlign: "center", padding: "4px 0 26px", color: over ? day.ink : c.ink }}>{restText(left)}</div>
          {next ? <div className="card num" style={{ marginBottom: 8 }}><Row first title={next.title} sub={next.sub} style={{ minHeight: 68, padding: "11px 18px" }}>{Number(next.r) > 0 ? <span className="d" style={{ fontSize: 30, whiteSpace: "nowrap" }}><SetText short w={next.w} r={next.r} bw={next.bw} /></span> : null}</Row></div> : null}
          <div style={{ display: "flex", gap: 8 }}>
            <Btn kind="card" label="Shorten rest by 15 seconds" onClick={() => { haptic(); onAdjust(-15); }} style={{ height: 60 }}>−15 sec</Btn>
            <Btn kind="card" label="Add 30 seconds of rest" onClick={() => { haptic(); onAdjust(30); }} style={{ height: 60 }}>+30 sec</Btn>
          </div>
          <Btn kind="solid" tone={day} onClick={() => { haptic(); close(onClear); }} style={{ height: 60, marginTop: 8 }}>{over ? "Hide the clock" : "Skip rest"}</Btn>
        </>
      )}
    </Sheet>
  );
}
// The same clock in a few words, for while the number pad covers it
function RestWords({ rest }) {
  const left = useLeft(rest);
  return <>{left > 0 ? `Rest ${fmtClock(left + 999)}` : "Rest is up"}</>;
}

// Tap once for a step, hold to keep going
function HoldBtn({ onStep, label, children, style }) {
  const t = useRef(null), held = useRef(false), cb = useRef(onStep);
  cb.current = onStep;
  const stop = () => { clearTimeout(t.current); t.current = null; };
  useEffect(() => stop, []);
  return (
    <button aria-label={label} className="tap fade late" onContextMenu={e => e.preventDefault()}
      onPointerDown={() => { held.current = false; stop(); let ms = 130; const run = () => { if (rowSliding) return; held.current = true; cb.current(); ms = Math.max(55, ms * 0.9); t.current = setTimeout(run, ms); }; t.current = setTimeout(run, 420); }}
      onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop}
      onClick={() => { stop(); if (held.current) { held.current = false; return; } haptic(); cb.current(); }}
      style={{ ...center, position: "relative", ...style }}>{children}<Tick /></button>
  );
}
// What to put on each side of the bar, biggest first
function platesText(total, bar) {
  const p = platesPerSide(total, bar);
  if (!p) return Number(total) && Number(total) < bar ? `Lighter than the ${bar} lb bar` : "";
  if (!p.length) return "Just the bar";
  const same = x => p.filter(y => y === x).length; // three or more of the same plate read as 3 × 45
  return `${[...new Set(p)].map(x => (same(x) > 2 ? `${same(x)} × ${x}` : Array(same(x)).fill(x).join(" + "))).join(" + ")} a side`;
}

// ═══════════════════════════════════════════════════════════════════════════
// KEYPAD — replaces the phone keyboard for weight and reps
// ═══════════════════════════════════════════════════════════════════════════
function padChips(kind, value, last, step) {
  const n = Number(last) || Number(value) || 0, by = v => ({ label: `${v > 0 ? "+" : "−"}${Math.abs(v)}`, add: v });
  if (kind === "reps") { const mid = Math.max(3, n || 10); return Array.from({ length: 5 }, (_, i) => String(mid - 2 + i)).map(v => ({ label: v, set: v })); }
  if (kind === "side") return [2.5, 5, 10, 25, 45].map(by); // the plates themselves
  const back = kind === "bw" ? { label: "BW", set: "0" } : Number(last) ? { label: `${kind === "goal" ? "Best" : "Last"} ${last}`, set: String(last) } : null;
  return back ? [back, ...(kind === "weight" ? [by(-step)] : []), by(step), by(2 * step), ...(kind === "weight" ? [] : [by(4 * step)])] : [by(-step), by(step), by(2 * step), by(4 * step)];
}
function Keypad({ kind, value, last, step = STEP_OPTIONS[0], onChange, onNext, next, ready, tone, onClose }) {
  const fresh = useRef(true); // the first key replaces the old number
  const [chips] = useState(() => padChips(kind, value, last, step));
  const decimal = kind !== "reps";
  const press = k => {
    haptic();
    const from = fresh.current && k !== "back" ? "" : String(value || "");
    const x = cleanNum(k === "back" ? from.slice(0, -1) : from + k, decimal).replace(/^0+(?=\d)/, "");
    fresh.current = false;
    onChange(kind === "reps" ? x.slice(0, 3) : x.slice(0, 6));
  };
  const chip = x => { haptic(); fresh.current = true; onChange(x.set !== undefined ? x.set : String(Math.max(0, Math.round(((Number(value) || 0) + x.add) * 100) / 100))); };
  const cb = useRef({});
  cb.current = { press, onNext, ready, onClose };
  useEffect(() => { // a real keyboard works too
    const f = e => {
      if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (/^[0-9]$/.test(e.key) || e.key === ".") cb.current.press(e.key);
      else if (e.key === "Backspace") cb.current.press("back");
      else if (e.key === "Enter") cb.current.ready && cb.current.onNext();
      else if (e.key === "Escape" && cb.current.onClose) cb.current.onClose();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
  const h = tall() ? 54 : 50, key = { ...center, position: "relative", height: h, borderRadius: 15, background: KEY, fontSize: 25, fontWeight: 550 };
  return (
    <div role="group" aria-label="Number pad" className="fade" style={{ marginTop: 6 }}>
      <div style={{ display: "flex", gap: 6 }}>
        {chips.map(x => {
          const on = kind === "reps" && String(value) === x.set;
          return <button key={x.label} onClick={() => chip(x)} className="tap num" style={{ ...center, position: "relative", flex: /^(Last|Best)/.test(x.label) ? 1.6 : 1, height: 42, borderRadius: 99, fontSize: 16, fontWeight: 650, whiteSpace: "nowrap", background: on ? a(tone.color, 14) : "transparent", color: on ? tone.ink : c.ink2, boxShadow: on ? "none" : `inset 0 0 0 1.5px ${c.line}` }}>{x.label}<Tick /></button>;
        })}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gridAutoRows: h, gap: 6, marginTop: 8 }}>
        {["1", "2", "3", "back", "4", "5", "6", "go", "7", "8", "9", ".", "0", "hide"].map(k => (
          k === "go" ? <button key={k} onClick={onNext} disabled={!ready} className="tap" style={{ ...center, position: "relative", gridColumn: 4, gridRow: "2 / 5", borderRadius: 15, background: ready ? tone.color : KEY, color: ready ? tone.on : c.ink4, fontSize: 18, fontWeight: 650 }}>{next}{ready ? <Tick /> : null}</button>
            : k === "back" ? <button key={k} onClick={() => press("back")} className="tap" aria-label="Delete digit" style={key}><Delete size={24} strokeWidth={2} /><Tick /></button>
            : k === "hide" ? (onClose ? <button key={k} onClick={onClose} className="tap" aria-label="Hide number pad" style={{ ...key, background: "transparent", color: c.ink3 }}><ChevronDown size={25} strokeWidth={2.3} /></button> : <span key={k} />)
            : k === "." && !decimal ? <span key={k} />
            : <button key={k} onClick={() => press(k)} className="tap num" aria-label={k === "." ? "Decimal point" : k} style={key}>{k}<Tick /></button>
        ))}
      </div>
    </div>
  );
}

function NoteSheet({ name, note, tone, onSave, onClose }) {
  const [t, setT] = useState(note);
  return (
    <Sheet title="Setup note" sub={shortLiftName(name)} onClose={onClose}>
      <input autoFocus value={t} maxLength={80} onChange={e => setT(e.target.value)} onKeyDown={e => { if (e.key === "Enter") onSave(t); }} placeholder="Seat 4, back pad 2" aria-label="Setup note" enterKeyHint="done" style={{ ...FIELD, height: 54, background: c.surface }} />
      <p style={{ fontSize: 14, color: c.ink3, margin: "10px 6px 18px" }}>Shows every time you do this lift.</p>
      <Btn kind="solid" tone={tone} onClick={() => onSave(t)}>Save note</Btn>
    </Sheet>
  );
}

function BodyweightAsk({ onSave, tone }) {
  const [t, setT] = useState("");
  const n = Number(t), ok = n > 50 && n < 700;
  return (
    <div className="card" style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 12px 12px 16px", marginTop: 14 }}>
      <span style={{ flex: 1, fontSize: 14, color: c.ink2, lineHeight: 1.35 }}>Add your bodyweight so these sets count.</span>
      <input inputMode="decimal" value={t} placeholder="lb" onChange={e => setT(cleanNum(e.target.value))} aria-label="Bodyweight in pounds" className="num" style={{ ...FIELD, width: 74, textAlign: "center", padding: 0 }} />
      <Btn size="s" kind="solid" tone={tone} disabled={!ok} onClick={() => onSave(n)} style={{ height: 46 }}>Save</Btn>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// EXERCISE PICKER
// ═══════════════════════════════════════════════════════════════════════════
function categoryForMuscle(m) {
  return { Chest: "Chest", Back: "Back", Shoulders: "Shoulders", Biceps: "Arms", Triceps: "Arms", Quads: "Legs", Hamstrings: "Legs", Calves: "Legs", Abductors: "Legs" }[m] || null;
}
const DAY_CATEGORY = { push: "Chest", pull: "Back", legs: "Legs" };
function ExercisePicker({ onPick, prefer, tone = PROG }) {
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const lib = prefer ? [...EXERCISE_LIBRARY].sort((x, y) => (y.category === prefer) - (x.category === prefer)) : EXERCISE_LIBRARY;
  const groups = lib.map(g => ({ ...g, items: query ? g.items.filter(x => x.name.toLowerCase().includes(query)) : g.items })).filter(g => g.items.length);
  const exact = groups.some(g => g.items.some(x => x.name.toLowerCase() === query));
  return (
    <div>
      <div style={{ position: "relative" }}>
        <Search size={18} strokeWidth={2.2} color={c.ink3} style={{ position: "absolute", left: 15, top: 15 }} />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search, or type a new one" aria-label="Search exercises" autoCapitalize="words" style={{ ...FIELD, height: 48, paddingLeft: 42, background: c.surface }} />
      </div>
      {query && !exact ? <Btn kind="solid" tone={tone} onClick={() => onPick({ name: q.trim(), sets: 3, reps: "8–12", rest: "90 s" })} style={{ marginTop: 12 }}><Plus size={19} strokeWidth={2.4} /><span className="clip">Add “{q.trim()}”</span></Btn> : null}
      {groups.map(g => (
        <div key={g.category}>
          <h3 style={{ fontSize: 15, fontWeight: 650, color: c.ink2, margin: "20px 6px 8px" }}>{g.category}</h3>
          <div className="card" style={{ overflow: "hidden" }}>
            {g.items.map((x, i) => <Row key={x.name} first={!i} title={x.name} value={`${x.sets} × ${x.reps}`} chevron={false} onClick={() => onPick(x)} style={{ minHeight: 50 }} />)}
          </div>
        </div>
      ))}
      {!groups.length ? <p style={{ fontSize: 15, color: c.ink3, textAlign: "center", margin: "18px 0" }}>Nothing in the list matches.</p> : null}
    </div>
  );
}
// ═══════════════════════════════════════════════════════════════════════════
// TREND CHART — true time scale; touch and drag to read any session
// Drawn in the color of the tile it sits on. New bests are ringed. Three weeks or more
// away (`off`, in weeks) is a short dotted gap, so the line only shows training.
// ═══════════════════════════════════════════════════════════════════════════
function TrendChart({ points, tone, height = 200, step, goalY, goalLabel, refY, format = v => v, onScrub, side = 20 }) {
  const ref = useRef(null);
  const [w, setW] = useState(390);
  const [idx, setIdx] = useState(null);
  useLayoutEffect(() => {
    const measure = () => ref.current && ref.current.clientWidth && setW(ref.current.clientWidth);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const line = tone.on, back = tone.color, soft = a(tone.on, 78), grid = a(tone.on, 18);
  const pad = { l: side, t: 18, b: 28 };
  const vs = points.map(p => p.v);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  const span0 = hi - lo || Math.max(5, Math.abs(hi) * 0.1);
  // Only draw the goal when it's close enough not to squash the line
  const showGoal = goalY !== undefined && goalY > lo && goalY < hi + span0 * 0.7;
  if (showGoal) hi = Math.max(hi, goalY);
  if (refY !== undefined) { lo = Math.min(lo, refY); hi = Math.max(hi, refY); }
  const span = hi - lo || span0;
  lo -= span * 0.1; hi += span * 0.08;
  const t0 = points[0].t, t1 = points[points.length - 1].t;
  const Y = v => pad.t + (1 - (v - lo) / (hi - lo)) * (height - pad.t - pad.b);
  const ticks = niceTicks(lo, hi).filter(v => !showGoal || Math.abs(Y(v) - Y(goalY)) > 14);
  pad.r = 30 + 7 * Math.max(3, ...ticks.map(v => String(format(v)).length)); // room for the numbers
  const steps = points.map((p, i) => (i && !p.off ? p.t - points[i - 1].t : 0)), days = steps.reduce((n, x) => n + x, 0) || 1;
  const gapW = 30, inner = w - pad.l - pad.r - gapW * points.filter((p, i) => i && p.off).length;
  let x = pad.l;
  const P = points.map((p, i) => [(x += i ? (p.off ? gapW : (steps[i] / days) * inner) : 0), Y(p.v)]);
  const base = height - pad.b, last = P[P.length - 1];
  const runs = P.reduce((l, p, i) => { if (!i || points[i].off) l.push([]); l[l.length - 1].push(p); return l; }, []);
  const path = l => (step ? l.map((p, i) => (i ? `H${p[0].toFixed(1)} V${p[1].toFixed(1)}` : `M${p[0].toFixed(1)} ${p[1].toFixed(1)}`)).join(" ") : curvePath(l));
  // A gap says how long it was, if there's room between the dates and the gap before it
  let clear = pad.l + 58;
  const gaps = points.map((p, i) => (i && p.off ? { i, x: (P[i - 1][0] + P[i][0]) / 2, text: `${p.off} weeks off` } : null)).filter(Boolean)
    .map(g => { const half = 38, at = Math.max(clear + half, g.x), fits = at - g.x < 30 && at + half < w - pad.r - 50; if (fits) clear = at + half + 8; return { ...g, at: fits ? at : null }; });
  const sel = idx !== null && P[idx] ? P[idx] : null;
  const marks = points.map((p, i) => (p.mark ? i : -1)).filter(i => i >= 0).slice(-14);
  const pick = e => {
    const x = finger(e).x - boxOf(ref.current).left;
    let b = 0;
    P.forEach((p, i) => { if (Math.abs(p[0] - x) < Math.abs(P[b][0] - x)) b = i; });
    if (b !== idx) { setIdx(b); onScrub && onScrub(b); }
  };
  const clearPick = () => { setIdx(null); onScrub && onScrub(null); };
  const txt = { fontSize: 12, fontWeight: 550, fill: soft, fontVariantNumeric: "tabular-nums" };
  return (
    <div ref={ref} style={{ width: "100%", touchAction: "pan-y", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" }}
      onPointerDown={e => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} pick(e); }}
      onPointerMove={e => { if (e.pointerType === "mouse" || idx !== null) pick(e); }}
      onPointerUp={e => { if (e.pointerType !== "mouse") clearPick(); }} onPointerCancel={clearPick} onPointerLeave={clearPick}
    >
      <svg width={w} height={height} role="img" aria-label={`Trend from ${format(vs[0])} on ${fmtDate(t0)} to ${format(vs[vs.length - 1])} on ${fmtDate(t1)}`} style={{ display: "block" }}>
        {ticks.map(v => (
          <g key={v}>
            <line x1={pad.l} x2={w - pad.r + 6} y1={Y(v)} y2={Y(v)} style={{ stroke: grid }} />
            <text x={w - 16} y={Y(v) + 4} textAnchor="end" style={txt}>{format(v)}</text>
          </g>
        ))}
        {refY !== undefined ? <line x1={pad.l} x2={w - pad.r + 6} y1={Y(refY)} y2={Y(refY)} strokeDasharray="6 4" strokeWidth="1.5" style={{ stroke: a(tone.on, 50) }} /> : null}
        {showGoal ? (
          <>
            <line x1={pad.l} x2={w - pad.r + 6} y1={Y(goalY)} y2={Y(goalY)} strokeDasharray="6 4" strokeWidth="1.5" style={{ stroke: line }} />
            <text x={pad.l} y={Y(goalY) - 7} style={{ ...txt, fontSize: 13, fontWeight: 650, fill: line }}>{goalLabel}</text>
          </>
        ) : null}
        {runs.map((l, i) => (
          <g key={i}>
            <path className="chart-area" d={`${path(l)} L${l[l.length - 1][0].toFixed(1)} ${base} L${l[0][0].toFixed(1)} ${base} Z`} style={{ fill: a(tone.on, 13) }} />
            <path className="chart-line" pathLength="1" d={path(l)} fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ stroke: line }} />
          </g>
        ))}
        <g className="chart-marks">
          {gaps.map(g => <line key={g.i} x1={P[g.i - 1][0]} y1={P[g.i - 1][1]} x2={P[g.i][0]} y2={P[g.i][1]} strokeWidth="2.6" strokeLinecap="round" strokeDasharray="0.1 6.5" style={{ stroke: soft }} />)}
          {marks.map(i => <circle key={i} cx={P[i][0]} cy={P[i][1]} r="3.6" strokeWidth="2.2" style={{ fill: back, stroke: line }} />)}
          <circle cx={last[0]} cy={last[1]} r="6.5" strokeWidth="3" style={{ fill: line, stroke: back }} />
        </g>
        {sel ? (
          <g>
            <line x1={sel[0]} x2={sel[0]} y1={4} y2={base} strokeWidth="1.5" style={{ stroke: line }} />
            <circle cx={sel[0]} cy={sel[1]} r="8" strokeWidth="3.5" style={{ fill: line, stroke: back }} />
          </g>
        ) : null}
        <text x={pad.l} y={height - 7} style={txt}>{fmtDate(t0)}</text>
        {gaps.map(g => (g.at ? <text key={g.i} x={g.at} y={height - 7} textAnchor="middle" style={txt}>{g.text}</text> : null))}
        {last[0] - pad.l > 90 ? <text x={w - pad.r + 6} y={height - 7} textAnchor="end" style={txt}>{fmtDate(t1)}</text> : null}
      </svg>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// ONE LIFT — full screen from Progress and Today, a sheet mid-workout
// The number and how far it's come, then what to do next, then the detail.
// ═══════════════════════════════════════════════════════════════════════════
const RANGES = [{ key: 30, label: "1M" }, { key: 91, label: "3M" }, { key: 182, label: "6M" }, { key: 0, label: "All" }];
const toneFor = name => DAYS.find(d => d.exercises.some(e => e.name === name)) || PROG;

// `today` is for a sheet opened mid-workout, before the lift's first set: then its next time is now.
function LiftInsight({ name, history, tone, compact, today, header, onGoalChange, onFixUnits, onTarget }) {
  const inRoutine = DAYS.flatMap(d => d.exercises).find(e => e.name === name) || {};
  const full = useMemo(() => exerciseTimeSeries(history, name), [history, name]);
  const brk = logBreak(name, full);
  const series = brk ? full.slice(brk.i) : full;
  const bw = series.length ? series[series.length - 1].bw : !!inRoutine.bw || isBodyweight(name);
  const hasE = series.length > 0 && series.every(s => s.e1rm);
  const repsText = inRoutine.reps || "8–12";
  const rec = recommendNextSet(history, name, repsText, bw);
  const jump = useMemo(() => nextJump(history, name, repsText, bw), [history, name, bw]);
  const gp = hasE ? goalProgress(name, series, repsText, bw) : null;
  const prs = useMemo(() => computePRs(brk ? history.filter(w => w.startedAt >= brk.t) : history).find(p => p.name === name), [history, name]);
  const tn = useMemo(() => liftThenNow(history, name), [history, name]);
  const [metric, setMetric] = useKept(`metric-${name}`, hasE ? "e1rm" : "top");
  const [range, setRange] = useKept(`range-${name}`, 0);
  const [scrub, setScrub] = useState(null);
  const [allSessions, setAllSessions] = useKept(`sessions-${name}`, false);
  const [goalOpen, setGoalOpen] = useState(false);

  const sessions = useMemo(() => {
    const out = [];
    for (const w of history) {
      const ex = (w.exercises || []).find(e => e.name === name);
      const work = ex ? ex.sets.filter(s => s.done && !s.warmup) : [];
      if (work.length && (!brk || w.startedAt >= brk.t)) out.push({ id: w.id, t: w.startedAt, sets: work });
    }
    return out;
  }, [history, name, brk && brk.t]);

  if (!series.length) return <Tile tone={tone}>{header}<p style={{ fontSize: 17, lineHeight: 1.45, marginTop: header ? 10 : 0 }}>Nothing logged yet. Do it once and its trend starts here.</p></Tile>;

  // New bests are marked over the whole log, then the range is cut out of it
  const val = s => (metric === "e1rm" ? s.e1rm : metric === "top" ? s.top : s.vol);
  let bestSoFar = -Infinity;
  const all = series.map((s, i) => { const v = val(s), mark = i > 0 && v > bestSoFar, off = i ? Math.floor((s.date - series[i - 1].date) / 604800000) : 0; bestSoFar = Math.max(bestSoFar, v); return { t: s.date, v, mark, s, off: off >= 3 ? off : 0 }; });
  const lastT = all[all.length - 1].t;
  const inRange = days => (days ? all.filter(p => p.t >= lastT - days * 86400000) : all);
  const ranges = RANGES.filter(r => !r.key || (inRange(r.key).length >= 2 && inRange(r.key).length < all.length));
  const pts = inRange(range);
  const at = scrub !== null && pts[scrub] ? pts[scrub] : null, cur = at || pts[pts.length - 1];
  const delta = cur.v - pts[0].v;
  const bwTop = metric === "top" && bw;
  const fmtV = v => (bwTop ? (v > 0 ? `+${v}` : "BW") : metric === "vol" ? Math.round(v).toLocaleString("en-US") : String(v));
  const goalY = metric === "e1rm" && gp && gp.targetE ? gp.targetE : metric === "top" && gp ? gp.goal : undefined;
  const topVol = series.reduce((b, s) => (s.vol > b.vol ? s : b), series[0]);
  const show = Math.min(sessions.length, compact ? 4 : allSessions ? Infinity : 5);

  return (
    <div>
      <Tile tone={tone} style={{ padding: "16px 0 0" }}>
        <div style={{ padding: "0 20px" }}>
          {header}
          <div style={{ fontSize: 15, fontWeight: 600, marginTop: header ? 12 : 0 }}>{at ? fmtFull(at.t) : { e1rm: "Estimated one-rep max", top: "Heaviest set", vol: "Pounds lifted per session" }[metric]}</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 7, marginTop: 5 }}>
            <span className="d" style={{ fontSize: compact ? 78 : 88, whiteSpace: "nowrap", marginLeft: -2 }}>
              {at ? fmtV(cur.v) : <CountUp id={`lift-${name}-${metric}`} value={cur.v} format={v => fmtV(metric === "vol" ? v : Math.round(v * 2) / 2)} />}
            </span>
            {!bwTop || cur.v > 0 ? <span style={{ fontSize: 19, fontWeight: 600, opacity: 0.85 }}>{bwTop ? "lb added" : "lb"}</span> : null}
          </div>
          <div className="num" style={{ minHeight: 22, marginTop: 8, fontSize: 16, fontWeight: 600 }}>
            {at ? <>{fmtSetShort(cur.s.top, bw)} × {cur.s.topReps} top set{at.mark ? ", new best" : ""}</>
              : pts.length < 2 ? "Log it once more to start the chart"
              : Math.abs(delta) < 0.05 ? `No change since ${fmtDate(pts[0].t)}`
              : `${delta > 0 ? "Up" : "Down"} ${fmtV(Math.round(Math.abs(delta) * 10) / 10).replace(/^\+/, "")} lb since ${fmtDate(pts[0].t)}`}
          </div>
        </div>
        {pts.length >= 2 ? (
          <>
            <div style={{ marginTop: 6 }}>
              <TrendChart key={`${metric}-${range}`} points={pts} tone={tone} height={chartH(compact ? 0.18 : 0.176)} step={metric === "top"} goalY={goalY} goalLabel={gp ? (metric === "e1rm" ? `Goal ${gp.goal} × ${gp.reps}` : `Goal ${gp.goal}`) : ""} format={v => (metric === "vol" ? fmtNum(v) : bwTop ? (v > 0 ? `+${v}` : "BW") : v)} onScrub={setScrub} />
            </div>
            <div style={{ padding: "6px 14px 14px" }}>
              {ranges.length > 1 ? (
                <div style={{ display: "flex", justifyContent: "center", gap: 4, marginBottom: 8 }}>
                  {ranges.map(r => <button key={r.label} onClick={() => { setRange(r.key); setScrub(null); haptic(); }} aria-pressed={r.key === range} className="tap" style={{ ...center, position: "relative", minWidth: 58, height: 36, borderRadius: 99, fontSize: 15, fontWeight: 650, background: r.key === range ? a(tone.on, 22) : "transparent" }}>{r.label}<Tick /></button>)}
                </div>
              ) : null}
              <Segmented tone={tone} value={metric} onChange={m => { setMetric(m); setScrub(null); }} options={[...(hasE ? [{ value: "e1rm", label: "Est. max" }] : []), { value: "top", label: "Heaviest" }, { value: "vol", label: "Volume" }]} />
            </div>
          </>
        ) : <div style={{ height: 20 }} />}
      </Tile>

      {brk && onFixUnits ? <div style={{ padding: "14px 16px 0" }}><UnitCallout name={name} onOpen={onFixUnits} /></div> : null}

      {rec && (!compact || today) ? <NextTime {...{ name, history, rec, jump, bw, today }} rir={sessions.slice(0, 3).flatMap(x => x.sets.map(q => q.rir)).filter(x => x !== undefined && x !== null)} onChange={onTarget} /> : null}

      {!compact && tn ? (
        <>
          <H2 aside={<span className="d" style={{ fontSize: 26, color: tn.pct > 0.5 ? c.good : c.ink3 }}>{fmtPct(tn.pct)}</span>}>Then and now</H2>
          <div className="card" style={{ margin: "0 16px", padding: "18px 18px 16px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            {[["then", tn.then], ["now", tn.now]].map(([k, x], i) => (
              <div key={k}>
                <div style={{ fontSize: 14, color: c.ink3 }}>{thenNowDates(tn)[i]}</div>
                <div className="d" style={{ fontSize: tn.bw ? "min(33px, calc(var(--vw) * 7.5))" : "min(40px, calc(var(--vw) * 9.6))", marginTop: 7, whiteSpace: "nowrap", color: i ? c.ink : c.ink3 }}><SetText w={x.w} r={x.r} bw={tn.bw} /></div>
              </div>
            ))}
          </div>
        </>
      ) : null}

      {!compact && prs ? (
        <>
          <H2>Records</H2>
          <div className="card" style={{ margin: "0 16px", overflow: "hidden" }}>
            {[
              ["Heaviest set", <SetText w={prs.top} r={prs.reps} bw={bw} />, prs.date],
              ...(prs.e1rm ? [["Best estimated max", `${prs.e1rm} lb`, (series.find(s => s.e1rm === prs.e1rm) || {}).date]] : []),
              ["Most lifted in a session", `${Math.round(topVol.vol).toLocaleString("en-US")} lb`, topVol.date],
            ].map(([l, x, t], i) => <Row key={l} first={!i} title={l} sub={t ? fmtDate(t) : null}><span className="d" style={{ fontSize: 27, whiteSpace: "nowrap" }}>{x}</span></Row>)}
            <Row title={gp ? goalText(gp).title : "Set a goal"} sub={gp ? goalText(gp).status : "Pick a weight and see when you'd get there"} onClick={() => setGoalOpen(true)} />
          </div>
        </>
      ) : null}

      <H2 aside={brk ? `${full.length - series.length} older hidden` : sessions.length > show ? `last ${show} of ${sessions.length}` : null}>Sessions</H2>
      <div className="card" style={{ margin: "0 16px", overflow: "hidden" }}>
        <SetGrid first="Set" tail={hasE ? "Est. max" : null} lead={76} rows={sessionRows(name, history, sessions, show, all, bw, hasE)} />
        {!compact && sessions.length > 5 ? <button onClick={() => setAllSessions(!allSessions)} className="tap" style={{ ...center, width: "100%", height: 50, borderTop: `1px solid ${c.hair}`, fontSize: 15, fontWeight: 600, color: c.ink2 }}>{allSessions ? "Show fewer" : `Show all ${sessions.length}`}</button> : null}
      </div>

      {goalOpen ? <GoalSheet name={name} bw={bw} reps={(parseRepTarget(repsText) || { min: 8 }).min} now={prs ? prs.top : 0} tone={tone} onClose={() => setGoalOpen(false)} onSave={() => { setGoalOpen(false); onGoalChange && onGoalChange(); }} /> : null}
    </div>
  );
}

// What to do next, and how close last time was to moving up. A lift that's stuck says so and
// offers to come down 10%, which changes the target everywhere until it's been done once.
function NextTime({ name, history, rec, jump, bw, today, rir, onChange }) {
  const stuck = stuckOn(history, name), when = today ? "today" : "next time", lighter = !!stuck && tenthOff(stuck.weight, name, bw) < stuck.weight;
  const all = rir.filter(x => Number(x) === 0).length, push = rir.length > 1 && all < rir.length / 2;
  const change = fn => { haptic(); fn(); onChange(); };
  return (
    <>
      <H2>{today ? "Today" : "Next time"}</H2>
      <div className="card" style={{ margin: "0 16px", padding: "18px" }}>
        <div className="d" style={{ fontSize: 52 }}><SetText w={rec.weight} r={rec.reps} bw={bw} /></div>
        <p style={{ fontSize: 16, color: c.ink2, marginTop: 9, lineHeight: 1.4 }}>
          {rec.comeback ? `${cap(rec.rationale)}.` : rec.ease ? "About 10% lighter for more reps, then it builds back up from there."
            : rec.increase ? `Every set hit ${jump ? jump.max : "the top"} last time, so the weight goes up.` : jump && !jump.ready ? `${plural(jump.toGo, "more rep")} across your top sets and you go up to ${bw ? `BW+${jump.next}` : `${jump.next} lb`}.` : `${cap(rec.rationale)}.`}
        </p>
        {jump && !rec.comeback && jump.max <= 20 ? (
          <div style={{ borderTop: `1px solid ${c.hair}`, marginTop: 16, paddingTop: 13 }}>
            <div style={{ fontSize: 14, color: c.ink3 }}>Reps last time at {bw ? (jump.weight ? `BW+${jump.weight}` : "bodyweight") : `${jump.weight} lb`}</div>
            <div className="num" style={{ display: "flex", flexWrap: "wrap", gap: "8px 26px", marginTop: 8 }}>
              {jump.sets.map((s, i) => <span key={i} style={{ fontSize: 15, color: c.ink3 }}><span className="d" style={{ fontSize: 34, color: s.reps >= s.max ? c.good : c.ink }}>{s.reps}</span> of {s.max}</span>)}
            </div>
          </div>
        ) : null}
        {rec.ease ? <Btn onClick={() => change(() => setEased(history, name, false))} style={{ height: 48, marginTop: 16 }}>Go back to {inLb(jump ? jump.weight : "", bw)}</Btn> : null}
        {stuck ? (
          <div style={{ marginTop: 16, padding: "14px 14px 12px", borderRadius: 18, background: a(c.caution, 11) }}>
            <div style={{ fontSize: 16, fontWeight: 650, letterSpacing: "-0.01em" }}>No new best in {stuck.n} sessions</div>
            <p style={{ fontSize: 15, lineHeight: 1.45, marginTop: 3, color: c.ink2 }}>
              {!lighter ? "Take your last set closer to failure, or add one more set."
                : push ? "You've had reps left in most sets, so push those first. If it still won't move, go 10% lighter and build back up."
                : `${rir.length > 1 ? "You're already going to failure, so more effort won't fix it. Go" : "Take your last set closer to failure, or go"} 10% lighter for more reps and build back up.`}
            </p>
            <div style={{ display: "flex", gap: 6, marginTop: 12 }}>
              {lighter ? <Btn kind="card" size="m" onClick={() => change(() => setEased(history, name, true))} style={{ flex: 1, borderRadius: 15 }}>Take 10% off {when}</Btn> : null}
              <Btn kind="plain" size="m" onClick={() => change(() => setHeld(history, name))} style={{ width: lighter ? 86 : "100%", flexShrink: 0, padding: 0 }}>Not now</Btn>
            </div>
          </div>
        ) : null}
      </div>
    </>
  );
}

// Each session as a row of sets, what it added to the one before, and the records it broke
function sessionRows(name, history, sessions, show, all, bw, hasE) {
  const byT = new Map(all.map(p => [p.t, p])), facts = factsFor(history);
  return sessions.slice(0, show).map((s, i) => {
    const p = byT.get(s.t), newer = sessions[i - 1], older = sessions[i + 1];
    if (!p) return null;
    const gap = newer ? Math.floor((newer.t - s.t) / 604800000) : 0, d = older ? liftDiff(s.sets, older.sets) : null, pr = (facts.get(s.id) || NO_FACTS).prs.find(x => x.name === name);
    return {
      key: s.t, title: fmtDate(s.t), sets: s.sets, bw, pr, trophy: !!pr, tail: (hasE ? p.s.e1rm : p.s.top) || 0, gap: gap >= 3 ? `${gap} weeks off` : null,
      sub: d ? d.text : "First one", up: !!d && d.dir > 0,
    };
  }).filter(Boolean);
}

function GoalSheet({ name, bw, reps, now, tone, onSave, onClose }) {
  const [v, setV] = useState(goalFor(name) ? String(goalFor(name)) : "");
  const save = x => { setGoal(name, Number(x) > 0 ? x : null); onSave(); };
  return (
    <Sheet title="Goal" sub={shortLiftName(name)} onClose={onClose}>
      <div style={{ textAlign: "center", padding: "2px 0 8px" }}>
        <span className="d" style={{ fontSize: 76, color: v ? c.ink : c.ink4 }}>{bw && v ? "+" : ""}{v || "0"}</span>
        <span style={{ fontSize: 18, color: c.ink3 }}> lb{bw ? " added" : ""} for {reps} reps</span>
      </div>
      <div className="card" style={{ padding: 10 }}>
        <Keypad kind="goal" tone={tone} value={v} last={now ? String(now) : null} onChange={setV} next="Save" ready={Number(v) > 0} onNext={() => save(v)} />
      </div>
      {goalFor(name) ? <Btn kind="plain" onClick={() => save("")} style={{ marginTop: 6, color: c.danger }}>Remove goal</Btn> : null}
    </Sheet>
  );
}

function LiftScreen({ name, history, onBack, onFixUnits, onTarget }) {
  const tone = toneFor(name);
  const [, bump] = useState(0);
  const [share, setShare] = useState(false);
  const tn = useMemo(() => liftThenNow(history, name), [history, name]);
  return (
    <div style={{ paddingBottom: 44 }}>
      <TopBar title={shortLiftName(name)} onBack={onBack} right={tn ? <RoundBtn label="Share then and now" lift onClick={() => setShare(true)}><Share size={19} strokeWidth={2.2} /></RoundBtn> : null} />
      <LiftInsight key={history.length + String(!!logBreak(name, exerciseTimeSeries(history, name)))} name={name} history={history} tone={tone} onFixUnits={onFixUnits} onGoalChange={() => bump(x => x + 1)} onTarget={() => { bump(x => x + 1); onTarget(); }}
        header={<h1 className="d" style={{ fontSize: 36, lineHeight: 0.98, textWrap: "balance" }}>{name}</h1>} />
      {share ? <ShareSheet spec={liftCard(tn, comparableSeries(name, exerciseTimeSeries(history, name)), tone.id)} onClose={() => setShare(false)} /> : null}
    </div>
  );
}
function LiftSheet({ name, history, day, today, onTarget, onClose }) {
  return <Sheet flush title={shortLiftName(name)} onClose={onClose}><LiftInsight {...{ name, history, today, onTarget }} tone={day} compact /></Sheet>;
}
// ═══════════════════════════════════════════════════════════════════════════
// PROGRESS
// Opens on the one number that answers "am I getting stronger?", then every
// lift, every muscle, the work behind it, and the records.
// ═══════════════════════════════════════════════════════════════════════════
function ProgressScreen({ history, rev, onOpenExercise, onFixUnits, start, nudge }) {
  // The ranges with enough in them for a real trend; "All" is always there
  const ranges = useMemo(() => {
    const span = history.length ? (Date.now() - Math.min(...history.map(w => w.startedAt))) / (7 * 86400000) : 0, all = strengthIndex(history, 0);
    return [[12, "12 weeks"], [26, "6 months"], [0, "All"]].filter(([w]) => {
      if (!w) return true;
      const x = span > w + 2 && progressWindow(history, w).list !== history && strengthIndex(history, w);
      return !!x && !x.short && x.lifts.length >= Math.min(4, all.lifts.length);
    });
  }, [history]);
  const [picked, setWeeks] = useKept("weeks", null);
  const weeks = ranges.some(r => r[0] === picked) ? picked : ranges[0][0];
  const idx = useMemo(() => strengthIndex(history, weeks), [history, weeks]);
  const switched = useMemo(() => unitSwitches(history).length, [history]);
  const [info, setInfo] = useState(false);
  const [scrub, setScrub] = useState(null);
  const at = scrub !== null && idx && idx.points[scrub] ? idx.points[scrub] : null;
  const chart = idx && !idx.short;
  const away = idx ? Math.floor((Date.now() - idx.lastAt) / (7 * 86400000)) : 0;
  return (
    <div>
      <StatusScrim />
      <PageHead title="Progress">{idx ? <RoundBtn label="How strength is measured" lift onClick={() => setInfo(true)}><Info size={20} strokeWidth={2.1} /></RoundBtn> : null}</PageHead>
      <Tile tone={PROG} style={{ padding: `17px 0 ${chart ? 8 : 24}px` }}>
        <div style={{ padding: "0 20px" }}>
          {idx ? (
            <>
              <div style={{ fontSize: 17, fontWeight: 650 }}>{at ? `Week of ${fmtDate(at.t)}` : idx.change >= 0.5 ? "You're stronger by" : "Overall strength"}</div>
              <div className="d" style={{ fontSize: 104, letterSpacing: "-0.02em", marginTop: 4, marginLeft: -4, whiteSpace: "nowrap" }}>
                {at ? fmtPct(at.v - 100).replace("+", "") : <CountUp id="strength" value={idx.change} format={v => fmtPct(v).replace("+", "")} />}
              </div>
              <div style={{ fontSize: 16, fontWeight: 550, marginTop: 6, lineHeight: 1.4, textWrap: "balance" }}>
                Across your {plural(idx.lifts.length, "main lift")}, {idx.label}.{away >= 2 ? ` Last trained ${fmtDate(idx.lastAt)}.` : ""}
              </div>
            </>
          ) : (
            <p style={{ fontSize: 24, fontWeight: 650, letterSpacing: "-0.02em", lineHeight: 1.25, marginTop: 6, textWrap: "balance" }}>{history.length ? "Repeat one of your main lifts and your strength trend starts here." : "Your strength trend starts with your first two workouts."}</p>
          )}
        </div>
        {chart ? <TrendChart key={weeks} points={idx.points} tone={PROG} refY={100} format={v => `${v > 100 ? "+" : ""}${Math.round((v - 100) * 10) / 10}%`} height={chartH(0.176)} onScrub={setScrub} /> : null}
        {chart && ranges.length > 1 ? <div style={{ padding: "8px 14px 6px" }}><Segmented tone={PROG} value={weeks} onChange={w => { setWeeks(w); setScrub(null); }} options={ranges.map(([value, label]) => ({ value, label }))} /></div> : null}
      </Tile>

      {!history.length ? <div style={{ paddingTop: 18 }}><Empty title="Nothing to show yet" sub="Log a workout and your lifts, muscles and records fill in." action={start} /></div> : (
        <>
          {switched ? <div style={{ padding: "14px 16px 0" }}><UnitCallout n={switched} onOpen={onFixUnits} /></div> : null}
          <Stuck history={history} rev={rev} onOpen={onOpenExercise} />
          <LiftList history={history} rev={rev} weeks={weeks} onOpen={onOpenExercise} />
          <MuscleMap history={history} weeks={weeks} />
          <Work history={history} />
          <Records history={history} onOpen={onOpenExercise} />
          <AllTime history={history} nudge={nudge} />
        </>
      )}
      {info ? <StrengthInfo idx={idx} onClose={() => setInfo(false)} /> : null}
    </div>
  );
}

const dayFilter = [{ value: "all", label: "All" }, ...BASE_DAYS.map(d => ({ value: d.id, label: d.label, tone: d }))];

// The lifts that haven't moved in a while, longest first. What to do about it is on the lift.
function Stuck({ history, rev, onOpen }) {
  const list = useMemo(() => stuckLifts(history), [history, rev]);
  if (!list.length) return null;
  return (
    <>
      <H2>{list.length === 1 ? "One lift is stuck" : `${list.length > 3 ? list.length : ["Two", "Three"][list.length - 2]} lifts are stuck`}</H2>
      <div className="card num" style={{ margin: "0 16px", overflow: "hidden" }}>
        {list.slice(0, 3).map((x, i) => {
          const d = DAYS.find(k => k.exercises.some(e => e.name === x.name)), bw = !!(d.exercises.find(e => e.name === x.name) || {}).bw;
          return <Row key={x.name} first={!i} lead={<DayDot day={d} size={12} />} title={shortLiftName(x.name)} sub={<span style={{ color: c.caution }}>{cap(inLb(x.weight, bw))} for {x.n} sessions</span>} onClick={() => onOpen(x.name)} style={{ minHeight: 64 }} />;
        })}
      </div>
      <Foot>No new best in that time. Open one to see what to change.</Foot>
    </>
  );
}

function LiftList({ history, rev, weeks, onOpen }) {
  const [day, setDay] = useKept("lifts-day", "all");
  const [all, setAll] = useKept("lifts-all", false);
  const win = useMemo(() => progressWindow(history, weeks), [history, weeks]);
  const lifts = useMemo(() => trackedLifts(win.list, 1).map(l => {
    const ex = l.day.exercises.find(e => e.name === l.name) || {};
    return { ...l, stuck: stuckOn(history, l.name), eased: easing(history, l.name), change: liftChange(l.series), jump: nextJump(history, l.name, ex.reps, !!ex.bw), cb: !!liftComeback(history, l.name), bw: !!ex.bw };
  }), [win, rev]);
  // Lifts with a trend to show come first
  const list = lifts.filter(l => day === "all" || l.day.id === day).sort((x, y) => (y.series.length > 1) - (x.series.length > 1));
  const shown = all || day !== "all" ? list : list.slice(0, 6);
  const line = l => {
    const to = l.jump ? (l.bw ? `BW+${l.jump.next}` : `${l.jump.next} lb`) : "";
    if (l.stuck) return { t: `Stuck for ${l.stuck.n} sessions`, col: c.caution };
    if (l.eased) return { t: "10% lighter next time", col: c.ink3 };
    if (!l.cb && l.jump && l.jump.ready) return { t: `Ready for ${to}`, col: c.good };
    if (!l.cb && l.jump && l.jump.sessionsAway <= 2) return { t: `${plural(l.jump.toGo, "rep")} from ${to}`, col: c.good };
    const p = l.series[l.series.length - 1];
    return { t: `Now ${fmtSetShort(p.top, p.bw)} × ${p.topReps}`, col: c.ink3 };
  };
  const wide = viewW() >= 400; // room for the filter beside the title
  const chips = <Chips label="Show lifts from" options={dayFilter} value={day} onChange={setDay} style={wide ? null : { padding: "0 16px 12px", overflowX: "auto" }} />;
  return (
    <>
      <H2 aside={wide ? chips : win.label} style={wide ? { alignItems: "center", margin: "26px 16px 10px 20px" } : null}>Your lifts</H2>
      {wide ? null : chips}
      <div className="card" style={{ margin: "0 16px", overflow: "hidden" }}>
        {shown.map((l, i) => {
          const s = line(l);
          return (
            <button key={l.name} onClick={() => onOpen(l.name)} className="tap" style={{ width: "100%", display: "grid", gridTemplateColumns: "minmax(0, 1fr) 74px 76px", alignItems: "center", gap: 12, minHeight: 66, padding: "9px 16px", borderTop: i ? `1px solid ${c.hair}` : "none" }}>
              <span style={{ minWidth: 0 }}>
                <span className="clip" style={{ display: "block", fontSize: 16, fontWeight: 600, letterSpacing: "-0.01em" }}>{shortLiftName(l.name)}</span>
                <span className="num clip" style={{ display: "block", fontSize: 14, color: s.col, marginTop: 1 }}>{s.t}</span>
              </span>
              <Spark values={smoothSeries(l.series.map(x => x.e1rm))} color={l.day.color} width={74} height={32} />
              {l.series.length < 2 ? <span style={{ fontSize: 14, textAlign: "right", color: c.ink3 }}>New</span> : <span className="d" style={{ fontSize: 26, textAlign: "right", color: l.change > 0.5 ? c.good : l.change < -0.5 ? c.danger : c.ink3 }}>{fmtPct(l.change)}</span>}
            </button>
          );
        })}
        {!list.length ? <p style={{ padding: "20px 16px", fontSize: 15, color: c.ink3 }}>No {day} lifts logged in this window.</p> : null}
        {list.length > shown.length ? <button onClick={() => setAll(true)} className="tap" style={{ ...center, width: "100%", height: 50, borderTop: `1px solid ${c.hair}`, fontSize: 15, fontWeight: 600, color: c.ink2 }}>Show all {list.length}</button> : null}
      </div>
      <Foot>Change in estimated max {/^last/.test(win.label) ? "over the " : ""}{win.label}: your best lately against your best at the start.</Foot>
    </>
  );
}

// ─── Muscles ────────────────────────────────────────────────────────────────
function BodyFigure({ paths, fill, sel, onPick, label }) {
  const half = flip => (
    <g key={String(flip)} transform={flip ? "scale(-1 1)" : undefined}>
      {paths.map(([m, d], i) => <path key={i} d={d} strokeWidth="1.5" strokeLinejoin="round" opacity={sel && m !== sel ? (m ? 0.35 : 0.7) : 1} onClick={m ? () => onPick(m) : undefined} style={{ fill: m ? fill(m) : "var(--body)", stroke: "var(--body-line)", cursor: m ? "pointer" : "default", transition: "fill 300ms ease, opacity 200ms ease" }} />)}
    </g>
  );
  return <svg viewBox="-82 2 164 412" role="img" aria-label={label} style={{ width: "100%", display: "block" }}>{half(false)}{half(true)}</svg>;
}
function MuscleMap({ history, weeks }) {
  const data = useMemo(() => muscleOverview(history, weeks), [history, weeks]);
  const [mode, setMode] = useKept("muscles", "strength");
  const [sel, setSel] = useState(null);
  const S = mode === "strength";
  const maxPct = Math.max(8, ...MUSCLES.map(m => Math.abs(data[m].strength || 0)));
  // Under or over the usual 10 to 20 sets a week. Abductors have no aim of their own.
  const off = m => (m === "Abductors" ? 0 : data[m].weekly > 20 ? 1 : data[m].weekly < 9.75 ? -1 : 0);
  const mix = (col, k) => `color-mix(in srgb, ${col} ${Math.round(k * 100)}%, var(--body))`;
  const fill = m => {
    const d = data[m];
    if (S) return d.strength === null || Math.abs(d.strength) < 0.5 ? "var(--body)" : mix(d.strength > 0 ? "var(--good)" : "var(--danger)", 0.3 + 0.7 * Math.min(1, Math.abs(d.strength) / maxPct));
    return !d.weekly ? "var(--body)" : off(m) > 0 ? "var(--caution)" : mix("var(--good)", 0.2 + 0.8 * Math.min(1, d.weekly / 10));
  };
  const half = v => Math.round(v * 2) / 2;
  const text = m => (S ? (data[m].strength === null ? "–" : fmtPct(data[m].strength)) : fmtSets(half(data[m].weekly)));
  const tone = m => (S ? (data[m].strength === null ? c.ink4 : data[m].strength > 0.5 ? c.good : data[m].strength < -0.5 ? c.danger : c.ink3) : !data[m].weekly ? c.ink4 : off(m) ? c.caution : c.ink);
  const pick = m => { haptic(); setSel(sel === m ? null : m); };
  const d = sel ? data[sel] : null;
  const weeksIn = trainingWeeks(history, 4).length;
  const some = l => l.map((m, i) => (i ? m.toLowerCase() : m)).join(", ").replace(/, ([^,]*)$/, " and $1"), low = MUSCLES.filter(m => data[m].weekly && off(m) < 0), high = MUSCLES.filter(m => off(m) > 0);
  const out = [low.length ? `${some(low)} ${low.length > 1 || /s$/.test(low[0]) ? "are" : "is"} under the usual 10 to 20 sets.` : "", high.length ? `${some(high)} ${high.length > 1 || /s$/.test(high[0]) ? "are" : "is"} over ${low.length ? "it" : "the usual 10 to 20 sets"}.` : ""].filter(Boolean).join(" ");
  const words = !sel ? (S ? "Stronger green, bigger gain. Tap a muscle for the lifts behind it." : `${out || "Everything's in the usual range, 10 to 20 sets."} From your last ${weeksIn === 1 ? "training week" : `${weeksIn} training weeks`}.`)
    : S ? (d.lifts.length ? d.lifts.slice(0, 3).map(l => `${shortLiftName(l.name)} ${fmtPct(l.pct)}`).join(", ") + (d.lifts.length > 3 ? `, and ${d.lifts.length - 3} more` : "") : "No lift with two comparable sessions yet")
    : sel === "Abductors" ? "A small muscle, so there's no weekly aim for it" : d.weekly > 20 ? "More than most people recover from" : d.weekly >= 10 ? "In the usual 10 to 20 range" : `${plural(half(10 - d.weekly), "more set")} a week reaches 10`;
  return (
    <>
      <H2>Muscles</H2>
      <div className="card" style={{ margin: "0 16px", padding: "14px 14px 16px" }}>
        <Segmented value={mode} onChange={setMode} options={[{ value: "strength", label: "Strength gained" }, { value: "sets", label: "Sets a week" }]} />
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.28fr) minmax(0, 1fr)", gap: 14, marginTop: 18, alignItems: "center" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            <BodyFigure paths={BODY_FRONT} fill={fill} sel={sel} onPick={pick} label="Front of the body, shaded by muscle" />
            <BodyFigure paths={BODY_BACK} fill={fill} sel={sel} onPick={pick} label="Back of the body, shaded by muscle" />
          </div>
          <div>
            {MUSCLES.map(m => (
              <button key={m} onClick={() => pick(m)} aria-pressed={sel === m} className="tap" style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, height: 31, padding: "0 9px", borderRadius: 9, background: sel === m ? c.sunken : "transparent" }}>
                <span style={{ fontSize: 15, color: sel && sel !== m ? c.ink3 : c.ink }}>{m}</span>
                <span className="num" style={{ fontSize: 15, fontWeight: 700, color: tone(m) }}>{text(m)}</span>
              </button>
            ))}
          </div>
        </div>
        <div aria-live="polite" style={{ borderTop: `1px solid ${c.hair}`, margin: "16px 2px 0", paddingTop: 13, minHeight: 53, fontSize: 15, lineHeight: 1.4, color: c.ink2 }}>
          {sel ? <b style={{ fontWeight: 650, color: c.ink }}>{sel}. </b> : null}{words}{sel ? "." : ""}
        </div>
      </div>
    </>
  );
}

// ─── The work behind it ─────────────────────────────────────────────────────
// A typical week now next to a typical week before: more work, or less?
function Work({ history }) {
  const w = useMemo(() => workCompare(history), [history]);
  if (!w) return null;
  const one = v => String(Math.round(v * 10) / 10), whole = v => String(Math.round(v)), pct = v => `${Math.round(v)}%`;
  const rows = [["Workouts", "n", one], ["Sets", "sets", whole], ["Pounds lifted", "vol", fmtNum], ["Sets that beat last time", "beat", pct]]
    .filter(([, k]) => w.now[k] !== null && w.before[k] !== null)
    .map(([name, k, f]) => ({ name, mid: f(w.before[k]), big: f(w.now[k]), color: f(w.now[k]) !== f(w.before[k]) && w.now[k] > w.before[k] ? c.good : undefined }));
  const weeks = w.size === 1 ? "week" : `${w.size} weeks`;
  return (
    <>
      <H2>Your typical week</H2>
      <div className="card" style={{ margin: "0 16px", overflow: "hidden" }}><NumberTable heads={["Before", "Lately"]} rows={rows} /></div>
      <Foot>Your last {weeks} of training, against the {w.size === 1 ? "one" : w.size} before.</Foot>
    </>
  );
}

// ─── Records ────────────────────────────────────────────────────────────────
function Records({ history, onOpen }) {
  const [all, setAll] = useState(false);
  const list = useMemo(() => {
    const byId = factsFor(history), out = [], seen = new Set();
    for (const w of history) for (const p of byId.get(w.id).prs) { if (seen.has(p.name)) continue; seen.add(p.name); out.push({ ...p, t: w.startedAt, day: findDay(w.dayId) || DAYS[0] }); }
    return out;
  }, [history]);
  const count = useMemo(() => { const byId = factsFor(history); return history.reduce((n, w) => n + byId.get(w.id).prs.length, 0); }, [history]);
  if (!count) return null;
  const tiles = list.slice(0, 10), w = tileW(), size = Math.min(46, (w - 34) / Math.max(...tiles.map(p => emsWide(overReps(p, p.bw)) + 0.62 * emsWide(` × ${p.reps}`))));
  return (
    <>
      <H2 aside={`All ${count}`} onAside={() => setAll(true)}>Latest records</H2>
      <div style={{ display: "flex", gap: 10, overflowX: "auto", scrollSnapType: "x mandatory", scrollPaddingLeft: 16, padding: "0 16px 4px", overscrollBehaviorX: "contain" }}>
        {tiles.map(p => (
          <button key={p.name} onClick={() => onOpen(p.name)} className="tap" style={{ width: w, flexShrink: 0, scrollSnapAlign: "start", padding: "16px 16px 15px", borderRadius: 24, background: p.day.color, color: p.day.on, textAlign: "left" }}>
            <span className="clip" style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{shortLiftName(p.name)}</span>
            <span className="d" style={{ display: "block", fontSize: size, marginTop: 34, whiteSpace: "nowrap" }}>{overReps(p, p.bw)}<span style={{ fontSize: "0.62em", opacity: 0.85 }}> × {p.reps}</span></span>
            <span style={{ display: "block", fontSize: 14, marginTop: 8, opacity: 0.88 }}>{fmtDate(p.t)}</span>
          </button>
        ))}
      </div>
      {all ? <RecordsSheet history={history} count={count} onOpen={n => { setAll(false); onOpen(n); }} onClose={() => setAll(false)} /> : null}
    </>
  );
}
function RecordsSheet({ history, count, onOpen, onClose }) {
  const prs = useMemo(() => computePRs(history), [history]);
  const by = [...DAYS.map(d => [d.label, prs.filter(p => d.exercises.some(e => e.name === p.name))]), ["No longer in your routine", prs.filter(p => !DAYS.some(d => d.exercises.some(e => e.name === p.name)))]].filter(x => x[1].length);
  return (
    <Sheet title="Best sets" sub={`${plural(count, "record")} broken since you started`} onClose={onClose}>
      {by.map(([l, list], k) => (
        <div key={l}>
          <h3 style={{ fontSize: 15, fontWeight: 650, color: c.ink2, margin: `${k ? 22 : 0}px 6px 8px` }}>{l}</h3>
          <div className="card" style={{ overflow: "hidden" }}>
            {list.map((p, i) => <Row key={p.name} first={!i} title={shortLiftName(p.name)} sub={`${fmtDate(p.date)}${p.e1rm ? `, est. max ${p.e1rm}` : ""}`} onClick={() => onOpen(p.name)}><span className="d" style={{ fontSize: 25, whiteSpace: "nowrap" }}><SetText w={p.top} r={p.reps} bw={p.bw} /></span></Row>)}
          </div>
        </div>
      ))}
    </Sheet>
  );
}

// ─── All time ───────────────────────────────────────────────────────────────
function AllTime({ history, nudge }) {
  const m = useMemo(() => milestones(history), [history]), [box, seen] = useSeen();
  const roll = (id, value, ms) => (seen || ROLLED.has(id) ? <CountUp id={id} value={value} format={whole} ms={ms} /> : "0");
  const whole = v => Math.round(v).toLocaleString("en-US"), thisYear = new Date(m.since).getFullYear() === new Date().getFullYear();
  const big = Math.min(84, (Math.min(480, viewW()) - 72) / (emsWide(whole(m.vol)) + 0.02));
  const cells = [[m.n, m.n === 1 ? "workout" : "workouts"], [m.sets, m.sets === 1 ? "set" : "sets"], [m.hours, m.hours === 1 ? "hour" : "hours"]];
  return (
    <>
      <H2>All time</H2>
      <div ref={box} className="card num" style={{ margin: "0 16px", overflow: "hidden" }}>
        <div style={{ padding: "20px 20px 21px" }}>
          <div className="d" style={{ fontSize: big, marginLeft: -0.03 * big, whiteSpace: "nowrap" }}>{roll("all-vol", m.vol, 1500)}</div>
          <div style={{ fontSize: 16, color: c.ink2, marginTop: 5 }}>lb lifted since {thisYear ? dates({ month: "long", day: "numeric" })(m.since) : fmtMonthYear(m.since)}</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", marginTop: 22 }}>
            {cells.map(([v, l]) => <div key={l}><div className="d" style={{ fontSize: 40 }}>{roll(`all-${l.replace(/s$/, "")}`, v, 1100)}</div><div style={{ fontSize: 15, color: c.ink2, marginTop: 4 }}>{l}</div></div>)}
          </div>
        </div>
        {m.next.map(x => (
          <div key={x.to} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 66, padding: "10px 20px", borderTop: `1px solid ${c.hair}` }}>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 16, fontWeight: 600, letterSpacing: "-0.01em" }}>{x.lb ? `${fmtNum(x.to)} lb` : `${x.to} workouts`}</span>
              <span style={{ display: "block", fontSize: 14, color: c.ink3, marginTop: 1 }}>{x.at ? `You passed ${fmtNum(x.was)} on ${fmtDate(x.at)}` : "Your first milestone"}</span>
            </span>
            <span style={{ whiteSpace: "nowrap", color: c.good }}><span className="d" style={{ fontSize: 30 }}>{x.lb ? fmtNum(x.left) : x.left}</span><span style={{ fontSize: 14, fontWeight: 600 }}> to go</span></span>
          </div>
        ))}
      </div>
      <YearTile history={history} nudge={nudge} />
    </>
  );
}

// Opens the review, which grows out of the tile and goes back into it
function YearTile({ history, nudge }) {
  const year = defaultReviewYear(history), tile = useRef(null), [open, setOpen] = useState(0);
  const others = reviewYears(history).filter(y => y !== year);
  return (
    <>
      <button ref={tile} onClick={() => { haptic(); setOpen(year); }} className="tap" style={{ display: "block", width: "calc(100% - 32px)", margin: "10px 16px 0", padding: "17px 20px 19px", borderRadius: 26, background: PROG.color, color: PROG.on }}>
        <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 17, fontWeight: 650, letterSpacing: "-0.01em" }}>Your year in review<span style={{ ...center, width: 38, height: 38, borderRadius: 99, background: "#fff", color: PROG.deep }}><ChevronRight size={22} strokeWidth={2.6} style={{ marginLeft: 1 }} /></span></span>
        <FitText max={210} tag="span" style={{ display: "block", lineHeight: 0.78, margin: "14px 0 0 -0.03em" }}>{year}</FitText>
        <span style={{ display: "block", fontSize: 16, fontWeight: 550, marginTop: 15 }}>It has opinions.</span>
      </button>
      {others.length ? <div className="card" style={{ margin: "10px 16px 0", overflow: "hidden" }}>{others.map((y, i) => <Row key={y} first={!i} title={`${y} in review`} onClick={() => { haptic(); setOpen(y); }} />)}</div> : null}
      {open ? <YearReview history={history} year={open} nudge={nudge} spot={() => tile.current && open === year ? boxOf(tile.current) : null} onClose={() => setOpen(0)} /> : null}
    </>
  );
}

function StrengthInfo({ idx, onClose }) {
  return (
    <Sheet title="How strength is measured" onClose={onClose}>
      <p style={{ margin: "0 6px 16px", fontSize: 16, lineHeight: 1.5, color: c.ink2 }}>One number for your main lifts together, so one great or awful day on a single lift doesn't swing it.</p>
      <div className="card" style={{ overflow: "hidden" }}>
        {[
          ["Every set becomes an estimated max", "Weight × (1 + reps ÷ 30). Your best set of each session counts, so an extra rep shows up as well as an extra plate."],
          ["Each lift is compared with itself", "Your best set from the latest three sessions, against your best from the first three."],
          ["Then your main lifts are averaged", "The first two lifts of each day count equally. 6% means they're up about 6% on average."],
        ].map(([t, s], i) => <Row key={t} first={!i} lead={<span className="d" style={{ fontSize: 30, width: 18, color: c.good, alignSelf: "flex-start", marginTop: 6 }}>{i + 1}</span>} title={<span style={{ whiteSpace: "normal" }}>{t}</span>} sub={s} style={{ padding: "14px 16px" }} />)}
      </div>
      {idx ? <p style={{ margin: "16px 6px 0", fontSize: 15, lineHeight: 1.5, color: c.ink2 }}>Counting now: {idx.lifts.map(l => shortLiftName(l.name)).join(", ")}.</p> : null}
      <p style={{ margin: "12px 6px 0", fontSize: 15, lineHeight: 1.5, color: c.ink2 }}>The estimate itself can be off by 5 to 10%, but it's off by about the same amount each time, so the trend holds. Changing machines or grips can shift a lift's line.</p>
    </Sheet>
  );
}

// ─── Lifts logged in different units ────────────────────────────────────────
function UnitCallout({ n, name, onOpen }) {
  return (
    <button onClick={onOpen} className="card tap" style={{ width: "100%", display: "flex", alignItems: "center", gap: 14, padding: "15px 14px 15px 18px" }}>
      <span style={{ flex: 1 }}>
        <span style={{ display: "block", fontSize: 17, fontWeight: 650, letterSpacing: "-0.015em" }}>{name ? "Older weights look different" : `${plural(n, "lift")} changed units`}</span>
        <span style={{ display: "block", fontSize: 15, color: c.ink2, marginTop: 3, lineHeight: 1.4 }}>{name ? "The trend starts after the switch until you match them up." : "Per side before, total after. Match them up to see all your progress."}</span>
      </span>
      <span style={{ ...center, height: 40, padding: "0 16px", borderRadius: 99, background: a(c.caution, 15), color: c.caution, fontSize: 15, fontWeight: 650 }}>Fix</span>
    </button>
  );
}
function UnitFixSheet({ history, onApply, onClose }) {
  const [list] = useState(() => unitSwitches(history));
  const [pick, setPick] = useState(() => Object.fromEntries(list.map(x => [x.name, x.mode])));
  const n = list.filter(x => pick[x.name] !== "keep").length;
  return (
    <Sheet title="Match up your weights" onClose={onClose}>
      <p style={{ margin: "0 6px 16px", fontSize: 15, color: c.ink2, lineHeight: 1.45 }}>These jump from one session to the next, which usually means you changed how you log them. Say what the older numbers were and they're converted to match.</p>
      {list.map(x => {
        const m = pick[x.name], f = UNIT_FIX[m], old = fmtSetShort(x.before.top, x.before.bw);
        return (
          <div key={x.name} className="card" style={{ padding: "16px 16px 14px", marginBottom: 10 }}>
            <div style={{ fontSize: 17, fontWeight: 650 }}>{shortLiftName(x.name)}</div>
            <div className="num" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, margin: "12px 0 14px" }}>
              {[[x.before, f ? roundHalf(f.fn(x.before.top, x.bar)) : x.before.top, f ? `was ${old}` : "as logged"], [x.after, x.after.top, "as logged"]].map(([s, w, t], i) => (
                <div key={i}>
                  <div style={{ fontSize: 14, color: c.ink3 }}>{fmtDate(s.date)}</div>
                  <div className="d" style={{ fontSize: 34, marginTop: 6, whiteSpace: "nowrap" }}><SetText w={w} r={s.topReps} bw={s.bw} /></div>
                  <div style={{ fontSize: 14, marginTop: 5, color: !i && f ? c.good : c.ink3 }}>{t}</div>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 14, color: c.ink2, marginBottom: 8 }}>The older numbers were</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {[...x.modes, "keep"].map(k => <button key={k} onClick={() => { haptic(); setPick({ ...pick, [x.name]: k }); }} aria-pressed={m === k} className="tap" style={{ height: 40, padding: "0 15px", borderRadius: 99, fontSize: 15, fontWeight: 600, background: m === k ? PROG.color : c.sunken, color: m === k ? PROG.on : c.ink2 }}>{k === "keep" ? "Right as they are" : UNIT_FIX[k].label(x.bar)}</button>)}
            </div>
          </div>
        );
      })}
      <Btn kind="solid" onClick={() => onApply(list.map(x => ({ ...x, mode: pick[x.name] })))} style={{ height: 58, marginTop: 6 }}>{n ? `Convert ${plural(n, "lift")}` : "Keep everything as it is"}</Btn>
      <p style={{ margin: "12px 0 0", fontSize: 14, color: c.ink3, textAlign: "center" }}>You can undo this in Setup.</p>
    </Sheet>
  );
}
// ═══════════════════════════════════════════════════════════════════════════
// HISTORY — a month close up, week by week, or the year month by month
// ═══════════════════════════════════════════════════════════════════════════
function HistoryScreen({ history, onOpen, onDelete, onAddPast, start }) {
  const [day, setDay] = useKept("history-day", "all");
  const [view, setView] = useKept("history-view", "month");
  const [chosen, setMonth] = useKept("history-month", null); // null follows your latest workout
  const nowKey = monthKey(Date.now()), keys = history.map(w => monthKey(w.startedAt));
  const month = chosen || (keys.length ? keys[0] : nowKey), first = Math.min(nowKey, ...keys);
  const [dir, setDir] = useState(0); // which way the last month change slid
  const go = k => { if (k < first || k > nowKey || k === month) return; haptic(); setDir(Math.sign(k - month)); setMonth(k); };

  if (!history.length) return (
    <div>
      <PageHead title="History" />
      <Empty title="No workouts yet" sub="Each one lands here when you finish it, set by set." action={start} />
    </div>
  );
  return (
    <div>
      <StatusScrim />
      <PageHead title="History">
        <Segmented options={[{ value: "month", label: "Month" }, { value: "year", label: "Year" }]} value={view} onChange={setView} style={{ width: 156, background: c.line }} />
      </PageHead>
      <Chips label="Show" options={dayFilter} value={day} onChange={setDay} style={{ padding: "0 16px" }} />
      {view === "year"
        ? <YearView history={history} day={day} year={Math.floor(month / 12)} onYear={y => go(Math.max(first, Math.min(nowKey, y * 12 + (month % 12))))} onMonth={k => { setMonth(k); setDir(0); setView("month"); haptic(); pageTo(0); }} />
        : <MonthView history={history} day={day} month={month} first={first} last={nowKey} dir={dir} go={go} onOpen={onOpen} onDelete={onDelete} onAddPast={onAddPast} />}
    </div>
  );
}

function MonthView({ history, day, month, first, last, dir, go, onOpen, onDelete, onAddPast }) {
  const byId = factsFor(history), touch = useRef(null);
  const inMonth = history.filter(w => monthKey(w.startedAt) === month);
  const list = inMonth.filter(w => day === "all" || w.dayId === day);
  const recs = list.reduce((n, w) => n + byId.get(w.id).prs.length, 0);
  const weeks = [];
  for (const w of list) {
    const t = mondayOf(w.startedAt).getTime(), g = weeks[weeks.length - 1];
    if (g && g.t === t) g.list.push(w); else weeks.push({ t, list: [w] });
  }
  // "Oct 1–4": the part of the week that's in this month
  const thisWeek = mondayOf(Date.now()).getTime();
  const span = t => {
    const a = new Date(Math.max(t, monthDate(month))), b = new Date(Math.min(addDays(t, 6), addDays(monthDate(month + 1), -1)));
    return t === thisWeek ? "This week" : t === addDays(thisWeek, -7).getTime() ? "Last week" : a.getDate() === b.getDate() ? fmtDate(a) : `${fmtDate(a)}–${b.getDate()}`;
  };
  const sum = l => plural(l.reduce((n, w) => n + workoutSets(w), 0), "set");
  // Swipe the calendar sideways to change month
  const onTouchStart = e => { touch.current = e.touches.length === 1 ? finger(e.touches[0]) : null; };
  const onTouchEnd = e => {
    const s = touch.current, t = finger(e.changedTouches[0]);
    touch.current = null;
    if (s && Math.abs(t.x - s.x) > 48 && Math.abs(t.x - s.x) > Math.abs(t.y - s.y) * 1.6) go(month - Math.sign(t.x - s.x));
  };
  return (
    <>
      <div className="card" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} style={{ margin: "14px 16px 0", padding: "12px 12px 14px", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 0 8px 8px" }}>
          <h2 style={{ fontSize: 19, fontWeight: 700, letterSpacing: "-0.02em" }}>{fmtMonthYear(monthDate(month))}</h2>
          <div style={{ display: "flex", gap: 6 }}>
            <RoundBtn label="Previous month" size={36} onClick={() => go(month - 1)} style={{ opacity: month <= first ? 0.35 : 1 }}><ChevronLeft size={20} strokeWidth={2.4} /></RoundBtn>
            <RoundBtn label="Next month" size={36} onClick={() => go(month + 1)} style={{ opacity: month >= last ? 0.35 : 1 }}><ChevronRight size={20} strokeWidth={2.4} /></RoundBtn>
          </div>
        </div>
        <div key={month} className={dir > 0 ? "from-r" : dir < 0 ? "from-l" : undefined}><MonthGrid month={month} sessions={inMonth} day={day} byId={byId} onOpen={onOpen} onAdd={onAddPast} /></div>
      </div>

      {list.length ? (
        <>
          <H2 aside={`${sum(list)}${recs ? `, ${plural(recs, "record")}` : ""}`} style={{ marginTop: 20 }}>{plural(list.length, "workout")}</H2>
          {weeks.map((g, i) => (
            <div key={g.t} style={{ marginTop: i ? 20 : 0 }}>
              {weeks.length > 1 ? <div className="num" style={{ display: "flex", justifyContent: "space-between", margin: "0 20px 8px", fontSize: 15 }}><h3 style={{ fontSize: 15, fontWeight: 650, color: c.ink2 }}>{span(g.t)}</h3><span style={{ fontSize: 14, color: c.ink3 }}>{g.list.length > 1 ? `${g.list.length} workouts, ` : ""}{sum(g.list)}</span></div> : null}
              <div className="card" style={{ margin: "0 16px", overflow: "hidden" }}>
                {g.list.map((w, j) => (
                  <SwipeRow key={w.id} fold word="Delete" label={`Delete ${(findDay(w.dayId) || DAYS[0]).label}, ${fmtDate(w.startedAt)}`} onDelete={() => onDelete(w)}>
                    <SessionRow w={w} facts={byId.get(w.id)} first={!j} onOpen={onOpen} />
                  </SwipeRow>
                ))}
              </div>
            </div>
          ))}
          <Foot>Forgot to log one? Tap its day in the calendar. To delete one, swipe it left.</Foot>
        </>
      ) : <p style={{ fontSize: 16, color: c.ink2, textAlign: "center", margin: "26px 30px 0", lineHeight: 1.45 }}>No {day === "all" ? "" : `${day} `}workouts in {fmtMonth(monthDate(month))}. Tap a day to add one.</p>}
    </>
  );
}

function MonthGrid({ month, sessions, day, byId, onOpen, onAdd }) {
  const d0 = monthDate(month), lead = (d0.getDay() + 6) % 7, days = new Date(d0.getFullYear(), d0.getMonth() + 1, 0).getDate();
  const today = mondayOfDay(Date.now());
  const by = new Map();
  sessions.forEach(w => { const k = new Date(w.startedAt).getDate(); if (!by.has(k) || (day !== "all" && w.dayId === day)) by.set(k, w); });
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 5 }}>
      {"MTWTFSS".split("").map((l, i) => <span key={`h${i}`} style={{ textAlign: "center", fontSize: 13, color: c.ink3, padding: "2px 0 3px" }}>{l}</span>)}
      {Array.from({ length: lead }, (_, i) => <span key={`l${i}`} />)}
      {Array.from({ length: days }, (_, i) => {
        const n = i + 1, w = by.get(n), d = w ? findDay(w.dayId) : null, date = new Date(d0.getFullYear(), d0.getMonth(), n), t = date.getTime();
        const css = { ...center, position: "relative", height: 42, borderRadius: 12, fontSize: 15 };
        if (!w || !d) {
          const quiet = { ...css, color: t > today ? c.ink4 : c.ink3, boxShadow: t === today ? `inset 0 0 0 2px ${c.ink3}` : "none", fontWeight: t === today ? 700 : 400 };
          return t < today ? <button key={n} onClick={() => onAdd(date)} aria-label={`Add a workout on ${fmtLong(date)}`} className="tap num" style={quiet}>{n}</button> : <span key={n} className="num" style={quiet}>{n}</span>;
        }
        const off = day !== "all" && w.dayId !== day, pr = byId.get(w.id).prs.length;
        return (
          <button key={n} onClick={() => onOpen(w)} aria-label={`${d.label}, ${fmtLong(w.startedAt)}${pr ? `, ${plural(pr, "record")}` : ""}`} className="tap num" style={{ ...css, background: d.color, color: d.on, fontWeight: 700, opacity: off ? 0.2 : 1 }}>
            {n}{pr ? <span aria-hidden="true" style={{ position: "absolute", top: 5, right: 6, width: 5, height: 5, borderRadius: 9, background: "currentColor" }} /> : null}
          </button>
        );
      })}
    </div>
  );
}

// The year as a run of months, newest first: how much you trained, how it split, and which
// lifts went up. Months off are one quiet line. Tap a month to open it.
function YearView({ history, day, year, onYear, onMonth }) {
  const now = new Date(), nowKey = monthKey(now), years = reviewYears(history), byId = factsFor(history), gains = monthGains(history);
  const inYear = history.filter(w => new Date(w.startedAt).getFullYear() === year), list = inYear.filter(w => day === "all" || w.dayId === day);
  const sets = l => l.reduce((n, w) => n + workoutSets(w), 0), by = new Map();
  for (const w of list) { const k = monthKey(w.startedAt); if (!by.has(k)) by.set(k, []); by.get(k).push(w); }
  const counts = [...by.values()].map(l => l.length), top = Math.max(0, ...counts), most = counts.length > 2 && counts.filter(n => n === top).length === 1 ? top : 0, first = monthKey(Math.min(...history.map(w => w.startedAt)));
  // Newest first, with the empty months in between gathered into one entry
  const months = [];
  for (let k = Math.min(nowKey, year * 12 + 11); k >= Math.max(first, year * 12); k--) {
    const last = months[months.length - 1];
    if (by.has(k)) months.push({ k, list: by.get(k) });
    else if (last && last.off) last.off.unshift(k);
    else months.push({ k, off: [k] });
  }
  const names = ks => { const n = ks.map(k => fmtMonth(monthDate(k))); return n.length > 2 ? `${n[0]} to ${n[n.length - 1]}` : n.join(" and "); };
  const off = ks => { const past = ks.filter(k => k !== nowKey), open = ks.length > past.length; return `${past.length ? `${names(past)} off` : ""}${open ? `${past.length ? ", nothing" : "Nothing"} in ${fmtMonth(now)} yet` : ""}`; };
  const totals = [[list.length, list.length === 1 ? "workout" : "workouts"], [sets(list).toLocaleString("en-US"), "sets"], [fmtNum(list.reduce((n, w) => n + workoutVolume(w), 0)), "lb lifted"]];
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 36, margin: "20px 16px 10px 20px" }}>
        <h2 style={{ fontSize: 21, fontWeight: 700, letterSpacing: "-0.022em" }}>{year}</h2>
        {years.length > 1 ? (
          <div style={{ display: "flex", gap: 6 }}>
            <RoundBtn label="Previous year" size={36} lift onClick={() => onYear(year - 1)} style={{ opacity: year <= Math.min(...years) ? 0.35 : 1 }}><ChevronLeft size={20} strokeWidth={2.4} /></RoundBtn>
            <RoundBtn label="Next year" size={36} lift onClick={() => onYear(year + 1)} style={{ opacity: year >= now.getFullYear() ? 0.35 : 1 }}><ChevronRight size={20} strokeWidth={2.4} /></RoundBtn>
          </div>
        ) : null}
      </div>
      <div className="num" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", padding: "0 20px 20px" }}>
        {totals.map(([v, l]) => <div key={l}><div className="d" style={{ fontSize: 38 }}>{v}</div><div style={{ fontSize: 15, color: c.ink2, marginTop: 3 }}>{l}</div></div>)}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "0 16px" }}>
        {months.map(m => {
          if (m.off) return <p key={m.k} style={{ fontSize: 15, color: c.ink3, padding: "5px 6px" }}>{off(m.off)}</p>;
          const recs = m.list.reduce((n, w) => n + byId.get(w.id).prs.length, 0), up = (gains.get(m.k) || []).filter(g => day === "all" || (DAYS.find(d => d.id === day) || DAYS[0]).exercises.some(e => e.name === g.name)).slice(0, 2);
          return (
            <button key={m.k} onClick={() => onMonth(m.k)} aria-label={`${fmtMonthYear(monthDate(m.k))}, ${plural(m.list.length, "workout")}`} className="card tap num" style={{ display: "block", width: "100%", padding: "17px 18px", overflow: "hidden" }}>
              <span style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 19, fontWeight: 700, letterSpacing: "-0.02em" }}>{fmtMonth(monthDate(m.k))}{m.list.length === most ? <span style={{ marginLeft: 8, fontSize: 14, fontWeight: 600, letterSpacing: 0, color: c.good }}>Your biggest month</span> : null}</span>
                  <span style={{ display: "block", marginTop: 5, fontSize: 17, fontWeight: 600, letterSpacing: "-0.01em", whiteSpace: "nowrap" }}><span className="d" style={{ fontSize: 46, marginRight: 7, color: m.list.length === most ? c.good : c.ink }}>{m.list.length}</span>{m.list.length === 1 ? "workout" : "workouts"}</span>
                  <span className="clip" style={{ display: "block", marginTop: 5, fontSize: 15, color: c.ink2 }}>{plural(sets(m.list), "set")}{recs ? `, ${plural(recs, "record")}` : ""}</span>
                </span>
                {day === "all" ? (
                  <span style={{ flexShrink: 0, display: "flex", flexDirection: "column", justifyContent: "center", gap: 6, width: 82 }}>
                    {DAYS.map(d => { const n = m.list.filter(w => w.dayId === d.id).length; return <span key={d.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 15, color: n ? c.ink : c.ink4 }}><DayDot day={d} size={10} /><span style={{ flex: 1 }}>{d.label}</span><b style={{ fontWeight: 700 }}>{n}</b></span>; })}
                  </span>
                ) : null}
              </span>
              {up.length ? (
                <span style={{ display: "block", marginTop: 13, borderTop: `1px solid ${c.hair}`, paddingTop: 7 }}>
                  {up.map(g => (
                    <span key={g.name} style={{ display: "flex", alignItems: "center", gap: 10, height: 32, fontSize: 15 }}>
                      <span className="clip" style={{ flex: 1, minWidth: 0, fontWeight: 600 }}>{shortLiftName(g.name)}</span>
                      <span style={{ color: c.ink3 }}>{fmtSetShort(g.set.w, g.bw)} × {g.set.r}</span>
                      <span className="d" style={{ width: 58, fontSize: 21, textAlign: "right", color: c.good }}>{fmtPct(g.pct)}</span>
                    </span>
                  ))}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {gains.size ? <Foot>Gains are in estimated max, against your best before that month.</Foot> : null}
    </>
  );
}

function SessionRow({ w, facts, first, onOpen }) {
  const d = findDay(w.dayId), t = new Date(w.startedAt);
  return (
    <button onClick={() => onOpen(w)} className="tap" style={{ width: "100%", display: "grid", gridTemplateColumns: "36px minmax(0, 1fr) auto", alignItems: "center", gap: 14, minHeight: 74, padding: "11px 16px", borderTop: first ? "none" : `1px solid ${c.hair}` }}>
      <span style={{ textAlign: "center" }}>
        <span className="d" style={{ display: "block", fontSize: 26 }}>{t.getDate()}</span>
        <span style={{ display: "block", fontSize: 13, color: c.ink3, marginTop: 3 }}>{fmtWeekday(t)}</span>
      </span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 17, fontWeight: 650, letterSpacing: "-0.015em" }}>{d ? d.label : "Workout"}{facts.prs.length ? <span style={{ fontSize: 14, fontWeight: 600, letterSpacing: 0, marginLeft: 8, color: c.good }}>{plural(facts.prs.length, "record")}</span> : null}</span>
        <span className="num clip" style={{ display: "block", fontSize: 14, color: c.ink3, marginTop: 2 }}>{sessionHeadline(w) || plural(workoutSets(w), "set")}</span>
      </span>
      <span className="num" style={{ textAlign: "right", fontSize: 15, color: c.ink2, whiteSpace: "nowrap" }}>
        <span style={{ display: "block", fontWeight: 600 }}>{plural(workoutSets(w), "set")}</span>
        <span style={{ display: "block", fontSize: 14, color: c.ink3, marginTop: 2 }}>{w.open ? "Still open" : w.completedAt ? fmtDur(sessionMs(w)) : ""}</span>
      </span>
    </button>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// ONE WORKOUT
// ═══════════════════════════════════════════════════════════════════════════
function SessionScreen({ workout: w, history, onBack, onDelete, onAddTo }) {
  const day = findDay(w.dayId) || DAYS[0];
  const [share, setShare] = useState(false);
  const prior = useMemo(() => history.filter(x => x.id !== w.id && x.startedAt < w.startedAt), [history, w]);
  const f = factsFor(history).get(w.id) || NO_FACTS;
  const stats = [[workoutSets(w), workoutSets(w) === 1 ? "set" : "sets"], [w.completedAt ? fmtDur(sessionMs(w)) : "–", "time"], [fmtNum(workoutVolume(w)), "lb lifted"]];
  return (
    <div style={{ paddingBottom: 44 }}>
      <TopBar title={`${day.label}, ${fmtDate(w.startedAt)}`} onBack={onBack} at={150} right={<RoundBtn label="Share workout" lift onClick={() => setShare(true)}><Share size={19} strokeWidth={2.2} /></RoundBtn>} />
      <Tile tone={day}>
        <div style={{ fontSize: 16, fontWeight: 600 }}>{fmtFull(w.startedAt)}</div>
        <DayName day={day} size={100} />
        <div style={{ display: "flex", justifyContent: "space-between", gap: 14, maxWidth: 330, marginTop: 20 }}>
          {stats.map(([v, l]) => <div key={l}><div className="d" style={{ fontSize: 36, whiteSpace: "nowrap" }}>{v}</div><div style={{ fontSize: 15, marginTop: 4, opacity: 0.88 }}>{l}</div></div>)}
        </div>
        {f.compared || f.prs.length ? <div style={{ fontSize: 16, fontWeight: 600, marginTop: 16 }}>{[f.prs.length ? plural(f.prs.length, "record") : null, beatLine(f)].filter(Boolean).join(", ")}</div> : null}
      </Tile>

      <div className="card" style={{ margin: "10px 16px 0", overflow: "hidden" }}>
        <SetGrid first="Set" onPick={i => { haptic(); onAddTo(w, w.exercises[i].name); }} rows={w.exercises.map((ex, i) => {
          const diff = (f.lifts.find(x => x.name === ex.name) || {}).diff, pr = f.prs.find(p => p.name === ex.name);
          return { key: i, title: shortLiftName(ex.name), label: `${ex.name}, change sets`, sub: diff ? diff.text : "First time", up: !!diff && diff.dir > 0, pr, trophy: true, sets: ex.sets.filter(s => s.done), bw: exIsBW(ex) };
        })} />
      </div>
      <Foot>Tap a lift to change its sets.</Foot>
      <div style={{ padding: "14px 16px 0", display: "flex", flexDirection: "column", gap: 8 }}>
        <Btn kind="card" onClick={() => onAddTo(w)}><Plus size={19} strokeWidth={2.4} /> Add sets or lifts</Btn>
        <CopyBtn kind="card" getText={() => buildSessionText(w, prior, null)} label="Copy workout for Claude" />
        <Btn kind="plain" onClick={() => { haptic(); onDelete(w); }} style={{ color: c.danger, marginTop: -4 }}>Delete workout</Btn>
      </div>

      {share ? <ShareSheet spec={sessionCard(w, history)} onClose={() => setShare(false)} /> : null}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// WORKOUT DONE
// The day's color spreads over the screen from where you tapped, then folds away into the
// day's tile and leaves the page: what came out of it, your records, the totals, every
// other lift and the week.
// ═══════════════════════════════════════════════════════════════════════════
let LAST_TAP = null; // where the screen was last touched
if (typeof window !== "undefined") window.addEventListener("pointerdown", e => { const f = finger(e); LAST_TAP = [f.x, f.y]; }, { capture: true, passive: true });

// The one thing to take away from it, and how the sets stood against last time
function doneNews(w, f, day) {
  const same = f.compared - f.beat - f.under, rest = [same && `${same} the same`, f.under && `${f.under} down`].filter(Boolean);
  const all = [f.beat && `${plural(f.beat, "set")} up`, ...rest].filter(Boolean);
  if (f.prs.length) return [plural(f.prs.length, "new record"), all.length ? `${all.join(", ")} on last time.` : ""];
  if (f.beat && f.beat === f.compared) return ["Every set up", `All ${f.beat} of them beat last time.`];
  if (f.beat) return [`${plural(f.beat, "set")} up`, `On last time, with ${rest.join(" and ")}.`];
  if (f.back) return ["Good to be back", `First time on these lifts in ${f.back} weeks.`];
  return [`${day.label}, done`, f.compared ? `${cap(rest.join(", "))} on last time.` : "Next time there's something to beat."];
}

function DoneScreen({ workout: w, history, target, onClose }) {
  const day = findDay(w.dayId) || DAYS[0], f = factsFor(history).get(w.id) || NO_FACTS;
  const [share, setShare] = useState(false);
  const [stage, setStage] = useState(() => (calmMotion() ? 2 : 0)); // 0 the color spreads, 1 it folds away, 2 it's gone
  const tile = useRef(null), wash = useRef(null), word = useRef(null), big = Math.min(210, (Math.min(480, viewW()) - 44) / (emsWide(day.label) + 0.05));
  useEffect(() => {
    if (stage > 1) return;
    const t = setTimeout(() => setStage(stage + 1), stage ? 600 : 740);
    return () => clearTimeout(t);
  }, [stage]);
  useLayoutEffect(() => {
    if (stage !== 1 || !wash.current) return;
    const b = boxOf(tile.current), l = boxOf(tile.current.firstChild), W = viewW(), H = viewH(), set = (el, vars) => Object.entries(vars).forEach(([k, v]) => el.style.setProperty(`--${k}`, v));
    set(wash.current, { t: `${b.top}px`, r: `${W - b.right}px`, b: `${H - b.bottom}px`, l: `${b.left}px` });
    set(word.current, { x1: `${l.left}px`, y1: `${l.top}px`, k: 25 / big });
  }, [stage]);

  const prior = history.filter(x => x.id !== w.id && x.startedAt < w.startedAt), isPr = l => f.prs.some(p => p.name === l.name), rest = f.lifts.filter(l => !isPr(l));
  const diff = name => { const l = f.lifts.find(x => x.name === name); return l && l.diff && l.diff.dir > 0 ? l.diff.text : ""; };
  const mon = mondayOf(w.startedAt), week = sessionsBetween(history, mon, addDays(mon, 7)), now = mon.getTime() === mondayOf(Date.now()).getTime();
  const [next] = milestones(history).next, [news, detail] = doneNews(w, f, day);
  const up = w.exercises.map(ex => { const j = earnedBy(ex), bw = exIsBW(ex); return j ? { key: ex.name, name: shortLiftName(ex.name), mid: <SetText plain short w={j.from} r={j.max} bw={bw} />, big: <SetText col short w={j.to} r={j.min} bw={bw} />, color: c.good } : null; }).filter(Boolean);
  const totals = [["s", workoutSets(w), v => Math.round(v), workoutSets(w) === 1 ? "set" : "sets"], ["t", sessionMs(w), fmtDur, "time"], ["v", workoutVolume(w), fmtNum, "lb lifted"]];
  const narrow = viewW() < 400, late = i => ({ animationDelay: `${120 + i * 70}ms` }), tail = 2 + Math.min(4, f.prs.length);
  return (
    <>
      <div role="dialog" aria-modal="true" aria-label="Workout complete" onPointerDown={stage < 2 ? () => setStage(2) : undefined} style={{ position: "fixed", inset: 0, zIndex: 950 }}>
        <div style={{ position: "absolute", inset: 0, background: c.bg, visibility: stage ? "visible" : "hidden" }}>
          <div className="roll" style={{ height: "100%" }}>
            <div className="fill num" style={{ maxWidth: 480, margin: "0 auto", display: "flex", flexDirection: "column", paddingTop: `calc(${barTop} + 6px)` }}>
              <header style={{ display: "flex", alignItems: "center", gap: 14, padding: "0 20px" }}>
                <span ref={tile} aria-hidden="true" style={{ ...center, width: 66, height: 52, borderRadius: 15, flexShrink: 0, background: day.color, color: day.on }}><span className="d" style={{ display: "block", fontSize: 25 }}>{day.label}</span></span>
                <div style={{ minWidth: 0 }}>
                  <h1 className="clip" style={{ fontSize: 21, fontWeight: 700, letterSpacing: "-0.022em", lineHeight: 1.25 }}>{f.prs.length >= 3 ? "What a session" : "Nice work"}{SETTINGS.name ? `, ${SETTINGS.name}` : ""}</h1>
                  <div style={{ fontSize: 15, color: c.ink3 }}>{fmtLong(w.startedAt)}</div>
                </div>
              </header>
              {stage ? (
                <>
                  <div className="rise" style={{ padding: "26px 20px 0", ...late(0) }}>
                    <FitText max={84} style={{ lineHeight: 0.92, marginLeft: "-0.03em" }}>{news}</FitText>
                    {detail ? <p style={{ fontSize: narrow ? 16 : 17, color: c.ink2, marginTop: 11, lineHeight: 1.4, textWrap: "balance" }}>{detail}</p> : null}
                  </div>
                  {f.prs.length ? (
                    <div className="card rise" style={{ margin: "20px 16px 0", overflow: "hidden", ...late(1) }}>
                      {f.prs.map((p, i) => (
                        <div key={p.name} style={{ display: "flex", alignItems: "center", gap: 13, minHeight: 76, padding: "0 16px 0 13px" }}>
                          <span aria-hidden="true" className="pop" style={{ ...center, width: 48, height: 48, borderRadius: 14, flexShrink: 0, background: day.color, color: day.on, animationDelay: `${340 + i * 120}ms` }}><Trophy size={23} strokeWidth={2.2} /></span>
                          <span style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, alignSelf: "stretch", borderTop: i ? `1px solid ${c.hair}` : "none" }}>
                            <span style={{ minWidth: 0 }}><span className="clip" style={{ display: "block", fontSize: narrow ? 16 : 17, fontWeight: 650, letterSpacing: "-0.015em" }}>{shortLiftName(p.name)}</span><span className="clip" style={{ display: "block", fontSize: 14, color: c.ink3, marginTop: 1 }}>{PR_WORDS[p.kind]}</span></span>
                            <span style={{ textAlign: "right", whiteSpace: "nowrap" }}><span className="d" style={{ display: "block", fontSize: narrow ? 28 : 32 }}><SetText w={p.weight} r={p.reps} bw={p.bw} /></span>{diff(p.name) ? <span style={{ display: "block", fontSize: 14, fontWeight: 650, color: c.good, marginTop: 2 }}>{diff(p.name)}</span> : null}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  <div className="card rise" style={{ display: "flex", justifyContent: "space-between", gap: 14, margin: `${f.prs.length ? 10 : 22}px 16px 0`, padding: "18px 28px 17px 20px", ...late(tail) }}>
                    {totals.map(([k, v, fmt, l]) => <div key={k}><div className="d" style={{ fontSize: 40, whiteSpace: "nowrap" }}><CountUp id={`done-${w.id}-${k}`} value={v} format={fmt} ms={1300} /></div><div style={{ fontSize: 15, color: c.ink2, marginTop: 4 }}>{l}</div></div>)}
                  </div>
                  {up.length ? <div className="rise" style={late(tail + 1)}><H2 style={{ marginTop: 28 }}>{up.length === 1 ? "One lift goes up" : `${up.length} lifts go up`}</H2><div className="card" style={{ margin: "0 16px", overflow: "hidden" }}><NumberTable heads={["Today", "Next time"]} rows={up} /></div></div> : null}
                  {rest.length ? <div className="rise" style={late(tail + 1)}><H2 style={{ marginTop: 28 }}>{f.prs.length ? "Everything else" : "Every lift"}</H2><div className="card" style={{ margin: "0 16px", overflow: "hidden" }}><NumberTable heads={["Vs last time", "Best set"]} rows={rest.map(l => liftRow(l, []))} /></div></div> : null}
                  <div className="rise" style={late(tail + 2)}>
                    <H2 aside={week >= target ? `${week} of ${target}, target hit` : `${week} of ${target}`} style={{ marginTop: 28 }}>{now ? "This week" : "That week"}</H2>
                    <div className="card" style={{ margin: "0 16px", padding: "16px 14px 15px" }}>
                      <WeekTiles history={history} mon={mon} fresh={w.id} />
                      <div style={{ fontSize: 15, color: c.ink2, margin: "13px 4px 0" }}>That's workout {history.length}.{next && !next.lb ? ` ${next.left} more to get to ${next.to}.` : ""}</div>
                    </div>
                  </div>
                </>
              ) : null}
              <div style={{ position: "sticky", bottom: 0, zIndex: 2, marginTop: "auto", padding: "30px 16px calc(var(--in-bottom) + 12px)", background: `linear-gradient(to top, ${c.bg} 62%, ${a(c.bg, 0)})` }}>
                <div className={stage ? "rise" : undefined} style={{ display: "flex", gap: 8 }}>
                  <Btn kind="solid" tone={day} onClick={onClose} style={{ flex: 1, height: 58, fontSize: 18 }}>Done</Btn>
                  <Btn kind="card" label="Share" onClick={() => setShare(true)} style={{ width: 58, height: 58, padding: 0 }}><Share size={21} strokeWidth={2.1} /></Btn>
                  <CopyBtn icon kind="card" getText={() => buildSessionText(w, prior, f.prs)} style={{ width: 58, height: 58, padding: 0 }} />
                </div>
              </div>
            </div>
          </div>
        </div>
        {stage < 2 ? (
          <div ref={wash} aria-hidden="true" className={stage ? undefined : "flood"} style={{ position: "absolute", inset: 0, touchAction: "none", background: day.color, color: day.on, "--x": `${LAST_TAP ? LAST_TAP[0] : viewW() / 2}px`, "--y": `${LAST_TAP ? LAST_TAP[1] : viewH() * 0.92}px`, animation: stage ? "fold 580ms cubic-bezier(0.5, 0, 0.1, 1) forwards" : undefined }}>
            <div className={stage ? undefined : "rise"} style={{ animationDelay: "120ms" }}>
              <span ref={word} className="d" style={{ position: "absolute", left: 0, top: 0, fontSize: big, whiteSpace: "nowrap", transformOrigin: "0 0", "--x0": `${(viewW() - Math.min(480, viewW())) / 2 + 20 - 0.03 * big}px`, "--y0": `${viewH() / 2 - big * 0.55}px`, transform: "translate(var(--x0), var(--y0))", animation: stage ? "tuck 580ms cubic-bezier(0.5, 0, 0.1, 1) forwards" : undefined }}>{day.label}</span>
            </div>
          </div>
        ) : null}
      </div>
      {share ? <ShareSheet spec={sessionCard(w, history)} onClose={() => setShare(false)} z={970} /> : null}
    </>
  );
}
// ═══════════════════════════════════════════════════════════════════════════
// YEAR IN REVIEW
// Full-screen pages with one thing on each. The number lands first, then what the
// review has to say about it. Tap to go on, or the left edge to go back.
// ═══════════════════════════════════════════════════════════════════════════
const NAME = () => SETTINGS.name || "";
// Letters that slide up into place from behind an edge
const Up = ({ children, d = 0, style }) => <span style={{ display: "block", overflow: "hidden", ...style }}><span className="up" style={{ animationDelay: `${d}ms` }}>{children}</span></span>;
// The big face, set to a size with its line cut close to the letters
const bigType = (size, line = 0.76) => ({ fontSize: size, lineHeight: line, whiteSpace: "nowrap" });

// The year itself, as big as the screen
function YearCover({ r, room }) {
  const s = Math.min(room.w / 1.04, room.h / 1.54), y = String(r.year);
  return (
    <div className="d" aria-label={y} style={{ ...bigType(s), marginLeft: -0.03 * s }}>
      {[y.slice(0, 2), y.slice(2)].map((half, i) => <div key={i} style={{ display: "flex", marginTop: i ? 0.035 * s : 0 }}>{[...half].map((ch, j) => <Up key={j} d={160 + (i * 2 + j) * 90}>{ch}</Up>)}</div>)}
    </div>
  );
}

// Each month's name, as tall as the workouts in it. They open the same size, then grow.
function YearMonths({ r, room }) {
  const [grown, setGrown] = useState(calmMotion());
  useEffect(() => { const t = setTimeout(() => setGrown(true), 780); return () => clearTimeout(t); }, []);
  const list = r.months, wide = list.map(m => emsWide(m.label)), sum = l => l.reduce((n, x) => n + x, 0);
  // As big as the page allows; what's left over goes to the quiet months
  let gap = 5, least = 21, k = Math.min(...list.map((m, i) => (m.n ? ((room.w - 86) / wide[i]) * 0.92 / m.n : Infinity)));
  const tall = () => list.map(m => Math.max(least, k * m.n)), over = () => sum(tall()) + gap * (list.length - 1) > room.h;
  while (over() && k > 0.2) k *= 0.97;
  while (!over() && least < 38) { least += 1; gap += 0.3; }
  if (over()) { least -= 1; gap -= 0.3; }
  const end = tall(), even = Math.min(52, (room.h - gap * (list.length - 1)) / list.length);
  let y = 0;
  return (
    <div className="d" style={{ position: "relative", height: "100%" }}>
      {list.map((m, i) => {
        const h = end[i], F = h / 0.92, y0 = i * (even + gap), y1 = y, small = m.n ? Math.min(60, Math.max(19, F * 0.72)) : 0.72 * F, move = { position: "absolute", top: 0, transformOrigin: "0 0", transition: `transform 1100ms cubic-bezier(0.3, 1.18, 0.35, 1) ${i * 25}ms, opacity 500ms ease 300ms` };
        y += h + gap;
        const base = grown ? y1 + 0.801 * F : y0 + 0.801 * (even / 0.92);
        return (
          <div key={m.i} className="fade" style={{ animationDelay: `${180 + i * 35}ms` }}>
            <span style={{ ...bigType(F, 0.92), ...move, left: -0.02 * F, transform: `translateY(${grown ? y1 : y0}px) scale(${grown ? 1 : even / h})`, opacity: !grown || m.top ? 1 : m.n ? 0.82 : 0.5 }}>{m.label}</span>
            <span aria-label={plural(m.n, "workout")} style={{ ...bigType(small, 0.95), ...move, right: 0, transform: `translateY(${base - 0.816 * small}px)`, opacity: grown ? (m.top ? 1 : m.n ? 0.82 : 0.5) : 0 }}>{m.n ? <span style={{ fontSize: "0.72em", opacity: 0.8 }}>×</span> : null}{m.n}</span>
          </div>
        );
      })}
    </div>
  );
}

// One word again and again, once for each, in as many columns as makes it biggest. A last
// one that isn't whole is cut off where it stops.
function YearWords({ word, n, room, max = 200, line = 0.835, moving, from }) {
  const all = Math.ceil(n - 0.001), ems = emsWide(word) + 0.03;
  const fit = cols => Math.min(max, (room.w - 12 * (cols - 1)) / cols / ems, room.h / (Math.ceil(all / cols) * line + 0.1));
  const cols = [1, 2, 3, 4, 5, 6].reduce((b, x) => (fit(x) > fit(b) ? x : b)), size = fit(cols), w = emsWide(word) * size;
  return (
    <div className="d" aria-hidden="true" style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, columnGap: 12, marginLeft: -0.02 * size }}>
      {Array.from({ length: all }, (_, i) => (
        <span key={i} className={moving ? "roll-in" : "fade"} style={{ ...bigType(size, line), display: "block", height: line * size, width: Math.min(1, n - i) * w + 2, overflow: n - i < 1 ? "hidden" : "visible", animationDelay: `${from ? from[i] : 260 + i * Math.min(85, 1300 / all)}ms` }}>{word}</span>
      ))}
    </div>
  );
}

function YearWeight({ r, room, k }) {
  const n = r.volume / STREETCAR, cars = n < 0.95 ? Math.max(0.2, n) : n > 10 ? Math.round(n) : n - Math.floor(n) < 0.15 ? Math.floor(n + 0.05) : n;
  const whole = v => Math.round(v).toLocaleString("en-US"), top = Math.min(104, room.w / (emsWide(`${whole(r.volume)} lb`) + 0.04)), ms = 2200;
  // Each one rolls in as the count passes its weight
  const from = Array.from({ length: Math.ceil(cars) }, (_, i) => Math.max(200, ms * (1 - Math.pow(1 - Math.min(0.97, (i + 1) / Math.max(1, n)), 0.25)) - 20));
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div className="d" style={{ ...bigType(top, 0.95), marginLeft: -0.03 * top }}><CountUp id={`yw${k}`} value={r.volume} ms={ms} format={whole} /> lb</div>
      <div style={{ marginTop: "auto" }}><YearWords moving word="streetcar" n={Math.min(150, cars)} from={from} line={0.79} max={112} room={{ w: room.w, h: room.h - top - 30 }} /></div>
    </div>
  );
}

function YearRecords({ r, room, k }) {
  const s = Math.min(460, room.w / (emsWide(String(r.prs)) + 0.03), (room.h - 74) / 0.76);
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", height: "100%" }}>
      <div className="d" style={{ ...bigType(s), marginLeft: -0.03 * s }}><CountUp id={`yr${k}`} value={r.prs} ms={1500} /></div>
      {r.mostPrs[1] > 1 ? <div className="rise num" style={{ animationDelay: "1000ms", marginTop: 26, fontSize: 19, fontWeight: 600, letterSpacing: "-0.015em", lineHeight: 1.3 }}>{shortLiftName(r.mostPrs[0])} took {r.mostPrs[1]} of them.</div> : null}
    </div>
  );
}

function YearGain({ r, room, k }) {
  const [g, ...rest] = r.gains, s = Math.min(room.w / (emsWide(fmtPct(g.pct)) + 0.04), room.h * 0.34), [d1, d2] = thenNowDates(g).map(t => t.replace(/ \d{4}$/, "")), set = x => `${fmtSetShort(x.w, g.bw)} × ${x.r}`, on = monthOf(g.then.t) === monthOf(g.now.t) ? "on" : "in";
  const more = rest.slice(0, room.h < 430 ? 2 : 4);
  return (
    <div className="num" style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div className="d" style={{ ...bigType(s, 0.8), marginLeft: -0.03 * s }}><CountUp id={`yg${k}`} value={g.pct} format={fmtPct} ms={1400} /></div>
      <div className="d" style={{ fontSize: 40, lineHeight: 1, marginTop: 16 }}>{shortLiftName(g.name)}</div>
      <div style={{ fontSize: 17, fontWeight: 550, marginTop: 8 }}>{set(g.then)} {on} {d1}, {set(g.now)} {on} {d2}</div>
      <div style={{ marginTop: "auto" }}>
        {more.map((x, i) => (
          <div key={x.name} className="rise" style={{ animationDelay: `${900 + i * 80}ms`, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, height: 46, borderTop: "1px solid color-mix(in srgb, currentColor 22%, transparent)" }}>
            <span className="clip" style={{ fontSize: 17, fontWeight: 600 }}>{shortLiftName(x.name)}</span><span className="d" style={{ fontSize: 28 }}>{fmtPct(x.pct)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function YearEnd({ r, room, k }) {
  const [g] = r.gains, tight = room.h < 400, s = Math.min(room.w / 2.08, room.h * (tight ? 0.34 : 0.4)), num = v => Math.round(v);
  const cells = [[r.sessions, num, r.sessions === 1 ? "workout" : "workouts"], [r.volume, fmtNum, "lb lifted"], [r.prs, num, r.prs === 1 ? "record" : "records"], [r.hours, num, r.hours === 1 ? "hour" : "hours"], [r.streak, num, r.streak === 1 ? "week in a row" : "weeks in a row"], g && [g.pct, fmtPct, `on ${shortLiftName(g.name)}`]].filter(x => x && x[0]);
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", height: "100%" }}>
      <div className="d" style={{ ...bigType(s), marginLeft: -0.03 * s, display: "flex" }}>{[...String(r.year)].map((ch, j) => <Up key={j} d={160 + j * 60}>{ch}</Up>)}</div>
      <div className="num" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", rowGap: tight ? 12 : 20, columnGap: 14 }}>
        {cells.map(([v, f, l], i) => <div key={l} className="rise" style={{ minWidth: 0, animationDelay: `${300 + i * 70}ms` }}><div className="d" style={{ fontSize: tight ? 40 : 54 }}><CountUp id={`ye${k}${i}`} value={v} format={f} ms={1300} /></div><div className="clip" style={{ fontSize: 16, marginTop: 3, opacity: 0.92 }}>{l}</div></div>)}
      </div>
    </div>
  );
}

// Three bands, one for each day, as deep as the workouts in it
function YearSplit({ r, head, line, tight }) {
  const size = tight ? 78 : 98;
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column" }}>
      {r.split.map(({ day: d, n }, i) => {
        const first = !i, last = i === r.split.length - 1;
        return (
          <div key={d.id} style={{ flex: `${Math.max(n, r.sessions / 8)} 1 0`, minHeight: first ? `calc(${barTop} + ${size + 118}px)` : last ? `calc(var(--in-bottom) + ${size + 112}px)` : size + 24, background: d.color, color: d.on }}>
            <div style={{ ...pageCol, display: "flex", flexDirection: "column", justifyContent: last ? "flex-start" : first ? "flex-end" : "center", padding: `${first ? pageTop : last ? "20px" : "0px"} 24px ${last ? pageEnd : first ? "14px" : "0px"}` }}>
              {first ? <div style={{ marginBottom: "auto" }}>{head}</div> : null}
              <div className="d" style={{ display: "flex", justifyContent: "space-between", ...bigType(size, 0.95), marginLeft: -0.03 * size }}>
                <Up d={200 + i * 110} style={{ paddingBottom: 0.1 * size, marginBottom: -0.1 * size }}>{d.label}</Up>
                <Up d={280 + i * 110}>{n}</Up>
              </div>
              {last ? <div style={{ marginTop: "auto" }}>{line}</div> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const pageTop = `calc(${barTop} + 60px)`, pageEnd = "calc(var(--in-bottom) + 26px)";
const pageCol = { width: "100%", maxWidth: 480, height: "100%", margin: "0 auto" };

// The pages this year has enough in it for: { id, tone, head, line, late, Body }. Each
// takes the color of a day, and never the same one as the page before it.
function yearPages(r, nudge) {
  const top = r.gains[0], home = top && DAYS.find(d => d.exercises.some(e => e.name === top.name)), days = Object.fromEntries(DAYS.map(d => [d.id, d]));
  const best = Math.max(...r.week), fav = WEEK.filter((_, i) => r.week[i] === best), gainTone = home || days.push;
  return [
    { id: "cover", tone: PROG, Body: YearCover, head: `${NAME() ? `${NAME()}, your` : "Your"} year${r.current ? " so far" : ""}`, line: coverLine(r), late: 900 },
    r.sessions >= 3 && { id: "split", tone: DAYS[0], end: DAYS[2], Body: YearSplit, whole: true, head: `${plural(r.sessions, "workout")}${r.hours ? `, ${plural(r.hours, "hour")}` : ""}`, line: splitLine(r), late: 1000 },
    r.sessions >= 3 && r.months.length > 1 && { id: "months", tone: PROG, Body: YearMonths, head: `${r.topMonth.name} ${r.topMonth.n === r.sessions ? "did all the work" : "was the big one"}`, sub: r.topMonth.n === r.sessions ? `All ${r.sessions} workouts` : `${r.topMonth.n} of your ${r.sessions} workouts`, line: monthsLine(r), late: 1500 },
    r.sessions >= 8 && fav.length <= 2 && { id: "week", tone: days.legs, Body: p => <YearWords {...p} word={fav[0]} n={best} />, head: `You're a ${fav[0]} person${fav[1] ? `. And a ${fav[1]} person` : ""}`, sub: `${best} of your ${r.sessions} workouts${fav[1] ? " each" : ""}`, line: weekLine(r), late: 400 + Math.min(1100, best * 85) },
    r.volume > 0 && { id: "weight", tone: days.push, Body: YearWeight, head: "All told, you lifted", line: weightLine(r), late: 1900 },
    r.prs > 0 && { id: "records", tone: gainTone.id === "pull" ? days.legs : days.pull, Body: YearRecords, head: r.prs === 1 ? "The record you broke" : "Records you broke", line: recordsLine(r), late: 1350 },
    top && { id: "gain", tone: gainTone, Body: YearGain, head: "Your biggest jump", line: gainLine(r), late: 1350 },
    { id: "end", tone: PROG, Body: YearEnd, head: `${NAME() ? `${NAME()}'s` : "Your"} year in the gym`, line: `Enough reading. ${nudge}`, late: 1100, last: true },
  ].filter(Boolean);
}

function YearPage({ p, r, k, onShare, onDone }) {
  const [ref, room] = useRoom();
  const head = <h2 className="fade" style={{ fontSize: 21, fontWeight: 650, letterSpacing: "-0.02em", lineHeight: 1.25 }}>{p.head}{p.sub ? <span style={{ display: "block", fontSize: 16, fontWeight: 550, letterSpacing: "-0.01em", marginTop: 2, opacity: 0.85 }}>{p.sub}</span> : null}</h2>;
  const line = <p className="d rise" style={{ fontSize: Math.min(33, viewW() * 0.077), lineHeight: 1.04, textWrap: "balance", minHeight: p.last ? 0 : 62, display: "flex", alignItems: "flex-end", paddingRight: p.last ? 0 : 82, animationDelay: `${p.late}ms` }}><span>{p.line}</span></p>;
  if (p.whole) return <p.Body r={r} k={k} head={head} line={line} tight={viewH() < 720} />;
  return (
    <div className="num" style={{ ...pageCol, display: "flex", flexDirection: "column", padding: `${pageTop} 24px ${pageEnd}` }}>
      {head}
      <div ref={ref} style={{ flex: 1, minHeight: 0, margin: "16px 0 20px" }}>{room ? <p.Body r={r} room={room} k={k} /> : null}</div>
      {line}
      {p.last ? (
        <div className="rise" style={{ display: "flex", gap: 8, marginTop: 18, animationDelay: "700ms" }}>
          <Btn kind="onPanel" tone={p.tone} onClick={onShare} style={{ flex: 1.5, height: 56 }}><Share size={19} strokeWidth={2.2} /> Share</Btn>
          <Btn kind="ghostPanel" tone={p.tone} onClick={onDone} style={{ flex: 1, height: 56 }}>Done</Btn>
        </div>
      ) : null}
    </div>
  );
}

// `spot` finds the tile it opens from, so it can grow out of it and go back in. `nudge` is
// what's waiting for you in the gym.
function YearReview({ history, year, nudge, spot, onClose }) {
  const r = useMemo(() => yearReview(history, year), [history, year]), pages = useMemo(() => yearPages(r, nudge), [r]);
  const [open] = useState(() => Date.now()); // numbers count up again every time
  const [seen, setSeen] = useState([{ i: 0, k: 0 }]); // the page you're on, last, over the ones it covers
  const at = seen[seen.length - 1], p = pages[at.i];
  const root = useRef(null), shade = useRef(null), touch = useRef(null), closing = useRef(false), gone = useRef(false);
  const [share, setShare] = useState(false);
  useStillPage();
  const hole = () => { const b = spot && spot(), W = viewW(), H = viewH(); return b && b.bottom > 0 && b.top < H ? `inset(${b.top}px ${W - b.right}px ${H - b.bottom}px ${b.left}px round 26px)` : `inset(${H / 2}px ${W / 2}px ${H / 2}px ${W / 2}px round 26px)`; };
  useLayoutEffect(() => { if (!calmMotion() && root.current.animate) root.current.animate([{ clipPath: hole() }, { clipPath: "inset(0px 0px 0px 0px round 0px)" }], { duration: 520, easing: "cubic-bezier(0.3, 0.9, 0.2, 1)" }); }, []);
  // The phone's status bar takes the page's color
  useEffect(() => {
    root.current.focus({ preventScroll: true });
    const m = document.querySelector('meta[name="theme-color"]'), was = m && m.content;
    return () => { if (m) m.content = was; };
  }, []);
  useEffect(() => { const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = document.documentElement.getAttribute("data-theme") === "dark" ? PANEL_DARK[p.tone.id] : panelOf(p.tone.id).bg; }, [at.k]);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    const over = () => { if (!gone.current) { gone.current = true; onClose(); } };
    if (calmMotion() || !root.current.animate) { over(); return; }
    shade.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, fill: "forwards" });
    const from = root.current.style.transform || "none"; // wherever you've pulled it to
    const end = root.current.animate([{ clipPath: "inset(0px 0px 0px 0px round 0px)", transform: from, opacity: 1 }, { opacity: 1, offset: 0.72 }, { clipPath: hole(), transform: "none", opacity: 0 }], { duration: 400, easing: "cubic-bezier(0.4, 0, 0.1, 1)", fill: "forwards" });
    end.onfinish = over;
    setTimeout(over, 600);
  };
  // The next page spreads out from where you touched
  const turn = (d, x, y) => {
    const i = at.i + d;
    if (i < 0 || i >= pages.length || closing.current) return;
    haptic();
    setSeen(l => [...l.slice(-2), { i, k: at.k + 1, x, y }]);
  };
  useEffect(() => {
    const key = e => {
      if (share) return;
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") turn(1, viewW(), viewH());
      else if (e.key === "ArrowLeft") turn(-1, 0, viewH());
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  // It follows your finger: down pulls the whole review away, any other way the page gives a
  // little and springs back
  const hold = (dx, dy, ms) => {
    const page = [...root.current.querySelectorAll("section")].pop().firstChild, down = dy > 0, ease = ms ? `transform ${ms}ms ${SPRING}, border-radius ${ms}ms ease` : "none";
    Object.assign(root.current.style, { transition: ease, transform: down ? `translateY(${dy}px) scale(${Math.max(0.8, 1 - dy / 2400)})` : "", borderRadius: down ? "36px" : "" });
    Object.assign(page.style, { transition: ease, transform: !down && (dx || dy) ? `translate(${give(dx) * 0.7}px, ${give(dy)}px)` : "" });
  };
  const move = e => {
    const t = touch.current;
    if (!t || closing.current) return;
    const f = finger(e), dx = f.x - t.x, dy = f.y - t.y, now = performance.now();
    if (!t.way) { if (Math.hypot(dx, dy) < 8) return; t.way = Math.abs(dy) > Math.abs(dx) ? "y" : "x"; try { root.current.setPointerCapture(e.pointerId); } catch {} }
    t.v = t.v * 0.5 + ((f.y - t.last) / Math.max(1, now - t.at)) * 0.5;
    t.last = f.y;
    t.at = now;
    hold(t.way === "x" ? dx : 0, t.way === "y" ? dy : 0);
  };
  const up = e => {
    const t = touch.current, W = viewW(), f = finger(e);
    touch.current = null;
    if (!t || closing.current) return;
    const dx = f.x - t.x, dy = f.y - t.y;
    if (e.type === "pointercancel") { hold(0, 0, 440); return; }
    if (t.way === "y" && dy > 0 && (dy > 110 || (dy > 24 && t.v > 0.55))) { close(); return; }
    if (t.way) hold(0, 0, 440);
    if (t.way === "x" && Math.abs(dx) > 36) turn(dx < 0 ? 1 : -1, dx < 0 ? W : 0, f.y);
    else if (!t.way) turn(f.x < W * 0.28 ? -1 : 1, f.x, f.y);
  };
  const end = p.end || p.tone;
  return (
    <>
      <div
        ref={root} role="dialog" aria-modal="true" aria-label={`${year} in review`} tabIndex={-1} data-pull=""
        onPointerDown={e => { const f = finger(e); touch.current = e.target.closest("button") ? null : { x: f.x, y: f.y, last: f.y, at: performance.now(), v: 0 }; }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        style={{ position: "fixed", inset: 0, zIndex: 950, overflow: "hidden", touchAction: "none", userSelect: "none", WebkitUserSelect: "none", cursor: "default", outline: "none", background: PROG.color }}
      >
        {seen.map(s => {
          const q = pages[s.i];
          return <section key={s.k} aria-hidden={s !== at || undefined} className={s.k ? "flood" : undefined} style={{ position: "absolute", inset: 0, overflow: "hidden", "--x": `${s.x}px`, "--y": `${s.y}px`, background: q.end ? `linear-gradient(${q.tone.color} 50%, ${q.end.color} 50%)` : q.tone.color, color: q.tone.on }}><YearPage p={q} r={r} k={`${open}-${s.k}`} onShare={() => setShare(true)} onDone={close} /></section>;
        })}
        <div className="fade" style={{ position: "absolute", top: 0, left: 0, right: 0, pointerEvents: "none", animationDelay: "260ms" }}>
          <div style={{ ...pageCol, height: "auto", display: "flex", alignItems: "center", justifyContent: "space-between", padding: `calc(${barTop} + 4px) 16px 0 24px`, color: p.tone.on, transition: "color 300ms ease" }}>
            <span role="img" aria-label={`Page ${at.i + 1} of ${pages.length}`} style={{ position: "relative", display: "flex", gap: 7 }}>
              {pages.map((q, i) => <span key={q.id} style={{ width: 7, height: 7, borderRadius: 9, background: "currentColor", opacity: 0.32 }} />)}
              <span style={{ position: "absolute", top: 0, left: 0, width: 7, height: 7, borderRadius: 9, background: "currentColor", transform: `translateX(${at.i * 14}px)`, transition: `transform 420ms ${EASE}` }} />
            </span>
            <RoundBtn label="Close" tone={p.tone} onClick={close} style={{ pointerEvents: "auto", transition: "background 300ms ease, color 300ms ease" }}><X size={20} strokeWidth={2.5} /></RoundBtn>
          </div>
        </div>
        <div className="fade" style={{ position: "absolute", left: 0, right: 0, bottom: 0, pointerEvents: "none", animationDelay: "420ms" }}>
          <div style={{ ...pageCol, height: "auto", display: "flex", justifyContent: "flex-end", padding: `0 24px ${pageEnd}` }}>
            <button aria-label="Next" disabled={!!p.last} className="tap" onClick={e => { const b = boxOf(e.currentTarget); turn(1, b.left + b.width / 2, b.top + b.height / 2); }} style={{ ...center, width: 62, height: 62, borderRadius: 99, background: "#fff", color: end.deep, pointerEvents: p.last ? "none" : "auto", transition: "opacity 240ms ease, transform 240ms ease, color 300ms ease", opacity: p.last ? 0 : 1, transform: p.last ? "scale(0.4)" : undefined }}><ChevronRight size={28} strokeWidth={2.6} style={{ marginLeft: 2 }} /></button>
          </div>
        </div>
        <div ref={shade} aria-hidden="true" style={{ position: "absolute", inset: 0, background: PROG.color, opacity: 0, pointerEvents: "none" }} />
      </div>
      {share ? <ShareSheet spec={yearCard(r)} onClose={() => setShare(false)} z={970} /> : null}
    </>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// SHARE CARDS — 1080×1920 images drawn on a canvas (Stories size)
// The top and bottom ~230px stay clear, because Stories covers them.
// ═══════════════════════════════════════════════════════════════════════════
function sessionCard(w, history) {
  const day = findDay(w.dayId) || DAYS[0], f = factsFor(history).get(w.id) || NO_FACTS;
  const row = (x, s, pr) => ({ l: shortLiftName(x.name), v: `${fmtSetShort(s.weight, x.bw)} × ${s.reps}`, pr });
  return {
    kind: "session", tone: day.id, file: `${day.id}-workout`, eyebrow: fmtLong(w.startedAt), title: day.label,
    stats: [[String(workoutSets(w)), workoutSets(w) === 1 ? "set" : "sets"], [w.completedAt ? fmtDur(sessionMs(w)) : "–", "time"], [fmtNum(workoutVolume(w)), "lb lifted"]],
    heading: "Best sets", aside: f.prs.length ? plural(f.prs.length, "new record") : "",
    rows: [...f.prs.map(p => row(p, p, true)), ...f.lifts.filter(l => !f.prs.some(p => p.name === l.name)).map(l => row(l, l.best))].slice(0, 6),
  };
}
function liftCard(tn, series, toneId) {
  const [d1, d2] = thenNowDates(tn);
  return {
    kind: "lift", tone: toneId, file: "then-and-now", eyebrow: "Then and now", title: shortLiftName(tn.name),
    then: { v: fmtSetShort(tn.then.w, tn.bw), r: `× ${tn.then.r}`, d: d1 }, now: { v: fmtSetShort(tn.now.w, tn.bw), r: `× ${tn.now.r}`, d: d2 },
    pct: fmtPct(tn.pct), points: smoothSeries(series.map(s => s.e1rm).filter(Boolean)),
  };
}
function yearCard(r) {
  const [g] = r.gains;
  return {
    kind: "year", tone: "prog", file: `${r.year}-in-review`, eyebrow: "My year in the gym", title: String(r.year), line: weightLine(r),
    cells: [[String(r.sessions), "workouts"], [fmtNum(r.volume), "lb lifted"], [String(r.prs), "records"], [String(r.hours), "hours"], [String(r.streak), "weeks in a row"], g && [fmtPct(g.pct), `on ${shortLiftName(g.name)}`]].filter(x => x && x[0] !== "0").map(([v, l]) => [v, v === "1" ? l.replace(/s( |$)/, "$1") : l]),
  };
}

async function drawCard(spec) {
  const W = 1080, H = 1920, M = 84, { bg, on } = panelOf(spec.tone);
  try { await Promise.race([document.fonts.load("900 100px 'Lift Condensed'"), new Promise(r => setTimeout(r, 2000))]); } catch {}
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const x = cv.getContext("2d");
  const big = s => `900 ${s}px ${FONT_NUM}`, body = s => `600 ${s}px ${FONT_UI}`;
  // Draws text, shrinking it to fit maxW. Returns the drawn width.
  const T = (text, px, py, font, size, { alpha = 1, align = "left", maxW = W - 2 * M } = {}) => {
    let s = size;
    x.font = font(s);
    while (x.measureText(text).width > maxW && s > 18) { s -= 2; x.font = font(s); }
    x.globalAlpha = alpha; x.fillStyle = on; x.textAlign = align; x.textBaseline = "alphabetic";
    x.fillText(text, px, py);
    x.globalAlpha = 1;
    return x.measureText(text).width;
  };
  const box = (px, py, w, h, r) => { x.beginPath(); if (x.roundRect) x.roundRect(px, py, w, h, r); else x.rect(px, py, w, h); x.fill(); };
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  T(spec.eyebrow, M, 300, body, 46);

  // Three numbers spread across the width, all one size
  const stats = y => {
    const room = W - 2 * M - 60, wide = (t, font, s) => { x.font = font(s); return x.measureText(t).width; };
    const size = Math.min(122, (122 * (room - 100)) / spec.stats.reduce((n, [v]) => n + wide(v, big, 122), 0));
    const ws = spec.stats.map(([v, l]) => Math.max(wide(v, big, size), wide(l, body, 38))), gap = (room - ws.reduce((n, w) => n + w, 0)) / (ws.length - 1);
    let px = M;
    spec.stats.forEach(([v, l], i) => { T(v, px, y, big, size); T(l, px, y + 56, body, 38, { alpha: 0.88 }); px += ws[i] + gap; });
  };
  const rows = (y, h = 104) => {
    if (!spec.rows.length) return;
    T(spec.heading, M, y, body, 44);
    if (spec.aside) T(spec.aside, W - M, y, body, 44, { align: "right", maxW: 460 });
    spec.rows.forEach((r, i) => {
      const yy = y + 34 + i * h;
      x.globalAlpha = 0.24; x.fillStyle = on; x.fillRect(M, yy, W - 2 * M, 2); x.globalAlpha = 1;
      const vw = T(r.v, W - M, yy + h * 0.7, big, 72, { align: "right", maxW: 460 });
      const room = W - 2 * M - vw - 36, lw = T(r.l, M, yy + h * (r.s ? 0.45 : 0.66), body, 44, { maxW: room - (r.pr ? 150 : 0) });
      if (r.s) T(r.s, M, yy + h * 0.82, body, 34, { alpha: 0.85, maxW: room });
      if (!r.pr) return;
      x.globalAlpha = 0.17; x.fillStyle = on; box(M + lw + 20, yy + h * 0.66 - 38, 126, 50, 25); x.globalAlpha = 1;
      T("record", M + lw + 83, yy + h * 0.66 - 3, body, 30, { align: "center" });
    });
  };

  if (spec.kind === "session") {
    T(spec.title, M - 14, 628, big, 380);
    stats(830);
    rows(1010, 98);
  } else if (spec.kind === "lift") {
    T(spec.title, M - 4, 450, big, 150);
    const put = (o, y, size, alpha) => {
      T(o.d, M, y - size * 0.86, body, 42, { alpha: 0.9 * alpha });
      const w = T(o.v, M - 6, y, big, size, { alpha, maxW: 640 });
      T(o.r, M + w + 26, y, big, size * 0.5, { alpha: alpha * 0.85, maxW: W - 2 * M - w - 26 });
    };
    put(spec.then, 800, 210, 0.66);
    put(spec.now, 1180, 350, 1);
    const p = spec.points;
    if (p.length > 1) {
      const lo = Math.min(...p), hi = Math.max(...p), top = 1300, bot = 1500;
      const X = i => M + (i / (p.length - 1)) * (W - 2 * M - 14), Y = v => bot - ((v - lo) / (hi - lo || 1)) * (bot - top);
      const path = new Path2D(curvePath(p.map((v, i) => [X(i), Y(v)])));
      x.strokeStyle = on; x.lineWidth = 9; x.lineJoin = x.lineCap = "round"; x.stroke(path);
      x.fillStyle = on; x.beginPath(); x.arc(X(p.length - 1), Y(p[p.length - 1]), 18, 0, Math.PI * 2); x.fill();
    }
    T(`${spec.pct} in estimated max`, M, 1610, body, 48);
  } else {
    T(spec.title, M - 12, 664, big, 460);
    spec.cells.forEach(([v, l], i) => {
      const px = M + (i % 2) * 470, y = 892 + Math.floor(i / 2) * 236;
      T(v, px - 5, y, big, 168, { maxW: 430 });
      T(l, px, y + 60, body, 42, { alpha: 0.9, maxW: 430 });
    });
    // Its last word, in two lines
    const cut = spec.line.indexOf(". ") + 1;
    T(spec.line.slice(0, cut), M - 2, 1568, big, 72);
    T(spec.line.slice(cut + 1), M - 2, 1642, big, 72);
  }
  T(SETTINGS.name ? `${SETTINGS.name}'s training log` : "Training log", M, 1712, body, 34, { alpha: 0.8 });
  return new Promise((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error("no image"))), "image/png"));
}

function ShareSheet({ spec, onClose, z }) {
  const [img, setImg] = useState(null); // { url, blob }
  const [state, setState] = useState("idle"); // idle | saved | failed
  const tone = { ...PROG, ...(findDay(spec.tone) || {}) };
  // Drawn ahead of time: iPhones only allow sharing straight from a tap
  useEffect(() => {
    let live = true, url;
    drawCard(spec).then(blob => { if (!live) return; url = URL.createObjectURL(blob); setImg({ url, blob }); }).catch(() => live && setState("failed"));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, []);
  const go = async () => {
    const r = await shareOrDownload(img.blob, `${spec.file}.png`, "image/png");
    if (r !== "downloaded") return;
    setState("saved");
    setTimeout(() => setState("idle"), 2500);
  };
  return (
    <Sheet title="Share" onClose={onClose} z={z}>
      <div style={{ ...center }}>
        <div style={{ height: "min(calc(var(--tall) * 0.56), 520px)", aspectRatio: "9 / 16", borderRadius: 22, overflow: "hidden", background: panelOf(spec.tone).bg }}>
          {img ? <img src={img.url} alt={`${spec.title} share card`} className="fade" style={{ width: "100%", height: "100%", display: "block" }} /> : null}
        </div>
      </div>
      <Btn kind="solid" tone={tone} disabled={!img} onClick={go} style={{ marginTop: 18, height: 58 }}>
        {state === "saved" ? <><Check size={19} strokeWidth={2.6} /> Saved</> : state === "failed" ? "Couldn't make the image" : <><Share size={19} strokeWidth={2.2} /> Share image</>}
      </Btn>
    </Sheet>
  );
}
// ═══════════════════════════════════════════════════════════════════════════
// SETUP
// ═══════════════════════════════════════════════════════════════════════════
function SetupScreen({
  history, bodyweight, onBodyweightChange, target, onTargetChange, themePref, onThemeChange, onEditRoutine,
  onExportClaude, claudeText, onExportExcel, onBackup, onRestore, onUndoUnits, daysSince, deleted, onBringBack, onBack,
}) {
  const file = useRef(null);
  const [name, setName] = useState(SETTINGS.name || "");
  const [weigh, setWeigh] = useState(false);
  const [bin, setBin] = useState(false);
  const [on, setOn] = useState({ askRir: SETTINGS.askRir !== false, chime: SETTINGS.chime !== false });
  const flip = k => { haptic(); saveSettings({ [k]: !on[k] }); setOn({ ...on, [k]: !on[k] }); if (k === "chime" && !on.chime) { wakeSound(); setTimeout(chime, 150); } };
  const [saved, setSaved] = useState(null); // "text" | "backup", for a moment after saving
  const done = what => { setSaved(what); setTimeout(() => setSaved(null), 2500); };
  const saveName = () => { const v = name.trim().slice(0, 24); setName(v); if (v !== (SETTINGS.name || "")) saveSettings({ name: v }); };
  const any = history.length > 0, late = any && daysSince > 30, inClaude = STORE_MODE === "claude";
  const stat = { padding: "15px 16px 16px", minWidth: 0 }, label = { display: "block", fontSize: 15, fontWeight: 600, color: c.ink2 };
  return (
    <div style={{ paddingBottom: 44 }}>
      <TopBar title="Setup" onBack={onBack} at={46} />
      <h1 style={{ fontSize: 32, fontWeight: 700, letterSpacing: "-0.03em", padding: "4px 20px 14px" }}>Setup</h1>

      <div className="card" style={{ margin: "0 16px" }}>
        <Row first title="Name"><input value={name} placeholder="Your name" aria-label="Your name" autoComplete="given-name" autoCapitalize="words" enterKeyHint="done" maxLength={24} onChange={e => setName(e.target.value)} onBlur={saveName} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} style={{ width: 190, minWidth: 0, height: 44, padding: 0, border: "none", background: "transparent", textAlign: "right", fontSize: 17, fontWeight: 600 }} /></Row>
      </div>
      <div className="num" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, margin: "10px 16px 0" }}>
        <button onClick={() => { haptic(); setWeigh(true); }} aria-label={`Bodyweight, ${bodyweight ? `${bodyweight} lb` : "not set"}`} className="card tap" style={{ ...stat, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <span style={label}>Bodyweight</span>
          <span style={{ fontSize: 16, color: c.ink3 }}><span className="d" style={{ fontSize: 46, marginRight: 6, color: bodyweight ? c.ink : c.ink4 }}>{bodyweight || "0"}</span>lb</span>
        </button>
        <div className="card" style={stat}>
          <span style={label}>Workouts a week</span>
          <span style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10 }}>
            <span className="d" style={{ flex: 1, fontSize: 46 }}>{target}</span>
            <RoundBtn tick label="Lower weekly target" onClick={() => { haptic(); onTargetChange(target - 1); }} style={{ opacity: target <= 1 ? 0.4 : 1 }}><Minus size={19} strokeWidth={2.6} /></RoundBtn>
            <RoundBtn tick label="Raise weekly target" onClick={() => { haptic(); onTargetChange(target + 1); }} style={{ opacity: target >= 7 ? 0.4 : 1 }}><Plus size={19} strokeWidth={2.6} /></RoundBtn>
          </span>
        </div>
      </div>

      <H2>Your routine</H2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, padding: "0 16px" }}>
        {DAYS.map(d => (
          <button key={d.id} onClick={() => onEditRoutine(d.id)} aria-label={`${d.label} routine`} className="tap num" style={{ padding: "13px 14px 14px", borderRadius: 24, background: d.color, color: d.on }}>
            <DayName day={d} tag="span" size={38} style={{ display: "block" }} />
            <span style={{ display: "block", fontSize: 14, fontWeight: 550, lineHeight: 1.4, marginTop: 22 }}>{plural(d.exercises.length, "lift")}<br />{plural(d.exercises.reduce((n, e) => n + (Number(e.sets) || 0), 0), "set")}</span>
          </button>
        ))}
      </div>

      <H2>While you train</H2>
      <div className="card" style={{ margin: "0 16px", overflow: "hidden" }}>
        <Row first title="Chime when rest is up" sub="Plays over your music. Silent mode mutes it." chevron={false} label={`Chime when rest is up, ${on.chime ? "on" : "off"}`} tick onClick={() => flip("chime")}><Switch on={on.chime} /></Row>
        <Row title="Ask for reps left" sub="After each set, how many more you had in you" chevron={false} label={`Ask for reps left, ${on.askRir ? "on" : "off"}`} tick onClick={() => flip("askRir")}><Switch on={on.askRir} /></Row>
      </div>

      <H2>Appearance</H2>
      <Segmented value={themePref} onChange={onThemeChange} options={[{ value: "system", label: "Match phone", icon: Smartphone }, { value: "light", label: "Light", icon: Sun }, { value: "dark", label: "Dark", icon: Moon }]} style={{ margin: "0 16px", background: c.line, borderRadius: 18 }} tall />

      <H2>Your log</H2>
      <div className="card" style={{ margin: "0 16px", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "15px 16px" }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 17, fontWeight: 650, letterSpacing: "-0.015em" }}>{saved === "backup" ? "Backup saved" : daysSince === Infinity ? "No backup yet" : daysSince === 0 ? "Backed up today" : `Backed up ${plural(daysSince, "day")} ago`}</span>
            <span style={{ display: "block", fontSize: 14, color: c.ink3, marginTop: 1, lineHeight: 1.4 }}>{inClaude ? "Your log is kept in Claude." : "Your log is only on this phone."} Save a backup before you update the app.</span>
          </span>
          <Btn size="s" kind={late ? "solid" : "soft"} disabled={!any} label="Save a backup" onClick={() => { onBackup(); done("backup"); }} style={{ flexShrink: 0 }}>{saved === "backup" ? <Check size={18} strokeWidth={2.8} /> : "Save"}</Btn>
        </div>
        <Row icon={Upload} title="Restore from a backup" chevron={false} onClick={() => file.current && file.current.click()} />
        <Row icon={FileText} title="Export to Excel" chevron={false} onClick={any ? onExportExcel : undefined} />
        {onUndoUnits ? <Row icon={Undo2} title="Undo unit changes" chevron={false} onClick={onUndoUnits} /> : null}
        {deleted.length ? <Row icon={Trash2} title="Recently deleted" value={deleted.length} onClick={() => setBin(true)} /> : null}
      </div>

      <H2>Ask Claude about it</H2>
      <div className="card" style={{ margin: "0 16px", padding: "15px 16px 16px" }}>
        <p style={{ fontSize: 15, lineHeight: 1.45, color: c.ink2 }}>Your program, every set you've logged and how each lift is going, ready to paste into a chat.</p>
        <CopyBtn kind="solid" getText={claudeText} label={any ? `Copy all ${plural(history.length, "workout")}` : "Copy everything"} style={{ marginTop: 13 }} />
        <Btn disabled={!any} onClick={async () => { if ((await onExportClaude()) !== "cancelled") done("text"); }} style={{ marginTop: 8 }}>{saved === "text" ? <><Check size={18} strokeWidth={2.6} /> Saved</> : <><Download size={18} strokeWidth={2.2} /> Save as a text file</>}</Btn>
      </div>
      <input ref={file} type="file" accept="application/json,.json" style={{ display: "none" }} onChange={e => { const f = e.target.files && e.target.files[0]; if (f) onRestore(f); e.target.value = ""; }} />
      {bin ? (
        <Sheet title="Recently deleted" sub="Kept for 30 days after you delete them." onClose={() => setBin(false)}>
          <div className="card num" style={{ overflow: "hidden" }}>
            {deleted.map((x, i) => {
              const d = findDay(x.w.dayId) || DAYS[0], n = x.w.exercises.reduce((k, e) => k + e.sets.filter(s => s.done).length, 0);
              return <Row key={x.w.id} first={!i} lead={<DayDot day={d} />} title={`${d.label}, ${fmtDate(x.w.startedAt)}`} sub={plural(n, "set")}><Btn size="s" label={`Restore ${d.label}, ${fmtDate(x.w.startedAt)}`} onClick={() => { haptic(); onBringBack(x); if (deleted.length === 1) setBin(false); }}>Restore</Btn></Row>;
            })}
          </div>
        </Sheet>
      ) : null}
      {weigh ? <WeighSheet value={bodyweight} onSave={v => { onBodyweightChange(v); setWeigh(false); }} onClose={() => setWeigh(false)} /> : null}
    </div>
  );
}
function WeighSheet({ value, onSave, onClose }) {
  const [v, setV] = useState(value ? String(value) : "");
  const n = Number(v), ok = n > 50 && n < 700;
  return (
    <Sheet title="Bodyweight" sub="It counts toward pull-ups and other bodyweight lifts." onClose={onClose}>
      <div style={{ textAlign: "center", padding: "2px 0 8px" }}><span className="d" style={{ fontSize: 76, color: v ? c.ink : c.ink4 }}>{v || "0"}</span><span style={{ fontSize: 18, color: c.ink3 }}> lb</span></div>
      <div className="card" style={{ padding: 10 }}><Keypad kind="weight" tone={PROG} value={v} last={null} step={1} onChange={setV} next="Save" ready={ok} onNext={() => onSave(n)} /></div>
      {value ? <Btn kind="plain" onClick={() => onSave(0)} style={{ marginTop: 6, color: c.danger }}>Remove it</Btn> : null}
    </Sheet>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// ROUTINE — drag to reorder, tap to change; saves as you go
// ═══════════════════════════════════════════════════════════════════════════
const ROW_H = 66;
function RoutineScreen({ day, isCustom, onChange, onRename, onReset, onUndo, onBack }) {
  const [list, setList] = useState(() => day.exercises.map((e, i) => ({ ...e, _k: `${i}-${e.name}` })));
  const [edit, setEdit] = useState(null);
  const [adding, setAdding] = useState(false);
  const [drag, setDrag] = useState(null); // { from, dy, to }
  const y0 = useRef(0), now = useRef(list);
  now.current = list;
  const commit = next => { setList(next); onChange(next.map(({ _k, ...e }) => e)); };
  const move = (from, to) => { const next = [...list]; const [x] = next.splice(from, 1); next.splice(to, 0, x); commit(next); };
  const update = (k, patch) => commit(list.map(e => (e._k === k ? { ...e, ...patch } : e)));
  const rename = (k, old, raw) => {
    const n = raw.trim();
    if (!n || n === old || list.some(e => e._k !== k && e.name === n)) return false;
    commit(list.map(e => (e._k === k ? { ...e, name: n } : e)));
    onRename(old, n);
    return true;
  };
  const add = item => {
    const name = item.name.trim();
    if (!name) return;
    const e = { name, sets: item.sets || 3, reps: "8–12", rest: item.rest || "90 s", ...(isBodyweight(name) ? { bw: true } : {}), _k: `n${Date.now()}` };
    commit([...list, e]);
    setAdding(false);
  };
  const remove = e => {
    const i = list.findIndex(x => x._k === e._k);
    setEdit(null);
    commit(list.filter(x => x._k !== e._k));
    onUndo(`${shortLiftName(e.name)} removed`, () => { const l = [...now.current]; l.splice(Math.min(i, l.length), 0, e); commit(l); });
  };
  const grip = i => ({
    "data-grip": "",
    onPointerDown: e => { e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} haptic(); y0.current = finger(e).y; setDrag({ from: i, dy: 0, to: i }); },
    onPointerMove: e => {
      if (!drag) return;
      const dy = Math.max(-drag.from * ROW_H, Math.min((list.length - 1 - drag.from) * ROW_H, finger(e).y - y0.current));
      const to = Math.round(drag.from + dy / ROW_H);
      if (to !== drag.to) haptic();
      setDrag({ ...drag, dy, to });
    },
    onPointerUp: () => { if (drag && drag.to !== drag.from) move(drag.from, drag.to); setDrag(null); },
    onPointerCancel: () => setDrag(null),
    onKeyDown: e => { const d = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0; if (d && list[i + d]) { e.preventDefault(); move(i, i + d); } },
  });
  const shift = i => (!drag || i === drag.from ? 0 : drag.from < i && i <= drag.to ? -ROW_H : drag.to <= i && i < drag.from ? ROW_H : 0);
  const cur = edit && list.find(e => e._k === edit);
  return (
    <div style={{ paddingBottom: 60 }}>
      <TopBar title={`${day.label} routine`} onBack={onBack} />
      <Tile tone={day}>
        <DayName day={day} size={84} />
        <p style={{ fontSize: 16, fontWeight: 600, marginTop: 6 }}>{plural(list.length, "lift")}, {plural(list.reduce((n, e) => n + (Number(e.sets) || 0), 0), "set")}</p>
      </Tile>
      <div className="card" style={{ margin: "10px 16px 0", overflow: "hidden" }}>
        {list.map((e, i) => {
          const on = drag && drag.from === i;
          return (
            <SwipeRow key={e._k} far fold label={`Remove ${shortLiftName(e.name)}`} onDelete={() => remove(e)} style={{ zIndex: on ? 2 : 1, height: ROW_H, background: c.surface, borderTop: i && !on ? `1px solid ${c.hair}` : "1px solid transparent", borderRadius: on ? 16 : 0, transform: `translateY(${on ? drag.dy : shift(i)}px) scale(${on ? 1.02 : 1})`, boxShadow: on ? "var(--float)" : "none", transition: on || !drag ? "none" : `transform 200ms ${EASE}` }}>
              <div style={{ display: "flex", height: "100%" }}>
                <button onClick={() => setEdit(e._k)} className="tap" style={{ flex: 1, minWidth: 0, height: "100%", padding: "0 0 0 18px" }}>
                  <span className="clip" style={{ display: "block", fontSize: 17, fontWeight: 600, letterSpacing: "-0.015em" }}>{e.name}</span>
                  <span className="num" style={{ display: "block", fontSize: 14, color: c.ink3, marginTop: 2 }}>{Number(e.sets) || 3} × {e.reps}, {e.rest} rest{e.bw ? ", bodyweight" : ""}</span>
                </button>
                <button aria-label={`Move ${e.name}. Use the up and down arrows`} {...grip(i)} style={{ ...center, width: 56, height: "100%", touchAction: "none", color: c.ink4, cursor: "grab" }}><GripVertical size={21} strokeWidth={2.2} /></button>
              </div>
            </SwipeRow>
          );
        })}
        {!list.length ? <p style={{ padding: 20, fontSize: 15, color: c.ink2 }}>No lifts yet. Add the first one below.</p> : null}
      </div>
      <div style={{ padding: "12px 16px 0" }}><Btn kind="card" onClick={() => setAdding(true)}><Plus size={19} strokeWidth={2.4} /> Add a lift</Btn></div>
      <Foot style={{ margin: "14px 22px 0" }}>Drag to reorder, or swipe a lift left to take it out. Its history stays in Progress.</Foot>
      {isCustom ? <Btn kind="plain" onClick={onReset} style={{ marginTop: 10, color: c.danger }}>Reset {day.label} to the original</Btn> : null}

      {adding ? <Sheet title={`Add to ${day.label}`} onClose={() => setAdding(false)}><ExercisePicker onPick={add} prefer={DAY_CATEGORY[day.id]} tone={day} /></Sheet> : null}
      {cur ? <LiftSetupSheet key={cur._k} ex={cur} tone={day} onUpdate={p => update(cur._k, p)} onRename={raw => rename(cur._k, cur.name, raw)} onRemove={() => remove(cur)} onClose={() => setEdit(null)} /> : null}
    </div>
  );
}

const REP_OPTIONS = ["5–8", "6–10", "8–12", "10–15", "15–20"], REST_OPTIONS = ["45 s", "60 s", "90 s", "2 min", "3 min"];
function LiftSetupSheet({ ex, tone, onUpdate, onRename, onRemove, onClose }) {
  const [name, setName] = useState(ex.name);
  const choices = (label, opts, value, key) => (
    <div style={{ padding: "14px 16px 16px", borderTop: `1px solid ${c.hair}` }}>
      <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 10 }}>{label}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {(opts.includes(value) ? opts : [...opts, value]).map(o => <button key={o} onClick={() => { haptic(); onUpdate({ [key]: o }); }} aria-pressed={value === o} className="tap num" style={{ position: "relative", height: 40, padding: "0 15px", borderRadius: 99, fontSize: 15, fontWeight: 600, background: value === o ? tone.color : c.sunken, color: value === o ? tone.on : c.ink2 }}>{o}<Tick /></button>)}
      </div>
    </div>
  );
  return (
    <Sheet title={ex.name} onClose={onClose}>
      <div className="card" style={{ overflow: "hidden" }}>
        <Row first title="Name"><input value={name} onChange={e => setName(e.target.value)} onBlur={() => { if (!onRename(name)) setName(ex.name); }} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} aria-label="Exercise name" enterKeyHint="done" autoCapitalize="words" style={{ border: "none", background: "transparent", textAlign: "right", fontSize: 16, color: c.ink2, padding: 0, height: 44, width: "64%", minWidth: 0 }} /></Row>
        <Row title="Sets"><Stepper label="sets" value={Number(ex.sets) || 3} min={1} max={8} onChange={n => onUpdate({ sets: n })} /></Row>
        {choices("Reps", REP_OPTIONS, ex.reps, "reps")}
        {choices("Rest", REST_OPTIONS, ex.rest, "rest")}
        <Row tick title="Bodyweight lift" sub="You log only the weight you add" chevron={false} label={`Bodyweight lift, ${ex.bw ? "on" : "off"}`} onClick={() => { haptic(); onUpdate({ bw: ex.bw ? undefined : true }); }}><Switch on={!!ex.bw} /></Row>
      </div>
      <Foot style={{ margin: "10px 8px 0" }}>Renaming keeps all of its history.</Foot>
      <Btn kind="solid" tone={tone} onClick={onClose} style={{ marginTop: 16 }}>Done</Btn>
      <Btn kind="plain" onClick={onRemove} style={{ marginTop: 4, color: c.danger }}>Remove from this day</Btn>
    </Sheet>
  );
}
// ═══════════════════════════════════════════════════════════════════════════
// APP — state, saving, and moving between screens
// ═══════════════════════════════════════════════════════════════════════════
function resolveTheme(pref) {
  if (pref === "light" || pref === "dark") return pref;
  try {
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } catch {
    return "light";
  }
}

export default function App() {
  useUpright();
  useSideScroll();
  const [screen, setScreen] = useState("home");
  const [tab, setTab] = useState("home");
  const [active, setActive] = useState(null); // the open workout you were in last
  const [parked, setParked] = useState([]);   // any others you haven't finished
  const [draft, setDraft] = useState(null);   // a finished or forgotten workout you're adding to
  const [draftLift, setDraftLift] = useState(null); // and the lift to open it on
  const [history, setHistory] = useState([]); // finished ones, newest first
  const [detailWorkout, setDetailWorkout] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sheet, setSheet] = useState(null);
  const [summary, setSummary] = useState(null);
  const [bodyweight, setBodyweight] = useState(CURRENT_BW);
  const [target, setTarget] = useState(3);
  const [rest, setRest] = useState(null); // { endsAt, name } — survives leaving the workout screen
  const [lift, setLift] = useState(null); // the lift you were on, to come back to
  const [notes, setNotes] = useState({});
  const [themePref, setThemePref] = useState("system");
  const [theme, setTheme] = useState(() => resolveTheme("system"));
  const [routineVersion, setRoutineVersion] = useState(0); // bumps when the program changes
  const [routineDay, setRoutineDay] = useState(null);
  const [routineReset, setRoutineReset] = useState(0);
  const [exerciseName, setExerciseName] = useState(null);
  const [unitSheet, setUnitSheet] = useState(false);
  const [deleted, setDeleted] = useState([]); // workouts deleted in the last 30 days
  const [toast, setToast] = useState(null);   // what just happened, and how to take it back
  const say = (text, undo) => setToast({ id: `${text} ${Date.now()}`, text, undo });
  const openExercise = name => { setExerciseName(name); openScreen("exercise"); };
  const underRef = useRef(null);
  // The workout as of your last pause, for the hidden screen behind the workout
  const [calm, setCalm] = useState(null);
  useEffect(() => {
    if (screen !== "workout") { setCalm(active); return; }
    const t = setTimeout(() => setCalm(active), 700);
    return () => clearTimeout(t);
  }, [active, screen]);
  const saveTimer = useRef(null);
  const scrollPos = useRef({}), detailY = useRef(0);

  const isTab = screen === "home" || screen === "history" || screen === "progress";

  const openList = [active, ...parked].filter(Boolean).sort(newestFirst);

  // Everything you've logged, for every screen that reads the log: finished workouts,
  // plus what's in any still open from earlier. One you're doing right now joins once
  // its clock stops or you finish it.
  const mine = screen === "workout" ? calm : active;
  const log = useMemo(() => {
    const open = [mine, ...parked].filter(w => w && !isLive(w)).map(asSession).filter(w => w.exercises.length);
    return open.length ? [...open, ...history.filter(w => !open.some(o => o.id === w.id))].sort(newestFirst) : history;
  }, [history, parked, mine]);
  // What came before a workout, for "last time" and today's numbers
  const priorTo = w => {
    const open = openList.filter(x => x.id !== w.id && x.startedAt < w.startedAt).map(asSession).filter(x => x.exercises.length);
    const done = history.filter(x => x.id !== w.id && x.startedAt < w.startedAt);
    return !open.length && done.length === history.length ? history : [...open, ...done].sort(newestFirst);
  };
  // The one on the workout page. Just after you finish it, it's still there behind the summary
  const ended = useRef(null), onPage = active || (summary ? ended.current : null);
  const prior = useMemo(() => (onPage ? priorTo(onPage) : history), [history, parked, onPage && onPage.id]);
  const priorDraft = useMemo(() => (draft ? priorTo(draft) : history), [history, parked, active && active.id, draft && draft.id]);
  // Today opens on the workout you're doing. Older ones wait above it.
  const isTodays = w => isLive(w) || mondayOfDay(w.startedAt) === mondayOfDay(Date.now());

  // Theme: follow the phone unless overridden
  useEffect(() => {
    const apply = () => setTheme(resolveTheme(themePref));
    apply();
    let mq;
    try { mq = window.matchMedia("(prefers-color-scheme: dark)"); } catch {}
    if (themePref === "system" && mq) {
      mq.addEventListener ? mq.addEventListener("change", apply) : mq.addListener(apply);
      return () => { mq.removeEventListener ? mq.removeEventListener("change", apply) : mq.removeListener(apply); };
    }
  }, [themePref]);
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) { meta = document.createElement("meta"); meta.name = "theme-color"; document.head.appendChild(meta); }
    meta.content = theme === "dark" ? "#111316" : "#F2F3F5";
  }, [theme]);

  function updateThemePref(p) {
    setThemePref(p);
    saveSettings({ theme: p });
  }
  function updateNote(name, text) {
    setNotes(saveNote(name, text));
  }
  function updateBodyweight(v) {
    setBodyweight(saveBodyweight(v));
  }
  function updateTarget(v) {
    const n = Math.max(1, Math.min(7, v));
    setTarget(n);
    saveSettings({ target: n });
  }
  function startRest(seconds, name) {
    if (!seconds) return;
    wakeSound();
    setRest({ endsAt: Date.now() + seconds * 1000, name });
  }
  function adjustRest(delta) {
    setRest(r => r ? { ...r, endsAt: r.endsAt + delta * 1000 } : r);
  }

  useEffect(() => {
    let mounted = true;
    loadStore()
      .then(({ workouts, active: act, open, deleted: gone }) => {
        if (!mounted) return;
        setDeleted(gone);
        setHistory(workouts);
        setActive(act);
        const place = lastPlace(act);
        if (place) { setLift(place.lift); setRest(place.rest); if (place.on) setScreen("workout"); }
        setParked(open);
        setBodyweight(CURRENT_BW);
        setTarget(Number(SETTINGS.target) || 3);
        setThemePref(SETTINGS.theme || "system");
        setNotes(SETTINGS.notes || {});
        setRoutineVersion(v => v + 1);
      })
      .catch(err => { console.error("Load failed:", err); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  useEffect(() => { if (!loading) savePlace(active && isLive(active) ? { id: active.id, lift, rest, on: screen === "workout" } : null); }, [loading, active && active.id, lift, rest, screen]);
  // Rest is up: a chime, if you're looking at the app and it's on time
  useEffect(() => {
    const ms = rest ? rest.endsAt - Date.now() : 0;
    if (!rest) hush();
    if (ms <= 0) return;
    const t = setTimeout(() => { if (document.visibilityState === "visible" && Date.now() - rest.endsAt < 1500) chime(); }, ms);
    return () => clearTimeout(t);
  }, [rest]);

  // With sw.js next to the page, the app also opens with no signal. Without it, nothing changes.
  useEffect(() => { try { if (window.top === window && window.isSecureContext && navigator.serviceWorker) navigator.serviceWorker.register("/sw.js").catch(() => {}); } catch {} }, []);

  // Some previews block built-in fonts; then get the same face from Google Fonts
  useEffect(() => {
    const fetchIt = () => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "https://fonts.googleapis.com/css2?family=Roboto+Condensed:wght@900&display=swap"; document.head.appendChild(l); };
    try { document.fonts.load("900 20px 'Lift Condensed'").then(f => { if (!f.some(x => x.status === "loaded")) fetchIt(); }, fetchIt); } catch {}
  }, []);

  // Save right away if the app is closed or put away
  useEffect(() => {
    const flush = () => { if (saveTimer.current) saveTimer.current(); };
    const hide = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", hide);
    return () => { window.removeEventListener("pagehide", flush); window.removeEventListener("beforeunload", flush); document.removeEventListener("visibilitychange", hide); };
  }, []);
  // Holds a save back for a moment while you're tapping, so it isn't written on every tap
  function saveSoon(fn, now) {
    cancelSave();
    if (now) { fn(); return; }
    const t = setTimeout(() => saveTimer.current && saveTimer.current(), 800);
    saveTimer.current = () => { clearTimeout(t); saveTimer.current = null; fn(); };
    saveTimer.current.id = t;
  }
  function cancelSave() { if (saveTimer.current) { clearTimeout(saveTimer.current.id); saveTimer.current = null; } }

  // Each tab remembers its scroll position; tapping the tab you're on scrolls to top
  const landAt = useRef(null); // where the next screen should open
  useLayoutEffect(() => { if (landAt.current !== null) { pageTo(landAt.current); landAt.current = null; } }, [screen]);
  const saveTabScroll = () => { if (screen === tab) scrollPos.current[tab] = pageY(); };
  const goTab = t => {
    if (t === screen) { pageTo(0, true); return; }
    saveTabScroll();
    const order = ["home", "history", "progress"];
    tabbed.current = order.indexOf(t) > order.indexOf(tab) ? "tab-r" : "tab-l";
    setTab(t);
    setScreen(t);
    landAt.current = scrollPos.current[t] || 0;
  };
  const tabbed = useRef(false); // after a tab switch, which way its content comes in
  // Changing a finished workout goes back to that workout; everything else to its tab
  const backTo = screen === "past" && detailWorkout ? "detail" : screen === "routine" ? "setup" : tab;
  const backY = backTo === "detail" ? detailY.current : backTo === tab ? scrollPos.current[tab] || 0 : 0;
  const goBack = () => { tabbed.current = false; if (saveTimer.current) saveTimer.current(); setScreen(backTo); landAt.current = backY; };
  // Back buttons slide the page away; a finished swipe has already moved it
  const popBack = then => { if (saveTimer.current) saveTimer.current(); slide("pop", () => { tabbed.current = false; landAt.current = backY; setScreen(backTo); if (typeof then === "function") then(); }, backY); };
  useLayoutEffect(() => { if (slide.commit) slide.commit(); });
  // Leave a tab for a deeper screen, remembering where you were
  const openScreen = to => { saveTabScroll(); slide("push", () => setScreen(to)); };
  const showSheet = cfg => setSheet(cfg);
  const closeSheet = () => setSheet(null);

  // ── Workouts in progress ──────────────────────────────────────────────────
  // Bring one to the workout screen. If another was open it stays open, waiting,
  // unless it's the one to `drop`.
  function openWorkout(w, drop) {
    if (!active || active.id !== w.id) {
      cancelSave();
      const others = openList.filter(x => x.id !== w.id && x.id !== drop);
      setRest(null);
      setLift(null);
      setParked(others);
      saveOpen(others);
      setActive(w);
      persistActive(w);
    }
    openScreen("workout");
    scrollPos.current.home = 0; // Today opens at the top when you leave it
  }
  // Take one off the open list, because it's finished or thrown away
  function dropOpen(id) {
    if (active && active.id === id) {
      cancelSave();
      setRest(null);
      setActive(null);
      clearActiveStorage();
    } else {
      const others = parked.filter(x => x.id !== id);
      setParked(others);
      saveOpen(others);
    }
  }
  const nameOf = w => (findDay(w.dayId) || {}).label || "Workout";

  // Any other workout stays open, waiting on Today. One you only just opened has nothing
  // in it, so this takes its place.
  function startWorkout(dayId) {
    const day = findDay(dayId), going = openList.find(isLive), t = Date.now();
    openWorkout({ id: String(t), dayId, startedAt: t, completedAt: null, exercises: draftExercises(log, day) }, going && !doneCount(going) ? going.id : null);
  }

  function updateActive(next, now) {
    setActive(next);
    saveSoon(() => persistActive(next), now);
  }

  // Move a workout's logged sets to history and show the summary
  function completeWorkout(w) {
    const done = { ...w, completedAt: endOf(w, Date.now()), bodyweight: bodyweight || CURRENT_BW || null, exercises: doneOnly(w) };
    const list = [done, ...history.filter(x => x.id !== done.id)].sort(newestFirst);
    ended.current = w;
    dropOpen(w.id);
    saveWorkouts(list);
    KEPT.delete("history-month"); // History opens on the new workout
    setHistory(list);
    setToast(null);
    setSummary(done);
  }
  function finishWorkout(w) {
    const left = setCount(w) - doneCount(w);
    if (!left) { completeWorkout(w); return; }
    showSheet({
      title: `Finish ${nameOf(w)}?`,
      message: `${plural(left, "set")} not logged. You can still add ${left === 1 ? "it" : "them"} later from History.`,
      tone: findDay(w.dayId) || DAYS[0],
      actions: [
        { label: "Finish workout", fn: () => { closeSheet(); completeWorkout(w); } },
        { label: "Keep it open", variant: "cancel", fn: closeSheet },
      ],
    });
  }
  function discardWorkout(w) {
    const drop = () => (doneCount(w) ? deleteWorkout(w) : dropOpen(w.id)); // an empty one is nothing to lose
    if (screen === "workout") popBack(drop); else drop();
  }

  // ── Deleting, and taking it back ──────────────────────────────────────────
  // It's gone right away, with a few seconds to undo it. After that it waits in Setup
  // for 30 days.
  function deleteWorkout({ id }) {
    const o = openList.find(x => x.id === id), w = o || history.find(x => x.id === id);
    if (!w) return;
    if (o) dropOpen(id);
    else {
      const list = history.filter(x => x.id !== id);
      setHistory(list);
      saveWorkouts(list);
    }
    setDeleted(saveDeleted([{ at: Date.now(), open: !!o, w }, ...deleted.filter(x => x.w.id !== id)]));
    say(`${nameOf(w)}, ${fmtDate(w.startedAt)} deleted`, () => latest.current.bringBack({ w, open: !!o }));
  }
  function bringBack({ w: was, open: wasOpen }) {
    const w = normalizeWorkout(was);
    setDeleted(saveDeleted(deleted.filter(x => x.w.id !== w.id)));
    if (!wasOpen) {
      const list = [w, ...history.filter(x => x.id !== w.id)].sort(newestFirst);
      setHistory(list);
      saveWorkouts(list);
    } else if (!active) {
      setActive(w);
      persistActive(w);
    } else {
      const others = [w, ...parked.filter(x => x.id !== w.id)].sort(newestFirst);
      setParked(others);
      saveOpen(others);
    }
  }
  // For something undone a while after it was offered: this page as it is by then
  const latest = useRef({});
  latest.current = { active, draft, updateActive, updateDraft, bringBack };
  // An undo inside a workout puts it right in whatever that workout looks like now
  const undoIn = id => (text, fix) => !text ? setToast(null) : say(text, () => {
    const { active: x, draft: y, updateActive: save, updateDraft: saveDraft } = latest.current;
    if (x && x.id === id) save(fix(x), true);
    else if (y && y.id === id) saveDraft(fix(y), true);
  });

  // ── Adding to a workout afterwards ────────────────────────────────────────
  // A finished one opens with everything you logged and the sets you didn't, on the lift
  // you tapped. One you forgot starts empty on its own day. Both save as you go.
  function addTo(w, lift) {
    detailY.current = pageY();
    setDraftLift(lift || null);
    setDraft(reopen(w, priorTo(w)));
    openScreen("past");
  }
  function addPast(date) {
    const when = new Date(date);
    when.setHours(18, 0, 0, 0);
    const t = when.getTime(), before = [...log].filter(w => w.startedAt < t), first = nextDay(before);
    showSheet({
      title: fmtLong(t), message: "Which workout did you do?", plain: true,
      actions: [
        ...[...DAYS].sort((x, y) => (y.id === first) - (x.id === first)).map(d => ({
          label: d.label, dot: d, value: d.id === first ? "Was up next" : undefined,
          fn: () => { closeSheet(); setDetailWorkout(null); setDraftLift(null); setDraft({ id: String(t), dayId: d.id, startedAt: t, completedAt: null, exercises: draftExercises(before, d) }); openScreen("past"); },
        })),
        { label: "Cancel", variant: "cancel", fn: closeSheet },
      ],
    });
  }
  function updateDraft(next, now) {
    setDraft(next);
    saveSoon(() => {
      const w = { ...next, bodyweight: next.bodyweight || bodyweight || CURRENT_BW || null, exercises: doneOnly(next) };
      if (!w.exercises.length) return; // nothing to keep yet, or the last version stands
      const list = [w, ...history.filter(x => x.id !== w.id)].sort(newestFirst);
      setHistory(list);
      saveWorkouts(list);
      if (detailWorkout) setDetailWorkout(w);
    }, now);
  }

  function handleRestore(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      let parsed;
      try { parsed = JSON.parse(ev.target.result); }
      catch {
        showSheet({
          title: "Not a backup file",
          message: "Choose a .json file that was saved from this app's Backup button.",
          actions: [{ label: "OK", variant: "cancel", fn: closeSheet }],
        });
        return;
      }
      if (!validateBackup(parsed)) {
        showSheet({
          title: "Backup can't be read",
          message: "The file doesn't have the expected structure. Nothing was changed.",
          actions: [{ label: "OK", variant: "cancel", fn: closeSheet }],
        });
        return;
      }
      const count = parsed.workouts.length;
      const existingCount = history.length;
      showSheet({
        title: "Restore from backup?",
        message: `Your ${existingCount} current workout${existingCount === 1 ? "" : "s"} will be replaced by the ${count} in this backup.`,
        actions: [
          { label: `Replace with ${count} workouts`, variant: "danger", fn: async () => {
            closeSheet();
            const back = applyBackup(parsed);
            if (back === null) {
              showSheet({
                title: "Restore failed",
                message: "Storage couldn't be written. Your data is unchanged.",
                actions: [{ label: "OK", variant: "cancel", fn: closeSheet }],
              });
              return;
            }
            // Anything still open stays, along with whatever was open in the backup
            const ids = new Set(openList.map(w => w.id));
            const others = [...parked, ...back.open.filter(w => !ids.has(w.id))].sort(newestFirst);
            setParked(others);
            saveOpen(others);
            setHistory(back.list);
            setBodyweight(CURRENT_BW);
            setTarget(Number(SETTINGS.target) || 3);
            setNotes(SETTINGS.notes || {});
            setThemePref(SETTINGS.theme || "system");
            setRoutineVersion(v => v + 1);
          }},
          { label: "Cancel", variant: "cancel", fn: closeSheet },
        ],
      });
    };
    reader.onerror = () => {
      showSheet({
        title: "Couldn't open file",
        message: "Try choosing the file again.",
        actions: [{ label: "OK", variant: "cancel", fn: closeSheet }],
      });
    };
    reader.readAsText(file);
  }

  // Lifts logged in different units: convert the older sets, keeping the original in `raw`
  function applyUnits(list) {
    const ok = { ...(SETTINGS.unitsOk || {}) };
    let next = history;
    for (const x of list) {
      ok[x.name] = true;
      const f = UNIT_FIX[x.mode];
      if (!f) continue;
      next = next.map(w => (w.startedAt >= x.t ? w : { ...w, exercises: w.exercises.map(ex => (ex.name !== x.name ? ex : {
        ...ex, sets: ex.sets.map(q => (q.weight === "" ? q : { ...q, raw: q.raw !== undefined ? q.raw : q.weight, weight: roundHalf(f.fn(Number(q.weight) || 0, x.bar)) })),
      })) }));
    }
    saveSettings({ unitsOk: ok });
    if (next !== history) saveWorkouts(next);
    setHistory([...next]);
    setUnitSheet(false);
  }
  function undoUnits() {
    const next = history.map(w => ({ ...w, exercises: w.exercises.map(ex => ({ ...ex, sets: ex.sets.map(q => { if (q.raw === undefined) return q; const { raw, ...r } = q; return { ...r, weight: raw }; }) })) }));
    saveSettings({ unitsOk: {} });
    setHistory(next);
    saveWorkouts(next);
  }

  // Routine editor: save a day's exercise list
  function updateRoutine(dayId, exercises) {
    saveSettings({ routine: { ...(SETTINGS.routine || {}), [dayId]: exercises } });
    setRoutineVersion(v => v + 1);
  }
  function resetRoutine(dayId) {
    const r = { ...(SETTINGS.routine || {}) };
    delete r[dayId];
    saveSettings({ routine: Object.keys(r).length ? r : null });
    setRoutineVersion(v => v + 1);
    setRoutineReset(n => n + 1);
  }
  // Renaming keeps history, notes and preferences attached to the new name
  function renameExercise(oldName, newName) {
    if (!oldName || !newName || oldName === newName) return;
    const aliases = { ...(SETTINGS.aliases || {}) };
    for (const k in aliases) if (aliases[k] === oldName) aliases[k] = newName;
    aliases[oldName] = newName;
    delete aliases[newName];
    const moveKey = obj => {
      const o = { ...(obj || {}) };
      if (oldName in o && !(newName in o)) o[newName] = o[oldName];
      delete o[oldName];
      return o;
    };
    saveSettings({
      aliases,
      notes: moveKey(SETTINGS.notes),
      perSide: moveKey(SETTINGS.perSide),
      bars: moveKey(SETTINGS.bars),
      steps: moveKey(SETTINGS.steps),
      goals: moveKey(SETTINGS.goals),
      eased: moveKey(SETTINGS.eased),
      held: moveKey(SETTINGS.held),
    });
    setNotes(SETTINGS.notes || {});
    const newList = history.map(normalizeWorkout);
    setHistory(newList);
    saveWorkouts(newList);
    if (active) {
      const a2 = normalizeWorkout(active);
      setActive(a2);
      persistActive(a2);
    }
    if (parked.length) {
      const others = parked.map(normalizeWorkout);
      setParked(others);
      saveOpen(others);
    }
  }

  const claudeText = () => buildFullExportText(log, { bodyweight, target });
  const exportForClaude = () => shareOrDownload(claudeText(), `training-log-${ymd(Date.now())}.txt`);
  const backUp = () => exportBackup(history, openList);

  if (loading) return <div className="full stage" style={{ background: c.bg }} role="status" aria-label="Loading"><GlobalCSS /></div>;

  // The three tab screens, reused as the backdrop while swiping back
  const now = openList.find(isTodays) || null, next = nextDay([...openList, ...history].sort(newestFirst));
  const resume = () => openWorkout(now);
  const startAction = now ? { label: "Resume workout", fn: resume } : { label: `Start ${findDay(next).label}`, fn: () => startWorkout(next) };
  // One that's still open goes back to the workout screen, not to its summary
  const openSession = w => {
    const o = w.open && openList.find(x => x.id === w.id);
    if (o) { openWorkout(o); return; }
    setDetailWorkout(w);
    openScreen("detail");
  };
  const steady = w => (w && calm && w.id === calm.id && screen === "workout" ? calm : w);
  const tabEl = t => (
    t === "home" ? (
      <TodayScreen
        key={routineVersion} history={log} active={steady(now)} waiting={openList.filter(w => w !== now).map(steady)} next={next}
        target={target} onTargetChange={updateTarget} onStart={startWorkout} onResume={resume}
        onOpenWorkout={openWorkout} onDiscard={discardWorkout} onDelete={deleteWorkout}
        onOpenSetup={() => openScreen("setup")} onOpenExercise={openExercise} onOpenSession={openSession} onOpenProgress={() => { haptic(); goTab("progress"); }} onBackup={backUp}
      />
    )
    : t === "history" ? <HistoryScreen start={startAction} history={log} onOpen={openSession} onDelete={deleteWorkout} onAddPast={addPast} />
    : <ProgressScreen start={startAction} nudge={openList.length ? `${nameOf(openList[0])} is still open.` : `${findDay(next).label} is up next.`} history={log} rev={routineVersion} onOpenExercise={openExercise} onFixUnits={() => setUnitSheet(true)} />
  );
  const detailEl = detailWorkout ? <SessionScreen key={detailWorkout.id} workout={detailWorkout} history={log} onBack={popBack} onDelete={w => popBack(() => deleteWorkout(w))} onAddTo={addTo} /> : null;

  const setupEl = (
    <SetupScreen
      onBack={popBack}
      history={log}
      bodyweight={bodyweight}
      onBodyweightChange={updateBodyweight}
      target={target}
      onTargetChange={updateTarget}
      themePref={themePref}
      onThemeChange={updateThemePref}
      onExportClaude={exportForClaude}
      claudeText={claudeText}
      onExportExcel={() => exportToExcel(log)}
      onBackup={backUp}
      onRestore={handleRestore}
      onUndoUnits={history.some(w => w.exercises.some(e => e.sets.some(q => q.raw !== undefined))) ? undoUnits : null}
      daysSince={daysSinceBackup()}
      deleted={deleted}
      onBringBack={bringBack}
      onEditRoutine={id => { setRoutineDay(id); slide("push", () => setScreen("routine")); }}
    />
  );
  return (
    <div className="full stage" style={{ background: c.bg, color: c.ink, overflowX: "clip" }}>
      <GlobalCSS />
      {isTab ? (
        <Page key="tabs">
          <div className="full" style={{ maxWidth: 480, margin: "0 auto", paddingBottom: "calc(var(--in-bottom) + 108px)" }}>
            <div key={screen} className={tabbed.current || undefined}>{tabEl(screen)}</div>
          </div>
        </Page>
      ) : (
        <SwipeBack key={screen} underRef={underRef} onBack={goBack}>
          <Page own={screen === "workout" || screen === "past"}><div className="full" aria-hidden={summary ? "true" : undefined} style={{ maxWidth: 480, margin: "0 auto" }}>
            {screen === "workout" && onPage ? (
              <WorkoutScreen
                key={onPage.id} workout={onPage} first={lift && onPage.exercises.some(e => e.name === lift && !isExerciseDone(e)) ? lift : null} onLift={setLift} history={prior} bodyweight={bodyweight} onBodyweightChange={updateBodyweight}
                notes={notes} onNoteChange={updateNote}
                rest={rest} onStartRest={startRest} onAdjustRest={adjustRest} onClearRest={() => setRest(null)}
                onUpdate={updateActive} onUndo={undoIn(onPage.id)} onFinish={() => finishWorkout(onPage)} onDiscard={() => discardWorkout(onPage)} onBack={popBack}
              />
            ) : null}
            {screen === "past" && draft ? (
              <WorkoutScreen
                past key={draft.id} first={draftLift} workout={draft} history={priorDraft} bodyweight={bodyweight} onBodyweightChange={updateBodyweight}
                notes={notes} onNoteChange={updateNote} rest={null} onClearRest={() => {}}
                onUpdate={updateDraft} onUndo={undoIn(draft.id)} onFinish={popBack} onBack={popBack}
                onEmpty={() => { cancelSave(); slide("pop", () => { tabbed.current = false; landAt.current = scrollPos.current[tab] || 0; setScreen(tab); setDetailWorkout(null); deleteWorkout(draft); }, scrollPos.current[tab] || 0); }}
              />
            ) : null}
            {screen === "detail" ? detailEl : null}
            {screen === "routine" && routineDay ? (
              <RoutineScreen
                key={`${routineDay}-${routineReset}`} day={findDay(routineDay)} isCustom={!!(SETTINGS.routine && SETTINGS.routine[routineDay])}
                onChange={list => updateRoutine(routineDay, list)} onRename={renameExercise} onUndo={say} onBack={popBack}
                onReset={() => showSheet({
                  title: `Reset ${findDay(routineDay).label}?`,
                  message: "Goes back to the original lifts. Your history is kept.",
                  actions: [
                    { label: "Reset to the original", variant: "danger", fn: () => { closeSheet(); resetRoutine(routineDay); } },
                    { label: "Cancel", variant: "cancel", fn: closeSheet },
                  ],
                })}
              />
            ) : null}
            {screen === "setup" ? setupEl : null}
            {screen === "exercise" && exerciseName ? <LiftScreen key={exerciseName} name={exerciseName} history={log} onBack={popBack} onFixUnits={() => setUnitSheet(true)} onTarget={() => setRoutineVersion(v => v + 1)} /> : null}
          </div></Page>
        </SwipeBack>
      )}

      {!isTab ? (
        // Pre-rendered, hidden screen to reveal while swiping back
        <div key={`under-${screen}`} ref={underRef} aria-hidden="true" className="no-enter" style={{ position: "fixed", inset: 0, zIndex: 0, overflow: "hidden", background: c.bg, pointerEvents: "none", visibility: "hidden" }}>
          <div className="full" style={{ maxWidth: 480, margin: "0 auto", paddingBottom: 120, transform: `translateY(${-backY}px)` }}><Still deps={[screen, backTo, log, calm, parked, routineVersion, target, bodyweight, detailWorkout]}>{() => (backTo === "setup" ? setupEl : backTo === "detail" ? detailEl : tabEl(backTo))}</Still></div>
          {backTo === tab ? <TabBar tab={tab} onSwitch={() => {}} active={now} rest={rest} onResume={() => {}} /> : null}
          <div data-dim style={{ position: "absolute", inset: 0, background: "#000", opacity: 0 }} />
        </div>
      ) : null}

      {isTab ? <TabBar tab={tab} onSwitch={goTab} active={now} rest={rest} onResume={resume} /> : null}
      {unitSheet ? <UnitFixSheet history={history} onApply={applyUnits} onClose={() => setUnitSheet(false)} /> : null}
      {sheet ? <Menu {...sheet} onDismiss={closeSheet} /> : null}
      {toast ? <Toast key={toast.id} {...toast} up={!isTab ? 18 : now && tab !== "home" ? 158 : 88} onClose={() => setToast(t => (t && t.id === toast.id ? null : t))} /> : null}
      {summary ? <DoneScreen workout={summary} history={log} target={target} onClose={() => slide("down", () => { tabbed.current = false; landAt.current = 0; setSummary(null); setTab("home"); setScreen("home"); })} /> : null}
    </div>
  );
}

// Shows what it last drew until something in deps changes
function Still({ deps, children }) {
  const kept = useRef(null);
  if (!kept.current || deps.some((d, i) => d !== kept.current.deps[i])) kept.current = { deps, el: children() };
  return kept.current.el;
}

// Roboto Condensed Black (SIL Open Font License), trimmed to the characters this
// app uses. It's built in so the numbers look right with no signal in the gym.
const LIFT_FONT = "d09GRgABAAAAACeEAA8AAAAAORQAAwPXAAAAAAAAAAAAAAAAAAAAAAAAAABHREVGAAAh1AAAACIAAAAiAPgA7EdQT1MAACH4AAAElgAACp46rRkjR1NVQgAAJpAAAACjAAAA8so5oSZPUy8yAAAB0AAAAE8AAABgdMEDM1NUQVQAACc0AAAATgAAAFpfnUJOY21hcAAAA6AAAABZAAAAbIYIIflnYXNwAAAhyAAAAAwAAAAMAAgAGWdseWYAAATcAAAbgAAAJRRihskkaGVhZAAAAVgAAAA2AAAANhGdGU9oaGVhAAABkAAAAB8AAAAkDZkNH2htdHgAAAIgAAABfQAAAbqfNx23bG9jYQAAA/wAAADgAAAA4BXZH5xtYXhwAAABsAAAAB0AAAAgAH0ArG5hbWUAACBcAAABWAAAAuBNFGK6cG9zdAAAIbQAAAATAAAAIP9tAGQAAQAAAAMD10zDDZpfDzz1ABsIAAAAAADE8BEuAAAAAOdRumf/tf47BnUGqgAAAAkAAgAAAAAAAHicY2BkYGDP+cfDwMB2+//W/6fYSjkY0EAeAJwmBs4AeJxjYGRgYMhnyGRgY3BkYGEA8RCAmYERABx7ASoAAAB4nGNgYZFjbmFgZmBgncVqzMDAKA+hmS8ypDExMDCAMAQ0MIBUMTjA+O7+/u4MDgwKSkJsDP8YGNLYZ4HVMoIIFivWDQwMDAoMzADErwlkAHicJYxPSNNxGIefve9nIzQwIvYFR1G5ILVDIb9M2Dpkjf7Qfw1/DSn4ehgU5SGLhKIdiw4VFkiE0CUwFDoUxW5BR28FQiCdqksQTIOdFtnh4bk8PN5DLbMMto0Je0C3CvQpMJLdxbg+MZQpscdmmbJnDPoHCv6O/babfr/ES7vKlE23fytwQYEXCpQVGFDgkAJHFDivQEmB9N/TRrltJSr+lEQ7uOPPmfQFirmdlLVMhx4SNcMJ3SX6T6IvEdVgRN+IdpAb3qRfN4n+hZjbTNQKUZ85qdl1n9Z9JlTjsCbZqzkua5GObJPtqtOlK3SqQsmKRM+3/1iRHk/o9T622HsGvcGAr1H11wz5GomvMGyvyKuLA97ijAXGrLP91n9RtUAt+51xb3HWm+t91VdJ7CMXfY5eu0fBW5zzRTapzVafJ/gbNvg8xyxln21kwVLKGiW1a9S9QaIKjzKrXM/84LgPc8uPMpZ9wrQvUdcM3XpMPvf1PwqcIv0LXvldUAAAAHicY2BgYGJgYGBmYGAQYWBmYATTLAwRDAwMQgwCDMwMTAx1DNsZrisIK0gqyCqoKQn9/8/AwKAAFZNQkIGI/X/4f+X/rgf+D7wfeD5wvBcGNgkNAACaAhWZAAAAAAAAMgAyAFEAagCNAOgBVwG6AcoB9gIiAkUCWwJxAn8ClQKlAuoC/gMxA4QDowPjBC8EQwSjBPAE/AUIBSMFOQVUBZkGLQZRBp0G2AcKBzAHTgeNB6oHuAfbCAAIFgg+CFcIlgi+CQcJOwmMCaEJxgnhChEKMQpKCmoKfAqMCp4KtwrDCtMLKAtxC6wL9AwyDFcMswzhDP8NLw1TDWENsA3fDh0OZg6vDtgPJQ9MD3sPlQ/HD+UQEhAyEGsQeRCzEOUQ+xETESERNxFOEVoRZhF2EYQRrxHfEioSehKCEop4nI1aCVhT17bea+9zgooCISRhhpOQhAAJQ0gi8yAzCkhQEUVAQFTEGRyKiPNQrVNbtVZbFW0v2jZtVbTaqr1iX6v1vtf2ts/b6T5ba6+l9dpbbRWy8759EtTe136vHyThOzln7TX+699rgyRoOkL4NG9HBHkgT+SNZEiJUJZcMJukaqkgVUtlcsEMoAYpmADvd3yhMGCb0c/xBVZRr3j4UXzj7RbL/TLeLr7WWiz85Pub+IWuF8KowfkDvCeu4Y1QFhEISbSYEhRyP4lapYX3oundaElDSVldXVlJA28fCCFf3b9RUFdXUFBXhzAKJO/iGgkgHnkyzYhaahbEd0DRp3Fu9BsSeJza4Lnd7P3FrYhDUQiRjx6xCS2QmYhJZiIgmAUimIVDF9/sbbr4Vi8UDzxFmjMHniYz3cqXkYk9jo09CBFU4dSSi5KnRClpCGUxX7BXolarM2JzosViSgjFciHRiNUqiUTup1AoQ7HcTyJRq4zYLPiFYlOCxYLbn+p8+pB/QuS8l+ubzyyZ/Mz8VNrjE6iWhUZIFSb97JcbZ5xut+1fWwoFcrUxSNBJJU/Rz0F97zn6I3hBibXAEmSZ372+/WRj5pJX5iSVJwZE50UbRiWFWtuOrFvZU5sw78yGUVVmpT4XIR5VO/u4d/leJEVqZEb5qBghm0tXhULuUk6rtTJlmXJmc6JWy7SHP3CPDHRQndZeU9uRktpeW9Oe/hcfISAgzMcnPNA/3Aea0zum1Lanpi2tqV2e9p9Kla8qZIg0zD9A8HnOcWQnHs8Vj7GtLy9fbxszln3sGxNqEQRL6Jhw9jFQO6acXS13fTw3JoxdDXN9kEn9T5Ry8xGgJOd33E6+F2UjlKWxWMyJ2geuBwEGo6JgqSXx4L2wy4Z0Fg2JxEP8Zbax22A4eCUOj4wIVPsa8qNxEt1BRyZVxE08OHvazorIwnh6lRvGhxmVmYtqR4Kvvs5Ggrjq7vkdJxrMtdhxPjJfpS9UJ0cYJk9LG+jDSyuf3FS04NXG2udqstumRv4jwJQYmlgak7/y2Ky2vx7LIVJSXDDzjcXjls9CgGLIeQiWsGi58xmCVVck6ACth62vIECtNB1PleSxSrSZE319LValF8ZyuZ+vQqH00Goxbi3q2F2WGmMbpdONssWklu3uKMKJwX+BcYCPaA7rN1+hN4+FH6M3r2zWH9Z2A4ZxCAGy0nSc6pKbJffDWOKhS8e+ZnMi1mp1VoXC1xenlqzeX5EeUyEKNqRX7F9dgsuCe+nL9JdXtUwwKI6FHwMFE6x5jf5CX0aAgnA8OcbbkRdCNpnGyhMT0Sh5mQchy76ip7Mg3f+vgWDNpCc+PXryJD4KPlVvroJaurvzbBX9uQ209GuEMLKg7aSdOyHWG8qSClKQClLSPvAGzqDvk2T6JQjQ3v8ZF4EARdPFcAhRNAyhRg8/0Q6zGQ7hReOPyBMi6MdL+orLjNULS/6BAB2A29iO7yLikortjh/xXdoPPPO08w78A/IZsix6BJNap5fbmpps5dP3DcIQAuc/natwk4gqKAvUgJvonG9gG2+/96HEwPQf7+wj5/kLSIli2Up+XlitMhKzNDEdmxJCCUgTjUSt8sJyqV8oYUlJzme2Pl8zet2skqjMRc/XjF7TUqKnp4bJglWygMhQb0/fYLXMXxfqQ6rp3b3f7iqKrdv+TgcM23fD9ScthSl50wsMcqFg8QR6IH9GocEvvHAJArQXIXyLtyOJy2JeqsG3aA/9GZsZwnGJdYA+Z/mQhhB5m+9FYeJ9ZkjHg6UuFx4Ukhf28CBvD+yA9XFJgf4GISIxiJ6Yf3ndpjdrIkfPLVwCHB34DPry503WZIyLSZ2etfaLNQ1vrhm9acPWsVeZX0zOPtLL96JglIJQlogov7WKWi03i4DqchwrWTf+sLthyvYoS2CASecfH0572s7PXXt5YeqsJyree2/yrpbUgpVHG0v2dJZAkcoaFp0aHp5uJI0GW1JMkUFIjW5/tabm1Pri1Q1JpS/G126eNO352UnxTfvnGotjYsviiyojmZbZCJHLvF3sGMwbOhCAiBl4eWCjH/wNgP5rN3xHe3ASHbhCXqI6OpUsYj2DeTLX2UdYF9UzXJIJUoG4u4PbGKvAmgHzr9gsYCrtH4OvUb3St9JS/URdvHn24bm251YUESiCkPgwtdF/qLd6pN6aijdk4G/pffqlly5r2YnWKa88PjZ13v4Gc0l0ZN4kk2V8WngCW9/m7COf8r3IwjwsFbNM7verJSVynVZMxIcONif6Wiz4msl79OoGi3dIbHigQfCVq+ODYlMCi7Cu7DFbRWelIbv1YF39Cx25M3q+53vpz5aWw3OdedNzVBHZlYkjqzKEpEpDeWrn7JzR60/MbO5ZP7p05982PnYaIi7NRIBSESLn3ZkoBwEEKTlP8+ghOOP4iLcf6+e4o8AhDk109pEzfC/yQeEoDmUilOU3iNRMaYWCH0wZd1KA30Mk/63vyZnZFzrae+dnt+2bvOzCXNoTYBTC4gKDYoVwoz8kNJ1csviNGTPeWLTk5HTa460ODY6Q+mhCQtVesO3xM1OmnHm8ZufMkfUnGlJtMTG21ORxBsM4fGr+kZqaI/PXnpgy5cSuxGJ9ZLE5sSQmpgQBqnD2kbf4XjQSoUbR6VLR66wBuaKgUw56PdEdBbmfF1GrQeZd3D4xwSdY7x+kDfLyDo0ND9YHeUG10TYzpWLNlITM1v21E/YtyctpP9Q7y+9+TPVTM8GQ15QjGIqrY82TRmkFa2bYmMz2xtS8lcfnNJ/ZUl6664stC/fcf3N5JnI60RLnHbjFNXJa5C1ByAN5I46EOp0ojy6Gr7hGToe8nfdJKJKgEUGsDsyojURwZYhDQxHK4qVg1vC8GSAbrjmk+BYNoT/hW3jRFfo+TP968gcFX8N0hNEyCCJPk4//DbufHrhBAgZukI/pAHC0kL0jjOaiVjKJK3WvoJGCnNdo5IDH0jD8nUMOfwdPhxyXXoEEuuv6pA/zv6a7EEYRzp9IHX8BhaMYhLIYcFgfwpWH4MoSuavLwyNQjkfRm34JMZqRwTJNkJ82COhxMueN1s5T9UnVVqNA/1xfWlrPXvB+5bpZRl1BUVRitqDKT37q9ISqV1eMX96SbppBVzzoAxil0RT+Kr8SZTHunOVFxPqWmYjEFWmrRYR54iFhKG+xKl18EFstvq7I+8LgnUr3w+mcKUFs7Cxj+I9IbM3WJktVpppEX43mhsiCpGHW6ADgwooWPtfUcGjlpEReoilffKCucJdFlfpq6cZrRxZYJZKilT3X167+5NAc08B/kCFKbcCw4PBQz0qZJa8iIaM+P3SoZ0Jx3YLMGa2WaQGjzfGjogOwdublrrqY8oUFuNhxPMoSOiJ5xubyZZ8cXZI1evPbfWu23nhpQbI26LAhpujJT0F1rAuEviOTy3Z+RH+hdzLrs1VSg23U/IJZBRGZi15oajy6rjZhVPSzgfGx1esQYb2Ze5+3i3EewXqmACYZEBOw3MAb6G26Fc5/c5TeNtyEt+kexwauo3+l2KA6IOF+GQ6jt8EbYVSPEGfh7SgAxbHI6x70BLY/ERJclNuDCDJh8AvBKigtrmzATfQD/FNaXlh4rnUx7YYrrSdX5GTt21hDN7QBJCb7KxNjqRODvnzVk6kzPsLN32gKLOmj1f01vD2+Yee0ic/WYUcyeBmKjSPLDd9Mlkx5pmLLuVqGucXOPq6O70U6ppXCzfoH8UopWFzhdOOwxUKGwnhYcXPv8gtrcwrXnV/0wo12jnbzqnF5cdmRvl66XGtyeRR833WjrfLFW7su7fzni5XLvuuqaTFoJzzR9P6MJyZodU1ub8TzdhSIQhGqcxstYrzbGQzeCavAAXoHw9DiGmNA4vgUeheGdf7XrvLynX85R7vBK3t355e1q8s04G3b//X2z7ddf97m2gEhxLE1yNuP7p9YRcvcVS1W9lnHqkW0mwx1fIw7HZ3gxbYq3AH2vOMtRq1wthg8RERZ+x/IeoAN4usU7SZyx9c413HatbjjABOEp4gPi6jKTeN7UTR77kHTGnSwG2AH/Ws1q83cNNXqd9Yt+4/No8dsOtf6yv/MJfQkF1mUZMyPD/BPqEjXJqg8XybDHM8LVaNG7/lu/+3nf3hmTNvne20N0RG2jQ3/qt9YrvUL5PtuuzXnOn6tOfMB+yE7Ha/Npd1cEO0ms0WVswe3vywzFiIE77qZIrPzXXrE/SWgaGcf2cLbkcz13WAbGyQ7OBnGLehduqx3LkyQR4aGR8rhXXJjIGD7x61TL+8rsgnx1YO6PS6u4KotphUACcKgAeZWLpIm0utZ3VeH0rvgCTvc7g2lOyEbMuHd+2V467sDL7jyiRxyW/nARnLI8Syrlkfi6l6Vf0ns5p7Ih2W9TCaAGgSZlHV2QQpeIL9+Hfzo4muOyxBmpd1cFITTP/H2AU9yh0np76JHmS5QwfzErHiMt4t9QCqAaISUe4weoTtoN4yHFnFDvnGgjbcPtJGNCKMxzj5uDX8BycWceITJuKAVzIm/yop0zK0p2dq7eMnFrSUlWy4uWfzOE6X0kH9cQbypIFahiC1KiCuM9Se5n+39Yf/Ysft/2PvZ3n8+X17+/D/pui+mbhwfGTl+49Qv6jZU6vWVG9z6FvB2cf/Equ1XOOTGmxq2dzdlhIRkmA7TbhjY+emiRZ/CD+CdMHFk6rQMhiudX27Z/EErIqiU3uU28BcQQQFsz9AIHgB/wCYSDk1/pfuxpWTbxYemXdxWSrv84wvjTAVGhSK2wBRXGOf/T/rWScgmIz7d5zJw36f7brE/btF1nw8a+HndRmbgRtbbGhDiKnk78kchCNkGjfLwEMij1gqgAXkD/Lj94wUZ88fMoUswyGLTw0KTDM/SbryGUpgJHry94cLWZS+2qLPAO25iekZVXH8NXo0dG1hl5zj7uDD+AkpCKCvRiHVGMljXcuEBkwvFylDyyHbAPU+5OEJTlF7y9KKCwhX26Rs/XESPBKfERaeEhprz9fW7p5szFv9pZt3pnVVQ6Redk2A0+cEqlTUuPih8bMuOqVN2NifNubTRWhEXOSpSMBuj/DSTFmyfPHXXDEvSotMrMivNSl0W80QcQlzGo3XBfvAX9E/4ZP9tVzm5UarW2cel8nYkF7NisKBZbbv3L/g6TFj62dNPfbEMKoUcU2J2GG8fELo/aWj4pJt8OSBUVYeHV1chLHbMLnfHRFmstohMpgac83fopLPubv+fmHt0NkzgJoql9AIrLMShcIT4K7wd8WgY8mZaNMpMSqImMg81AZng+gus8NjNrpn9PSW9JR/dJbsvwNi7Hy7/sbiH0jmr+Zh598/z9vvvLeXt9/+LjxWx7HI7nzWHVak3Qtxc3i5iICt4EAgRAGBv1wFYQ0/DGLro8Au0FUrpKd5Og+Frh9Ghgu+pDH+BP0DAnuNqeTsa4n6eAQUsPX0G5tDVtIuu4u2O9XjxwCTHHexJDjGcSUWI8/k1ugGozWBilcb5DKwhSx3xv+CrP7QMPOPCKPJDP3eK+9kdkXp6EJySbjFycrXUJBek4Bw7ljZIuu/e+/rOEA8EzrvOVWS0C6NzQQD4FyUwAZzLJIZ7HzKr1fQgnHXJsJkFqTgPhWdpQwV/7O7P9+5IghFGenyVSB/Ei6hlJhnRmWRwYPWdgWM5ayzH+rlXaST+xKGH/3Y69AiQn5MnMsRsRHVywUxkDujvZ5MZ7iKeKhGvs7jDnnfoLfqNBNGLkDy4h97GlaAglMz88XD/7C4aqZ9CKRe0WpnStelwZZ5OJJjuTRQO8QoL9Q8dTnuSZ+2cMsfepJDRk0q5Bo8LiwkZLgvx1ZoUvEoaHpdnrtgyIXbaS8vABz4zxsv9E/TFK2rN+c+uoLqZLXppwjb44FhIXEpYTKSnYPRZrclPUec80VK8qmEkImiSs4+clTAWEcgwzSZIifAA1HTmdMIwjR/ENKVc4hrQTYICFf0badBXrp1c2pwX5eWlz2surV5bqacnPRQGrdYU4kl43xRrpEHOS1D/MHoXj21cc64jrXzb2ZacWee2lWcsf+ubxpyalKDwtIlJS0tmjVQm1SNxZthHFnMljKc1Mqf8H67m8SuuBt+oomQYTLjptXmzu1oslpaDLW2vNWD6PpZGaTWRvoTz1d/yz0hde3xSVudbHU0dZzuzJp97On2MOji1ZlRTTm1KECLI7Owjex76oVFsboOYrpS7mL9mkLzozBaXQ3A5FNKrjvOGiesmFM0sjB3uZSxsLqpcPdEABUMDYlSxqYESzluIDw83BAz/hR9yH8G3jWvOd6SVb78wN2fG6a3MDdcb82qSA0bOyF+aXp0eFpA8FQEa5ewjL3MlrG/mPtpe5HLBLJj/jayK80bNwuNLM6yzuxc07m1JdvjAKxAQp9bHKTyUhqyo1PmRa4NmbvfLXHZsYdvKt1dkpy47v3rvh5rsnIDg1Ib8trzKOJk+9rJ6VBTCSIEQ3iGRIylDpzpB6tqzK5XuLFayE4Yv6fHJh+bpcsLIiFCF1hTY5djBbe84OnH40F94LiRJX3nzJiJoJB1PjnMlSIb0KP1RvGXjSxFspX/EyZtAv+S/tyUvmxPRGtqUaynUOC4n1m+aUD03TeXlHZ3XUjph41QzFPqoElTWzEAJ8VJZtOEmtS+X3P+fT5+vDk8I+VBhirDlESN9+Q94H6MyhMhBsb4D3XjmMTiNkQqucvbCsJv2gKoIGyY8Vpw9r9xIT/jHRkSZAiQSdB9J0EA2nn/uiRLjtK42Ry0+kF0YEplfizCqRAjO8HfcpyuMvT16umKnJ33qS8umTi0rreeS+y9yyaAsmDy5oGDyZISdx2kxvMnfQVJXv3d7U6dzO/NRSXOgoPLwgsgMPfhHyFXGAMXgxplL7j+48vVqj2FOjg9Nj+UXDopnaIAQ6ZfAr5HcQxeEiRXgID1JNtEVn209Ztf85ScYK4F7TgnQJMfVux+DJ6T2X4TvX3VMZTU8HSGwu/GRybDTky6nIIKqEeI3cCWIQ0Eowd2ryW+4l/8tl3fRU5DgW4hjJq6uTKrJ09IeWURIUKxKCj9V4shxKyemNY2Ooj0yTaAQG+ZFxg0c4ZLpEDEQ0ZO2NTqM+IXcPP/I/Nok8VrM1P1tjgn4T6NyA1hwEEZjWeTd2v2+bvAM7YFE3yIcX72yLG3G6Ch6QhkboY4P8SS2gZfEJdv/vD7fLb47KzfQFXuGbae4Ehcftj06W8KPpD4bjrsBNymzrauxqastM7P1UGPj4bZMKPQJiwnRxAYO9Q4zhgTHhPrAzcbOs8uzspaf7Wxcfq4zI6Pz3NeNuXUpgYEpdbmNOTVpQUFpNSy2tJacFS0LdE28GcL9/0jPwg7x2GSoWjOhtDk3yssrMm9WaeXqKgM96RkYJWhMIcMY0ltU0f5Dycz7d/m/Uf/GznMrMm3b35yeO/ftrWNT2s/dbCyoTVKGpE1K78ibkRKYOpVlgpnWkmcf1cgq/CE4KDdC8MBuY+XaytLm3OgR3tG5zaUTVlcZoGBYQLTKmuQnwcNC4rUMcmkt9/NX97Xk8cY159tTx27789ycGWe22TI7z15vzKtLCUyeWbA0fXJaqH+SOCuqQgjvEzVSuD2kIa6IK3Wu7gMHaQ8kgC8nS/czpOt9warOrLLKY4hx4AMueQh9B0uCzGXmyJbXV+VLECC9s4/UcyXIzJgzO4n8PebsnvOyvaWbOGuiRpsz542LMzVsrV5+soGe9NII0gh/aXh0yPgX5yU376pZe2oKxENwgjZEKwNtiCoiNCSrZEZu3uJJibY90/XmQLk+TBEWFCwVSlYvKGirNM7smpCQEiDXM1uDnH24ns9HRGTCcsEsG6TA1sFjNzzBcWE6FI7QqPzDhmOdLb5uQyGXfPMmjBgIjI6VEXLbyztneyuTVu7sI4e45EfqRmYd3Aowbu22aTIU0veHjI2pWFKaM2esAQo85SplYqoSPIip/yJ8hVtOrS821O1uxmcc2RGJamnmbCbdByGyR5Q+lPFlkWl7qAGOPgVV9Nqlgh3cJXrtBrExvBx46YZ4ZwhC3N+55Ic8O0tmIkSk6IM8W6YmBGbtv5y5Z79HJe69QuInQtLlC3UHfQ7uTINs/Atd5RjFJTu86Eku2RGKrzH5jmH0DD4NyxnOKREiz3HJg1ybyBjXlhFYWjcNyr/8jnbPnk27+77kkunHEOW47fgrZNJzOBqzOdkQWky6uWQkQ/4um0Typ7MmJIjjkSCsBpj9GdTSZ4ZH5s0uM0YYwHOYZ3RCoCRth/pT2rucnO7X6GvGW4Z63lZEhXKbHJ50D1eFCCpEiFRyyb/Nx0mlIx2fd3x0Dcdcm+loZsdBwOHOgfYzpMM98Y2nu3CwJA1JkQahLKVE4jpkNiewyZXFIvMQ+YhWqza7DqAVCvgyLVFle31LVpJ1/WtpreutAZboLa/bRmglafawZ6ddajxUd7i56tKMnsfvJbyqe7xnxqXUyrgX6rqmXcpZWIEAvUR/hIbBCYxaCg09vP1etuQt1/x2F9ZL0pAMaRGyWUW4VChMcpagTAuZeJjIOIpc5dI0La1t7cgAa/SW1ytGaAPTNJrhFa9vyUoeuZbfbNe6Fo8/VHuo8VLOwnH3wl6VVyzMuTStq/Zw80SmIYvrRJhD+kmOeNLmOgnQ6tzF6sYBpfvcwvcfMSXNGZmNI4MSA/018m+iS2ZmpM9ODDAFKiMUJBwan5+bkp6jizSOieOmPdeSlJmlizSWsDVWYA6uk/Esd2yP9O0Vg90fv/TwfyrM6CJZxe107W4X6UBJwAo/ncZbTp9zzD+Nn7jYQwJ7Br4R35jsrTib8yFFg/2X8xnoJEX0FxiCAM3hfKFLEsl2r+J/GljFAM+JL9FvDjBwvgdGbXosqixp49T9CFAR+RY6JIjdmyVOFnRsegkd8cXRmwOMEtTluvnxuoPs7GIR54u/l0RyWlQ/hJ1d1EMhYtcrybf4qgRxWtTgxa43wCTx+lLnHT4P8tlZB4+QDnmDHYlnHqQauTyUTZofWkGaHQq3FSIv44wSOfJBfqx+HrJUEa9dJFWccX1Fj896f7vtyTJj/NzygpLDjm2cHz3Bjd/2TlN4IL3rEzx+bPDNm6ywEWGoz+klcuSLFGyFB1IHxUrk4nbYTYCbLm5Ifv1E6ooxO4pM+RoAKKRVjh1cx+rjUzyG8vS2l68qK65/JWM+DDURz+RLWt3MWouikPF3+fXv2vPvxPtJx0FORntmXdle9lRpTMKcivzSF9w2/hsf77/4m1b/WqtIFMNmKf+PVr/tj1/ptd1xiOnVdGFj8us9qSvGPFlkytcChiJa5dj+G6r9ntecTlTi7CMf872cBCn7Wd64Tx8lEhSA0P8C2JEYnHicnZJNTsJQFIW/VicSZOAKXowaTLRYBg4YiSYmJCQqGhiX9lGqyCP9kThxUSzAFbgW12B6eRgaZw6afOk799zzTgvU+GAHZ3cPWIFlhzoryy4NPi3vO4d8WW5w6Xyv2Tmm5h5ZPuHA9Sw3qbtXln1qbt9ym7o75AbDgndSEmKm5CjaXODjo3hiikYxwDDGkGNQ3JNieEYTir5LQc4UQ0qGoik+OQsyOrRoEZOIomCMR4jhVd4aDDEzNBMMc3IyWuK+2XZOyIyAjIyEkNNKlgGamEIUqaRNJMGtdVM8YpiQsxRFeZe1YiZumjkZmghFwZwITYqSrFqme/RR3LEQ7bZzv+JwhmIo02VOI1ofTx61lay6d5Mm4I2ARO4xlj4US9tZeVru7fIgnNNB/WnY2ISbHqt7PPk28T+nRiREkuVGdNFWbyP0759zLflDXuiRE6zdfgDSJXcIeJxjYGYAg/9ZDCkMWAAAKh8B0QAAAQACAAgACP//AA8AAQAAAAwAAAAAAAAAAgADACIAOwABAEEAWwABAGkAbAACAAB4nJWWXWxURRTHf3O3H9vP3X5QSyXG1IryIRawFKtpSG23JUGsXSoLkiamLTVACBJfTHwgBk0feeyTIRGDUaNG4cWXQlJNTLQikaRElNCWunSXtiB98WH/5k5vt3f7AfXc3Ln/OXNm5n/OzNwzGCCfWnaR1RzZs4+q7vdOHqOq72TvUaqOvfXucarIApBwbc3R3pPHCQKOrTvk5I3iEMQh3zmDocPa1/Cxc8o5xTm+5RLDjJgnTI3ZaGpNk2k3XeaE+cCcM5+bC+Z788D864SdsFPhrHM2Ok3OC06T0+accjrsCIYaDAGC5FFNDet5hs08x1a2sZ066tlJAy/xMhFa2c0e9vIa7UTpZD8xDnKIbnro5TCGOg0RoJ5ydrKeBioI8KS+plPTxHSTAPmaoFEP6NI0Dq2aIqZJSihKTRFKTVGtXWxSLXWU06S/aFaCFiWIKEGbErQrQYcSRDXBG5pkv+IcVJy+1BSGmC7b8mcMnRSTRZ1uUq9xdipJg/4kQJ2GqdddGnSFAEZDRDVITL+RRT7lNFJCVKN0UWY1IRopJKoEXRQTJFej1q5Av9JIKa2aJKoROjVp+7jz38Zhk6bYIZdVjy5RTIAwQcLeHKU0K06L4kQUp01xOhS3/bsJ00OYXsIcJmz7D5BNs5K0KElESdqUpENJ29ZvyzMEaKWcTrYRowSHdo3SQyUBinSakE7Tp9MYWimy7JLsUJICmjVAiwaIaIA2DbAb2AO8CrTrBB0aYJ8qiVHg+kYBTna7uwuzv8x5n3VUMi+laYTGNUYJDxUlfPiavtCkr35HH2XUE7pivw80q2FN64j6bX2uvG7L74DCZea558PTyzK5u4A0rQkLyx/O3tf7Hx++vwp7P5/P/FEAzfhH1D2/rZVQ2vLAknEnF2v+v+ibZbWDGtOIjuiyBnVdSZ2l1D2z+tGu1Iy70lpLqd7WqM6CJnTL63lbdzSy4myHltXO+vBYZgSWxMNn+RCvJvS3hxJKzHNbIsXq8azOa1zn1a+YajWor4AwYdAFd5dpxl2FVIpwakZDehb0Ayipfg3r04x5z63MaQWms8tqk2m0YiwX9bgElFl0Xx8qnrqj7b7WT2y5LV23EdE13dSt9FkoXjTiO6AhDyfsGSmy6K5ur9q9Vco8B43qRuZ/xV0Fry3qs//dPTG6qKu6qvEVYrgB1O3hmbR2ZjnbVTD8aanXiqeRPb/aq1mLvDOrX3y2N1LHPNSGYbPNwEWEqOYpania9WxgI5tsLt7C89SylTp22Hz8os3ITbxCMxF2exn5daLs5wAHeTOdkftsbu9diJoPVXjvo8WhiiLM3E3FSpCCud2F4XFPFyJIJeUUk8+ajP4BCm0uyLa1vLQ+jzxy7B/7MU+Ta1c7l7WLGIS9p8LzZ2FvLqAy1nicHiVZ1qd53/DNP1d37IwF5FFOCYXkZ+zAOT+MfbDvgp8Bctw7xdzZINfe5Ny4ZMZ5DcXeUzZ/t6MaQ6FlZii1Y7uZPyy3tdLqt9CM43LTH5Aaw5CX3jUL6+24+d6uVogQhj67BxzLzWUWJIih272t/Qdekt7CAAB4nE2NPQuCUBSGn3uVEIemKLo0XBqa+hFFH4LlItLgJhFifgxiQ2t/3PDU4HLeA89zzosCfFI+uMfzNcHc322FydtHiamyrmGDC9D3KDRznH16sthDnFhsEl8sVqgW/ttA41RFnjGTabrmVbMGFEooksOFg8eWm7QoPBQ7Sc2EKSUOASEFmnDkrEZOJU7EE00kDcH/+2D4aGoa6Vqw/AKBOxy0AHicHYkxCoAwFMXy/gdxFmc3pYOLXsNTCIIVHD/0Ah5c2iUhBCF6HBgbV6xckTVDuXMooSfOVztGx8CEALRwVNXS5h/gGKZE2/ADkrkHiAAA";
