const $ = id => document.getElementById(id), EMPTY = { pic: 'Mumble', talk: 'Same as normal' };
const say = t => ($('msg').textContent = t);
function preview(id, url) {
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
for (const id of ['pic', 'talk']) $(id).addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try { const url = await prepare(f); await chrome.storage.local.set({ [id]: url }); preview(id, url); say('Saved. Your creature is updated on every tab.'); }
  catch (err) { say(err.message.startsWith('That GIF') ? err.message : "That file couldn't be opened as a picture."); }
});
$('reset').addEventListener('click', async () => {
  await chrome.storage.local.remove(['pic', 'talk']); for (const id of ['pic', 'talk']) { $(id).value = ''; preview(id); } say('Mumble is back.');
});
chrome.storage.local.get(['pic', 'talk']).then(s => { preview('pic', s.pic); preview('talk', s.talk); });
