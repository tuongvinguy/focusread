const $ = id => document.getElementById(id);
let settings = { ...FR_DEFAULTS };
let host = "";

const SAMPLE = "The brown fox jumped over the yellow bridge. Color helps you keep your place.";

function save(patch) {
  Object.assign(settings, patch);
  chrome.storage.sync.set(patch);
  render();
}

function renderPreview() {
  const p = $("preview");
  const multi = settings.boldColor === "multi";
  let sentence = 0;
  const pick = frColorPicker();
  p.textContent = "";
  SAMPLE.split(" ").forEach((word, i) => {
    let c = multi ? FR_PALETTE[settings.multiBy === "sentence" ? sentence % FR_PALETTE.length : pick(word.replace(/[^\p{L}]/gu, ""))] : settings.boldColor;
    if (c === "inherit") c = "";
    if (/[.!?]$/.test(word)) sentence++;
    const core = word.replace(/[^\p{L}]/gu, "");
    const n = frAnchorLength(core, settings.boldLevel);
    const b = document.createElement("b");
    b.textContent = word.slice(0, n);
    b.style.fontWeight = settings.boldWeight;
    if (c) b.style.color = c;
    if (settings.italicStart) b.style.fontStyle = "italic";

    const r = document.createElement("span");
    r.textContent = word.slice(n);
    if (settings.softRest && c) r.style.color = `color-mix(in srgb, ${c} 45%, #1f2328 55%)`;
    else if (settings.softRest && !multi) r.style.opacity = .7;
    else if (settings.wholeWord && c) r.style.color = c;
    p.append(b, r, " ");
  });
}

function render() {
  $("enabled").checked = settings.enabled;
  $("softRest").checked = settings.softRest;
  $("wholeWord").checked = settings.wholeWord;
  $("italicStart").checked = settings.italicStart;
  $("ruler").checked = settings.ruler;

  document.querySelectorAll("#boldLevel button").forEach(b => b.classList.toggle("on", b.dataset.v === settings.boldLevel));
  document.querySelectorAll("#boldWeight button").forEach(b => b.classList.toggle("on", +b.dataset.v === settings.boldWeight));

  let matched = false;
  document.querySelectorAll("#swatches button").forEach(btn => {
    const on = btn.dataset.color === settings.boldColor;
    if (on) matched = true;
    btn.classList.toggle("on", on);
  });
  document.querySelectorAll("#multiBy button").forEach(b => b.classList.toggle("on", b.dataset.v === settings.multiBy));
  $("multiRow").style.display = settings.boldColor === "multi" ? "" : "none";

  const custom = document.querySelector(".swatches .custom");
  custom.classList.toggle("on", !matched);
  custom.style.background = matched ? "" : settings.boldColor;
  if ((settings.boldColor || "").startsWith("#")) $("customColor").value = settings.boldColor;

  const off = host && settings.disabledSites.includes(host);
  $("siteName").textContent = host || "this page";
  $("siteBtn").textContent = off ? "Turn on here" : "Turn off here";
  $("siteBtn").disabled = !host;

  document.querySelectorAll("section").forEach(s => {
    s.style.opacity = settings.enabled ? 1 : .5;
  });
  renderPreview();
}

$("enabled").addEventListener("change", e => save({ enabled: e.target.checked }));
$("wholeWord").addEventListener("change", e => save({ wholeWord: e.target.checked }));
$("softRest").addEventListener("change", e => save({ softRest: e.target.checked }));
$("italicStart").addEventListener("change", e => save({ italicStart: e.target.checked }));
$("ruler").addEventListener("change", e => save({ ruler: e.target.checked }));
$("customColor").addEventListener("input", e => save({ boldColor: e.target.value }));

$("boldLevel").addEventListener("click", e => {
  const btn = e.target.closest("button");
  if (btn) save({ boldLevel: btn.dataset.v });
});

$("boldWeight").addEventListener("click", e => {
  const btn = e.target.closest("button");
  if (btn) save({ boldWeight: +btn.dataset.v });
});

$("multiBy").addEventListener("click", e => {
  const btn = e.target.closest("button");
  if (btn) save({ multiBy: btn.dataset.v });
});

$("swatches").addEventListener("click", e => {
  const btn = e.target.closest("button");
  if (btn) save({ boldColor: btn.dataset.color });
});

$("siteBtn").addEventListener("click", () => {
  const list = settings.disabledSites.filter(h => h !== host);
  if (!settings.disabledSites.includes(host)) list.push(host);
  save({ disabledSites: list });
});

$("reset").addEventListener("click", () => {
  // keep the per-site list, reset everything else
  save({ ...FR_DEFAULTS, disabledSites: settings.disabledSites });
});

chrome.storage.sync.get(FR_DEFAULTS, s => {
  settings = s;
  chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
    try {
      const url = new URL(tabs[0].url);
      if (url.protocol.startsWith("http")) host = url.hostname;
    } catch (e) {}
    render();
  });
});

// ask for a review once someone has used it for a few days
function reviewUrl() {
  if (typeof FR_REVIEW_URL !== "undefined" && FR_REVIEW_URL !== undefined) return FR_REVIEW_URL;
  const id = chrome.runtime.id;
  if (navigator.userAgent.includes("Edg/")) return `https://microsoftedge.microsoft.com/addons/detail/${id}`;
  return `https://chromewebstore.google.com/detail/${id}/reviews`;
}

chrome.storage.local.get({ firstSeen: 0, askDone: false }, s => {
  const url = reviewUrl();
  if (!url || s.askDone) return;
  if (!s.firstSeen) { chrome.storage.local.set({ firstSeen: Date.now() }); return; }
  if (Date.now() - s.firstSeen < 4 * 864e5) return;
  $("askGo").href = url;
  $("ask").hidden = false;
});

const hideAsk = () => { $("ask").hidden = true; chrome.storage.local.set({ askDone: true }); };
$("askGo").addEventListener("click", hideAsk);
$("askX").addEventListener("click", hideAsk);
