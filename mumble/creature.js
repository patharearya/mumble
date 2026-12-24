const $ = id => document.getElementById(id), EMPTY = { pic: 'Mumble', talk: 'Same as normal', sleep: 'Same as normal' };
const KEYS = Object.keys(EMPTY);
const say = t => ($('msg').textContent = t);
function preview(id, url) {
  $('remove-' + id).hidden = !url;
  if (!url) return void ($('show-' + id).textContent = EMPTY[id]);
  const i = new Image(); i.src = url; i.alt = ''; $('show-' + id).replaceChildren(i);
}
const read = f => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(f); });
async function prepare(file) {
  if (file.type === 'image/gif') { // keep GIFs as they are so they stay animated
    if (file.size > 2e6) throw new Error('That GIF is over 2 MB. Please use a smaller one.');
    return read(file);
  }
  return trimPicture(file);
}
for (const id of KEYS) $(id).addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try { const url = await prepare(f); await chrome.storage.local.set({ [id]: url }); preview(id, url); say('Saved. Your creature is updated on every tab.'); }
  catch (err) { e.target.value = ''; say(err.message.startsWith('That GIF') ? err.message : "That file couldn't be opened as a picture."); }
});
async function clear(ids, message) {
  await chrome.storage.local.remove(ids);
  for (const id of ids) { $(id).value = ''; preview(id); }
  say(message);
}
for (const id of KEYS) $('remove-' + id).addEventListener('click', () => clear([id], 'Picture removed.'));
$('reset').addEventListener('click', () => clear(KEYS, 'Mumble is back.'));
chrome.storage.local.get(KEYS).then(s => KEYS.forEach(id => preview(id, s[id])));
