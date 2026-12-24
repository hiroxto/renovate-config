// 変更前後のdefault.jsonをRenovate本体の判定処理に渡し、除外期間だけ更新が止まることを確認する。
// 使い方: node verify-schedule.mjs <開始日> <終了日> [比較元のGit参照]
// 日付は日本時間のYYYY-MM-DD形式で指定する。比較元の既定値はorigin/master。

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { DateTime, Settings } from "luxon";
import { resolveConfigPresets } from "renovate/dist/config/presets/index.js";
import { init as initLogger } from "renovate/dist/logger/index.js";
import {
  hasValidSchedule,
  isScheduledNow,
} from "renovate/dist/workers/repository/update/branch/schedule.js";

const TIMEZONE = "Asia/Tokyo";
const CONFIG_FILE = "default.json";
const STEP_MINUTES = 30;

const [startArg, endArg, baseRef = "origin/master"] = process.argv.slice(2);

function parseDate(value) {
  const date = DateTime.fromFormat(value ?? "", "yyyy-MM-dd", {
    zone: TIMEZONE,
  });
  if (!date.isValid) {
    console.error(
      "使い方: node verify-schedule.mjs <開始日 YYYY-MM-DD> <終了日 YYYY-MM-DD> [比較元のGit参照]",
    );
    process.exit(2);
  }
  return date;
}

const start = parseDate(startArg);
const endExclusive = parseDate(endArg).plus({ days: 1 });
if (endExclusive <= start) {
  console.error("終了日は開始日以降にしてください。");
  process.exit(2);
}

// 設定内のすべてのscheduleを、設定上の位置をキーにして集める。
function collectSchedules(node, path = "", found = new Map()) {
  if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      const childPath = path ? `${path}.${key}` : key;
      if (key === "schedule") {
        found.set(childPath, value);
      } else {
        collectSchedules(value, childPath, found);
      }
    }
  }
  return found;
}

function withoutKeys(node, keys) {
  if (Array.isArray(node)) {
    return node.map((item) => withoutKeys(item, keys));
  }
  if (node && typeof node === "object") {
    return Object.fromEntries(
      Object.entries(node)
        .filter(([key]) => !keys.includes(key))
        .map(([key, value]) => [key, withoutKeys(value, keys)]),
    );
  }
  return node;
}

// schedule:dailyのような標準プリセットの中のscheduleも比較できるように、extendsを展開する。
async function resolve(raw) {
  const { config } = await resolveConfigPresets(structuredClone(raw));
  return config;
}

await initLogger();

const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
  encoding: "utf8",
}).trim();
const beforeRaw = JSON.parse(
  execFileSync("git", ["show", `${baseRef}:${CONFIG_FILE}`], {
    cwd: root,
    encoding: "utf8",
  }),
);
const afterRaw = JSON.parse(readFileSync(`${root}/${CONFIG_FILE}`, "utf8"));
const before = await resolve(beforeRaw);
const after = await resolve(afterRaw);
const beforeSchedules = collectSchedules(before);
const afterSchedules = collectSchedules(after);

const errors = [];

// extendsの展開で標準プリセットのdescriptionが混ざるため、descriptionは展開前の設定で比較する。
const descriptionOf = (node) =>
  withoutKeys(node, ["schedule", "extends", "enabled"]);
if (!isDeepStrictEqual(descriptionOf(beforeRaw), descriptionOf(afterRaw))) {
  errors.push("scheduleとextends以外の項目が変更されている");
}
const ignored = ["schedule", "description"];
if (
  !isDeepStrictEqual(withoutKeys(before, ignored), withoutKeys(after, ignored))
) {
  errors.push("展開後の設定で、schedule以外の値が変わっている");
}
if (
  !isDeepStrictEqual([...beforeSchedules.keys()], [...afterSchedules.keys()])
) {
  errors.push("scheduleを指定している箇所が変更前と一致しない");
}

const cache = new Map();
function isScheduledAt(schedule, time) {
  const key = `${JSON.stringify(schedule)} ${time.toMillis()}`;
  if (!cache.has(key)) {
    Settings.now = () => time.toMillis();
    cache.set(key, isScheduledNow({ schedule, timezone: TIMEZONE }));
  }
  return cache.get(key);
}

// 前後35日で月ごとの条件も含めた期間外の動作を、翌年の同じ範囲で年の指定漏れを確認する。
const windows = [0, 1].map((years) => ({
  from: start.minus({ days: 35 }).plus({ years }),
  to: endExclusive.plus({ days: 35 }).plus({ years }),
}));
const times = windows.flatMap(({ from, to }) => {
  const result = [];
  for (
    let time = from;
    time < to;
    time = time.plus({ minutes: STEP_MINUTES })
  ) {
    result.push(time);
  }
  return result;
});

// 標準プリセットにも、isVulnerabilityAlertを指定した脆弱性対応のルールがある。
function isForVulnerability(path) {
  if (path === "vulnerabilityAlerts.schedule") return true;
  const index = path.match(/^packageRules\.(\d+)\.schedule$/)?.[1];
  return (
    index !== undefined &&
    after.packageRules[index].isVulnerabilityAlert === true
  );
}

for (const [path, schedule] of afterSchedules) {
  const [valid, message] = hasValidSchedule(schedule);
  if (!valid) {
    errors.push(`${path}: ${message}`);
    continue;
  }
  const original = beforeSchedules.get(path);
  if (!original) continue;

  const alwaysOn = isForVulnerability(path);
  if (alwaysOn && !isDeepStrictEqual(schedule, original)) {
    errors.push(`${path}: 脆弱性対応のscheduleが変更されている`);
  }

  let stopped = 0;
  const mismatches = [];
  for (const time of times) {
    const inPeriod = time >= start && time < endExclusive;
    const originalResult = isScheduledAt(original, time);
    const expected = inPeriod && !alwaysOn ? false : originalResult;
    if (isScheduledAt(schedule, time) !== expected) mismatches.push(time);
    else if (originalResult && !expected) stopped += 1;
  }

  if (mismatches.length > 0) {
    errors.push(
      `${path}: ${mismatches.length}件の日時で判定が想定と異なる（最初の日時: ${mismatches[0].toFormat("yyyy-MM-dd HH:mm")}）`,
    );
  } else {
    const result = alwaysOn
      ? "脆弱性対応のため変更なし"
      : `除外により${(stopped * STEP_MINUTES) / 60}時間分の実行が止まる`;
    console.log(`OK ${path}: ${result}`);
  }
}

for (const { from, to } of windows) {
  console.log(
    `確認した日時: ${from.toFormat("yyyy-MM-dd")}から${to.minus({ days: 1 }).toFormat("yyyy-MM-dd")}まで${STEP_MINUTES}分間隔`,
  );
}
if (errors.length > 0) {
  for (const error of errors) console.error(`NG ${error}`);
  process.exit(1);
}
console.log("すべての確認に成功した");
