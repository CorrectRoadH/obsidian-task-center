#!/usr/bin/env node
/**
 * 将静态评估 Vault 中以 2026-05-15（周五，W20）为锚点的日期确定性平移到沙箱真实当天。
 *
 * 映射规则（在周一到周日任意一天运行均无区间重叠）：
 * - 历史归档（< 2026-04-01）：保持原样
 * - 过去与今天（2026-04-01 .. 2026-05-15）：按天数线性平移，today = 0，近 7 天 = [-6..0]
 * - 明天 / 后天（2026-05-16 / 2026-05-17）：today + 1 / today + 2
 * - 下周五个工作日（2026-05-18 .. 2026-05-22）：映射到 today 之后的真实下周一..下周五（weekStartsOn=1）
 * - 更远未来（>= 2026-05-23）：映射到 nextMon + 5 + (orig - 2026-05-23)
 *
 * 用法：node evals/fixtures/shift-vault-dates.mjs <vaultDir> [YYYY-MM-DD]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const BASE_TODAY = "2026-05-15";
const BASE_NEXT_MON = "2026-05-18";
const BASE_NEXT_SAT = "2026-05-23";
const BASE_WINDOW_START = "2026-04-01";
const BASE_WINDOW_END = "2026-06-30";
const BASE_WEEK_NUM = 20;

const CN_WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

function pad2(n) {
  return String(n).padStart(2, "0");
}

function parseUTC(iso) {
  const [y, m, d] = iso.split("-").map((x) => Number.parseInt(x, 10));
  return new Date(Date.UTC(y, m - 1, d));
}

function formatUTC(date) {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function addDaysISO(iso, days) {
  const d = parseUTC(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return formatUTC(d);
}

export function diffDaysISO(a, b) {
  return Math.round((parseUTC(a).getTime() - parseUTC(b).getTime()) / 86_400_000);
}

export function localTodayISO(now = new Date()) {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/** 返回 iso 之后的第一个周一（严格 > iso，范围 +1..+7 天）。 */
export function nextMondayISO(todayIso) {
  const dow = parseUTC(todayIso).getUTCDay(); // 0=Sun..6=Sat
  const daysUntilMon = ((1 - dow + 7) % 7) || 7;
  return addDaysISO(todayIso, daysUntilMon);
}

/** ISO 8601 周编号，例如 2026-W51。 */
export function isoWeekLabel(iso) {
  const d = parseUTC(iso);
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${pad2(weekNo)}`;
}

export function cnWeekday(iso) {
  return CN_WEEKDAYS[parseUTC(iso).getUTCDay()];
}

export function cnMonthDay(iso) {
  const [, m, d] = iso.split("-").map((x) => Number.parseInt(x, 10));
  return `${m} 月 ${d} 日`;
}

export function shiftFixtureDate(origIso, todayIso) {
  if (origIso < BASE_WINDOW_START || origIso > BASE_WINDOW_END) {
    return origIso;
  }
  if (origIso <= BASE_TODAY) {
    return addDaysISO(todayIso, diffDaysISO(origIso, BASE_TODAY));
  }
  if (origIso === "2026-05-16") return addDaysISO(todayIso, 1);
  if (origIso === "2026-05-17") return addDaysISO(todayIso, 2);

  const nextMon = nextMondayISO(todayIso);
  if (origIso <= "2026-05-22") {
    return addDaysISO(nextMon, diffDaysISO(origIso, BASE_NEXT_MON));
  }
  return addDaysISO(nextMon, 5 + diffDaysISO(origIso, BASE_NEXT_SAT));
}

export function shiftFixtureWeek(weekStr, todayIso) {
  const m = /^2026-W(\d{2})$/.exec(weekStr);
  if (!m) return weekStr;
  const origWeek = Number.parseInt(m[1], 10);
  const deltaWeeks = origWeek - BASE_WEEK_NUM;
  return isoWeekLabel(addDaysISO(todayIso, deltaWeeks * 7));
}

export function evalDates(todayIso) {
  const shift = (origIso) => shiftFixtureDate(origIso, todayIso);
  const nextMon = nextMondayISO(todayIso);
  const nextWorkdays = [
    nextMon,
    addDaysISO(nextMon, 1),
    addDaysISO(nextMon, 2),
    addDaysISO(nextMon, 3),
    addDaysISO(nextMon, 4),
  ];
  return {
    today: todayIso,
    yesterday: addDaysISO(todayIso, -1),
    twoDaysAgo: addDaysISO(todayIso, -2),
    tomorrow: addDaysISO(todayIso, 1),
    dayAfterTomorrow: addDaysISO(todayIso, 2),
    nextMon: nextWorkdays[0],
    nextTue: nextWorkdays[1],
    nextWed: nextWorkdays[2],
    nextThu: nextWorkdays[3],
    nextFri: nextWorkdays[4],
    nextWorkdays,
    thisWeek: isoWeekLabel(todayIso),
    sevenDaysStart: addDaysISO(todayIso, -6),
    tenDayWindowStart: addDaysISO(todayIso, -14),
    tenDayWindowEnd: addDaysISO(todayIso, -5),
    fifteenDayStart: addDaysISO(todayIso, -14),
    dailyNotePath: `Daily/${todayIso}.md`,
    weeklyReviewPath: `Weekly/${isoWeekLabel(todayIso)}-校准复盘.md`,
    shift,
  };
}

function replaceDatesInText(text, todayIso) {
  const d = evalDates(todayIso);

  // 1. 先替换 `YYYY-MM-DD 周X` 形式，保证星期几也跟着更新
  let out = text.replace(
    /\b(2026-0[456]-\d{2})(\s+周[日一二三四五六])/g,
    (_, iso) => {
      const shifted = shiftFixtureDate(iso, todayIso);
      return `${shifted} ${cnWeekday(shifted)}`;
    },
  );

  // 2. 替换所有处于活动窗口内的 ISO 日期（含文件名双链 [[2026-05-15-...]]、frontmatter、任务日期）
  out = out.replace(/\b(2026-0[456]-\d{2})\b/g, (iso) => shiftFixtureDate(iso, todayIso));

  // 3. 替换 ISO 周编号 2026-W09..2026-W20
  out = out.replace(/\b(2026-W(?:09|1\d|20))\b/g, (wk) => shiftFixtureWeek(wk, todayIso));

  // 4. 替换零星中文日期（5 月 15 日 / 5 月 18 日 / 5 月 20 日）
  out = out
    .replaceAll("5 月 15 日", cnMonthDay(d.today))
    .replaceAll("5 月 18 日", cnMonthDay(d.nextMon))
    .replaceAll("5 月 20 日", cnMonthDay(d.nextWed));

  return out;
}

function collectMarkdownFiles(dir, relBase = "") {
  const files = [];
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectMarkdownFiles(full, rel));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      files.push(rel);
    }
  }
  return files;
}

export function shiftVaultDirectory(vaultDir, todayIso = localTodayISO()) {
  const root = path.resolve(vaultDir);
  const relFiles = collectMarkdownFiles(root);
  const staged = [];

  // 先读出全部目标内容和目标路径，避免原地重命名覆盖（如 Daily/2026-05-14 → Daily/2026-05-15）
  for (const rel of relFiles) {
    const srcFull = path.join(root, rel);
    const raw = fs.readFileSync(srcFull, "utf8");
    const nextRel = rel
      .replace(/\b(2026-0[456]-\d{2})\b/g, (iso) => shiftFixtureDate(iso, todayIso))
      .replace(/\b(2026-W(?:09|1\d|20))\b/g, (wk) => shiftFixtureWeek(wk, todayIso));
    const nextContent = replaceDatesInText(raw, todayIso);
    staged.push({ srcRel: rel, dstRel: nextRel, content: nextContent });
  }

  // 删除需要改名的旧文件
  const dstSet = new Set(staged.map((s) => s.dstRel));
  for (const item of staged) {
    if (item.srcRel !== item.dstRel && !dstSet.has(item.srcRel)) {
      fs.unlinkSync(path.join(root, item.srcRel));
    }
  }

  // 写入平移后的文件
  for (const item of staged) {
    const dstFull = path.join(root, item.dstRel);
    fs.mkdirSync(path.dirname(dstFull), { recursive: true });
    fs.writeFileSync(dstFull, item.content, "utf8");
  }

  // 清理残留的 eval-clock.json（如有）
  const legacyClock = path.join(root, ".obsidian", "eval-clock.json");
  if (fs.existsSync(legacyClock)) {
    fs.unlinkSync(legacyClock);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const vaultDir = process.argv[2] || ".";
  const todayIso = process.argv[3] || localTodayISO();
  shiftVaultDirectory(vaultDir, todayIso);
}
