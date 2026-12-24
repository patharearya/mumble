// Runs on claude.ai only. Works out what Claude is doing by looking at the page.
// If Claude's site changes and Mumble stops noticing things, fix the rules in RULES.
(() => {
  const RULES = {
    working: [
      '[data-is-streaming="true"]',
      '[data-testid="chat-input-stop"]',
      'button[aria-label^="Stop response" i]'
    ],
    lastReply: '[data-is-streaming]',
    replyText: '[data-perf-reply-text],[data-cds="Prose"]',
    paragraph: 'p,li,h1,h2,h3,h4,blockquote',
    anyAllow: /^(always )?(allow|approve)\b/i,      // a permission prompt has one of these...
    anyDeny: /^(deny|decline|reject|don.t allow|keep denied)\b/i, // ...next to one of these
    yes: /^(allow|approve)( once)?$/i,               // "Yes" only ever presses a one-time allow
    no: /^(deny|decline|reject|don.t allow)( once)?$/i,
    skip: /^skip\b/i                                 // question cards have a Skip button
  };
  const MAX_PROMPT = 600; // longer prompts must be read in Claude, so no Yes/No for them

  // Replace any older copy of this script (after an update or reload).
  document.dispatchEvent(new CustomEvent('mumble-detect-replace'));

  const label = b => (b.innerText || b.getAttribute('aria-label') || '')
    .replace(/[^\p{L}\p{N}' ’]+/gu, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^\d+ /, '').replace(/( (enter|esc|escape|return|ctrl|control|cmd|command|shift|alt|\d))+$/i, '');
  const visibleButtons = () => [...document.querySelectorAll('button,[role="button"]')]
    .filter(b => !b.disabled && b.checkVisibility());

  // The request in words. Other buttons stay in, because the tool's name is one of them.
  const FILE_TYPES = { document: 'Google Doc', spreadsheet: 'Google Sheet', presentation: 'Google Slides', folder: 'Google Drive folder' };
  function promptText(box, buttons) {
    let text = box.innerText || '';
    const drop = [
      ...buttons.filter(b => RULES.anyAllow.test(label(b)) || RULES.anyDeny.test(label(b))),
      ...[...box.querySelectorAll('a')].filter(a => /^(privacy policy|learn more|terms)/i.test(a.innerText.trim()))
    ];
    for (const d of drop) {
      const at = d.innerText ? text.lastIndexOf(d.innerText) : -1;
      if (at >= 0) text = text.slice(0, at) + ' ' + text.slice(at + d.innerText.length);
    }
    return text
      .replace(/application\/vnd\.google-apps\.(document|spreadsheet|presentation|folder)\b/g, (_, k) => FILE_TYPES[k])
      .replace(/[\p{Co}\p{Cf}]/gu, '') // icon characters that show up as empty boxes
      .replace(/\s+/g, ' ').trim()
      .replace(/( from .{1,60}?) Manage connector\b/, '$1')
      // Claude's page repeats each name for screen readers: "Title Title, description".
      .replace(/(\b[^,]{1,60}?) \1, description\b/g, (_, name, at, all) =>
        /\bto use $/.test(all.slice(0, at)) ? name : `\n${name === 'Content mime type' ? 'Type' : name}:`)
      .replace(/ +\n/g, '\n');
  }

  // After an answer, the old box can stay on the page while the tab is in the background,
  // because Chrome pauses its closing animation. So also check if the reply has moved on.
  let answered = null;
  function replyMark(box) {
    const own = box.textContent;
    return [...document.querySelectorAll(RULES.lastReply)]
      .map(r => r.dataset.isStreaming + (r.contains(box) ? r.textContent.replace(own, '') : r.textContent).replace(/\d+/g, '')).join('|');
  }
  function wentThrough() {
    if (!answered) return false;
    const { box, button, before } = answered;
    answered.done ||= !button.isConnected || button.disabled || !button.checkVisibility() ||
      !!button.closest('[inert],[aria-hidden="true"],[data-state="closed"]') || replyMark(box) !== before;
    return answered.done;
  }
  // Back in view, animations run again. If a box is still there after that, it's a real one.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(() => { answered = null; send(); }, 2000); });

  function findPermission(buttons) {
    const denies = buttons.filter(b => RULES.anyDeny.test(label(b)));
    for (const deny of denies.reverse()) { // newest prompt is lowest on the page
      let box = deny.parentElement, group = null;
      for (let i = 0; box && box !== document.body && i < 10; i++, box = box.parentElement) {
        const inside = buttons.filter(b => box.contains(b));
        if (!inside.some(b => RULES.anyAllow.test(label(b)))) continue;
        group = inside;
        const text = promptText(box, inside);
        if (text.length < 8) continue; // keep climbing until we find what is being asked
        const only = re => { const m = group.filter(b => re.test(label(b))); return m.length === 1 ? m[0] : null; };
        const unclear = /\bto use from\b/i.test(text); // the tool's name is missing
        if (answered?.done && answered.box === box && answered.text === text) break; // already dealt with
        return { box, text, unclear, yes: only(RULES.yes), no: only(RULES.no) };
      }
    }
    return null;
  }

  function findQuestionCard(buttons) {
    const skip = buttons.find(b => RULES.skip.test(label(b)));
    let box = skip?.parentElement;
    for (let i = 0; box && box !== document.body && i < 8; i++, box = box.parentElement) {
      if (box.querySelector('[role="radio"],[role="checkbox"],[role="option"],input[type="radio"],input[type="checkbox"]')) return true;
    }
    return false;
  }

  // Is Claude waiting for an answer? Looks at paragraphs only, because the reply also
  // holds buttons and small print that come after the text. True when:
  //  1. the last paragraph has a question,
  //  2. the reply closes with a list of questions, plus up to two paragraphs, or
  //  3. a question is followed by one short line to you, like "Take your time and I'll wait."
  function endsWithQuestion() {
    const replies = document.querySelectorAll(RULES.lastReply), last = replies[replies.length - 1];
    if (!last) return false;
    const texts = last.querySelectorAll(RULES.replyText);
    const area = texts[texts.length - 1] || last;
    const paras = [...area.querySelectorAll(RULES.paragraph)].filter(p => p.textContent.trim() && p.checkVisibility() && !p.closest('button,pre,[role="status"]'));
    const closing = paras.length ? paras[paras.length - 1].textContent : area.textContent;
    if (/[?？](?=["'”’)\]*_]*(\s|$))/.test(closing.trim().slice(-400))) return true;

    const list = [...area.querySelectorAll('ol,ul')].filter(l => !l.parentElement.closest('ol,ul')).pop();
    if (list) {
      const items = [...list.children].filter(i => i.matches('li'));
      const asking = items.filter(i => /[?？]["'”’)\]]*$/.test(i.textContent.trim())).length;
      const after = paras.filter(p => !list.contains(p) && list.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING).length;
      if (asking && asking >= items.length / 2 && after <= 2) return true;
    }
    const before = paras[paras.length - 2]?.textContent.trim() || '';
    return /[?？]$/.test(before) && closing.trim().length <= 160 && /\b(you|your|I.ll|let me)\b/i.test(closing);
  }

  // For "Copy problem report". Holds button names and counts, never chat text.
  function report() {
    const known = /allow|approve|deny|decline|reject|skip|submit|stop|continue|cancel|confirm/i;
    const buttons = visibleButtons();
    const frames = [...document.querySelectorAll('iframe')].filter(f => f.checkVisibility()).length;
    return {
      state: snapshot().state,
      buttons: buttons.map(label).filter(t => t.length <= 40 && known.test(t)).slice(0, 25),
      counts: Object.fromEntries([...RULES.working, RULES.lastReply, RULES.replyText].map(s => [s, document.querySelectorAll(s).length])),
      dialogs: document.querySelectorAll('[role="dialog"],[role="alertdialog"]').length, frames
    };
  }

  function snapshot() {
    wentThrough();
    const buttons = visibleButtons();
    const perm = findPermission(buttons);
    const base = {
      path: location.pathname,
      title: document.title.replace(/\s*[-–|\\]\s*Claude\s*$/i, '').trim() || 'Claude'
    };
    if (perm) {
      const short = perm.text.length <= MAX_PROMPT && !perm.unclear;
      return { ...base, state: 'permission', text: short ? perm.text : perm.text.slice(0, 160) + '…',
        canAnswer: short && !!perm.yes && !!perm.no };
    }
    if (findQuestionCard(buttons)) return { ...base, state: 'question' };
    if (RULES.working.some(s => [...document.querySelectorAll(s)].some(e => e.checkVisibility())))
      return { ...base, state: 'working' };
    return { ...base, state: 'idle', asks: endsWithQuestion() };
  }

  let sent = '', timer = 0, observer;
  const stop = () => { observer?.disconnect(); clearTimeout(timer); };
  const send = () => {
    timer = 0;
    const s = snapshot(), key = JSON.stringify(s);
    if (key === sent) return;
    sent = key;
    try { chrome.runtime.sendMessage({ type: 'snapshot', snap: s }).catch(() => {}); } catch { stop(); }
  };
  observer = new MutationObserver(() => { timer ||= setTimeout(send, 300); });
  observer.observe(document.documentElement, {
    subtree: true, childList: true, attributes: true,
    attributeFilter: ['data-is-streaming', 'data-testid', 'aria-label', 'disabled', 'hidden']
  });
  document.addEventListener('mumble-detect-replace', stop);

  // Press Yes or No, but only if the prompt is exactly the one shown in the bubble.
  function press(msg) {
    const p = findPermission(visibleButtons());
    if (!p || p.text !== msg.text || location.pathname !== msg.path) return false;
    const button = msg.answer === 'yes' ? p.yes : p.no;
    if (!button) return false;
    answered = { box: p.box, text: p.text, button, before: replyMark(p.box), done: false };
    button.click();
    return true;
  }

  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg.type === 'get-snapshot') reply(snapshot());
    if (msg.type === 'report') reply(report());
    if (msg.type === 'answer') reply(press(msg));
    if (msg.type === 'answer-done') { const ok = wentThrough(); reply(ok); if (ok) send(); }
  });
  send();
})();
