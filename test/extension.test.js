// Loads the real extension into Chromium and runs it against a mock Claude page.
// Run from the repo root: npm install && npx playwright install chromium && npm test
const { chromium } = require('playwright'); const path=require('path'),fs=require('fs');
const EXT=path.resolve(__dirname,'../mumble');
const claude=`<title>Trip budget - Claude</title><body><div id=r></div><div id=c></div><script>
window.clicked=[];
work=()=>{r.innerHTML='<div data-is-streaming="true">thinking</div>';c.innerHTML='<button data-testid="chat-input-stop" aria-label="Stop response">x</button>'};
done=(t)=>{r.innerHTML='<div data-is-streaming="false">'+t+'</div>';c.innerHTML=''};
perm=(t,sticky)=>{r.innerHTML='<div data-is-streaming="true">thinking</div><div><p>'+t+'</p><div><button>Always allow</button><button>Allow once <kbd>Ctrl</kbd><kbd>⏎</kbd></button><button>Deny <kbd>Esc</kbd></button></div></div>';
 r.querySelectorAll('button').forEach(b=>b.onclick=()=>{clicked.push(b.innerText);if(!sticky)work()})};
ask=()=>{r.innerHTML='<div data-is-streaming="true">x</div><div><p>Which one?</p><div role=radio>A</div><button>Skip</button></div>'};
</script>`;
process.chdir(__dirname); fs.mkdirSync('shots',{recursive:true});
let fails=0; const ok=(n,c,x='')=>{console.log(c?'PASS':'FAIL',n,c?'':JSON.stringify(x)); if(!c)fails++}; const W=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ctx=await chromium.launchPersistentContext('',{headless:false,viewport:{width:900,height:600},args:['--disable-extensions-except='+EXT,'--load-extension='+EXT]});
 await ctx.route('https://claude.ai/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:claude}));
 await ctx.route('https://example.com/**',r=>r.fulfill({contentType:'text/html',headers:{'content-security-policy':"default-src 'none'; require-trusted-types-for 'script'"},body:'<title>Other</title><h1 style="font:28px Georgia;margin:40px">Some other website</h1>'}));
 const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker'); sw.on('console',m=>console.log('SW',m.text()));
 const cl=await ctx.newPage(); await cl.goto('https://claude.ai/chat/abc');
 const ot=await ctx.newPage(); await ot.goto('https://example.com/'); await W(600);
 const st=async()=>sw.evaluate(()=>Object.values(chats)[0]);
 const active=async()=>sw.evaluate(async()=>(await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0].url);
 const shot=n=>ot.screenshot({path:'shots/'+n+'.png'});
 // coordinates of a bubble button via CDP pierce
 const cdp=await ctx.newCDPSession(ot);
 const click=async(text)=>{const {root}=await cdp.send('DOM.getDocument',{depth:-1,pierce:true});let hit;const tx=n=>(n.nodeValue||'')+(n.children||[]).map(tx).join('');(function w(n){if(n.nodeName==='BUTTON'&&(tx(n)===text||(text==='PAL'&&(n.attributes||[]).includes('pal'))))hit=n;[...(n.children||[]),...(n.shadowRoots||[])].forEach(w)})(root);
  if(!hit)return false;const {model:{content:q}}=await cdp.send('DOM.getBoxModel',{nodeId:hit.nodeId});await ot.mouse.click((q[0]+q[2])/2,(q[1]+q[5])/2);await W(900);return true};
 await shot('0-asleep');
 await cl.evaluate(()=>work()); await W(900); ok('working',(await st()).state==='working',await st()); await shot('1-working');
 await cl.evaluate(()=>done('All set.')); await W(700); ok('waits before finished',!(await st()).alert); await W(2300); ok('finished',(await st()).alert==='finished',await st()); await shot('2-finished');
 ok('go back button',await click('Go back to Claude')); ok('goes to claude',(await active()).includes('claude.ai'),await active()); ok('cleared',!(await st()).alert);
 await cl.evaluate(()=>{work();setTimeout(()=>done('x'),600)}); await W(3500); ok('silent while looking',!(await st()).alert,await st());
 await ot.bringToFront(); await W(400);
 await cl.evaluate(()=>{work();setTimeout(()=>done('<div data-cds=Prose><p>Sure thing.</p><p>What did you do on Saturday? 😊</p></div><p>Claude is AI and can make mistakes.</p><button>Copy</button>'),600)}); await W(3500); ok('question in text',(await st()).alert==='question',await st());
 ok('dismiss',await click('×')&&!(await st()).alert);
 await cl.evaluate(()=>{work();setTimeout(()=>done('<p>Who was there? Nobody.</p><p>The lamp went dark.</p>'),600)}); await W(3500); ok('story with inner question is finished',(await st()).alert==='finished',await st()); await click('×');
 const says=async(name,html,want)=>{await cl.evaluate(h=>{work();setTimeout(()=>done(h),600)},html);await W(3300);ok(name,(await st()).alert===want,await st());await click('×')};
 await says('list of questions then a sentence','<p>Happy to!</p><ol><li><p>How did you sleep?</p></li><li>What would make you think, “that was a good day”?</li></ol><p>If you’d rather go one at a time, just answer the first one and I’ll follow up from there.</p>','question');
 await says('question then short line','<p>What did you eat?</p><p>Take your time and I’ll wait.</p>','question');
 await says('story dialogue is finished','<p>“Who goes there?”</p><p>The dragon looked down at you and shook.</p>','finished');
 await says('normal list is finished','<ul><li>Milk</li><li>Eggs</li></ul><p>That covers it.</p>','finished');
 await says('questions early in a long answer','<ul><li>Why?</li><li>How?</li></ul><p>One.</p><p>Two.</p><p>Three.</p>','finished');
 await cl.evaluate(()=>{work();}); await W(500); await cl.evaluate(()=>ask()); await W(900); ok('question card',(await st()).alert==='question',await st());await shot('3-question');
 await cl.evaluate(()=>perm('Claude wants to use Google Calendar: create event "Dentist" on Friday at 3 PM')); await W(900); let s=await st(); ok('permission',s.alert==='permission'&&s.canAnswer,s); await shot('4-permission');
 await cl.evaluate(()=>perm('Claude wants to use <button>Create file</button> <span>Create file, description</span> from <b>Google Drive</b> <button>Manage connector</button> <a href=#>Privacy Policy\uE123</a></p><div>Title <span>Title, description</span></div><div>Mumble test 2.0</div><div>Content mime type <span>Content mime type, description</span></div><div>application/vnd.google-apps.document</div><p>')); await W(900); s=await st(); ok('clean wording',s.text==='Claude wants to use Create file from Google Drive\nTitle: Mumble test 2.0\nType: Google Doc'&&s.canAnswer,s); await shot('4-permission');
 await cl.evaluate(()=>perm('Claude wants to use from Google Drive')); await W(900); ok('missing tool name blocks yes/no',!(await st()).canAnswer,await st());
 await cl.evaluate(()=>perm('Claude wants to use <button>Create file</button> from Google Drive')); await W(900);
 ok('yes',await click('Yes')); let c=await cl.evaluate(()=>clicked); ok('yes presses Allow once only',c.length===1&&/Allow once/.test(c[0]),c); ok('back to working',(await st()).state==='working'&&!(await st()).alert,await st());
 await cl.evaluate(()=>perm('Claude wants to delete a file')); await W(900); await click('No'); c=await cl.evaluate(()=>clicked); ok('no presses Deny',/Deny/.test(c[1]),c);
 await cl.evaluate(()=>perm('Claude wants to send '+'a long thing '.repeat(80))); await W(900); s=await st(); ok('long prompt has no yes/no',s.alert==='permission'&&!s.canAnswer,s);
 await cl.evaluate(()=>{perm('Claude wants to make a lingering box',true);r.querySelectorAll('button').forEach(b=>b.onclick=()=>setTimeout(()=>{r.querySelector('[data-is-streaming]').textContent='Didnt run it. Carrying on'},1500))}); await W(900); await click('No'); await shot('4b-sending'); await W(2500);
 ok('lingering box counts as answered',!(await st()).alert&&!(await st()).failed&&(await st()).state==='working',await st());
 await cl.evaluate(()=>{r.querySelector('[data-is-streaming]').dataset.isStreaming='false';c.innerHTML=''}); await W(3500); ok('finish noticed despite old box',(await st()).alert==='finished',await st());
 await cl.evaluate(()=>perm('Claude wants to do a sticky thing',true)); await W(900); await click('Yes'); await W(9500); ok('dead button reported',(await st()).failed===true&&!(await st()).canAnswer,await st()); await shot('5-failed');
 await cl.evaluate(()=>{work()});await W(600);await cl.evaluate(()=>{history.pushState({},'','/chat/other');done('old')});await W(3000);ok('switching chats is not finished',!(await st()).alert,await st());
 // hidden from page
 ok('page cannot see inside',await ot.evaluate(()=>[...document.documentElement.children].every(e=>!e.shadowRoot)));
 // pip
 await cl.bringToFront(); await W(500); const cd2=await ctx.newCDPSession(cl); await cl.mouse.move(845,555); await W(400); for(let x=845;x>=720;x-=3){await cl.mouse.move(x,557);await W(25)} await W(900); await cl.screenshot({path:'shots/6-popbtn.png'});
 const pp=ctx.waitForEvent('page',{timeout:4000}).catch(()=>null); await cl.mouse.down();await cl.mouse.up(); const p=await pp; await W(800);
 ok('pop-out open',(await sw.evaluate(()=>pipTab))!==null); 
 await cl.evaluate(()=>perm('Claude wants to use Gmail: search for "flight"')); await ot.bringToFront(); await W(1200); if(p)await p.screenshot({path:'shots/7-pip.png'}).catch(e=>console.log('pip shot',e.message.slice(0,80))); await shot('8-hidden-when-pip');
 const sizes=[[210,88],[330,220],[330,420]];
 const kinds={fin:()=>{work();setTimeout(()=>done('ok'),300)},perm:()=>perm('Claude wants to use <button>Create file</button> <span>Create file, description</span> from Google Drive</p><div>Title <span>Title, description</span></div><div>Mumble test 4</div><p>')};
 for(const k in kinds){await cl.evaluate(kinds[k]);await W(3000);for(const [w,h] of sizes){await p.setViewportSize({width:w,height:h});await W(500);await p.screenshot({path:`shots/pip-${k}-${h}.png`})}}
 if(await sw.evaluate(()=>pipTab)!==null)await sw.evaluate(()=>run(async()=>{pipTab=null;await publish()}));
 const id=sw.url().split('/')[2],op=await ctx.newPage();await op.goto('chrome-extension://'+id+'/creature.html');
 await op.setInputFiles('#pic','fixtures/normal.png');await W(500);await op.setInputFiles('#talk','fixtures/talking.png');await W(500);ok('saved',/Saved/.test(await op.textContent('#msg')));await op.screenshot({path:'shots/9-page.png'});
 await op.setInputFiles('#talk','extension.test.js');await W(400);ok('bad file message',/couldn't/.test(await op.textContent('#msg')));
 await ot.bringToFront();await W(900);await shot('10-custom-talk');await cl.evaluate(()=>work());await W(900);await shot('11-custom-work');
 for(const z of ['small','large']){await sw.evaluate(async z=>{await chrome.storage.local.set({size:z});await run(publish)},z);await W(500);await shot('size-'+z)} await cl.evaluate(()=>perm('Claude wants to use Gmail: search'));await W(900);await shot('size-large-talk');
 await sw.evaluate(async()=>{await chrome.storage.local.set({size:'medium'});await run(publish)});
 const shownPic=()=>sw.evaluate(async()=>chrome.storage.local.get(['pic','talk','sleep']));
 await op.setInputFiles('#sleep','fixtures/sleeping.png');const t0=Date.now();while(!(await shownPic()).sleep&&Date.now()-t0<6000)await W(100);console.log('saved after',Date.now()-t0,'ms');ok('sleeping picture saved',!!(await shownPic()).sleep);await op.screenshot({path:'shots/9b-page.png',fullPage:true});
 // read the picture on screen by its shape in the corner: sleeping is wide, normal is round
 const look=async n=>{await ot.bringToFront();await W(900);await shot(n);const {root}=await cdp.send('DOM.getDocument',{depth:-1,pierce:true});let src='';(function w(x){if(x.nodeName==='IMG')src=x.attributes[x.attributes.indexOf('src')+1];[...(x.children||[]),...(x.shadowRoots||[])].forEach(w)})(root);const p=await shownPic();return Object.keys(p).find(k=>p[k]===src)};
 await cl.evaluate(()=>work());ok('normal while working',await look('s-work')==='pic');
 await cl.evaluate(()=>done('ok'));await W(3000);ok('talking when finished',await look('s-talk')==='talk');
 await click('×');ok('sleeping when idle',await look('s-sleep')==='sleep');
 await op.click('#remove-sleep');await W(400);ok('normal when no sleeping picture',await look('s-nosleep')==='pic');
 await op.click('#reset');await W(500);ok('reset',await sw.evaluate(async()=>!(await chrome.storage.local.get('pic')).pic));
 await cl.evaluate(()=>perm('secret text here'));await W(900);const rep=await op.evaluate(()=>chrome.runtime.sendMessage({type:'report'}));ok('report',rep.tabs[0].buttons.length===3&&!JSON.stringify(rep).includes('secret'),rep);console.log('saved',JSON.stringify(rep.tabs));
 const pu=await ctx.newPage();await pu.goto('chrome-extension://'+id+'/popup.html');await pu.setViewportSize({width:262,height:340});await pu.screenshot({path:'shots/12-popup.png'});
 await cl.close(); await W(600); ok('closing tab clears',await sw.evaluate(()=>pipTab===null&&Object.keys(chats).length===0));
 console.log(fails?fails+' failed':'All passed'); await ctx.close(); process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
