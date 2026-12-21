import { chromium } from "playwright-core";

const base = process.env.BASE_URL || "http://localhost:8010/";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const checks = [];
const check = (name, ok, detail = "") => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  ${detail}` : ""}`);
};

const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});

await page.goto(`${base}?preset=baseline&t=40&play=0&tour=0`, { waitUntil: "networkidle" });
await page.waitForFunction(() => window.__sim?.state.frames.length > 0);

await page.click("#cmpBtn");
await page.waitForFunction(() => /ticket/i.test(document.querySelector("#cmpDiff")?.textContent || ""));
await page.waitForFunction(() => !/Running .* paired trials/.test(document.querySelector("#cmpVerdict")?.textContent || ""));
const recommended = await page.evaluate(() => ({
  values: { ...window.__sim.state.values },
  diff: document.querySelector("#cmpDiff")?.textContent || "",
  active: document.querySelector("[data-preset].active")?.dataset.preset || null,
}));
check(
  "unchanged Today opens Recommended with complete policy diffs",
  recommended.active === "recommended" &&
    recommended.values.ticketDelayMin === 1.5 &&
    recommended.values.returnPickup === 0.8 &&
    /ticket/i.test(recommended.diff) &&
    /drop-off|return/i.test(recommended.diff) &&
    !/identical model settings/i.test(recommended.diff),
  `preset=${recommended.active}; ${recommended.diff.replace(/\s+/g, " ").trim()}`
);

await page.evaluate(() => window.__sim.setCompare(false));
await page.click("[data-preset=baseline]");
await page.evaluate(() => {
  const input = document.querySelector("#c-paxPerHour");
  input.value = "650";
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
await page.waitForTimeout(500);
await page.evaluate(() => window.__sim.setCompare(true));
await page.waitForTimeout(100);
const factory = await page.evaluate(() => {
  const run = window.__sim.state.runA;
  return {
    config: run?.config || null,
    proposalDemand: window.__sim.state.values.paxPerHour,
  };
});
check(
  "Today is the immutable factory baseline",
  factory.config?.paxPerHour === 550 &&
    factory.config?.ticketDelayMin === 8 &&
    factory.config?.returnPickup === 0.4 &&
    factory.proposalDemand === 650,
  factory.config ? `Today demand=${factory.config.paxPerHour}; proposal=${factory.proposalDemand}` : "runA.config missing"
);

const firstKey = await page.evaluate(() => window.__sim.state.runA?.key || null);
await page.evaluate(() => {
  const input = document.querySelector("#c-paxPerHour");
  input.value = "700";
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
await page.waitForTimeout(500);
const proposalEdit = await page.evaluate(() => ({
  key: window.__sim.state.runA?.key || null,
  config: window.__sim.state.runA?.config || null,
}));
await page.click("#seedBtn");
await page.waitForTimeout(150);
const seedEdit = await page.evaluate(() => ({
  key: window.__sim.state.runA?.key || null,
  seed: window.__sim.state.seed,
  runSeed: window.__sim.state.runA?.seed,
  config: window.__sim.state.runA?.config || null,
}));
await page.selectOption("#windowSel", "1");
await page.waitForTimeout(150);
const windowEdit = await page.evaluate(() => ({
  key: window.__sim.state.runA?.key || null,
  from: window.__sim.state.runA?.config?.anim?.from,
}));
check(
  "Today cache uses the full factory configuration, seed, and animation bounds",
  proposalEdit.key === firstKey &&
    proposalEdit.config?.paxPerHour === 550 &&
    seedEdit.key !== proposalEdit.key &&
    seedEdit.runSeed === seedEdit.seed &&
    seedEdit.config?.paxPerHour === 550 &&
    seedEdit.config?.ticketDelayMin === 8 &&
    windowEdit.key !== seedEdit.key &&
    windowEdit.from === 0,
  `proposal edit kept cache; seed and window invalidated it`
);

const cameraSupported = await page.evaluate(() => {
  const sim = window.__sim;
  const a = sim.scene;
  const b = sim.getSceneB();
  if (!a?.getCamera || !a?.setCamera || !b?.getCamera) return false;
  a.setCamera({ cx: 29, cz: 13, zoom: 1.7 });
  return true;
});
await page.waitForTimeout(120);
const cameras = await page.evaluate((supported) => ({
  supported,
  a: window.__sim.scene.getCamera?.(),
  b: window.__sim.getSceneB()?.getCamera?.(),
}), cameraSupported);
check(
  "comparison synchronizes real world-space cameras",
  cameras.supported &&
    ["cx", "cz", "zoom"].every((key) => Math.abs(cameras.a[key] - cameras.b[key]) < 1e-6),
  cameras.supported ? JSON.stringify(cameras) : "CameraPose API missing"
);

await page.waitForFunction(() => /10 seeds/.test(document.querySelector("#cmpVerdict")?.textContent || ""));
const sceneFacts = await page.evaluate(() => ({
  people: window.__sim.scene.people.size,
  taxis: window.__sim.scene.taxis.size,
  labels: document.querySelectorAll("#zoneLabels .zone-label").length,
  bays: window.__sim.scene.bays.length,
  expectedBays: Object.values(window.__sim.state.runA.meta.stands).reduce((sum, value) => sum + value, 0),
  trials: document.querySelector("#trialsSel").value,
  verdict: document.querySelector("#cmpVerdict").textContent,
}));
check(
  "vector scene exposes live entities, labels, actual stands, and paired trials",
  sceneFacts.people > 0 && sceneFacts.taxis > 0 && sceneFacts.labels === 4 &&
    sceneFacts.bays === sceneFacts.expectedBays && sceneFacts.trials === "10" &&
    /10 seeds/.test(sceneFacts.verdict),
  JSON.stringify(sceneFacts)
);

await page.click("#zoneLabels .zone-label");
const inspector = await page.evaluate(() => ({
  visible: !document.querySelector("#inspector").hidden,
  title: document.querySelector("#inspectorTitle").textContent,
  mobile: document.querySelector("#resultsInspector").textContent,
}));
check("scene selection produces visible evidence", inspector.visible && inspector.title.length > 3 && inspector.mobile.includes("visual heuristic"), inspector.title);

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(150);
await page.click("#showTodayBtn");
const todayVisible = await page.evaluate(() => ({
  swap: !document.querySelector("#compareSwap").hidden,
  proposalHidden: document.querySelector("#scene").hidden,
  todayHidden: document.querySelector("#sceneB").hidden,
}));
check("phone comparison swaps to one Today scene", todayVisible.swap && todayVisible.proposalHidden && !todayVisible.todayHidden, JSON.stringify(todayVisible));
await page.click("#showProposalBtn");
await page.evaluate(() => window.__sim.setCompare(false));
await page.click("#adjustBtn");
await page.click("#inputsTab");
const inputView = await page.evaluate(() => ({
  selected: document.querySelector("#inputsTab").getAttribute("aria-selected"),
  controlsVisible: document.querySelector("#inputView").getBoundingClientRect().height > 0,
  policiesHidden: document.querySelector("#policyView").hidden,
}));
check("mobile Inputs tab preserves the real controls", inputView.selected === "true" && inputView.controlsVisible && inputView.policiesHidden, JSON.stringify(inputView));
await page.focus("#inputsTab");
await page.keyboard.press("ArrowRight");
const resultView = await page.evaluate(() => ({
  selected: document.querySelector("#resultsTab").getAttribute("aria-selected"),
  metrics: document.querySelectorAll("#detailMetrics .detail-metric").length,
  scroll: document.querySelector("#panelScroll").scrollTop,
}));
check("mobile tabs support keyboard navigation and detailed results", resultView.selected === "true" && resultView.metrics === 5 && resultView.scroll === 0, JSON.stringify(resultView));
await page.click("#policiesTab");
await page.screenshot({ path: ".audit/final-mobile-policies.png" });

const sizes = [[1440, 1000], [1280, 800], [821, 900], [820, 900], [430, 932], [390, 844], [360, 800], [360, 740], [320, 568]];
for (const [width, height] of sizes) {
  const mobile = width <= 820;
  const p = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
  p.on("pageerror", (error) => errors.push(`${width}x${height}: ${error.message}`));
  await p.goto(`${base}?preset=baseline&t=40&play=0&tour=0`, { waitUntil: "networkidle" });
  await p.waitForFunction(() => window.__sim?.state.frames.length);
  await p.evaluate(() => window.__sim.settle(1));
  const layout = await p.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - innerWidth,
    canvas: document.querySelector("#scene").getBoundingClientRect().width,
    action: (innerWidth <= 820 ? document.querySelector("#adjustBtn") : document.querySelector("#runBtn")).getBoundingClientRect().toJSON(),
    smallTargets: [...document.querySelectorAll("#helpBtn,#playBtn,#camIn,#camOut,#camReset,#adjustBtn,#mobileCompareBtn,#mobileRecommendedBtn")]
      .filter((el) => el.getClientRects().length && !el.hidden)
      .map((el) => ({ id: el.id, w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height }))
      .filter((rect) => rect.w < 44 || rect.h < 44),
  }));
  check(
    `layout ${width}x${height} keeps the scene and primary action accessible`,
    layout.overflow <= 0 && layout.canvas > 250 && layout.action.width > 0 && layout.action.bottom <= height &&
      (!mobile || layout.smallTargets.length === 0),
    JSON.stringify(layout)
  );
  if ([[1440, 1000], [1280, 800], [390, 844], [360, 800]].some(([w, h]) => w === width && h === height)) {
    await p.screenshot({ path: `.audit/final-${width}x${height}.png` });
  }
  if (width === 390) {
    const first = await p.locator("#scene").screenshot();
    await p.evaluate(() => window.__sim.settle(2));
    const second = await p.locator("#scene").screenshot();
    check("reduced motion keeps a paused scene static", first.equals(second), `${first.length} and ${second.length} bytes`);
    await p.click("#helpBtn");
    await p.keyboard.press("Tab");
    const trapped = await p.evaluate(() => document.querySelector("#helpModal").contains(document.activeElement));
    await p.keyboard.press("Escape");
    const restored = await p.evaluate(() => document.activeElement.id);
    check("guide contains focus and restores its opener", trapped && restored === "helpBtn", `focus=${restored}`);
  }
  await p.close();
}

check("focused browser run has no errors", errors.length === 0, errors.join(" | ") || "clean");
await browser.close();

const failed = checks.filter((item) => !item.ok).length;
console.log(`\n${failed ? `${failed} CHECK(S) FAILED` : "ALL FOCUSED REDESIGN CHECKS PASSED"}`);
process.exit(failed ? 1 : 0);
