const FR_DEFAULTS = {
  enabled: true,
  boldLevel: "normal",
  boldWeight: 700,
  boldColor: "multi",
  multiBy: "word",
  italicStart: false,
  wholeWord: true,
  softRest: false,
  ruler: false,
  disabledSites: []
};

// "inherit" keeps the page's own text color in the mix, so it works on dark sites too
const FR_PALETTE = [
  "#a14d77", "#2a52c9", "inherit", "#4b7a28", "#6551b3",
  "#138a86", "#c0267a", "#1f7ab8", "#2f7d4f", "#b42a46", "#7d2e8f"
];

// new words get a random color that's different from the last two words,
// repeats reuse their first color
function frColorPicker() {
  const seen = new Map();
  let recent = [];
  return word => {
    const key = word.toLowerCase();
    let slot = seen.get(key);
    if (slot === undefined) {
      const options = FR_PALETTE.map((_, i) => i).filter(i => !recent.includes(i));
      slot = options[Math.floor(Math.random() * options.length)];
      seen.set(key, slot);
    }
    recent = [slot, recent[0]];
    return slot;
  };
}

const FR_VOWELS = "aeiouáéíóúàèìòùäëïöüâêîôûãõåæœø";
const FR_PAIRS = ["ch", "sh", "th", "ph", "wh", "ck", "ng", "gh", "qu"];

function frIsVowel(w, i) {
  const c = w[i];
  if (FR_VOWELS.includes(c)) return true;
  // y acts like a vowel unless it starts the word ("yes" vs "gym")
  return c === "y" && i > 0;
}

// how many letters to bold so the word is easy to recognize.
// roughly the first syllable: starting consonants + vowel sound (+ one consonant if two meet)
function frAnchorLength(word, level) {
  const w = word.toLowerCase();
  const len = w.length;
  if (len <= 3) return 1;
  if (/^\d+$/.test(w)) return Math.ceil(len / 2);

  let i = 0;
  while (i < len && !frIsVowel(w, i)) i++;
  if (i === len) return Math.ceil(len / 2); // no vowels, like "NYC" or "rhythm"
  if (i === 0 && w.startsWith("qu")) i = 1;
  const startsWithVowel = i === 0;
  while (i < len && frIsVowel(w, i)) i++;

  // only grab a consonant if there's another syllable after it ("hal|fway" but not "dow|n")
  const moreVowels = [...w.slice(i + 1)].some((_, k) => frIsVowel(w, i + 1 + k));
  if (startsWithVowel && i < len - 1) {
    i++; // "on|line", "an|ything" read better with one more letter
  } else if (level !== "light" && moreVowels) {
    const next = w.slice(i, i + 2);
    const twoConsonants = !frIsVowel(w, i) && !frIsVowel(w, i + 1);
    if (twoConsonants && !FR_PAIRS.includes(next)) i++;
  }
  if (level === "strong") i++;

  // never bold the whole word, and keep long first syllables in check
  const max = Math.max(1, Math.ceil(len * (level === "strong" ? 0.7 : 0.6)));
  return Math.max(1, Math.min(i, max, len - 1));
}
