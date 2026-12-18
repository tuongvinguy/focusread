const SKIP_SEL = "script,style,noscript,textarea,input,select,option,code,pre,kbd,samp,svg,canvas,iframe,math,title,head,.fr-wrap,[contenteditable]:not([contenteditable=false])";
const HAS_WORD = /[\p{L}\p{N}]/u;
const SPLIT = /(\s+)/;
const WORD = /^([^\p{L}\p{N}]*)([\p{L}\p{N}'’-]+)(.*)$/u;
const SENT_END = /[.!?]["')\]’”]*$/;
const NON_WORD = /[^\p{L}\p{N}]/gu;

let settings = { ...FR_DEFAULTS };
let active = false;
let observer = null;
let queue = [];
let qi = 0;
let scheduled = false;
let rulerEl = null;
let sentenceCount = 0;
let pickColor = frColorPicker();
let anchorCache = new Map();
let eager = 0; // characters done right away while loading, about two screens' worth
const port = new MessageChannel();

function siteOff() {
  return settings.disabledSites.includes(location.hostname);
}

function skipped(el) {
  return !el || el.closest(SKIP_SEL) !== null;
}

// same word always gets the same bold length, so only work it out once
function anchor(core) {
  let n = anchorCache.get(core);
  if (n === undefined) {
    n = frAnchorLength(core, settings.boldLevel);
    anchorCache.set(core, n);
  }
  return n;
}

function convertNode(textNode) {
  const text = textNode.nodeValue;
  if (!text || !HAS_WORD.test(text)) return;
  eager += text.length;

  const wrap = document.createElement("span");
  wrap.className = "fr-wrap";
  const pieces = text.split(SPLIT);
  let plain = "";

  for (const piece of pieces) {
    if (!piece) continue;
    const m = /^\s/.test(piece) ? null : WORD.exec(piece);
    if (!m) { plain += piece; continue; }
    const [, pre, core, post] = m;
    const n = anchor(core);
    plain += pre;
    if (plain) { wrap.append(plain); plain = ""; }

    const head = core.slice(0, n);
    const tail = core.slice(n) + post;
    // tag each word with its word and sentence slot, css decides which one gets used
    const slot = ` fr-w${pickColor(head + tail.replace(NON_WORD, ""))} fr-s${sentenceCount % FR_PALETTE.length}`;
    if (SENT_END.test(piece)) sentenceCount++;

    const b = document.createElement("b");
    b.className = "fr-b" + slot;
    b.textContent = head;
    wrap.appendChild(b);
    if (tail) {
      const rest = document.createElement("span");
      rest.className = "fr-r" + slot;
      rest.textContent = tail;
      wrap.appendChild(rest);
    }
  }
  if (plain) wrap.append(plain);
  textNode.replaceWith(wrap);
}

function collect(root) {
  if (root.nodeType === Node.TEXT_NODE) {
    if (root.nodeValue.trim() && !skipped(root.parentElement)) queue.push(root);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE || skipped(root)) return;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(node) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        // skip whole subtrees like scripts and code blocks instead of checking every text node in them
        return node.matches(SKIP_SEL) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
      }
      return node.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    }
  });
  while (walker.nextNode()) queue.push(walker.currentNode);
}

// while loading, only the very last text on the page can still be growing
function stillGrowing(node) {
  for (let n = node; n && n !== document.documentElement; n = n.parentNode) {
    let next = n.nextSibling;
    while (next && next.id && next.id.startsWith("fr-")) next = next.nextSibling; // our own style and ruler don't count
    if (next) return false;
  }
  return true;
}

function work(budget = 10) {
  scheduled = false;
  const end = performance.now() + budget;
  const loading = document.readyState === "loading";
  const later = [];

  while (qi < queue.length && performance.now() < end) {
    const node = queue[qi++];
    if (!node.isConnected) continue;
    // the parser might still be adding letters to the last bit of text, come back to it
    if (loading && stillGrowing(node)) { later.push(node); continue; }
    convertNode(node);
  }
  if (qi >= queue.length) {
    queue = later; qi = 0;
    return; // anything left waits for more page or DOMContentLoaded
  }
  if (later.length) queue.push(...later);
  schedule();
}

// message channel keeps going in background tabs, so pages are ready when you switch to them
port.port1.onmessage = () => work();
function schedule() {
  if (scheduled) return;
  scheduled = true;
  port.port2.postMessage(0);
}

function revert() {
  queue = [];
  qi = 0;
  sentenceCount = 0;
  pickColor = frColorPicker();
  anchorCache = new Map();
  eager = 0;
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
  if (document.body) collect(document.body);

  observer = new MutationObserver(muts => {
    for (const m of muts) {
      if (m.type === "characterData") collect(m.target);
      else for (const n of m.addedNodes) {
        if (!(n.classList && n.classList.contains("fr-wrap"))) collect(n);
      }
    }
    // the first screen or so gets done right away so it never shows up plain,
    // the rest goes in the background so the page itself doesn't load slower
    if (qi < queue.length) {
      if (document.readyState === "loading" && eager < 6000) work(6);
      else schedule();
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  work(16);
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

document.addEventListener("DOMContentLoaded", () => { if (active) schedule(); });

chrome.storage.sync.get(FR_DEFAULTS, s => {
  settings = s;
  apply();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync") return;
  const prev = { ...settings };
  for (const key in changes) settings[key] = changes[key].newValue;
  apply(prev);
});
