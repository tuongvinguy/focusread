const SKIP_TAGS = new Set([
  "SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT", "OPTION",
  "CODE", "PRE", "KBD", "SAMP", "SVG", "CANVAS", "IFRAME", "MATH", "TITLE", "HEAD"
]);

let settings = { ...FR_DEFAULTS };
let active = false;
let observer = null;
let queue = [];
let scheduled = false;
let rulerEl = null;
let sentenceCount = 0;
let pickColor = frColorPicker();

function siteOff() {
  return settings.disabledSites.includes(location.hostname);
}

function shouldSkip(el) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (SKIP_TAGS.has(n.tagName)) return true;
    if (n.isContentEditable) return true;
    if (n.classList && n.classList.contains("fr-wrap")) return true;
  }
  return false;
}

// splits a word into the bold start and the rest
function wordParts(word) {
  const m = word.match(/^([^\p{L}\p{N}]*)([\p{L}\p{N}'’-]+)(.*)$/u);
  if (!m) return null;
  const [, pre, core, post] = m;
  const n = frAnchorLength(core, settings.boldLevel);
  return [pre, core.slice(0, n), core.slice(n) + post];
}

function convertNode(textNode) {
  const text = textNode.nodeValue;
  if (!text || !/[\p{L}\p{N}]/u.test(text)) return;

  const wrap = document.createElement("span");
  wrap.className = "fr-wrap";

  for (const piece of text.split(/(\s+)/)) {
    if (!piece) continue;
    const parts = /\s/.test(piece) ? null : wordParts(piece);
    if (!parts) {
      wrap.appendChild(document.createTextNode(piece));
      continue;
    }
    if (parts[0]) wrap.appendChild(document.createTextNode(parts[0]));
    // tag each word with its word and sentence slot, css decides which one gets used
    const slot = ` fr-w${pickColor(parts[1] + parts[2].replace(/[^\p{L}\p{N}]/gu, ""))} fr-s${sentenceCount % FR_PALETTE.length}`;
    if (/[.!?]["')\]’”]*$/.test(piece)) sentenceCount++;
    const b = document.createElement("b");
    b.className = "fr-b" + slot;
    b.textContent = parts[1];
    wrap.appendChild(b);
    if (parts[2]) {
      const rest = document.createElement("span");
      rest.className = "fr-r" + slot;
      rest.textContent = parts[2];
      wrap.appendChild(rest);
    }
  }
  textNode.replaceWith(wrap);
}

function collect(root) {
  if (root.nodeType === Node.TEXT_NODE) {
    if (root.parentElement && !shouldSkip(root.parentElement)) queue.push(root);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE || shouldSkip(root)) return;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      return shouldSkip(node.parentElement) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    }
  });
  while (walker.nextNode()) queue.push(walker.currentNode);
}

// do the work in small chunks so big pages don't freeze
function work() {
  scheduled = false;
  const end = performance.now() + 12;
  while (queue.length && performance.now() < end) {
    const node = queue.shift();
    if (node.isConnected && node.parentElement && !shouldSkip(node.parentElement)) convertNode(node);
  }
  if (queue.length) schedule();
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(work);
}

function revert() {
  queue = [];
  sentenceCount = 0;
  pickColor = frColorPicker();
  document.querySelectorAll(".fr-wrap").forEach(w => {
    w.replaceWith(document.createTextNode(w.textContent));
  });
  document.body && document.body.normalize();
}

function buildCss() {
  const c = settings.boldColor;
  const multi = c === "multi";
  const rest = settings.wholeWord ? ".fr-r" : null;
  let css = `.fr-b{font-weight:${settings.boldWeight} !important;`;
  if (settings.italicStart) css += "font-style:italic !important;";
  css += "}";

  const paint = (sel, col) => {
    css += `.fr-b${sel}{color:${col} !important;}`;
    if (settings.softRest && col !== "inherit") {
      css += `.fr-r${sel}{color:color-mix(in srgb, ${col} 45%, currentColor 55%) !important;}`;
    } else if (rest) {
      css += `.fr-r${sel}{color:${col} !important;}`;
    }
  };

  if (multi) {
    const by = settings.multiBy === "sentence" ? "s" : "w";
    FR_PALETTE.forEach((col, i) => paint(`.fr-${by}${i}`, col));
  } else if (c) {
    paint("", c);
  } else if (settings.softRest) {
    css += ".fr-r{opacity:.7;}";
  }

  const rc = multi ? FR_PALETTE[1] : (c || "#c9a000");
  css += `#fr-ruler{position:fixed;left:0;right:0;height:2.2em;pointer-events:none;z-index:2147483646;
    background:${rc}22;border-top:1px solid ${rc}66;border-bottom:1px solid ${rc}66;
    transform:translateY(-50%);display:none;}`;
  return css;
}

function setStyle(on) {
  let el = document.getElementById("fr-style");
  if (!on) { el && el.remove(); return; }
  if (!el) {
    el = document.createElement("style");
    el.id = "fr-style";
    document.documentElement.appendChild(el);
  }
  el.textContent = buildCss();
}

function moveRuler(e) {
  rulerEl.style.top = e.clientY + "px";
  rulerEl.style.display = "block";
}

function setRuler(on) {
  if (on && !rulerEl) {
    rulerEl = document.createElement("div");
    rulerEl.id = "fr-ruler";
    document.documentElement.appendChild(rulerEl);
    document.addEventListener("mousemove", moveRuler, { passive: true });
  } else if (!on && rulerEl) {
    document.removeEventListener("mousemove", moveRuler);
    rulerEl.remove();
    rulerEl = null;
  }
}

function start() {
  active = true;
  setStyle(true);
  collect(document.body);
  schedule();
  observer = new MutationObserver(muts => {
    for (const m of muts) {
      if (m.type === "characterData") {
        collect(m.target);
      } else {
        m.addedNodes.forEach(n => {
          if (!(n.classList && n.classList.contains("fr-wrap"))) collect(n);
        });
      }
    }
    if (queue.length) schedule();
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
}

function stop() {
  active = false;
  observer && observer.disconnect();
  observer = null;
  revert();
  setStyle(false);
}

function apply(prev) {
  const want = settings.enabled && !siteOff();
  setRuler(want && settings.ruler);

  if (!want) { if (active) stop(); return; }
  if (!active) { start(); return; }

  // bold level changes the markup itself, everything else is just css
  if (prev && prev.boldLevel !== settings.boldLevel) {
    stop();
    start();
  } else {
    setStyle(true);
  }
}

chrome.storage.sync.get(FR_DEFAULTS, s => {
  settings = s;
  if (document.body) apply();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync") return;
  const prev = { ...settings };
  for (const key in changes) settings[key] = changes[key].newValue;
  apply(prev);
});
