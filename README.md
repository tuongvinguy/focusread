# FocusRead

A Chrome extension that makes long pages easier to read. It bolds the first syllable of every word and gives words different colors so your eyes have something to hold onto, without changing the page's font.

**[Get it on the Chrome Web Store](https://chromewebstore.google.com/detail/ebimeebeedgkojdpcjeaaidjpmioaeio?utm_source=item-share-cb)**

![FocusRead on an article](main.png)

## What it does

- Bolds the start of each word (roughly the first syllable, the part you actually use to recognize a word)
- Colors each word, and repeated words like "the" keep the same color
- Can switch colors every sentence instead of every word
- Reading ruler that follows your mouse so you don't lose your place
- Turn it off on any site with one click
- Leaves code blocks, text boxes and anything you're typing in alone

![Before and after](before-after.png)

![Sentence colors and reading ruler](ruler.png)

## How the bolding works

Instead of bolding a fixed percentage of each word, FocusRead looks for the first syllable: the starting consonants, the first vowel sound, and one more consonant if two meet in the middle. So you get **rea**ding, **hal**fway, **ex**hausting and **to**gether. Short words just get their first letter. The logic is in `frAnchorLength()` in `defaults.js`.

Pages are processed in small chunks so big sites don't freeze, and a MutationObserver catches content that loads later (infinite scroll, comments, etc).

## Privacy

Everything runs locally in your browser. FocusRead doesn't collect or send any data. Your settings are saved with `chrome.storage.sync`. Full policy: [privacy policy](https://claude.ai/artifact/MZFxcYTsVnPpXE4bw3uAyH)

## Run it locally

1. Clone this repo
2. Go to `chrome://extensions` and turn on Developer mode
3. Click **Load unpacked** and pick the repo folder

## Files

| File | What it does |
| --- | --- |
| `manifest.json` | Extension config (Manifest V3) |
| `defaults.js` | Default settings, color palette and the syllable logic |
| `content.js` | Runs on pages and restyles the text |
| `popup.html` / `popup.css` / `popup.js` | Settings popup |

## Ideas for later

- Keyboard shortcut to toggle it
- Palette for dark mode sites
- Firefox version

Suggestions and pull requests are welcome!
