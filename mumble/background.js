// Keeps track of every open Claude tab and tells the creature what to show.
importScripts('trim.js');
const CLAUDE = 'https://claude.ai/*';
const SETTLE_MS = 1500; // Claude must stay stopped this long before we say "finished"
const DEFAULTS = { on: true, sound: true, corner: 'right', size: 'medium' };
const RANK = { permission: 0, question: 1, finished: 2 };

// chats: { [tabId]: { state, path, title, text, canAnswer, alert, id } }
let chats = {}, pipTab = null, nextId = 1;
const loaded = chrome.storage.session.get(['chats', 'pipTab', 'nextId']).then(s => {
  chats = s.chats || {}; pipTab = s.pipTab ?? null; nextId = s.nextId || 1;
});
const settings = async () => ({ ...DEFAULTS, ...(await chrome.storage.local.get(DEFAULTS)) });

// Run jobs one at a time so two tabs can't overwrite each other's state.
let queue = loaded;
const run = job => (queue = queue.then(job).catch(e => console.warn('[Mumble]', e)));

async function lookingAt(tabId) {
  try {
    const tab = await chrome.tabs.get(tabId);
    return tab.active && (await chrome.windows.get(tab.windowId)).focused;
  } catch { return false; }
}

function viewFor(tabId, set) {
  const isPip = tabId === pipTab;
  const list = Object.entries(chats)
    .filter(([id, c]) => c.alert && (isPip || +id !== tabId))
    .sort((a, b) => RANK[a[1].alert] - RANK[b[1].alert] || a[1].id - b[1].id);
  const [top] = list;
  return {
    type: 'view', on: set.on, corner: set.corner, size: set.size, pip: isPip, hideInPage: pipTab !== null,
    working: Object.values(chats).some(c => c.state === 'working'),
    hasChat: Object.keys(chats).length > 0,
    more: Math.max(0, list.length - 1),
    alert: top && { tabId: +top[0], id: top[1].id, kind: top[1].alert, title: top[1].title,
      text: top[1].text, path: top[1].path, canAnswer: top[1].canAnswer, failed: top[1].failed, sending: top[1].sending }
  };
}

async function publish() {
  await chrome.storage.session.set({ chats, pipTab, nextId });
  const set = await settings();
  const count = Object.values(chats).filter(c => c.alert).length;
  chrome.action.setBadgeText({ text: count && set.on ? String(count) : '' });
  chrome.action.setBadgeBackgroundColor({ color: '#C8432B' });
  const ids = new Set((await chrome.tabs.query({ active: true })).map(t => t.id));
  if (pipTab !== null) ids.add(pipTab);
  await Promise.all([...ids].map(id => chrome.tabs.sendMessage(id, viewFor(id, set)).catch(() => {})));
}

// Can the user see the creature right now? If not, use a system notification instead.
async function creatureVisible() {
  if (pipTab !== null) return true;
  const win = await chrome.windows.getLastFocused().catch(() => null);
  if (!win?.focused) return false;
  const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
  return !!tab && chrome.tabs.sendMessage(tab.id, { type: 'ping' }).then(r => r === 'here', () => false);
}

const HEADLINE = { permission: 'Claude needs your permission', question: 'Claude has a question', finished: 'Claude is finished' };

async function raise(tabId, kind) {
  const c = chats[tabId];
  c.alert = kind; c.id = nextId++; c.failed = false; c.sending = false;
  const set = await settings();
  if (!set.on) return;
  if (set.sound) playSound(kind);
  if (!(await creatureVisible())) {
    chrome.notifications.create('mumble-' + tabId, {
      type: 'basic', iconUrl: 'icons/128.png', title: HEADLINE[kind], message: c.title,
      requireInteraction: kind !== 'finished'
    });
  }
}
function clearAlert(tabId) {
  const c = chats[tabId];
  if (c) { c.alert = null; c.failed = false; }
  chrome.notifications.clear('mumble-' + tabId);
}

async function playSound(kind) {
  try {
    if (!(await chrome.offscreen.hasDocument()))
      await chrome.offscreen.createDocument({ url: 'sound.html', reasons: ['AUDIO_PLAYBACK'], justification: 'Play a short chirp when Claude needs you' });
    await chrome.runtime.sendMessage({ type: 'sound', kind });
  } catch (e) { console.warn('[Mumble] sound', e); }
}

const settling = {};
const history = []; // recent states only, for the problem report
async function handle(tabId, s, settled) {
  const old = chats[tabId];
  if (old?.state !== s.state) { history.push(`${new Date().toLocaleTimeString()} ${s.state}`); history.splice(0, history.length - 20); }
  const was = old?.state;
  // Leaving one chat for another in the same tab is not "finished".
  const moved = old && old.path !== s.path && !(was === 'working' && old.path === '/new');

  if (s.state === 'idle' && was && was !== 'idle' && !moved) {
    if (!settled) {
      if (was !== 'working') clearAlert(tabId); // a prompt was just answered or closed
      clearTimeout(settling[tabId]);
      settling[tabId] = setTimeout(async () => {
        const now = await chrome.tabs.sendMessage(tabId, { type: 'get-snapshot' }).catch(() => null);
        if (now) run(async () => { await handle(tabId, now, true); await publish(); });
      }, SETTLE_MS);
      return;
    } else {
      chats[tabId] = { ...old, ...s, text: undefined };
      if (!(await lookingAt(tabId))) await raise(tabId, s.asks ? 'question' : 'finished');
    }
  } else if (s.state === 'permission' || s.state === 'question') {
    const same = was === s.state && old.text === s.text && !moved;
    chats[tabId] = { ...old, ...s };
    if (same && old.failed) chats[tabId].canAnswer = false;
    if (!same) await raiseUnlessLooking(tabId, s.state);
  } else {
    if (moved || s.state === 'working') clearAlert(tabId);
    chats[tabId] = { ...old, ...s, alert: moved || s.state === 'working' ? null : old?.alert };
  }
  // Stop Chrome's Memory Saver from unloading a chat that is still working.
  const busy = chats[tabId].state !== 'idle';
  if (busy !== (was ? was !== 'idle' : false)) chrome.tabs.update(tabId, { autoDiscardable: !busy }).catch(() => {});
}
async function raiseUnlessLooking(tabId, kind) {
  if (await lookingAt(tabId)) { chats[tabId].alert = kind; chats[tabId].id = nextId++; } // waiting, but no noise
  else await raise(tabId, kind);
}

async function goTo(tabId) {
  try {
    const tab = await chrome.tabs.update(tabId, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  } catch { delete chats[tabId]; }
}
// Opening a finished chat counts as seeing it. Permissions stay until they're answered.
function seen(tabId) { if (['finished'].includes(chats[tabId]?.alert) || (chats[tabId]?.alert && chats[tabId].state === 'idle')) clearAlert(tabId); }

// Send Yes or No to the Claude tab, then wait up to 8 seconds for a sign that it worked.
// The waiting happens here because Chrome slows down timers in background tabs.
async function answer(msg) {
  let c;
  await run(async () => {
    c = chats[msg.tabId];
    if (c?.id !== msg.id || c.alert !== 'permission' || c.sending) { c = null; return publish(); }
    c.sending = true; await publish();
  });
  if (!c) return;
  const ask = m => chrome.tabs.sendMessage(msg.tabId, m).catch(() => false);
  let ok = false;
  if (await ask({ type: 'answer', answer: msg.answer, text: c.text, path: c.path })) {
    for (const end = Date.now() + 8000; !ok && Date.now() < end;) {
      await new Promise(r => setTimeout(r, 400));
      ok = await ask({ type: 'answer-done' });
    }
  }
  await run(async () => {
    const now = chats[msg.tabId];
    if (!now) return;
    now.sending = false;
    if (now.id === msg.id && now.alert) {
      if (ok) clearAlert(msg.tabId);
      else { now.failed = true; now.canAnswer = false; }
    }
    await publish();
  });
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const tabId = sender.tab?.id;
  if (msg.type === 'snapshot') run(async () => { await handle(tabId, msg.snap); await publish(); });
  if (msg.type === 'hello') { run(async () => reply(viewFor(tabId, await settings()))); return true; }
  if (msg.type === 'open') run(async () => {
    const id = msg.tabId ?? Object.keys(chats).map(Number).sort((a, b) => (chats[b].state === 'working') - (chats[a].state === 'working'))[0];
    if (id === undefined) return;
    await goTo(id); seen(id); await publish();
  });
  if (msg.type === 'dismiss') run(async () => { if (chats[msg.tabId]?.id === msg.id) clearAlert(msg.tabId); await publish(); });
  if (msg.type === 'answer') answer(msg);
  if (msg.type === 'pip') run(async () => { if (msg.open) pipTab = tabId; else if (pipTab === tabId) pipTab = null; await publish(); });
  if (msg.type === 'settings') run(publish);
  if (msg.type === 'report') {
    (async () => {
      const tabs = [];
      for (const t of await chrome.tabs.query({ url: CLAUDE })) tabs.push(await chrome.tabs.sendMessage(t.id, { type: 'report' }).catch(() => 'no answer (reload this Claude tab)'));
      reply({ version: chrome.runtime.getManifest().version, history, tabs });
    })();
    return true;
  }
});

chrome.notifications.onClicked.addListener(nid => run(async () => {
  const id = +nid.replace('mumble-', ''); chrome.notifications.clear(nid);
  await goTo(id); seen(id); await publish();
}));
chrome.tabs.onActivated.addListener(({ tabId }) => run(async () => { if (await lookingAt(tabId)) seen(tabId); await publish(); }));
chrome.windows.onFocusChanged.addListener(w => { if (w !== chrome.windows.WINDOW_ID_NONE) run(async () => {
  const [t] = await chrome.tabs.query({ active: true, windowId: w });
  if (t) seen(t.id);
  await publish();
}); });
const forget = tabId => run(async () => {
  if (!chats[tabId] && pipTab !== tabId) return;
  clearAlert(tabId); delete chats[tabId]; if (pipTab === tabId) pipTab = null; await publish();
});
chrome.tabs.onRemoved.addListener(forget);
chrome.tabs.onUpdated.addListener((id, info) => { if (info.status === 'loading' && info.url && !info.url.startsWith('https://claude.ai/')) forget(id); });

// Safety net: re-check Claude tabs every 30 seconds in case a page change was missed.
chrome.alarms.create('check', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(async () => {
  for (const t of await chrome.tabs.query({ url: CLAUDE })) {
    const s = await chrome.tabs.sendMessage(t.id, { type: 'get-snapshot' }).catch(() => null);
    if (s) run(async () => { await handle(t.id, s); await publish(); });
  }
});

// Start working in tabs that were already open, so nothing needs reloading.
chrome.runtime.onInstalled.addListener(async () => {
  // Trim pictures that were saved by an older version.
  const saved = await chrome.storage.local.get(['pic', 'talk', 'sleep']);
  for (const k in saved) if (saved[k].startsWith('data:image/png'))
    await trimPicture(await (await fetch(saved[k])).blob()).then(url => chrome.storage.local.set({ [k]: url }), () => {});
  for (const t of await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] })) {
    if (t.discarded) continue;
    const files = t.url?.startsWith('https://claude.ai/') ? ['detect.js', 'buddy.js'] : ['buddy.js'];
    chrome.scripting.executeScript({ target: { tabId: t.id }, files }).catch(() => {});
  }
});
