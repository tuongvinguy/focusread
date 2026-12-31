// live demo, uses the same word rules as the extension (reader.js)
const page = document.getElementById("d-page"), box = document.getElementById("d-text"), bar = document.getElementById("d-ruler");
const state = { on: true, level: "normal", by: "word", ruler: false };
const SAMPLE = page.textContent.trim().split(/\n\s*\n/).map(p => p.replace(/\s+/g, " ").trim()).join("\n\n");
let text = SAMPLE;

function draw() {
  const pick = frColorPicker(); let sentence = 0;
  page.textContent = "";
  for (const para of text.split(/\n\s*\n/)) {
    if (!para.trim()) continue;
    const p = document.createElement("p");
    for (const piece of para.split(/(\s+)/)) {
      const m = /^([^\p{L}\p{N}]*)([\p{L}\p{N}'’-]+)(.*)$/su.exec(piece);
      if (!state.on || !m) { p.append(piece); continue; }
      const [, pre, core, post] = m, n = frAnchorLength(core, state.level);
      const slot = state.by === "word" ? pick(core) : sentence % FR_PALETTE.length;
      const w = document.createElement("span"), b = document.createElement("b");
      w.style.color = FR_PALETTE[slot]; b.textContent = core.slice(0, n);
      w.append(b, core.slice(n) + post); p.append(pre, w);
      if (/[.!?]["')\]’”]*$/.test(piece)) sentence++;
    }
    page.append(p);
  }
}

document.querySelectorAll("[data-set]").forEach(btn => btn.addEventListener("click", () => {
  const [key, val] = btn.dataset.set.split(":");
  state[key] = val === "flip" ? !state[key] : val;
  document.querySelectorAll(`[data-set^="${key}:"]`).forEach(b =>
    b.setAttribute("aria-pressed", val === "flip" ? state[key] : b.dataset.set === `${key}:${state[key]}`));
  if (key === "on") btn.textContent = state.on ? "FocusRead on" : "FocusRead off";
  if (key === "ruler") { bar.style.display = state.ruler ? "block" : "none"; bar.style.top = "70px"; } else draw();
}));

// ruler follows the mouse or a finger
page.parentElement.addEventListener("pointermove", e => {
  if (state.ruler) bar.style.top = (e.clientY - page.parentElement.getBoundingClientRect().top) + "px";
});
page.parentElement.addEventListener("pointerdown", e => {
  if (state.ruler) bar.style.top = (e.clientY - page.parentElement.getBoundingClientRect().top) + "px";
});

const own = document.getElementById("d-own");
own.addEventListener("click", () => {
  const editing = box.hidden;
  box.hidden = !editing; page.parentElement.hidden = editing;
  own.textContent = editing ? "Color it" : "Paste your own text";
  if (editing) { box.value = text === SAMPLE ? "" : text; box.focus(); }
  else { text = box.value.trim() || SAMPLE; draw(); }
});

const share = document.getElementById("d-share"), URL_ = "https://tuongvinguy.github.io/focusread/";
share.addEventListener("click", async () => {
  try {
    if (navigator.share) await navigator.share({ title: "FocusRead", text: "Free Chrome extension that colors every word", url: URL_ });
    else { await navigator.clipboard.writeText(URL_); share.textContent = "Link copied!"; setTimeout(() => share.textContent = "Send the link to my computer", 1800); }
  } catch (e) {
    if (e.name !== "AbortError") share.textContent = "tuongvinguy.github.io/focusread";
  }
});
draw();
