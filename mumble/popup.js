const DEFAULTS = { on: true, sound: true, corner: 'right', size: 'medium' };
chrome.storage.local.get(DEFAULTS).then(s => {
  for (const id in DEFAULTS) {
    const el = document.getElementById(id), prop = el.type === 'checkbox' ? 'checked' : 'value';
    el[prop] = s[id];
    el.addEventListener('change', async () => { await chrome.storage.local.set({ [id]: el[prop] }); chrome.runtime.sendMessage({ type: 'settings' }); });
  }
});
document.getElementById('creature').addEventListener('click', () => chrome.runtime.openOptionsPage());
document.getElementById('report').addEventListener('click', async e => {
  const b = e.target, r = await chrome.runtime.sendMessage({ type: 'report' });
  await navigator.clipboard.writeText(JSON.stringify(r, null, 1)).then(() => (b.textContent = 'Copied'), () => (b.textContent = "Couldn't copy"));
});
