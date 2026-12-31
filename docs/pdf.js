import * as pdfjs from "./pdfjs/pdf.min.mjs";
pdfjs.GlobalWorkerOptions.workerSrc = new URL("./pdfjs/pdf.worker.min.mjs", import.meta.url).href;

const $ = id => document.getElementById(id);
const state = { on: true, level: "normal", by: "word", ruler: false, size: 20 };
try { Object.assign(state, JSON.parse(localStorage.getItem("fr-pdf") || "{}")); } catch (e) {}
const save = () => { try { localStorage.setItem("fr-pdf", JSON.stringify(state)); } catch (e) {} };

let doc = null, pages = [], pick = frColorPicker(), job = 0;

// ---- pdf text to paragraphs
function toLines(content, height) {
  const lines = []; let cur = null;
  for (const it of content.items) {
    if (it.str === undefined) continue;
    const [a, b, , , x, y] = it.transform, size = Math.hypot(a, b) || it.height || 10;
    if (Math.abs(b) > Math.abs(a)) continue; // sideways text, like margin stamps
    if (it.str.trim()) {
      const same = cur && Math.abs(cur.y - y) < Math.max(cur.size, size) * .55 && x > cur.end - size * 2 && x - cur.end < size * 2.2;
      if (!same) { cur = { text: "", x, y, end: x, size, top: height - y }; lines.push(cur); }
      if (cur.text && x - cur.end > size * .16 && !cur.text.endsWith(" ")) cur.text += " ";
      cur.text += it.str; cur.end = x + it.width; if (size > cur.size) cur.size = size;
    } else if (cur && it.str && Math.abs(cur.y - y) < size && !cur.text.endsWith(" ")) cur.text += " ";
  }
  lines.forEach(l => l.text = l.text.replace(/\s+/g, " ").trim().replace(/^[\uE000-\uF8FF\u0000-\u001f\u0083\u0088\u008f]\s*/, "• "));
  return lines.filter(l => l.text);
}

const mode = nums => {
  const m = new Map(); let best = nums[0];
  for (const [n, w] of nums) { const k = Math.round(n * 2) / 2; m.set(k, (m.get(k) || 0) + w); }
  for (const [k, v] of m) if (typeof best !== "number" || v > (m.get(best) || 0)) best = k;
  return typeof best === "number" ? best : 10;
};

function toBlocks(lines, body) {
  const out = []; let cur = null, prev = null;
  const gaps = lines.slice(1).map((l, i) => [lines[i].y - l.y, 1]).filter(g => g[0] > 0 && g[0] < body * 3);
  const pitch = gaps.length ? mode(gaps) : body * 1.2;
  for (const l of lines) {
    const head = l.size > body * 1.12 && l.text.length < 200;
    const bullet = /^([•▪●◦–*]|\(?\d{1,2}[.)]|[a-z][.)])\s/.test(l.text);
    let fresh = !cur || head !== cur.head || bullet;
    if (!fresh) {
      const gap = prev.y - l.y, ended = /[.!?:]["')\]’”]*$/.test(prev.text);
      if (gap < 0 || Math.abs(l.x - prev.x) > 150) fresh = ended || head;     // next column
      else if (head) fresh = gap > l.size * 1.9;
      else fresh = gap > pitch * 1.45 || (l.x - prev.x > body * .9 && l.x - prev.x < body * 5 && ended) || (ended && prev.end < cur.right - body * 6);
    }
    if (fresh) { cur = { head, text: l.text, right: l.end }; out.push(cur); }
    else {
      // join words split by a hyphen at the end of a line
      if (/[a-zà-ÿ][-\u00ad]$/i.test(cur.text) && /^[a-zà-ÿ]/.test(l.text)) cur.text = cur.text.slice(0, -1) + l.text;
      else cur.text += " " + l.text;
      cur.right = Math.max(cur.right, l.end);
    }
    prev = l;
  }
  return out;
}

// same short line at the top or bottom of many pages is a header, footer or page number
const stamp = l => l.text.toLowerCase().replace(/\d+/g, "#");
function repeated(all) {
  const count = new Map();
  for (const p of all) for (const k of new Set(edge(p).map(stamp))) count.set(k, (count.get(k) || 0) + 1);
  return new Set([...count].filter(([k, n]) => n >= 3 && n >= all.length * .3).map(([k]) => k));
}
const edge = p => p.lines.filter(l => l.text.length < 120 && (l.top < p.height * .135 || l.top > p.height * .87));

// ---- drawing
function paint(el, text, st) {
  el.textContent = "";
  for (const piece of text.split(/(\s+)/)) {
    const m = /^([^\p{L}\p{N}]*)([\p{L}\p{N}'’-]+)(.*)$/su.exec(piece);
    if (!state.on || !m) { el.append(piece); continue; }
    const [, pre, core, post] = m, n = frAnchorLength(core, state.level);
    const w = document.createElement("span"), b = document.createElement("b");
    w.style.color = FR_PALETTE[state.by === "word" ? pick(core) : st.s % FR_PALETTE.length];
    b.textContent = core.slice(0, n); w.append(b, core.slice(n) + post); el.append(pre, w);
    if (/[.!?]["')\]’”]*$/.test(piece)) st.s++;
  }
}
function drawPage(p) {
  if (!p.seen || !p.blocks) return;
  p.body.textContent = ""; const st = { s: p.n };
  if (!p.blocks.length) {
    const t = document.createElement("p"); t.className = "small";
    t.textContent = "This page is a picture or a scan, so the words can't be colored. Here's the original:";
    p.body.append(t); if (!p.canvas) original(p);
    return;
  }
  for (const b of p.blocks) { const el = document.createElement(b.head ? "h2" : "p"); paint(el, b.text, st); p.body.append(el); }
}
async function original(p) {
  if (p.canvas) { p.canvas.remove(); p.canvas = null; p.btn.textContent = "Show original page"; return; }
  const c = p.canvas = document.createElement("canvas"); p.btn.textContent = "Hide original page"; p.el.append(c);
  const page = await doc.getPage(p.n), base = page.getViewport({ scale: 1 });
  const v = page.getViewport({ scale: Math.min(3, 760 * Math.min(2, devicePixelRatio || 1) / base.width) });
  c.width = v.width; c.height = v.height; c.setAttribute("role", "img"); c.setAttribute("aria-label", "Original page " + p.n);
  await page.render({ canvasContext: c.getContext("2d"), viewport: v }).promise;
}
const watch = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { const p = pages[e.target.dataset.i]; if (p && !p.seen) { p.seen = true; drawPage(p); } watch.unobserve(e.target); }
}), { rootMargin: "1200px" });

// ---- opening
const say = t => { $("msg").textContent = t; };
async function open(file) {
  if (!file) return;
  if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") return say("That isn't a PDF. If it's a Word or Google Doc, download it as a PDF first.");
  const me = ++job; say("Opening…");
  try {
    const next = await pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
    if (me !== job) return next.destroy();
    if (doc) doc.destroy(); doc = next;
  } catch (e) {
    return say(e.name === "PasswordException" ? "This PDF has a password, so it can't be opened here." : "This PDF couldn't be opened. It might be damaged.");
  }
  say(""); pages = []; pick = frColorPicker(); $("pages").textContent = ""; $("name").textContent = file.name.replace(/\.pdf$/i, "");
  $("start").hidden = true; $("reader").hidden = false; scrollTo(0, 0); sync();
  for (let n = 1; n <= doc.numPages; n++) {
    $("prog").textContent = `Getting page ${n} of ${doc.numPages} ready…`;
    const page = await doc.getPage(n); if (me !== job) return;
    const height = page.view[3] - page.view[1], content = await page.getTextContent(); if (me !== job) return;
    pages.push({ n, height, lines: toLines(content, page.view[3]) });
    if (n % 20 === 0) await new Promise(r => setTimeout(r));
  }
  const body = mode(pages.flatMap(p => p.lines.map(l => [l.size, l.text.length])).concat([[10, 0]]));
  const skip = repeated(pages); let words = 0;
  pages.forEach((p, i) => {
    const drop = new Set(edge(p).filter(l => skip.has(stamp(l))));
    p.lines.forEach(l => { if (/^\W*\d{1,4}\W*$/.test(l.text) && (l.top < p.height * .12 || l.top > p.height * .8)) drop.add(l); }); // page numbers
    p.blocks = toBlocks(p.lines.filter(l => !drop.has(l)), body); words += p.blocks.length;
    p.el = document.createElement("section"); p.el.className = "pg"; p.el.dataset.i = i; p.el.style.minHeight = "300px";
    const h = document.createElement("div"); h.className = "ph"; const s = document.createElement("span"); s.textContent = `Page ${p.n}`;
    p.btn = document.createElement("button"); p.btn.textContent = "Show original page"; p.btn.onclick = () => original(p);
    h.append(s, p.btn); p.body = document.createElement("div"); p.el.append(h, p.body); $("pages").append(p.el); watch.observe(p.el);
  });
  $("prog").textContent = words ? `${doc.numPages} page${doc.numPages > 1 ? "s" : ""}. Pictures, tables and math only show in the original page.` : "This looks like a scanned PDF, so there's no text to color.";
}

// ---- controls
function sync() {
  document.querySelectorAll("[data-set]").forEach(b => {
    const [k, v] = b.dataset.set.split(":"); b.setAttribute("aria-pressed", v === "flip" ? state[k] : state[k] === v);
    if (k === "on") b.textContent = state.on ? "Color on" : "Color off";
  });
  document.documentElement.style.setProperty("--size", state.size + "px"); $("ruler").hidden = !(state.ruler && !$("reader").hidden);
}
function redraw() { pick = frColorPicker(); pages.forEach(p => { if (p.blocks && p.blocks.length) drawPage(p); }); }
document.querySelectorAll("[data-set]").forEach(b => b.addEventListener("click", () => {
  const [k, v] = b.dataset.set.split(":"); state[k] = v === "flip" ? !state[k] : v; sync(); save(); if (k !== "ruler") redraw();
}));
$("less").onclick = () => { state.size = Math.max(15, state.size - 2); sync(); save(); };
$("more").onclick = () => { state.size = Math.min(34, state.size + 2); sync(); save(); };
$("other").onclick = () => $("file").click();
$("file").onchange = e => { open(e.target.files[0]); e.target.value = ""; };
const move = e => { $("ruler").style.top = e.clientY + "px"; };
$("ruler").style.top = "45vh"; addEventListener("pointermove", move); addEventListener("pointerdown", move);
addEventListener("dragover", e => { e.preventDefault(); $("drop").classList.add("over"); });
addEventListener("dragleave", () => $("drop").classList.remove("over"));
addEventListener("drop", e => { e.preventDefault(); $("drop").classList.remove("over"); open(e.dataTransfer.files[0]); });
sync();
