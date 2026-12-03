// Regenerates the homepage Lab previews in quartz/static/home/:
//   <key>-<theme>.jpg   still, one per theme the page supports (else <key>.jpg)
//   <key>-<theme>.mp4   looping preview for the featured pieces
//
// Usage:  node scripts/capture-home-previews.mjs [lang] [key ...]
//   lang  en (default) or zh — match the homepage's language
// Needs:  playwright, ffmpeg, and the site's static dir served at :8765
//         (cd quartz && python3 -m http.server 8765)
// THREE_LOCAL=/path/to/three.min.js serves three.js locally if cdnjs is blocked.
import { chromium } from "playwright"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

const OUT = path.resolve("quartz/static/home")
const BASE = "http://localhost:8765/static/"
const VIEW = { width: 1200, height: 750 }
const LOOP = 9
const args = process.argv.slice(2)
const LANG = ["en", "zh"].includes(args[0]) ? args.shift() : "en"

const wait = (pg, ms) => pg.waitForTimeout(ms)
const click = async (pg, sel) => {
  const el = pg.locator(sel).first()
  if (await el.count()) await el.click({ force: true }).catch(() => {})
}
// Sweep a range input and fire its input events, as a hand on the slider would.
const sweep = async (pg, sel, from, to, ms) => {
  const steps = Math.round(ms / 80)
  for (let i = 0; i <= steps; i++) {
    const v = from + ((to - from) * i) / steps
    await pg
      .locator(sel)
      .first()
      .evaluate((el, v) => {
        el.value = String(v)
        el.dispatchEvent(new Event("input", { bubbles: true }))
        el.dispatchEvent(new Event("change", { bubbles: true }))
      }, v)
      .catch(() => {})
    await wait(pg, 80)
  }
}
// Same, in fractions of the slider's own min..max, so it works on any scale.
const sweepFrac = async (pg, sel, from, to, ms) => {
  const r = await pg
    .locator(sel)
    .first()
    .evaluate((el) => [Number(el.min || 0), Number(el.max || 100)])
    .catch(() => [0, 100])
  return sweep(pg, sel, r[0] + (r[1] - r[0]) * from, r[0] + (r[1] - r[0]) * to, ms)
}
const orbit = async (pg, sel, dx, ms) => {
  const box = await pg.locator(sel).first().boundingBox()
  if (!box) return wait(pg, ms)
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  await pg.mouse.move(x, y)
  await pg.mouse.down()
  const steps = Math.round(ms / 50)
  for (let i = 1; i <= steps; i++) {
    await pg.mouse.move(x + (dx * i) / steps, y + Math.sin((i / steps) * Math.PI) * 30)
    await wait(pg, 50)
  }
  await pg.mouse.up()
}
const biLang = (pg) => click(pg, `label[for="tg-lang-${LANG}"]`)

// themed: the page follows light/dark, so it gets one capture per theme.
// film: scripted interaction for the looping preview; ends where it began.
const PAGES = {
  ble: {
    // ?shot=1 hides the page's overlays; view + clip frame the 3D stage alone at ~16:10.
    url: "bluetooth-le.html?shot=1",
    view: { width: 1400, height: 1250 },
    clip: "#stage",
    // The page takes the earbud apart on its own; wait for that to finish.
    settle: 6000,
    film: async (pg) => {
      await orbit(pg, "#gl", 240, 2000)
      await orbit(pg, "#gl", -240, 1600)
      await sweep(pg, "#sX", 100, 0, 2000)
      await sweep(pg, "#sX", 0, 100, 2400)
    },
  },
  radio: {
    url: "radio-3d.html",
    setup: (pg) => click(pg, `#lang-${LANG}`),
    film: async (pg) => {
      // Open on the default view (the house) before the frequency moves.
      await wait(pg, 2500)
      await sweepFrac(pg, 'input[type="range"]', 0.5, 0.9, 2200)
      await sweepFrac(pg, 'input[type="range"]', 0.9, 0.15, 3000)
      await sweepFrac(pg, 'input[type="range"]', 0.15, 0.5, 2000)
    },
  },
  starmap: {
    url: "wireless-soc-spec-map.html",
    init: `try { localStorage.setItem("specmap-lang", "${LANG}") } catch (e) {}`,
    // The layout animates in and then auto-rotates on its own: let it settle,
    // then just watch.
    settle: 9000,
    film: (pg) => wait(pg, 8000),
  },
  chain: {
    url: "semis/value-chain-map.html",
    themed: true,
    setup: biLang,
    film: async (pg) => {
      for (const r of ["us", "tw", "cn", "kr", "jp", "eu", "all"]) {
        await click(pg, `label[for="r-${r}"]`)
        await wait(pg, 1100)
      }
    },
  },
  timeline: { url: "semis/timeline.html", themed: true, setup: biLang },
  primer: { url: "wireless-chip-primer.html" },
  "getty-center": { url: "getty/center-guide.html" },
  "getty-villa": { url: "getty/villa-guide.html" },
  italia: { url: "italia-politica.html" },
  medici: { url: "medici-guide.html" },
  recsys: { url: "recsys-roadmap.html" },
}

const keys = args.length ? args : Object.keys(PAGES)
const browser = await chromium.launch({
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
  ],
})

async function open(theme, video, view = VIEW) {
  const ctx = await browser.newContext({
    viewport: view,
    deviceScaleFactor: 1,
    colorScheme: theme,
    ...(video ? { recordVideo: { dir: video, size: view } } : {}),
  })
  if (process.env.THREE_LOCAL) {
    const body = fs.readFileSync(process.env.THREE_LOCAL)
    await ctx.route("**/three.min.js", (r) =>
      r.fulfill({ body, contentType: "application/javascript" }),
    )
  }
  return ctx
}

for (const key of keys) {
  const p = PAGES[key]
  for (const theme of p.themed ? ["dark", "light"] : ["dark"]) {
    const name = p.themed ? `${key}-${theme}` : key
    const tmp = fs.mkdtempSync("/tmp/home-prev-")
    const ctx = await open(theme, p.film ? tmp : null, p.view)
    if (p.init) await ctx.addInitScript(p.init)
    const pg = await ctx.newPage()
    const t0 = Date.now()
    await pg.goto(BASE + p.url, { waitUntil: "load" })
    await wait(pg, 2500)
    if (p.setup) await p.setup(pg)
    await wait(pg, p.settle ?? 1500)
    const box = p.clip ? await pg.locator(p.clip).first().boundingBox() : null
    const clip = box && {
      x: Math.round(box.x),
      y: Math.round(box.y),
      width: Math.floor(box.width / 2) * 2,
      height: Math.floor(box.height / 2) * 2,
    }
    await pg.screenshot({
      path: `${OUT}/${name}.jpg`,
      type: "jpeg",
      quality: 80,
      ...(clip ? { clip } : {}),
    })
    if (p.film) {
      const start = (Date.now() - t0) / 1000
      await p.film(pg)
      await wait(pg, 600)
      const len = (Date.now() - t0) / 1000 - start
      const raw = await pg.video().path()
      await ctx.close()
      execFileSync("ffmpeg", [
        "-y",
        "-loglevel",
        "error",
        "-ss",
        start.toFixed(2),
        "-t",
        len.toFixed(2),
        "-i",
        raw,
        // Software-rendered 3D films slowly; retime every loop to about LOOP seconds.
        "-vf",
        `${clip ? `crop=${clip.width}:${clip.height}:${clip.x}:${clip.y},` : ""}setpts=PTS/${Math.max(1, len / LOOP).toFixed(3)},scale=960:-2,fps=15`,
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "slow",
        "-crf",
        "31",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        `${OUT}/${name}.mp4`,
      ])
    } else await ctx.close()
    fs.rmSync(tmp, { recursive: true, force: true })
    console.log("captured", name)
  }
}
await browser.close()
