// Pockéd Home Screen widget for Scriptable (free on the App Store).
// Shows what is left in each budget this period. Made in Pockéd › Settings › Home Screen widget:
// the key below can only read, and you can turn it off there at any time.
const API = "__API__"
const ANON = "__ANON__"
const KEY = "__KEY__"
const APP = "__APP__"

const c = (light, dark) => Color.dynamic(new Color(light), new Color(dark))
const BG = c("#FFFFFF", "#1A1A18")
const INK = c("#161616", "#F2F2EF")
const MUTED = c("#6F6F69", "#A5A59E")
const TRACK = c("#EDEDE8", "#2D2D2A")
const LIME = new Color("#A3D14A")
const LIME_TEXT = c("#4F7A19", "#B9E070")
const RED = c("#C62F35", "#FF7A7E")

const pad = (n) => String(n).padStart(2, "0")
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const rp = (n) => (n < 0 ? "−" : "") + "Rp " + new Intl.NumberFormat("id-ID").format(Math.abs(n))
function short(n) {
  const a = Math.abs(n), sign = n < 0 ? "−" : ""
  if (a >= 1e9) return `${sign}Rp ${(a / 1e9).toFixed(1).replace(".", ",").replace(",0", "")} M`
  if (a >= 1e6) return `${sign}Rp ${(a / 1e6).toFixed(1).replace(".", ",").replace(",0", "")} jt`
  if (a >= 1e3) return `${sign}Rp ${Math.round(a / 1e3)} rb`
  return `${sign}Rp ${a}`
}
const until = (end) => new Date(end + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })

async function load() {
  const fm = FileManager.local()
  const cache = fm.joinPath(fm.cacheDirectory(), "pocked-widget.json")
  try {
    const r = new Request(API)
    r.method = "POST"
    r.timeoutInterval = 15
    r.headers = { apikey: ANON, Authorization: `Bearer ${ANON}`, "Content-Type": "application/json" }
    r.body = JSON.stringify({ key: KEY, today: ymd(new Date()) })
    const j = await r.loadJSON()
    if (r.response.statusCode === 403 || r.response.statusCode === 401) return { error: "This widget key was turned off. Make a new one in Pockéd › Settings." }
    if (r.response.statusCode >= 300 || !j || !Array.isArray(j.budgets)) throw new Error("Could not load")
    fm.writeString(cache, JSON.stringify({ at: Date.now(), data: j }))
    return { data: j }
  } catch (e) {
    if (fm.fileExists(cache)) {
      const saved = JSON.parse(fm.readString(cache))
      return { data: saved.data, staleSince: new Date(saved.at) }
    }
    return { error: "Pockéd is out of reach. It will try again soon." }
  }
}

// A thin rounded bar: the spent share of what was available, red once overspent.
function bar(b, width) {
  const h = 5, ctx = new DrawContext()
  ctx.size = new Size(width, h)
  ctx.opaque = false
  ctx.respectScreenScale = true
  const path = (w) => { const p = new Path(); p.addRoundedRect(new Rect(0, 0, w, h), h / 2, h / 2); return p }
  ctx.addPath(path(width)); ctx.setFillColor(TRACK); ctx.fillPath()
  const share = b.available > 0 ? Math.min(1, Math.max(0, b.spent / b.available)) : b.spent > 0 ? 1 : 0
  if (share > 0) { ctx.addPath(path(Math.max(h, width * share))); ctx.setFillColor(b.remaining < 0 ? RED : LIME); ctx.fillPath() }
  return ctx.getImage()
}

function text(stack, s, size, weight, color, lines = 1) {
  const t = stack.addText(s)
  t.font = weight === "bold" ? Font.boldSystemFont(size) : weight === "semibold" ? Font.semiboldSystemFont(size) : Font.systemFont(size)
  t.textColor = color
  t.lineLimit = lines
  return t
}

function header(w, data, staleSince) {
  const row = w.addStack()
  row.centerAlignContent()
  text(row, "Pockéd", 13, "bold", INK)
  row.addSpacer()
  const end = data.budgets.find((b) => b.kind === "budget")?.period_end
  const note = staleSince ? `as of ${staleSince.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : end ? `until ${until(end)}` : ""
  text(row, note, 11, "regular", MUTED)
}

function budgetRow(w, b, width) {
  const row = w.addStack()
  row.layoutVertically()
  const top = row.addStack()
  top.centerAlignContent()
  const name = text(top, b.name, 13, "semibold", INK)
  name.minimumScaleFactor = 0.8
  top.addSpacer(6)
  text(top, rp(b.remaining), 13, "semibold", b.remaining < 0 ? RED : INK)
  row.addSpacer(4)
  const img = row.addImage(bar(b, width))
  img.imageSize = new Size(width, 5)
}

function goalRow(w, b, width) {
  const row = w.addStack()
  row.centerAlignContent()
  text(row, b.name, 12, "semibold", INK)
  row.addSpacer()
  const pct = b.goal_amount ? Math.max(0, Math.min(100, Math.floor((b.remaining / b.goal_amount) * 100))) : 0
  text(row, `${short(b.remaining)} · ${pct}%`, 12, "regular", LIME_TEXT)
}

async function build() {
  const family = config.widgetFamily || "medium"
  const res = await load()
  const w = new ListWidget()
  w.url = APP
  w.backgroundColor = BG
  w.setPadding(14, 16, 14, 16)
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000)

  if (res.error) {
    if (family.startsWith("accessory")) { text(w, "Pockéd", 12, "bold", Color.white()); return w }
    text(w, "Pockéd", 13, "bold", INK)
    w.addSpacer(6)
    text(w, res.error, 12, "regular", MUTED, 4)
    return w
  }

  const data = res.data
  const budgets = data.budgets.filter((b) => b.kind === "budget")
  const goals = data.budgets.filter((b) => b.kind === "goal")
  const total = data.totals.remaining

  // Lock Screen: one line, or the total with the two budgets lowest on money
  if (family === "accessoryInline") { text(w, `Left ${short(total)}`, 12, "semibold", Color.white()); return w }
  if (family === "accessoryCircular") {
    w.addSpacer(); const t = text(w, short(total).replace("Rp ", ""), 13, "bold", Color.white()); t.centerAlignText(); t.minimumScaleFactor = 0.5
    const l = text(w, "left", 10, "regular", Color.white()); l.centerAlignText(); w.addSpacer(); return w
  }
  if (family === "accessoryRectangular") {
    text(w, `Left ${short(total)}`, 14, "bold", Color.white())
    for (const b of [...budgets].sort((a, z) => a.remaining - z.remaining).slice(0, 2)) text(w, `${b.name} ${short(b.remaining)}`, 12, "regular", Color.white())
    return w
  }

  if (family === "small") {
    text(w, "Left this period", 11, "regular", MUTED)
    const t = text(w, short(total), 26, "bold", total < 0 ? RED : INK)
    t.minimumScaleFactor = 0.6
    w.addSpacer(8)
    for (const b of budgets.slice(0, 3)) {
      const row = w.addStack()
      text(row, b.name, 11, "regular", MUTED)
      row.addSpacer(4)
      text(row, short(b.remaining), 11, "semibold", b.remaining < 0 ? RED : INK)
      w.addSpacer(2)
    }
    w.addSpacer()
    return w
  }

  header(w, data, res.staleSince)
  w.addSpacer(4)
  const sum = w.addStack()
  sum.bottomAlignContent()
  const big = text(sum, rp(total), family === "medium" ? 20 : 26, "bold", total < 0 ? RED : INK)
  big.minimumScaleFactor = 0.6
  sum.addSpacer(6)
  text(sum, "left", 12, "regular", MUTED)
  w.addSpacer(8)

  const width = 290
  const rows = family === "medium" ? 2 : family === "extraLarge" ? 12 : 5
  if (!budgets.length) text(w, "No budgets yet", 12, "regular", MUTED)
  for (const b of budgets.slice(0, rows)) { budgetRow(w, b, width); w.addSpacer(7) }
  if (budgets.length > rows) text(w, `+${budgets.length - rows} more`, 11, "regular", MUTED)
  if (family !== "medium" && goals.length) {
    w.addSpacer(4)
    text(w, "Goals", 11, "regular", MUTED)
    w.addSpacer(3)
    for (const g of goals.slice(0, 3)) { goalRow(w, g, width); w.addSpacer(3) }
  }
  w.addSpacer()
  return w
}

const widget = await build()
if (config.runsInWidget) Script.setWidget(widget)
else await widget.presentMedium()
Script.complete()
