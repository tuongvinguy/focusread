const TEXT = "This is what reading looks like now. The start of every word is bold and each word gets its own color, so your eyes always know where to land next.";
const pick = frColorPicker();
const demo = document.getElementById("demo");
TEXT.split(" ").forEach(word => {
  const core = word.replace(/[^\p{L}]/gu, "");
  const n = frAnchorLength(core, "normal");
  let c = FR_PALETTE[pick(core)];
  if (c === "inherit") c = "";
  const b = document.createElement("b");
  b.textContent = word.slice(0, n);
  const r = document.createElement("span");
  r.textContent = word.slice(n);
  if (c) { b.style.color = c; r.style.color = c; }
  demo.append(b, r, " ");
});
