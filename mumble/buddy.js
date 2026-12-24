// Draws the creature and its speech bubble. Runs on every page, inside a closed
// shadow root so websites can't read the bubble or press its buttons.
(() => {
  document.dispatchEvent(new CustomEvent('mumble-buddy-replace'));
  const onClaude = location.hostname === 'claude.ai';
  const post = m => { try { return chrome.runtime.sendMessage(m).catch(() => {}); } catch { return Promise.resolve(); } };

  const CSS = `
  :host{all:initial}
  *{box-sizing:border-box;margin:0}
  .wrap{position:fixed;bottom:14px;right:18px;display:flex;flex-direction:column;align-items:flex-end;
    font:500 14px/1.4 ui-rounded,"SF Pro Rounded","Segoe UI",system-ui,sans-serif;color:#2B2140;pointer-events:none}
  .wrap.left{right:auto;left:18px;align-items:flex-start}
  .wrap.pip{inset:0;padding:10px;justify-content:flex-end;align-items:center;background:#EFE9F7}
  .wrap{--s:1;--w:calc(92px*var(--s));--h:calc(86px*var(--s))}
  .wrap[data-size=small]{--s:.75}.wrap[data-size=large]{--s:1.4}
  .wrap[data-custom]{--w:calc(104px*var(--s));--h:calc(104px*var(--s))}
  .pal{position:relative;width:var(--w);height:var(--h);pointer-events:auto;cursor:pointer;background:none;border:0;padding:0}
  .pal:focus-visible,.b:focus-visible{outline:3px solid #E8674A;outline-offset:2px;border-radius:12px}
  svg{width:100%;height:100%;overflow:visible;display:block;filter:drop-shadow(0 2px 3px rgba(30,15,60,.28))}
  .body,.head,.mouth,.lid,.foot{transform-box:fill-box}
  .body{transform-origin:50% 100%;animation:breathe 4.5s ease-in-out infinite}
  .open-eyes{display:none}.shut{display:block}
  .mouth{transform-origin:50% 0;transform:scale(.35,.06);opacity:0;transition:transform .28s cubic-bezier(.3,1.7,.5,1),opacity .1s}
  .foot{transform-origin:50% 100%}
  img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;object-position:50% 100%;transform-origin:50% 100%;animation:breathe 4.5s ease-in-out infinite;filter:drop-shadow(0 2px 3px rgba(30,15,60,.28))}
  .working img{animation:groove 1.1s ease-in-out infinite}.alert img{animation:hop .5s ease-out 1}
  .custom svg{display:none}
  .working .open-eyes,.alert .open-eyes{display:block}.working .shut,.alert .shut{display:none}
  .working .body{animation:groove 1.1s ease-in-out infinite}
  .working .f2{animation:tap .55s ease-in-out infinite alternate}
  .open-eyes{transform-box:fill-box;transform-origin:50% 50%;animation:blink 4s infinite}
  .working .pupils{animation:look 5s ease-in-out infinite}
  .alert .mouth{transform:none;opacity:1}.alert .smile{opacity:0}
  .alert .body{animation:hop .5s ease-out 1}
  .bubble{pointer-events:auto;position:relative;width:max-content;max-width:min(270px,calc(100vw - 40px));margin-bottom:12px;padding:11px 13px 12px;
    background:#fff;border:2px solid #2B2140;border-radius:16px;box-shadow:0 6px 20px rgba(30,15,60,.2);
    transform-origin:calc(100% - 46px) calc(100% + 40px);animation:speak .32s cubic-bezier(.3,1.4,.5,1)}
  .left .bubble{transform-origin:46px calc(100% + 40px)}.pip .bubble{transform-origin:50% 100%}
  .bubble:after{content:"";position:absolute;bottom:-9px;right:calc(var(--w)/2 - 8px);width:14px;height:14px;background:#fff;
    border:solid #2B2140;border-width:0 2px 2px 0;transform:rotate(45deg)}
  .left .bubble:after{right:auto;left:calc(var(--w)/2 - 8px)}.pip .bubble:after{right:calc(50% - 7px)}
  .say{font-size:16px;font-weight:700;padding-right:26px}
  .chat{font-size:12px;color:#655A7A;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:236px}
  .ask{margin-top:7px;max-height:120px;overflow:auto;font-size:13px;white-space:pre-line;overflow-wrap:anywhere}
  .row{display:flex;gap:7px;margin-top:10px;flex-wrap:wrap}
  .b{font:inherit;font-weight:650;font-size:13px;min-height:32px;padding:5px 13px;border-radius:10px;border:2px solid #2B2140;background:#fff;color:#2B2140;cursor:pointer}
  .b:hover{background:#EFE9F7}.b.main{background:#5B3FA0;border-color:#5B3FA0;color:#fff}.b.main:hover{background:#482F85}
  .b:disabled{opacity:.5;cursor:default}
  .x{position:absolute;top:5px;right:5px;width:28px;height:28px;min-height:0;padding:0;border:0;font-size:17px;line-height:1;background:none}
  .more{font-size:12px;color:#655A7A;margin-top:8px}
  .pop{position:absolute;right:calc(var(--w) + 6px);bottom:20px;white-space:nowrap;visibility:hidden;pointer-events:auto;transition:visibility 0s .6s}
  .pop:after{content:"";position:absolute;inset:-14px -14px} /* fills the gap so the mouse can cross it */
  .left .pop{right:auto;left:calc(var(--w) + 6px)}
  .dock{position:relative}.dock:hover .pop,.dock:focus-within .pop{visibility:visible;transition-delay:0s}
  /* Floating window: Mumble on the left, bubble on the right, scrolling if it's small. */
  @media (max-height:389px){
    .wrap.pip{flex-direction:row-reverse;justify-content:center;align-items:center;gap:13px;padding:6px}
    .pip .dock{flex:none}
    .pip .pal{display:block;width:clamp(44px,calc(23vw*var(--s)),calc(.83*var(--w)));height:auto;aspect-ratio:92/86}
    .pip[data-custom] .pal{aspect-ratio:1;max-height:calc(100vh - 12px)}
    .pip .slot{position:relative;min-width:0}
    .pip .slot:empty{display:none}
    .pip .bubble{margin:0;max-width:100%;max-height:calc(100vh - 12px);overflow:auto;scrollbar-width:thin;scrollbar-color:#B9ABD6 transparent;transform-origin:0 50%}
    .pip .bubble:after{display:none}
    .pip .slot:before{content:"";position:absolute;z-index:1;left:-6px;top:calc(50% - 7px);width:12px;height:12px;background:#fff;border:solid #2B2140;border-width:0 0 2px 2px;transform:rotate(45deg)}
    .pip .ask{max-height:none}
    .pip .see{display:none} /* clicking Mumble does the same */
  }
  @media (max-height:150px){
    .pip .bubble{padding:6px 9px 7px;border-radius:12px}
    .wrap.pip{gap:10px}.pip .say{font-size:13px;line-height:1.25;padding-right:20px}
    .pip .finished .chat,.pip .question .chat{display:none}
    .pip .row{margin-top:5px;gap:5px}.pip .b{min-height:28px;padding:3px 9px;font-size:12px}
    .pip .x{top:1px;right:1px;width:24px;height:24px;min-height:0;padding:0}
  }
  @keyframes breathe{50%{transform:scale(1.025,.97)}}
  @keyframes groove{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg) translateY(-2px)}}
  @keyframes tap{to{transform:rotate(-14deg)}}
  @keyframes look{0%,40%{transform:translateX(-2px)}50%,90%{transform:translateX(2.5px)}}
  @keyframes blink{0%,94%,100%{transform:scaleY(1)}97%{transform:scaleY(.08)}}
  @keyframes hop{0%{transform:scale(1.08,.86)}45%{transform:translateY(-11px) scale(.95,1.07)}100%{transform:none}}
  @keyframes speak{from{transform:scale(.1);opacity:0}}
  @media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;

  // Mumble: an original character. Swap this drawing to change the creature;
  // keep the class names so the animations still work.
  const ART = ['svg', { viewBox: '0 0 120 112', 'aria-hidden': 'true' },
    ['ellipse', { class: 'foot f1', cx: 43, cy: 104, rx: 13, ry: 7, fill: '#402A78' }],
    ['ellipse', { class: 'foot f2', cx: 78, cy: 104, rx: 13, ry: 7, fill: '#402A78' }],
    ['g', { class: 'body' },
      ['path', { d: 'M60 20C91 20 105 44 105 69C105 93 88 103 60 103C32 103 15 93 15 69C15 44 29 20 60 20Z', fill: '#7A5CC7' }],
      ['path', { d: 'M60 67C80 67 90 76 88 87C86 97 74 100 60 100C46 100 34 97 32 87C30 76 40 67 60 67Z', fill: '#EADFFA' }],
      ['path', { d: 'M16 57C14 8 106 8 104 57', fill: 'none', stroke: '#2B2140', 'stroke-width': 6, 'stroke-linecap': 'round' }],
      ['rect', { x: 5, y: 47, width: 18, height: 30, rx: 9, fill: '#E8674A' }],
      ['rect', { x: 97, y: 47, width: 18, height: 30, rx: 9, fill: '#E8674A' }],
      ['g', { class: 'shut', fill: 'none', stroke: '#2B2140', 'stroke-width': 3.5, 'stroke-linecap': 'round' },
        ['path', { d: 'M36 52Q43 58 50 52' }], ['path', { d: 'M70 52Q77 58 84 52' }]],
      ['g', { class: 'open-eyes' },
        ['circle', { cx: 43, cy: 50, r: 10, fill: '#fff' }], ['circle', { cx: 77, cy: 50, r: 10, fill: '#fff' }],
        ['g', { class: 'pupils', fill: '#2B2140' }, ['circle', { cx: 44, cy: 51, r: 5.5 }], ['circle', { cx: 76, cy: 51, r: 5.5 }]]],
      ['path', { class: 'smile', d: 'M52 71Q60 77 68 71', fill: 'none', stroke: '#2B2140', 'stroke-width': 3.5, 'stroke-linecap': 'round' }],
      ['g', { class: 'mouth' },
        ['ellipse', { cx: 60, cy: 80, rx: 20, ry: 15, fill: '#2B2140' }],
        ['ellipse', { cx: 60, cy: 88, rx: 12, ry: 6, fill: '#E8674A' }]]]];

  const SAY = { finished: 'Finished!', question: 'I have a question!', permission: 'Can I do this?' };

  function createBuddy(doc) {
    const win = doc.defaultView;
    const host = doc.createElement('div');
    host.style.cssText = 'all:initial!important;position:fixed!important;z-index:2147483647!important;width:0!important;height:0!important';
    const root = host.attachShadow({ mode: 'closed' });
    const sheet = new win.CSSStyleSheet(); sheet.replaceSync(CSS); root.adoptedStyleSheets = [sheet];
    const draw = ([tag, attrs, ...kids]) => {
      const n = doc.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const k in attrs) n.setAttribute(k, attrs[k]);
      n.append(...kids.map(draw)); return n;
    };
    const el = (tag, cls, text) => { const n = doc.createElement(tag); n.className = cls; if (text) n.textContent = text; return n; };
    const btn = (cls, text, fn) => { const b = el('button', 'b ' + cls, text); b.addEventListener('click', e => { if (e.isTrusted) fn(b); }); return b; };

    const wrap = el('div', 'wrap'), slot = el('div', 'slot'), dock = el('div', 'dock');
    slot.setAttribute('role', 'status');
    const pal = el('button', 'pal'); pal.append(draw(ART));
    pal.addEventListener('click', e => { if (e.isTrusted) post({ type: 'open', tabId: view?.alert?.tabId }); });
    dock.append(pal); wrap.append(slot, dock); root.append(wrap);
    if (doc === document && onClaude && 'documentPictureInPicture' in window)
      dock.append(btn('pop', 'Keep on top of all apps', popOut));

    let view = null, shown = '', pics = {};
    const img = el('img', ''); img.alt = '';
    const dress = () => {
      const asleep = view && !view.alert && !view.working;
      const src = (view?.alert && pics.talk) || (asleep && pics.sleep) || pics.pic;
      pal.classList.toggle('custom', !!src); wrap.toggleAttribute('data-custom', !!src);
      if (!src) return img.remove();
      if (img.src !== src) img.src = src;
      if (!img.isConnected) pal.append(img);
    };
    return {
      host,
      setPics(p) { pics = p; dress(); },
      update(v) {
        view = v; dress(); wrap.dataset.size = v.size;
        const a = v.alert, mood = a ? 'alert' : v.working ? 'working' : 'asleep';
        const cls = `wrap ${mood} ${v.pip && doc !== document ? 'pip' : v.corner}`;
        if (wrap.className !== cls) wrap.className = cls; // don't restart animations for nothing
        pal.setAttribute('aria-label', v.hasChat ? 'Go to Claude' : 'Mumble');
        pal.title = a ? 'Go to this chat' : v.working ? 'Claude is working. Click to go there.' : 'Nothing running';
        const key = a ? JSON.stringify([a, v.more]) : '';
        if (key === shown) return;
        shown = key; slot.replaceChildren();
        if (!a) return;
        const bub = el('div', 'bubble ' + a.kind);
        bub.append(el('div', 'say', SAY[a.kind]), el('div', 'chat', a.title));
        const x = btn('x', '×', () => post({ type: 'dismiss', tabId: a.tabId, id: a.id })); x.setAttribute('aria-label', 'Dismiss');
        bub.append(x);
        if (a.text) bub.append(el('div', 'ask', a.text));
        if (a.failed) bub.append(el('div', 'more', "I couldn't tell if that went through. Please check in Claude."));
        const row = el('div', 'row');
        const go = main => btn(main ? 'main' : '', 'Go back to Claude', () => post({ type: 'open', tabId: a.tabId }));
        if (a.sending) row.append(el('div', 'chat', 'Sending your answer…'));
        else if (a.kind === 'permission' && a.canAnswer) {
          const reply = ans => () => { row.querySelectorAll('button').forEach(b => (b.disabled = true)); post({ type: 'answer', answer: ans, tabId: a.tabId, id: a.id }); };
          row.append(btn('main', 'Yes', reply('yes')), btn('', 'No', reply('no')), btn('see', 'See chat', () => post({ type: 'open', tabId: a.tabId })));
        } else row.append(go(true));
        bub.append(row);
        if (v.more) bub.append(el('div', 'more', `+ ${v.more} more chat${v.more > 1 ? 's' : ''} waiting`));
        slot.append(bub);
      }
    };
  }

  const page = createBuddy(document);
  let floating = null, last = null, pics = {};
  const loadPics = () => chrome.storage.local.get(['pic', 'talk', 'sleep']).then(p => { pics = p; page.setPics(p); floating?.setPics(p); }).catch(() => {});
  const onPics = c => { if (c.pic || c.talk || c.sleep) loadPics(); };
  chrome.storage.onChanged.addListener(onPics); loadPics();
  async function popOut() {
    const w = await window.documentPictureInPicture.requestWindow({ width: 330, height: 220 });
    w.document.title = 'Mumble';
    floating = createBuddy(w.document); w.document.body.append(floating.host);
    floating.setPics(pics);
    if (last) floating.update({ ...last, pip: true });
    w.addEventListener('pagehide', () => { floating = null; post({ type: 'pip', open: false }); });
    post({ type: 'pip', open: true });
  }
  function show(v) {
    if (!v) return;
    last = v;
    if (!v.on || v.hideInPage) page.host.remove();
    else if (!page.host.isConnected) document.documentElement.append(page.host);
    page.update(v);
    floating?.update(v);
  }
  const listen = (msg, _s, reply) => { if (msg.type === 'view') show(msg); if (msg.type === 'ping') reply(page.host.isConnected || floating ? 'here' : 'hidden'); };
  chrome.runtime.onMessage.addListener(listen);
  document.addEventListener('mumble-buddy-replace', () => { page.host.remove(); try { chrome.runtime.onMessage.removeListener(listen); chrome.storage.onChanged.removeListener(onPics); } catch {} });
  const hello = () => post({ type: 'hello' }).then(show);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) hello(); });
  hello();
})();
