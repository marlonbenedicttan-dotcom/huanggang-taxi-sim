import { chromium } from "playwright-core";
const browser = await chromium.launch({ channel: "chrome", headless: true });
let failed = 0;
for (const [w, h, label] of [[390, 844, "phone"], [1500, 950, "desktop"]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, isMobile: w < 820, hasTouch: w < 820 });
  await page.goto("http://localhost:8010/?t=40&play=0&tour=0", { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__sim?.scene.buf);
  const result = await page.evaluate(() => {
    const scene = window.__sim.scene;
    const cw = scene.canvas.width;
    const ch = scene.canvas.height;
    const drawnW = Math.round(scene.view.width * scene.dpr);
    const drawnH = Math.round(scene.view.height * scene.dpr);
    return {
      buffer: scene.view,
      cw,
      ch,
      scale: +scene.scale.toFixed(3),
      drawnW,
      drawnH,
      offX: scene.offX,
      offY: scene.offY,
      fillW: +(drawnW / cw).toFixed(3),
      fillH: +(drawnH / ch).toFixed(3),
      finite: [cw, ch, drawnW, drawnH, scene.scale].every(Number.isFinite),
      clippedLeft: scene.offX < 0,
      clippedTop: scene.offY < 0,
      clippedBottom: scene.offY + drawnH > ch + 1,
    };
  });
  const ok = result.finite && result.drawnW === result.cw && result.drawnH === result.ch &&
    !result.clippedLeft && !result.clippedTop && !result.clippedBottom;
  console.log(ok ? "PASS" : "FAIL", label, result);
  if (!ok) failed++;
  await page.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
