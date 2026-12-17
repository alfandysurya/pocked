// Pockéd Home Screen widget for Scriptable (free on the App Store).
// Shows what is left in each budget and goal this period. Made in Pockéd › Settings › Advanced:
// the key below can only read, and you can turn it off there at any time.
//
// Widgets can't scroll, so they page instead. Long-press the widget › Edit Widget › Parameter:
//   (empty)   budgets, and goals in the large size
//   goals     goals only
//   2, 3 …    the next page of budgets ("goals 2" for goals)
// Stack several copies with different parameters on top of each other (a Smart Stack) and swipe through them.
const API = "__API__"
const ANON = "__ANON__"
const KEY = "__KEY__"
const APP = "__APP__"

// Pockéd colours (src/styles/tokens.css), light and dark
const c = (light, dark) => Color.dynamic(new Color(light), new Color(dark))
const CANVAS = c("#F2F2EF", "#0E0E0D")
const CARD = c("#FFFFFF", "#1A1A18")
const BORDER = c("#E7E7E2", "#2D2D2A")
const INK = c("#161616", "#F2F2EF")
const MUTED = c("#6F6F69", "#A5A59E")
const TRACK = c("#EDEDE8", "#2D2D2A")
const LIME = new Color("#A3D14A")
const LIME_TEXT = c("#4F7A19", "#B9E070")
const RED = c("#C62F35", "#FF7A7E")
const PALETTE = { lime: "#A3D14A", yellow: "#F3E64F", orange: "#F6A55B" }

const pad = (n) => String(n).padStart(2, "0")
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const rp = (n) => (n < 0 ? "−" : "") + "Rp " + new Intl.NumberFormat("id-ID").format(Math.abs(n))
function short(n) {
  const a = Math.abs(n), sign = n < 0 ? "−" : ""
  const f = (v) => (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10).toString().replace(".", ",")
  if (a >= 1e9) return `${sign}Rp ${f(a / 1e9)} M`
  if (a >= 1e6) return `${sign}Rp ${f(a / 1e6)} jt`
  if (a >= 1e3) return `${sign}Rp ${Math.round(a / 1e3)} rb`
  return `${sign}Rp ${a}`
}
// Full amount when it fits, else the short form
const money = (n, limit = 11) => (rp(n).length <= limit ? rp(n) : short(n))
const until = (end) => new Date(end + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })

// The budget's colour: a palette key, a light tint of one, stone, or a hex from the colour wheel
function tint(key, i) {
  const keys = ["lime", "yellow", "orange", "lime-light", "yellow-light", "orange-light", "stone"]
  const k = key || keys[i % keys.length]
  if (/^#[0-9a-f]{6}$/i.test(k)) return new Color(k)
  if (k === "stone") return c("#D2D2CF", "#4A4A46")
  const base = PALETTE[k.replace("-light", "")] || PALETTE.lime
  if (!k.endsWith("-light")) return new Color(base)
  const mix = (hex) => "#" + [1, 3, 5].map((j) => Math.round(parseInt(hex.slice(j, j + 2), 16) * 0.45 + 255 * 0.55).toString(16).padStart(2, "0")).join("")
  return new Color(mix(base))
}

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
    if (r.response.statusCode === 403 || r.response.statusCode === 401) return { error: "This widget key was turned off. Make a new one in Pockéd › Settings › Advanced." }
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

// ---------- drawing ----------

// The Pockéd mark: a lime pocket with a black stitch on a dark tile
function logo(size) {
  const d = new DrawContext()
  d.size = new Size(64, 64)
  d.opaque = false
  d.respectScreenScale = true
  const tile = new Path(); tile.addRoundedRect(new Rect(0, 0, 64, 64), 16, 16)
  d.addPath(tile); d.setFillColor(new Color("#161616")); d.fillPath()
  const pocket = new Path()
  const pts = [new Point(16, 18), new Point(48, 18), new Point(48, 34)]
  for (let a = 0; a <= 180; a += 10) { const r = (a * Math.PI) / 180; pts.push(new Point(32 + 16 * Math.cos(r), 34 + 16 * Math.sin(r))) }
  pts.push(new Point(16, 18))
  pocket.addLines(pts); pocket.closeSubpath()
  d.addPath(pocket); d.setFillColor(LIME); d.fillPath()
  const stitch = new Path(); stitch.addRoundedRect(new Rect(22, 24.25, 20, 3.5), 1.75, 1.75)
  d.addPath(stitch); d.setFillColor(new Color("#161616")); d.fillPath()
  return { image: d.getImage(), size }
}

// A thin rounded bar: the spent share of what was available, red once overspent; for a goal, the share saved
function bar(share, color, width) {
  const h = 5, d = new DrawContext()
  d.size = new Size(width, h)
  d.opaque = false
  d.respectScreenScale = true
  const path = (w) => { const p = new Path(); p.addRoundedRect(new Rect(0, 0, w, h), h / 2, h / 2); return p }
  d.addPath(path(width)); d.setFillColor(TRACK); d.fillPath()
  if (share > 0) { d.addPath(path(Math.max(h, width * Math.min(1, share)))); d.setFillColor(color); d.fillPath() }
  return d.getImage()
}
// A ring: the track all round, then the share from 12 o'clock clockwise. Drawn at 3x for a crisp edge.
function ring(share, size, line, color) {
  const k = 3, d = new DrawContext()
  d.size = new Size(size * k, size * k)
  d.opaque = false
  d.respectScreenScale = false
  const r = (size * k - line * k) / 2, cx = (size * k) / 2
  const arc = (from, to) => {
    const p = new Path(), pts = []
    for (let a = from; a <= to + 0.001; a += 2) { const t = ((a - 90) * Math.PI) / 180; pts.push(new Point(cx + r * Math.cos(t), cx + r * Math.sin(t))) }
    p.addLines(pts); return p
  }
  d.setLineWidth(line * k)
  d.addPath(arc(0, 360)); d.setStrokeColor(TRACK); d.strokePath()
  const deg = Math.max(0, Math.min(1, share)) * 360
  if (deg > 0) {
    d.addPath(arc(0, deg)); d.setStrokeColor(color); d.strokePath()
    // Round ends
    for (const a of [0, deg]) {
      const t = ((a - 90) * Math.PI) / 180, e = new Path()
      e.addEllipse(new Rect(cx + r * Math.cos(t) - (line * k) / 2, cx + r * Math.sin(t) - (line * k) / 2, line * k, line * k))
      d.addPath(e); d.setFillColor(color); d.fillPath()
    }
  }
  return d.getImage()
}

// The ring with a figure and a label inside
function hero(stack, share, color, figure, label, size, line, figureSize) {
  const s = stack.addStack()
  s.size = new Size(size, size)
  s.backgroundImage = ring(share, size, line, color)
  s.layoutVertically()
  s.centerAlignContent()
  const inner = s.addStack(); inner.layoutVertically(); inner.centerAlignContent()
  const row1 = inner.addStack(); row1.addSpacer()
  const f = text(row1, figure, figureSize, "bold", INK); f.minimumScaleFactor = 0.5; f.centerAlignText()
  row1.addSpacer()
  const row2 = inner.addStack(); row2.addSpacer()
  const l = text(row2, label, 10, "regular", MUTED); l.centerAlignText()
  row2.addSpacer()
  s.setPadding(line + 6, line + 6, line + 6, line + 6)
  return s
}

const spentShare = (b) => (b.available > 0 ? Math.max(0, b.spent / b.available) : b.spent > 0 ? 1 : 0)
const goalShare = (g) => (g.goal_amount ? Math.max(0, g.remaining / g.goal_amount) : 0)

function text(stack, s, size, weight, color, lines = 1) {
  const t = stack.addText(s)
  t.font = weight === "bold" ? Font.boldSystemFont(size) : weight === "semibold" ? Font.semiboldSystemFont(size) : Font.systemFont(size)
  t.textColor = color
  t.lineLimit = lines
  return t
}

// Round chip with the budget's emoji (or its first letter) on its colour
function chip(stack, b, i, size) {
  const s = stack.addStack()
  s.size = new Size(size, size)
  s.cornerRadius = size / 2
  s.backgroundColor = tint(b.color, i)
  s.centerAlignContent()
  const t = text(s, b.icon || (b.name[0] || "•").toUpperCase(), Math.round(size * (b.icon ? 0.55 : 0.5)), "semibold", new Color("#161616"))
  t.centerAlignText()
  return s
}

function card(stack, padding = 10) {
  const s = stack.addStack()
  s.layoutVertically()
  s.backgroundColor = CARD
  s.cornerRadius = 14
  s.borderColor = BORDER
  s.borderWidth = 1
  s.setPadding(padding, padding, padding, padding)
  return s
}

function brand(stack, note) {
  const row = stack.addStack()
  row.centerAlignContent()
  const l = logo(18), img = row.addImage(l.image)
  img.imageSize = new Size(l.size, l.size)
  row.addSpacer(6)
  text(row, "Pockéd", 13, "bold", INK)
  row.addSpacer()
  if (note) text(row, note, 11, "regular", MUTED)
  return row
}

// Budget card for the grids: chip and name, what is left, and the spent bar
function budgetCard(stack, b, i, width) {
  const s = card(stack, 8)
  s.size = new Size(width, 0)
  const top = s.addStack(); top.centerAlignContent()
  chip(top, b, i, 18); top.addSpacer(6)
  const n = text(top, b.name, 12, "semibold", INK); n.minimumScaleFactor = 0.85
  top.addSpacer()
  s.addSpacer(4)
  const left = text(s, money(b.remaining, 14), 15, "bold", b.remaining < 0 ? RED : INK); left.minimumScaleFactor = 0.7
  s.addSpacer(5)
  const img = s.addImage(bar(spentShare(b), b.remaining < 0 ? RED : LIME, width - 16))
  img.imageSize = new Size(width - 16, 5)
}

// Goal card: chip and name, saved of target, and the share saved
function goalCard(stack, g, i, width) {
  const s = card(stack, 8)
  s.size = new Size(width, 0)
  const top = s.addStack(); top.centerAlignContent()
  chip(top, g, i, 18); top.addSpacer(6)
  const n = text(top, g.name, 12, "semibold", INK); n.minimumScaleFactor = 0.85
  top.addSpacer(4)
  text(top, `${Math.floor(goalShare(g) * 100)}%`, 11, "semibold", LIME_TEXT)
  s.addSpacer(4)
  const row = s.addStack(); row.bottomAlignContent()
  const v = text(row, short(g.remaining), 15, "bold", INK); v.minimumScaleFactor = 0.7
  row.addSpacer(4)
  const of = text(row, `of ${short(g.goal_amount || 0).replace("Rp ", "")}`, 11, "regular", MUTED); of.minimumScaleFactor = 0.7
  s.addSpacer(5)
  const img = s.addImage(bar(goalShare(g), LIME, width - 16))
  img.imageSize = new Size(width - 16, 5)
}

// Compact row for the medium size: chip, name over the bar, what is left
function budgetLine(stack, b, i, width, goal) {
  const s = stack.addStack()
  s.backgroundColor = CARD
  s.cornerRadius = 12
  s.borderColor = BORDER
  s.borderWidth = 1
  s.setPadding(6, 8, 6, 8)
  s.size = new Size(width, 0)
  s.centerAlignContent()
  chip(s, b, i, 22)
  s.addSpacer(7)
  const mid = s.addStack(); mid.layoutVertically()
  const top = mid.addStack(); top.centerAlignContent()
  const n = text(top, b.name, 12, "semibold", INK); n.minimumScaleFactor = 0.85
  top.addSpacer()
  const amount = goal ? short(b.remaining) : money(b.remaining, 13)
  const v = text(top, amount, 12, "bold", !goal && b.remaining < 0 ? RED : goal ? LIME_TEXT : INK); v.minimumScaleFactor = 0.7
  mid.addSpacer(4)
  const w = width - 16 - 22 - 7
  const img = mid.addImage(goal ? bar(goalShare(b), LIME, w) : bar(spentShare(b), b.remaining < 0 ? RED : LIME, w))
  img.imageSize = new Size(w, 4)
}

// `flex` spreads the rows over the free height instead of a fixed gap
function grid(stack, items, cols, width, draw, flex) {
  const gap = 6
  const w = Math.floor((width - gap * (cols - 1)) / cols)
  for (let r = 0; r < items.length; r += cols) {
    if (r) flex ? stack.addSpacer() : stack.addSpacer(gap)
    const row = stack.addStack()
    items.slice(r, r + cols).forEach(([item, i], k) => { if (k) row.addSpacer(gap); draw(row, item, i, w) })
  }
}

// ---------- layout ----------

// Points of usable width per family; iPhones differ by a few points, so stay a little under
const WIDTH = { small: 170, medium: 364, large: 364, extraLarge: 364 }
const PAD = 14

function parse(param) {
  const p = String(param || "").trim().toLowerCase()
  const page = Math.max(1, parseInt(p.replace(/\D+/g, "") || "1", 10))
  return { goalsOnly: p.startsWith("goal"), page }
}

async function build() {
  const family = config.widgetFamily || "large"
  const { goalsOnly, page } = parse(args.widgetParameter)
  const res = await load()
  const w = new ListWidget()
  w.url = APP
  w.backgroundColor = CANVAS
  w.setPadding(PAD, PAD, PAD, PAD)
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000)

  if (res.error) {
    if (family.startsWith("accessory")) { text(w, "Pockéd", 12, "bold", Color.white()); return w }
    brand(w)
    w.addSpacer(8)
    text(w, res.error, 12, "regular", MUTED, 4)
    w.addSpacer()
    return w
  }

  const data = res.data
  // Keep each budget's position for its default colour, as in the app
  const all = data.budgets.map((b, i) => [b, i])
  const budgets = all.filter(([b]) => b.kind === "budget")
  const goals = all.filter(([b]) => b.kind === "goal")
  const total = data.totals.remaining
  const saved = goals.reduce((n, [g]) => n + g.remaining, 0)
  const end = budgets[0]?.[0].period_end || goals[0]?.[0].period_end
  const note = res.staleSince ? `as of ${res.staleSince.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : end ? `until ${until(end)}` : ""

  // Lock Screen
  if (family === "accessoryInline") { text(w, `Left ${short(total)}`, 12, "semibold", Color.white()); return w }
  if (family === "accessoryCircular") {
    w.addSpacer(); const t = text(w, short(total).replace("Rp ", ""), 13, "bold", Color.white()); t.centerAlignText(); t.minimumScaleFactor = 0.5
    const l = text(w, "left", 10, "regular", Color.white()); l.centerAlignText(); w.addSpacer(); return w
  }
  if (family === "accessoryRectangular") {
    text(w, `Left ${short(total)}`, 14, "bold", Color.white())
    for (const [b] of [...budgets].sort((a, z) => a[0].remaining - z[0].remaining).slice(0, 2)) text(w, `${b.name} ${short(b.remaining)}`, 12, "regular", Color.white())
    return w
  }

  const list = goalsOnly ? goals : budgets
  const width = WIDTH[family] - PAD * 2
  const sum = goalsOnly ? saved : total

  // The ring fills with the share still left (budgets) or saved (goals).
  // Small: the ring with what is left in the middle, and the name of the tightest budget
  const spentAll = goalsOnly ? (saved / Math.max(1, goals.reduce((n, [g]) => n + (g.goal_amount || 0), 0))) : Math.max(0, total) / Math.max(1, data.totals.available)
  const ringColor = goalsOnly ? LIME : total < 0 ? RED : LIME
  const figure = short(sum).replace("Rp ", "")
  if (family === "small") {
    brand(w)
    w.addSpacer()
    const mid = w.addStack(); mid.addSpacer()
    hero(mid, spentAll, ringColor, figure, goalsOnly ? "saved" : "left", 92, 9, 20)
    mid.addSpacer()
    w.addSpacer()
    const tight = goalsOnly ? null : [...budgets].sort((a, z) => spentShare(z[0]) - spentShare(a[0]))[0]
    const foot = w.addStack(); foot.addSpacer()
    const ft = text(foot, tight ? `${tight[0].name} ${Math.round(spentShare(tight[0]) * 100)}% spent` : note, 10, "regular", MUTED)
    ft.minimumScaleFactor = 0.8
    foot.addSpacer()
    return w
  }

  // Medium: the ring on the left, three rows on the right
  if (family === "medium") {
    const body = w.addStack()
    const left = body.addStack(); left.layoutVertically(); left.size = new Size(112, 0)
    brand(left)
    left.addSpacer(8)
    const hr = left.addStack(); hr.addSpacer()
    hero(hr, spentAll, ringColor, figure, goalsOnly ? "saved" : "left", 96, 9, 19)
    hr.addSpacer()
    left.addSpacer()
    const per = 3, shown = list.slice((page - 1) * per, page * per)
    const more = list.length - page * per
    const nr = left.addStack(); nr.addSpacer()
    text(nr, more > 0 ? `+${more} more` : note, 10, "regular", MUTED)
    nr.addSpacer()
    body.addSpacer(10)
    const right = body.addStack(); right.layoutVertically()
    const rw = width - 112 - 10
    shown.forEach(([b, i], k) => { if (k) right.addSpacer(5); budgetLine(right, b, i, rw, goalsOnly) })
    if (!shown.length) text(right, goalsOnly ? "No goals yet" : "No more budgets", 12, "regular", MUTED)
    right.addSpacer()
    return w
  }

  // Large and extra large: brand, the total, then a grid of cards; budgets' first page adds the goals
  const rows = family === "extraLarge" ? 7 : Device.screenSize().height >= 844 ? 3 : 2
  const withGoals = !goalsOnly && page === 1 && goals.length > 0
  const goalRows = withGoals ? 1 : 0
  const per = (rows - goalRows) * 2
  const more = list.length - page * per
  brand(w, more > 0 ? `${note} · +${more} more` : note)
  w.addSpacer(8)
  const head = w.addStack(); head.centerAlignContent()
  hero(head, spentAll, ringColor, `${Math.round(spentAll * 100)}%`, goalsOnly ? "saved" : "left", 64, 7, 15)
  head.addSpacer(12)
  const hv = head.addStack(); hv.layoutVertically()
  text(hv, goalsOnly ? "Saved in goals" : "Left this period", 11, "regular", MUTED)
  const t = text(hv, goalsOnly ? rp(saved) : rp(total), 26, "bold", sum < 0 ? RED : INK); t.minimumScaleFactor = 0.6
  text(hv, goalsOnly ? `of ${short(goals.reduce((n, [g]) => n + (g.goal_amount || 0), 0))} in goals` : `of ${short(data.totals.available)} · ${short(data.totals.spent)} spent`, 11, "regular", MUTED)
  head.addSpacer()
  w.addSpacer(8)
  // Rows of cards that fit: 4 on phones as tall as an iPhone 13 or taller, 3 on smaller ones (set above)
  const shown = list.slice((page - 1) * per, page * per)
  const draw = goalsOnly ? goalCard : budgetCard
  // A few cards get the full width; more go two to a row
  const fill = shown.length > (rows - goalRows) * 2 - 2
  if (shown.length) grid(w, shown, shown.length <= rows - goalRows ? 1 : 2, width, draw, fill)
  else text(w, goalsOnly ? "No goals yet" : "No more budgets", 12, "regular", MUTED)
  if (withGoals) {
    fill ? w.addSpacer() : w.addSpacer(6)
    grid(w, goals.slice(0, 2), goals.length === 1 ? 1 : 2, width, goalCard)
  }
  if (!fill) w.addSpacer()
  return w
}

const widget = await build()
if (config.runsInWidget) Script.setWidget(widget)
else await widget.presentLarge()
Script.complete()
