chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") {
    chrome.storage.local.set({ firstSeen: Date.now() });
    chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") });
  }
});

// keyboard shortcut flips the main switch
chrome.commands.onCommand.addListener(cmd => {
  if (cmd !== "toggle-focusread") return;
  chrome.storage.sync.get({ enabled: true }, s => chrome.storage.sync.set({ enabled: !s.enabled }));
});
