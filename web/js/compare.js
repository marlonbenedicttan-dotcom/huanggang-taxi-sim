const DISPLAY_KEYS = new Set(["highQuality"]);

export function stableSerialize(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(",")}]`;
  return `{${Object.keys(value).sort().map((key) =>
    `${JSON.stringify(key)}:${stableSerialize(value[key])}`).join(",")}}`;
}

export function runKey(config, seed) {
  return stableSerialize({ config, seed });
}

export function pairedSeeds(baseSeed, count) {
  return Array.from({ length: count }, (_, index) => Number(baseSeed) + index);
}

function formatControl(item, value) {
  if (item.type === "toggle" || typeof value === "boolean") return value ? "on" : "off";
  const number = Number(value);
  if (item.pct) return `${Math.round(number * 100)}%`;
  if (item.int) return String(Math.round(number));
  if (item.zeroLabel && number === 0) return item.zeroLabel;
  const digits = Number(item.step) < 1 ? 2 : 0;
  return `${number.toFixed(digits)}${item.unit ? ` ${item.unit}` : ""}`;
}

const POLICY_ONLY = [
  { key: "pooledStands", label: "Pooled bays", type: "toggle" },
];

export function buildDiffRegistry(groups, presets = {}, cards = []) {
  const controls = groups.flatMap((group) => group.items);
  const registry = new Map();
  for (const item of [...controls, ...POLICY_ONLY]) {
    if (!DISPLAY_KEYS.has(item.key)) registry.set(item.key, item);
  }
  const patchedKeys = new Set([
    ...Object.values(presets).flatMap((preset) => Object.keys(preset)),
    ...cards.flatMap((card) => [...Object.keys(card.on || {}), ...Object.keys(card.off || {})]),
  ]);
  const missing = [...patchedKeys].filter((key) => !DISPLAY_KEYS.has(key) && !registry.has(key));
  if (missing.length) throw new Error(`Missing comparison diff metadata: ${missing.join(", ")}`);
  return registry;
}

export function scenarioDifferences(today, proposal, registry) {
  const differences = [];
  for (const [key, item] of registry) {
    const a = today[key];
    const b = proposal[key];
    if (a === undefined || b === undefined || String(a) === String(b)) continue;
    differences.push({
      key,
      label: item.label,
      a,
      b,
      from: formatControl(item, a),
      to: formatControl(item, b),
    });
  }
  return differences;
}

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function pairedCriticalValue(n) {
  const table = [0, 0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306,
    2.262, 2.228, 2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101,
    2.093, 2.086, 2.080, 2.074, 2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045];
  return table[n] || 1.96;
}

export function summarizeComparison(runsA, runsB) {
  const n = Math.min(runsA.length, runsB.length);
  if (!n) throw new Error("Comparison needs at least one paired run");
  const A = runsA.slice(0, n);
  const B = runsB.slice(0, n);
  const metric = (runs, key) => mean(runs.map((run) => run[key]));
  const aWait = A.map((run) => run.waitMeanInclAbandon);
  const bWait = B.map((run) => run.waitMeanInclAbandon);
  const changes = bWait.map((value, index) => value - aWait[index]);
  const waitA = mean(aWait);
  const waitB = mean(bWait);
  const waitChange = mean(changes);
  let ci95 = null;
  if (n > 1) {
    const variance = changes.reduce((sum, value) => sum + (value - waitChange) ** 2, 0) / (n - 1);
    ci95 = pairedCriticalValue(n) * Math.sqrt(variance / n);
  }
  return {
    n,
    a: {
      wait: waitA,
      p90: metric(A, "waitP90"),
      abandon: metric(A, "abandonRatePct"),
      queue: metric(A, "queueAvg"),
    },
    b: {
      wait: waitB,
      p90: metric(B, "waitP90"),
      abandon: metric(B, "abandonRatePct"),
      queue: metric(B, "queueAvg"),
    },
    waitChange,
    waitChangePct: waitA ? (waitChange / waitA) * 100 : 0,
    ci95,
    significant: ci95 !== null && Math.abs(waitChange) > ci95,
    seeds: A.map((run, index) => run.seed ?? B[index].seed ?? null),
  };
}
