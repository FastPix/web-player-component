// End-to-end checks for demo/live-watermark.html against a real live stream.
//
//   node demo/live-watermark.test.mjs --playback-id=<id>               # all checks, 60 s soak
//   node demo/live-watermark.test.mjs --playback-id=<id> --soak=1800   # 30 min soak
//   node demo/live-watermark.test.mjs --playback-id=<id> --headed      # watch it run
//   node demo/live-watermark.test.mjs --playback-id=<id> --only=attacks,stop
//
// Uses the installed Google Chrome (channel "chrome") through playwright-core.
// Install once if it is not resolvable:  npm i -D playwright-core
// Exit code is non-zero when any check fails.
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));

function loadPlaywright() {
  const candidates = [
    "playwright-core",
    "playwright",
    path.resolve(here, "../../../freemium-player-web/html5-player-sdk/node_modules/playwright-core"),
  ];
  for (const c of candidates) {
    try {
      return require(c);
    } catch {}
  }
  console.error("playwright-core not found. Run: npm i -D playwright-core");
  process.exit(2);
}

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? true];
  })
);
const PLAYBACK_ID = args["playback-id"];
if (typeof PLAYBACK_ID !== "string" || !PLAYBACK_ID) {
  console.error("Pass a live stream's playback ID: --playback-id=<id>");
  process.exit(2);
}
const SOAK_S = Number(args.soak ?? 60);
const ONLY = args.only ? new Set(String(args.only).split(",")) : null;
const PAGE = pathToFileURL(path.join(here, "live-watermark.html")).href;

const { chromium } = loadPlaywright();
const results = [];
const record = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const browser = await chromium.launch({
  channel: "chrome",
  headless: !args.headed,
  args: ["--autoplay-policy=no-user-gesture-required"],
});

async function openPlayer({ mode = "composite", onTamper = "report" } = {}) {
  const context = await browser.newContext({ viewport: { width: 1100, height: 1200 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log(`      pageerror: ${e.message}`));
  await page.goto(PAGE);
  await page.evaluate(() => {
    window.__ev = [];
    for (const n of ["start", "tamper", "prevented", "blocked"]) {
      document.addEventListener(`fp:watermark:${n}`, (e) =>
        window.__ev.push({ n, ...e.detail, at: performance.now() })
      );
    }
  });
  await page.fill("input[name=playbackId]", PLAYBACK_ID);
  await page.selectOption("select[name=streamType]", "live-stream");
  await page.selectOption("select[name=mode]", mode);
  await page.selectOption("select[name=onTamper]", onTamper);
  await page.click("button[type=submit]");
  await page.waitForFunction(() => window.__ev.some((e) => e.n === "start"), null, { timeout: 30000 });
  await page.evaluate(() => {
    const v = document.querySelector("fastpix-player").shadowRoot.querySelector("video");
    v.muted = true;
    v.play().catch(() => {});
  });
  await page.waitForFunction(
    () => {
      const v = document.querySelector("fastpix-player")?.shadowRoot?.querySelector("video");
      return v && v.readyState >= 3 && v.currentTime > 1;
    },
    null,
    { timeout: 45000 }
  );
  return { context, page };
}

const videoState = (page) =>
  page.evaluate(() => {
    const v = document.querySelector("fastpix-player").shadowRoot.querySelector("video");
    const q = v.getVideoPlaybackQuality?.();
    return {
      t: v.currentTime,
      paused: v.paused,
      readyState: v.readyState,
      opacity: getComputedStyle(v).opacity,
      dropped: q?.droppedVideoFrames ?? 0,
      total: q?.totalVideoFrames ?? 0,
    };
  });
const events = (page, kinds = ["tamper", "blocked"]) =>
  page.evaluate((k) => window.__ev.filter((e) => k.includes(e.n)), kinds);

async function advancing(page, ms = 3000) {
  const a = await videoState(page);
  await page.waitForTimeout(ms);
  const b = await videoState(page);
  return b.t > a.t + ms / 2000;
}

const checks = {
  async playback() {
    const { context, page } = await openPlayer();
    const s = await videoState(page);
    record("live: composite hides the raw <video>", s.opacity === "0", `opacity ${s.opacity}`);
    record("live: playback advances", await advancing(page));
    const ev = await events(page);
    record("live: no tamper during startup", ev.length === 0, JSON.stringify(ev));
    await page.locator("#stage").screenshot({ path: path.join(here, "live-watermark.playing.png") });
    await context.close();
  },

  async fullscreen() {
    const { context, page } = await openPlayer();
    await page.evaluate(() => {
      const w = document.querySelector("fastpix-player").shadowRoot.querySelector("video").parentElement;
      return w.requestFullscreen();
    }).catch(() => {});
    await page.waitForTimeout(3000);
    const fs = await page.evaluate(() => Boolean(document.fullscreenElement));
    await page.evaluate(() => document.exitFullscreen?.().catch(() => {}));
    await page.waitForTimeout(2000);
    const ev = await events(page);
    record("fullscreen enter/exit: no tamper", ev.length === 0, `fullscreen=${fs} ${JSON.stringify(ev)}`);
    await context.close();
  },

  async resize() {
    const { context, page } = await openPlayer();
    for (const [w, h] of [[400, 800], [1400, 900], [800, 600], [1100, 1200]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(1200);
    }
    const ev = await events(page);
    record("viewport resizes: no tamper", ev.length === 0, JSON.stringify(ev));
    record("viewport resizes: playback still advances", await advancing(page));
    await context.close();
  },

  async network() {
    const { context, page } = await openPlayer();
    await context.setOffline(true);
    await page.waitForTimeout(15000);
    await context.setOffline(false);
    await page.evaluate(() => {
      const v = document.querySelector("fastpix-player").shadowRoot.querySelector("video");
      v.play().catch(() => {});
    });
    const recovered = await page
      .waitForFunction(
        (t0) => document.querySelector("fastpix-player").shadowRoot.querySelector("video").currentTime > t0 + 2,
        (await videoState(page)).t,
        { timeout: 45000 }
      )
      .then(() => true)
      .catch(() => false);
    const ev = await events(page);
    record("network drop 15 s: no tamper", ev.length === 0, JSON.stringify(ev));
    record("network drop 15 s: playback recovers", recovered);
    await context.close();
  },

  async overlay() {
    const { context, page } = await openPlayer({ mode: "overlay" });
    const s = await videoState(page);
    record("overlay: raw <video> stays visible", s.opacity === "1", `opacity ${s.opacity}`);
    record("overlay: playback advances", await advancing(page));
    const ev = await events(page);
    record("overlay: no tamper", ev.length === 0, JSON.stringify(ev));
    await context.close();
  },

  async attacks() {
    const { context, page } = await openPlayer({ onTamper: "report" });
    const expected = {
      hideMark: "mark_hidden",
      fadeMark: "mark_hidden",
      removeMark: "mark_removed",
      coverMark: "mark_covered",
      unhideVideo: "video_unhidden",
      hideFrame: "frame_hidden",
      patchFillText: "native_patched",
      changeText: "config_changed",
      captureStream: "capture_stream",
    };
    for (const [attack, reason] of Object.entries(expected)) {
      const before = await page.evaluate(() => window.__ev.length);
      await page.click(`button[data-attack=${attack}]`);
      await page.waitForTimeout(1200);
      const got = await page.evaluate((n) => window.__ev.slice(n).map((e) => e.reason), before);
      record(`attack ${attack} → ${reason}`, got.includes(reason), `got ${JSON.stringify(got)}`);
      if (attack === "coverMark") {
        await page.evaluate(() => {
          const w = document.querySelector("fastpix-player").shadowRoot.querySelector("video").parentElement;
          [...w.children].filter((d) => d.style.zIndex === "2147483647").forEach((d) => d.remove());
        });
      }
      await page.waitForTimeout(800);
    }
    const pip = await page.evaluate(() =>
      document
        .querySelector("fastpix-player")
        .shadowRoot.querySelector("video")
        .requestPictureInPicture()
        .then(() => "entered", (e) => e.name)
    );
    record("attack pip → refused", pip !== "entered", pip);
    record("attacks healed: playback still advances", await advancing(page));
    await context.close();
  },

  async stop() {
    const { context, page } = await openPlayer({ onTamper: "stop" });
    await page.click("button[data-attack=hideMark]");
    await page.waitForTimeout(1500);
    await page.evaluate(() =>
      document.querySelector("fastpix-player").shadowRoot.querySelector("video").play().catch(() => {})
    );
    await page.waitForTimeout(1000);
    const blocked = (await events(page, ["blocked"])).length === 1;
    const s = await videoState(page);
    record("stop policy: blocked event", blocked);
    record("stop policy: play() after block stays paused", s.paused);
    record("stop policy: no further playback", !(await advancing(page)));
    await page.locator("#stage").screenshot({ path: path.join(here, "live-watermark.blocked.png") });
    await context.close();
  },

  async soak() {
    const { context, page } = await openPlayer();
    const start = await videoState(page);
    const step = 15;
    for (let s = 0; s < SOAK_S; s += step) {
      await page.waitForTimeout(Math.min(step, SOAK_S - s) * 1000);
      const ev = await events(page);
      if (ev.length) break;
    }
    const end = await videoState(page);
    const ev = await events(page);
    const frames = end.total - start.total;
    const dropped = end.dropped - start.dropped;
    const dropPct = frames ? ((dropped / frames) * 100).toFixed(2) : "n/a";
    record(`soak ${SOAK_S}s: no tamper`, ev.length === 0, JSON.stringify(ev));
    record(`soak ${SOAK_S}s: playback advanced`, end.t - start.t > SOAK_S * 0.8, `${(end.t - start.t).toFixed(1)}s played`);
    record(`soak ${SOAK_S}s: dropped frames under 2%`, frames > 0 && dropped / frames < 0.02, `${dropped}/${frames} (${dropPct}%)`);
    await context.close();
  },
};

for (const [name, run] of Object.entries(checks)) {
  if (ONLY && !ONLY.has(name)) continue;
  console.log(`\n▶ ${name}`);
  try {
    await run();
  } catch (e) {
    record(`${name}: ran to completion`, false, e.message.split("\n")[0]);
  }
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
