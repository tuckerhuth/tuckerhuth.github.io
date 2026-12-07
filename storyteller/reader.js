const $=s=>document.querySelector(s);let story,index=0,busy=false,ended=false,retryIndex=null;const cache=new Map();let noteMark=()=>{},noteHeard=()=>{},canHear=false;
// Regular: one text size for the whole story, the largest at which every page fits without
// scrolling. Large: a fixed bigger size; long pages scroll. The choice is remembered on this device.
function fit(){if(!story||story.kind==='comic'||ended)return;const p=$('#passage'),w=$('.words');p.style.fontSize='';if(document.body.classList.contains('large'))return;const text=p.textContent;p.setAttribute('aria-live','off');let size=parseFloat(getComputedStyle(p).fontSize);for(const x of story.passages){p.textContent=x.text;while(w.scrollHeight>w.clientHeight+1&&size>15){size-=1;p.style.fontSize=size+'px';}}p.textContent=text;p.setAttribute('aria-live','polite');}
function textSize(large,remember){document.body.classList.toggle('large',large);$('#regular').setAttribute('aria-pressed',String(!large));$('#large').setAttribute('aria-pressed',String(large));if(remember){try{localStorage.setItem('storytellerText',large?'large':'regular');}catch(e){}}$('.words').scrollTop=0;fit();}
function sceneFor(n){return story.scenes.find(s=>s.id===story.passages[n].sceneId);}
function warm(scene){if(!cache.has(scene.id)){const image=new Image();image.src=scene.image;const promise=image.decode().then(()=>image).catch(e=>{cache.delete(scene.id);throw e;});cache.set(scene.id,promise);}return cache.get(scene.id);}
function preload(){const seen=new Set([sceneFor(index).id]);let count=0;for(let n=index+1;n<story.passages.length&&count<2;n++){const s=sceneFor(n);if(!seen.has(s.id)){seen.add(s.id);count++;warm(s).catch(()=>{});}}}
function controls(){ $('#previous').disabled=busy||index===0;$('#next').disabled=busy||ended;$('#next').textContent=index===story.passages.length-1?'Finish ✓':'→';$('#next').setAttribute('aria-label',index===story.passages.length-1?'Finish':'Next passage');$('#count').textContent=String(index+1).padStart(2,'0')+' / '+story.passages.length;noteMark();}
async function show(n){if(busy)return;busy=true;controls();const scene=sceneFor(n);let failed=false;let indicator=setTimeout(()=>{$('#loading').hidden=false;$('#loading').textContent='Loading illustration…';},250);try{const image=await warm(scene);leaveEnd();index=n;retryIndex=null;$('#art').src=image.src;$('#art').alt=scene.alt;$('#art').hidden=false;$('#passage').hidden=false;$('#passage').textContent=story.passages[n].text;document.body.classList.toggle('words-below',!!scene.wordsBelow);$('.words').scrollTop=0;preload();if(reading&&!paused)sayPage();}catch(e){leaveEnd();failed=true;retryIndex=n;$('#loading').hidden=false;$('#loading').textContent='Illustration unavailable. Tap the arrow to try again.';}finally{clearTimeout(indicator);if(!failed)$('#loading').hidden=true;busy=false;controls();}}
$('#next').onclick=()=>{if(!story||busy||ended)return;if(retryIndex!==null)return show(retryIndex);if(index===story.passages.length-1)finish(reading&&!paused);else show(index+1);};$('#previous').onclick=()=>{if(story)show(ended?index:Math.max(0,index-1));};$('#restart').onclick=()=>again();$('#regular').onclick=()=>textSize(false,true);$('#large').onclick=()=>textSize(true,true);addEventListener('resize',fit);{let kept='regular';try{kept=localStorage.getItem('storytellerText')||'regular';}catch(e){}textSize(kept==='large',false);}
document.addEventListener('keydown',e=>{if(e.altKey||e.metaKey||e.ctrlKey||e.target.closest('button,a,input,textarea,dialog'))return;if(e.key==='ArrowRight'){e.preventDefault();$('#next').click();}if(e.key==='ArrowLeft'){e.preventDefault();$('#previous').click();}});
let start;$('#spread').addEventListener('touchstart',e=>{start=e.touches.length===1?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null;},{passive:true});$('#spread').addEventListener('touchend',e=>{if(!start||e.changedTouches.length!==1)return;const dx=e.changedTouches[0].clientX-start.x,dy=e.changedTouches[0].clientY-start.y;start=null;if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*1.7)(dx<0?$('#next'):$('#previous')).click();},{passive:true});
(async()=>{const id=new URLSearchParams(location.search).get('id');if(!id||! /^[A-Za-z0-9_-]+$/.test(id))throw Error('Choose a story from the library.');const r=await fetch('stories/'+id+'.json');if(!r.ok)throw Error('Story not found.');story=await r.json();if(r.headers.get('X-Kept'))story.kept=true;
// When this story was last read on this device: the stories read most recently are the ones kept
// for reading without a connection (local/keep.js). Nothing is sent anywhere.
try{const read=JSON.parse(localStorage.getItem('storytellerRead')||'{}');read[id]=Date.now();localStorage.setItem('storytellerRead',JSON.stringify(read));}catch(e){}

// A comic book: each page is one upright picture with its words lettered in. The words are still
// on the page for a screen reader and for reading aloud, and are shown only where the lettering
// in the picture was read back and found to differ from the script.
if(story.verse)document.body.classList.add('verse');
if(story.kind==='comic'){document.body.classList.add('comic');$('.narration').setAttribute('aria-label','Page controls');$('.reader footer').textContent='Tap the arrows or swipe to turn the page. Pinch to look closer.';}
document.title=story.title+' — StoryTeller';$('#title').textContent=story.title;sharing();devLink();noting();fit();await show(Math.min(story.passages.length-1,Math.max(0,(parseInt(new URLSearchParams(location.search).get('page'),10)||1)-1)));begin();})().catch(e=>{$('#loading').textContent=e.message;});
// The end of a story (R97) is a screen of its own, in place of the pictures and words. One large
// picture button, the story's cover from the stories list, reads it again with the voice, its speed
// and the text size as they were. A row of smaller covers, sent with the story, opens another one.
// A friend reading through a shared link is sent no row and has no list to go back to.
let heard=false,asking=0,hearing=false,hearTimer=null,dotTimer=null,marks=[];
let wantAloud=new URLSearchParams(location.search).get('aloud')==='1';
function endRow(){const art=$('#again-art');if(!art.getAttribute('src'))art.src=story.scenes[0].image;const box=$('#more');if(box.childElementCount||!(story.next||[]).length)return;for(const s of story.next){const a=document.createElement('a'),img=document.createElement('img'),to='story.html?id='+encodeURIComponent(s.id);a.href=to;if(s.kind==='comic')a.className='comic';img.src=s.cover;img.alt=s.title;a.append(img);
// A story opened from here while the app was reading aloud is read aloud too.
a.onclick=()=>{a.href=to+(heard?'&aloud=1':'');};box.append(a);}box.hidden=false;}
function finish(aloud){stopReading();ended=true;heard=!!(aloud&&app);document.body.classList.remove('words-below');document.body.classList.add('at-end');$('#spread').hidden=true;$('#ending').hidden=false;$('#ending').scrollTop=0;controls();endRow();if(heard)ask();}
function leaveEnd(){if(!ended)return;stopAsking();ended=false;$('#ending').hidden=true;$('#spread').hidden=false;document.body.classList.remove('at-end');fit();}
function again(){const aloud=heard;stopAsking();if(aloud){reading=true;paused=false;listenLabel();}show(0);}
function begin(){if(wantAloud&&canNarrate&&story&&!ended&&!reading&&!busy&&retryIndex===null){wantAloud=false;reading=true;paused=false;sayPage();listenLabel();}}
// When the app was the one reading, it says the choices, and each is ringed while it is named.
// It then listens for five seconds (the parent's number). A few plain words are matched here, in
// code; anything else, or silence, leaves the buttons, and a tap works at any time. When the
// parent was reading, nothing is said and nothing listens.
const LISTEN=5000,AGAIN=/\b(again|one more|once more|yes|yeah|yep)\b/g,OTHER=/\b(another|different|other|stories)\b/g;
function light(what){for(const x of [$('#restart'),$('#more')])x.classList.toggle('lit',x===what);}
function ask(){const more=!$('#more').hidden,a='Do you want to hear it again',b='pick another story',line='The end. '+a+(more?', or '+b:'')+'?';marks=[[line.indexOf(a),a.length,$('#restart')]].concat(more?[[line.indexOf(b),b.length,$('#more')]]:[]);sayId++;asking=sayId;app.postMessage({type:'speak',id:asking,text:line,slower});}
function hear(){if(!canHear||!ended)return;hearing=true;const dots=[...document.querySelectorAll('#hearing i')];let n=0,mic='boost',model='standard';for(const d of dots)d.classList.remove('gone');$('#hearing').classList.add('on');dotTimer=setInterval(()=>{if(n<dots.length)dots[n++].classList.add('gone');},LISTEN/dots.length);hearTimer=setTimeout(stopAsking,LISTEN);try{mic=localStorage.getItem('storytellerMic')||mic;model=localStorage.getItem('storytellerModel')||model;}catch(e){}app.postMessage({type:'listen',words:['again','another','stories'],mic,model});}
function stopAsking(){if(asking){asking=0;app.postMessage({type:'stopSpeech'});}if(hearing){hearing=false;app.postMessage({type:'stop'});}clearTimeout(hearTimer);clearInterval(dotTimer);light(null);$('#hearing').classList.remove('on');}
// The last of the matched words heard decides, so "no, again" reads it again.
function answer(text){const t=text.toLowerCase();let at=-1,pick='';for(const [words,what] of [[AGAIN,'again'],[OTHER,'other']]){words.lastIndex=0;for(let m;(m=words.exec(t));)if(m.index>at){at=m.index;pick=what;}}if(pick==='again')again();else if(pick==='other'&&$('#back-end')){stopAsking();location.href=$('#back-end').href;}}
document.addEventListener('pointerdown',()=>{if(ended)stopAsking();});
// Inside the iPhone app: the phone's own share sheet, and reading aloud with Apple's built-in voices.
// The app reports each word just before it speaks it, and that word is highlighted on the page.
const app=window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.storyteller;let appShares=false,reading=false,paused=false,sayId=0,saidIndex=-1,slower=false,askedPersonal=false,canNarrate=false;
try{slower=localStorage.getItem('storytellerSlower')==='yes';}catch(e){}
function paint(start,length){const p=$('#passage'),t=story.passages[index].text,m=document.createElement('mark');m.textContent=t.slice(start,start+length);p.replaceChildren(document.createTextNode(t.slice(0,start)),m,document.createTextNode(t.slice(start+length)));}
function unpaint(){if(story&&!ended)$('#passage').textContent=story.passages[index].text;}
function listenLabel(){const b=$('#listen'),on=reading&&!paused;b.textContent=on?'❚❚':'▶';b.setAttribute('aria-label',on?'Pause reading':'Read aloud');}
function sayPage(){saidIndex=index;sayId++;$('#passage').setAttribute('aria-live','off');app.postMessage({type:'speak',id:sayId,text:story.passages[index].text,slower});}
function stopReading(){if(!reading)return;reading=false;paused=false;app.postMessage({type:'stopSpeech'});unpaint();$('#passage').setAttribute('aria-live','polite');listenLabel();}
function listVoices(m){const box=$('#voice-list'),at=box.scrollTop;box.replaceChildren();for(const v of m.voices){const b=document.createElement('button');b.textContent=v.name+' · '+v.quality+(v.language==='en-US'?'':' · '+v.language);b.setAttribute('aria-pressed',String(v.id===m.chosen));b.onclick=()=>{app.postMessage({type:'chooseVoice',id:v.id});sayId++;app.postMessage({type:'speak',id:sayId,text:'Once upon a time, there was a story made just for you.',slower});};box.append(b);}box.scrollTop=at;if(askedPersonal){askedPersonal=false;$('#voice-status').textContent=m.voices.some(v=>v.quality==='Personal')?'Your Personal Voice is in the list.':'No Personal Voice was found. You can make one in the iPhone’s Settings, under Accessibility, then Personal Voice.';}}
if(app){window.storytellerNative=m=>{noteHeard(m);if(m.type==='capabilities'){appShares=!!m.share;canHear=!!m.speech;if(m.narrate){canNarrate=true;$('#listen').hidden=false;$('#voice').hidden=false;document.body.classList.add('narrates');fit();begin();}}
if(m.type==='spokenWord'&&reading&&m.id===sayId&&saidIndex===index)paint(m.start,m.length);
if(m.type==='spokenEnd'&&reading&&m.id===sayId){unpaint();if(m.finished){if(index<story.passages.length-1)setTimeout(()=>{if(reading&&!paused&&saidIndex===index)show(index+1);},600);else setTimeout(()=>{if(reading&&!paused&&saidIndex===index&&!ended)finish(true);},600);}}
if(m.type==='spokenWord'&&asking&&m.id===asking){const hit=marks.find(k=>m.start>=k[0]&&m.start<k[0]+k[1]);light(hit?hit[2]:null);}
if(m.type==='spokenEnd'&&asking&&m.id===asking){asking=0;light(null);if(m.finished)hear();}
if(m.type==='speech'&&hearing)answer(m.text||'');
if((m.type==='speechEnded'||m.type==='speechProblem')&&hearing){hearing=false;stopAsking();}
if(m.type==='voices')listVoices(m);};
$('#listen').onclick=()=>{if(!story||ended)return;if(!reading){reading=true;paused=false;sayPage();}else if(!paused){paused=true;app.postMessage({type:'pauseSpeech'});}else{paused=false;if(saidIndex===index)app.postMessage({type:'resumeSpeech'});else sayPage();}listenLabel();};
$('#voice').onclick=()=>{stopAsking();stopReading();$('#voice-slower').setAttribute('aria-pressed',String(slower));$('#voice-status').textContent='';app.postMessage({type:'voices'});$('#voices').showModal();};
$('#voice-slower').onclick=()=>{slower=!slower;$('#voice-slower').setAttribute('aria-pressed',String(slower));try{localStorage.setItem('storytellerSlower',slower?'yes':'no');}catch(e){}};
$('#voice-personal').onclick=()=>{askedPersonal=true;$('#voice-status').textContent='';app.postMessage({type:'personalVoice'});};
$('#voice-close').onclick=()=>{app.postMessage({type:'stopSpeech'});$('#voices').close();};
addEventListener('pagehide',()=>{stopAsking();app.postMessage({type:'stopSpeech'});});
app.postMessage({type:'hello'});}
function sharing(){if(!story.canShare)return;let link=story.shareLink;const say=t=>{$('#share-status').textContent=t;};const ask=async what=>{const r=await fetch('/stories/'+encodeURIComponent(story.id)+'/'+what,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});if(!r.ok)throw Error('That did not work. Try again.');return(await r.json()).link;};
const words=story.title+'\n'+(story.byline||'A StoryTeller story');$('#share').hidden=false;$('#share').onclick=async()=>{say('');try{if(!link)link=await ask('share');$('#share-link').textContent=link;$('#sharing').showModal();}catch(e){alert(e.message);}};
$('#share-send').onclick=()=>{if(appShares)app.postMessage({type:'share',url:link,title:story.title,text:words});else if(navigator.share)navigator.share({title:story.title,text:words,url:link}).catch(()=>{});else $('#share-copy').click();};
$('#share-copy').onclick=()=>{navigator.clipboard.writeText(link).then(()=>say('Link copied.'),()=>say('Press and hold the link above to copy it.'));};
$('#share-stop').onclick=async()=>{try{await ask('unshare');link=null;$('#sharing').close();}catch(e){say(e.message);}};
$('#share-close').onclick=()=>$('#sharing').close();}
// Dev mode (Settings, owner only): a link to what was asked of the models for this story.
function devLink(){try{if(story.canDev&&localStorage.getItem('storytellerDev')==='on'){$('#dev').href='/prompts?id='+encodeURIComponent(story.id);$('#dev').hidden=false;}}catch(e){}}
// A note on the page being read, or at the end on the whole story, about its words, its picture or
// both. It is the owner's to leave, with dev mode on or off (the parent, 2026-11-21: notes are not
// to be limited to developer mode). It is spoken in the iPhone app or typed, and is
// kept with the story for the owner to read back (Settings). No other reader is shown this, and
// nothing is asked of the server for them. A story read from the copy kept on the device, with no
// connection, offers no note: there is nowhere to send one.
function noting(){const on=!!story.canNote&&!story.kept;if(!on)return;
let notes=[],hearing=false,base='';const drafts=new Map(),box=$('#note-text'),pane=$('#noting'),say=t=>{$('#note-status').textContent=t;};
const at=()=>ended?null:index,mine=()=>notes.filter(n=>n.page===at()),pref=(k,d)=>{try{return localStorage.getItem(k)||d;}catch(e){return d;}};
const send=async(path,body)=>{const r=await fetch('/stories/'+encodeURIComponent(story.id)+'/feedback'+path,{method:'POST',headers:{'Content-Type':'application/json',...(story.token?{'X-Story-Token':story.token}:{})},body:JSON.stringify(body)});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error((j.error&&(typeof j.error==='string'?j.error:j.error.message))||'That did not work. Try again.');notes=j.notes;return j;};
noteMark=()=>{const n=mine().length,b=$('#note'),e=$('#note-end');e.hidden=false;e.textContent=ended&&n?'Note · '+n:'Note';b.hidden=false;b.textContent=n?'✎ '+n:'✎';b.setAttribute('aria-label',(ended?'Feedback on the whole story':'Feedback on this page')+(n?', '+n+' saved':''));};
// Save is there as soon as there are words to keep, and the other button then says what it does. The note
// is not asked which of the words or the picture it is about: what it says, read beside its page, shows that.
const offer=()=>{const some=!!box.value.trim();$('#note-save').hidden=!some;$('#note-close').textContent=some?'Discard':'Close';};
const rest=()=>{hearing=false;$('#note-speak').textContent='Speak';$('#note-speak').classList.remove('on');};
// Names in the story are given to the phone, so it hears them as they are spelled.
const names=()=>[...new Set(((story.title||'')+' '+(ended?'':story.passages[index].text)).match(/\p{Lu}[\p{L}'’-]{2,}/gu)||[])].slice(0,40);
const hear=()=>{if(!canHear||hearing)return;base=box.value.trim();hearing=true;$('#note-speak').textContent='Stop';$('#note-speak').classList.add('on');say('Listening.');app.postMessage({type:'listen',words:names(),mic:pref('storytellerMic','boost'),model:pref('storytellerModel','standard')});};
const hush=()=>{if(!hearing)return;app.postMessage({type:'stop'});rest();say('');};
const list=()=>{const when=n=>new Date(n.at*1000).toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});$('#note-list').replaceChildren(...mine().reverse().map(n=>{const li=document.createElement('li'),s=document.createElement('small'),t=document.createElement('span'),x=document.createElement('button');s.textContent=when(n);t.textContent=n.text;x.textContent='Remove';x.onclick=async()=>{x.disabled=true;try{await send('/'+n.id+'/remove',{});list();noteMark();}catch(e){x.disabled=false;say(e.message);}};li.append(s,t,document.createElement('br'),x);return li;}));$('#note-saved').hidden=!$('#note-list').children.length;$('#note-saved h3').textContent=ended?'Saved for the whole story':'Saved for this page';};
$('#note').onclick=()=>{if(!story||busy)return;stopReading();box.value=drafts.get(at())||'';say('');$('#note-title').textContent=ended?'Feedback on the whole story':'Feedback on page '+(index+1)+' of '+story.passages.length;$('#note-speak').hidden=!canHear;list();offer();pane.showModal();if(canHear&&!box.value)hear();};
$('#note-end').onclick=$('#note').onclick;
box.oninput=()=>{hush();offer();};
$('#note-speak').onclick=()=>{if(hearing)hush();else hear();};
$('#note-save').onclick=async()=>{hush();const b=$('#note-save');b.disabled=true;try{await send('',{page:at(),text:box.value});box.value='';shut();noteMark();}catch(e){say(e.message);}finally{b.disabled=false;}};
// However the pane is closed, the microphone closes with it. Words not yet saved are kept for this page,
// except by the button that says Discard. This is done at once, not when the browser reports the
// closing, which comes a moment later.
const shut=()=>{hush();const t=box.value.trim();if(t)drafts.set(at(),t);else drafts.delete(at());if(pane.open)pane.close();};
$('#note-close').onclick=()=>{hush();box.value='';shut();};
pane.addEventListener('cancel',e=>{e.preventDefault();shut();});pane.addEventListener('close',()=>{if(!pane.open)shut();});
noteHeard=m=>{if(!pane.open)return;if(m.type==='speech'&&hearing){box.value=(base&&m.text?base+' ':base)+m.text;box.scrollTop=box.scrollHeight;offer();}
if(m.type==='speechEnded'&&hearing){rest();say(box.value.trim()?'':'Nothing was heard. Tap Speak to try again.');}
if(m.type==='speechProblem'){rest();say(m.message);}};
noteMark();fetch('/stories/'+encodeURIComponent(story.id)+'/feedback.json').then(r=>r.ok?r.json():{notes:[]}).then(j=>{notes=j.notes||[];noteMark();}).catch(()=>{});}
