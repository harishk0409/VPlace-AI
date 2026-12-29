// AI video interview (browser side). Face tracking runs locally with MediaPipe; the video is never uploaded.
// Only the transcript and numeric signals are sent to the server. Load AFTER the main script and engine-ui.js.
(()=>{
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),avg=(...v)=>v.reduce((s,x)=>s+x,0)/v.length;
const words=t=>(String(t).match(/\S+/g)||[]).length,fillers=t=>(String(t).match(/\b(um+|uh+|erm|you know|basically|sort of|kind of|i mean)\b/gi)||[]).length;
// Features from a FaceLandmarker result. Left/Right blendshapes refer to the subject's face, so the RAW video is analysed (it is only displayed mirrored).
// Head angles are compared with a calibrated baseline, so the matrix layout and sign conventions do not matter.
const feat=(r,base={yaw:0,pitch:0})=>{const faces=(r.faceLandmarks||[]).length;if(!faces)return{faces:0};
 const bs={};(((r.faceBlendshapes||[])[0]||{}).categories||[]).forEach(c=>bs[c.categoryName]=c.score);const g=n=>bs[n]||0;
 const m=((r.facialTransformationMatrixes||[])[0]||{}).data;let yaw=0,pitch=0;if(m){yaw=Math.atan2(m[8],m[10])*180/Math.PI;pitch=Math.asin(clamp(-m[9],-1,1))*180/Math.PI}
 return{faces,yaw,pitch,dyaw:yaw-base.yaw,dpitch:pitch-base.pitch,
  horiz:(g('eyeLookInLeft')+g('eyeLookOutRight')-g('eyeLookOutLeft')-g('eyeLookInRight'))/2,vert:(g('eyeLookUpLeft')+g('eyeLookUpRight')-g('eyeLookDownLeft')-g('eyeLookDownRight'))/2,
  blink:avg(g('eyeBlinkLeft'),g('eyeBlinkRight')),smile:avg(g('mouthSmileLeft'),g('mouthSmileRight')),brow:avg(g('browInnerUp'),g('browOuterUpLeft'),g('browOuterUpRight')),jaw:g('jawOpen')}};
const gazeOk=f=>f.blink<=.5&&Math.abs(f.dyaw)<18&&Math.abs(f.dpitch)<18&&Math.abs(f.horiz)<.4&&Math.abs(f.vert)<.45;
const newT=()=>({floor:.01,voiceUntil:0,jaw:[],last:null,hdir:0,closed:false,lip:false});
const newA=()=>({dur:0,faceT:0,multiT:0,noFaceT:0,gazeT:0,speakT:0,lipT:0,noLipT:0,smile:0,brow:0,blinks:0,move:0,rev:0,novis:0});
const voice=(T,rms,now)=>{if(rms>Math.max(.02,T.floor*2.5))T.voiceUntil=now+300;return now<T.voiceUntil};
const lipActive=(T,jaw)=>{T.jaw.push(jaw);if(T.jaw.length>8)T.jaw.shift();return Math.max(...T.jaw)-Math.min(...T.jaw)>.06};
// One analysis step for the candidate's turn. f=null means face analysis is unavailable.
const step=(T,A,f,rms,now,dt)=>{const v=voice(T,rms,now);A.dur+=dt;
 if(!f){A.novis=1;if(v)A.speakT+=dt;return v}
 if(!f.faces){A.noFaceT+=dt;T.lip=false;if(v){A.speakT+=dt;A.noLipT+=dt}return v}
 A.faceT+=dt;if(f.faces>1)A.multiT+=dt;
 T.lip=lipActive(T,f.jaw);const closed=f.blink>.5;if(closed&&!T.closed)A.blinks++;T.closed=closed;
 if(gazeOk(f))A.gazeT+=dt;A.smile+=f.smile*dt;A.brow+=f.brow*dt;
 if(T.last)A.move+=Math.abs(f.yaw-T.last.yaw)+Math.abs(f.pitch-T.last.pitch);T.last=f;
 const dir=Math.abs(f.horiz)>.25?Math.sign(f.horiz):0;if(dir&&T.hdir&&dir!==T.hdir)A.rev++;if(dir)T.hdir=dir;
 if(v){A.speakT+=dt;T.lip?A.lipT+=dt:A.noLipT+=dt}return v};
const merge=(...as)=>as.reduce((s,a)=>{for(const k in a)s[k]=(s[k]||0)+a[k];return s},{});
// Indicative delivery score. It describes observable behaviour only, not real confidence or honesty.
const score=(a,x)=>{const ft=a.faceT,c={};
 if(!a.novis&&ft>0){c.eyeContact=a.gazeT/ft;c.steadiness=1-clamp(a.move/ft/40);c.expressiveness=clamp((a.smile+a.brow)/ft/.2);c.presence=ft/a.dur}
 const wpm=x.words/(Math.max(x.speakT,1)/60);if(!x.typed)c.pace=wpm<90?wpm/90:wpm>180?clamp(1-(wpm-180)/80):1;
 const fp=x.words?100*x.fillers/x.words:0;c.fluency=clamp(1-fp/8);
 const W={eyeContact:.28,steadiness:.14,pace:.16,fluency:.18,expressiveness:.1,presence:.14};let s=0,w=0;for(const k in c){s+=W[k]*c[k];w+=W[k]}
 return{total:w?Math.round(100*s/w):0,comps:Object.fromEntries(Object.entries(c).map(([k,v])=>[k,Math.round(100*v)])),wpm:Math.round(wpm),fillerPer100:+fp.toFixed(1)}};
// Assistance indicators for human review. They are signals, never proof.
const flags=(a,x)=>{const o=[],add=(sev,title,detail)=>o.push({sev,title,detail});
 if(x.tabs)add(x.tabs>=4?3:x.tabs>=2?2:1,'Left the interview window',`${x.tabs} time(s). Another window or device may have been used.`);
 if(!a.novis){if(a.speakT>3&&a.noLipT/a.speakT>.25)add(a.noLipT/a.speakT>.5?3:2,'Voice without matching lip movement',`${Math.round(a.noLipT)}s of speech while the candidate's mouth was not moving. Possible off-screen speaker or played audio.`);
  if(a.multiT>3)add(2,'More than one face in view',`${Math.round(a.multiT)}s with a second face visible.`);
  if(a.dur>10&&a.noFaceT/a.dur>.2)add(a.noFaceT/a.dur>.4?2:1,'Face out of view',`${Math.round(100*a.noFaceT/a.dur)}% of answering time.`);
  if(a.faceT>10&&a.rev/Math.max(a.speakT/60,.25)>=12&&a.gazeT/a.faceT<.55)add(2,'Gaze scanning pattern','Eyes moved side to side repeatedly while speaking, which can happen when reading from another screen.')}
 if(x.pasted)add(2,'Pasted text',`${x.pasted} paste action(s) in typed answers.`);
 const pts=o.reduce((s,f)=>s+f.sev,0);return{items:o,risk:pts>=4?'high':pts>=2?'medium':'low'}};
window.__VI={feat,step,score,flags,merge,newA,newT,words,fillers};

/* ---------- UI ---------- */
const css=document.createElement('style');css.textContent=`.vi-stage{display:grid;gap:14px;grid-template-columns:1fr 1fr;margin-bottom:14px}@media(max-width:760px){.vi-stage{grid-template-columns:1fr}}
.vi-tile{position:relative;background:var(--surface-alt);border:1px solid var(--line);border-radius:12px;min-height:260px;display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden}
.vi-tile video{width:100%;height:100%;object-fit:cover;transform:scaleX(-1);position:absolute;inset:0}
.vi-av{width:96px;height:96px;border-radius:50%;background:var(--pri);color:#fff;display:grid;place-items:center;font:800 1.8rem 'Bricolage Grotesque',sans-serif}
.vi-av.on{animation:vp 1.2s infinite}@keyframes vp{0%{box-shadow:0 0 0 0 var(--pri-soft)}70%{box-shadow:0 0 0 24px transparent}100%{box-shadow:0 0 0 0 transparent}}
.vi-chips{position:absolute;left:8px;bottom:8px;right:8px;display:flex;flex-wrap:wrap;gap:6px;z-index:2}.vi-chips .chip{background:rgba(0,0,0,.62);color:#fff;border:0;margin:0}
.vi-strip{display:flex;height:14px;border-radius:7px;overflow:hidden;background:var(--line)}.vi-strip i{display:block;height:100%}
.vi-r{display:inline-block;padding:3px 12px;border-radius:99px;font-weight:700;font-size:13px}.vi-r.low{background:var(--ok-soft);color:var(--ok)}.vi-r.medium{background:var(--hot-soft);color:var(--hot)}.vi-r.high{background:var(--bad-soft);color:var(--bad)}`;
document.head.appendChild(css);
const SR=window.SpeechRecognition||window.webkitSpeechRecognition,fresh=()=>({running:false,ai:false,listening:false,busy:false,turns:[],A:newA(),T:newT(),base:{yaw:0,pitch:0},tabs:0,pasted:0,seg:[],cur:null,gz:0,final:'',interim:'',typed:false,lm:null,calib:null,lastAway:0,ui:0,spoke:false,silSince:null});
let S=fresh();
const loadFace=async()=>{const V='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14',m=await import(V+'/vision_bundle.mjs'),fs=await m.FilesetResolver.forVisionTasks(V+'/wasm');
 return m.FaceLandmarker.createFromOptions(fs,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',delegate:'GPU'},runningMode:'VIDEO',numFaces:2,outputFaceBlendshapes:true,outputFacialTransformationMatrixes:true})};
const startMedia=async()=>{S.stream=await navigator.mediaDevices.getUserMedia({video:{width:640,height:480,facingMode:'user'},audio:{echoCancellation:true,noiseSuppression:true}});
 const AC=window.AudioContext||window.webkitAudioContext;S.ctx=new AC();S.an=S.ctx.createAnalyser();S.an.fftSize=1024;S.buf=new Float32Array(S.an.fftSize);S.ctx.createMediaStreamSource(S.stream).connect(S.an)};
const stopRec=()=>{const r=S.rec;S.rec=null;if(r)try{r.stop()}catch(e){}};
const stopAll=()=>{S.running=false;S.listening=false;cancelAnimationFrame(S.raf);stopRec();try{window.speechSynthesis&&speechSynthesis.cancel()}catch(e){}
 if(S.stream)S.stream.getTracks().forEach(t=>t.stop());if(S.ctx)try{S.ctx.close()}catch(e){}S.stream=S.ctx=null};
const mark=who=>{if(S.cur!==who){const t=performance.now();if(S.cur)S.seg.push({who:S.cur,d:t-S.segT});S.cur=who;S.segT=t}};
const speak=t=>new Promise(res=>{S.ai=true;const av=$('#vav');if(av)av.classList.add('on');const done=()=>{S.ai=false;const a=$('#vav');if(a)a.classList.remove('on');res()};
 if(!window.speechSynthesis){setTimeout(done,Math.min(9000,t.length*60));return}
 speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t),vs=speechSynthesis.getVoices();
 u.voice=vs.find(v=>/^en[-_](IN|GB|US)/i.test(v.lang)&&/google|natural|neural/i.test(v.name))||vs.find(v=>/^en/i.test(v.lang))||null;u.rate=.98;u.onend=u.onerror=done;speechSynthesis.speak(u)});
const curText=()=>S.typed?($('#vta')?$('#vta').value:''):(S.final+S.interim).trim();
const startRec=()=>{if(!SR){S.typed=true;$('#vtyped').hidden=false;return}
 const r=S.rec=new SR();r.continuous=true;r.interimResults=true;r.lang='en-IN';
 r.onresult=e=>{let i2='';for(let i=e.resultIndex;i<e.results.length;i++){const t=e.results[i][0].transcript;if(e.results[i].isFinal)S.final+=t+' ';else i2+=t}S.interim=i2;$('#vtx').textContent=(S.final+i2)||'Listening…'};
 r.onend=()=>{if(S.listening&&S.rec===r)try{r.start()}catch(e){}};try{r.start()}catch(e){}};
const listen=()=>{S.listening=true;S.turnStart=performance.now();S.spoke=false;S.silSince=null;$('#vdone').disabled=false;$('#vtx').textContent=SR?'Listening… speak naturally.':'';startRec()};
const ask=async(q,probe)=>{S.q=q;S.isProbe=probe;S.final='';S.interim='';S.A=newA();S.listening=false;const ta=$('#vta');if(ta)ta.value='';
 $('#vq').textContent=q;$('#vq0').textContent=`Question ${S.turns.length+1} of ${S.n}`+(probe?' · follow-up':'');$('#vtx').textContent='';$('#vdone').disabled=true;
 await speak(q);if(S.running)listen()};
const loop=()=>{if(!S.running)return;S.raf=requestAnimationFrame(loop);const now=performance.now();if(now-S.last<66)return;const dt=Math.min((now-S.last)/1000,.2);S.last=now;
 S.an.getFloatTimeDomainData(S.buf);let s=0;for(const x of S.buf)s+=x*x;const rms=Math.sqrt(s/S.buf.length);
 let f=null;if(S.lm&&S.vid.readyState>=2){try{f=feat(S.lm.detectForVideo(S.vid,now),S.base)}catch(e){f=null}}
 if(S.calib){S.calib.push({f,rms});return}
 const mine=S.listening&&!S.ai,v=mine?step(S.T,S.A,f,rms,now,dt):voice(S.T,rms,now);
 const who=S.ai?'ai':!mine?'quiet':v?(S.lm?(f&&f.faces&&S.T.lip?'you':'voice'):'you'):'quiet';mark(who);
 if(f&&f.faces)S.gz+=((gazeOk(f)?1:0)-S.gz)*.1;
 if(mine){if(v){S.spoke=true;S.silSince=null}else if(S.spoke){if(!S.silSince)S.silSince=now;if(now-S.silSince>4500&&words(curText())>=12)ACT.vidone()}}
 if(now-S.ui>250){S.ui=now;const sp=$('#vspk');if(!sp)return;sp.textContent=S.ai?'Interviewer speaking':who==='you'?'You are speaking':who==='voice'?'Voice without lip movement':mine?'Your turn':'Thinking…';
  $('#veye').textContent=S.lm?'Eye contact '+Math.round(100*S.gz)+'%':'Face analysis off';const w=$('#vwarn');const msg=f&&f.faces>1?'Second face in view':f&&!f.faces&&mine?'Face not visible':'';w.hidden=!msg;w.textContent=msg}};
const calibrate=()=>{const c=S.calib.filter(x=>x.f&&x.f.faces),r=S.calib.map(x=>x.rms).sort((a,b)=>a-b);S.calib=null;
 if(c.length>5)S.base={yaw:avg(...c.map(x=>x.f.yaw)),pitch:avg(...c.map(x=>x.f.pitch))};else if(S.lm)toast('No face detected during calibration. Check lighting and camera angle.');
 S.T.floor=r.length?r[Math.floor(r.length*.8)]:.01};
const room=()=>{$('#main').innerHTML=`<div class="vi-stage"><div class="vi-tile"><div class="vi-av" id="vav">AI</div><div class="mut" style="margin-top:10px">VPlace Interviewer</div></div>
 <div class="vi-tile"><video id="vv" autoplay playsinline muted></video><div class="vi-chips"><span class="chip" id="vspk">Starting…</span><span class="chip" id="veye">Eye contact</span><span class="chip" id="vwarn" hidden></span></div></div></div>
 <div class="card"><span class="chip" id="vq0" style="margin:0 0 6px">Getting ready</span><div class="ai-q" id="vq"></div><div id="vtx" class="mut" style="margin-top:10px;min-height:48px"></div>
 <div id="vtyped" hidden><textarea id="vta" rows="4" placeholder="Speech recognition is not available in this browser. Type your answer…"></textarea></div>
 <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn" data-act="vidone" id="vdone" disabled>Done answering</button><button class="btn alt" data-act="virepeat">Repeat question</button><button class="btn alt" data-act="viend">End and get report</button></div></div>`;
 $('#vta').addEventListener('paste',()=>S.pasted++)};
const finish=async()=>{if(S.fin)return;S.fin=1;S.running=false;cancelAnimationFrame(S.raf);mark('quiet');stopRec();try{window.speechSynthesis&&speechSynthesis.cancel()}catch(e){}
 const A=merge(...S.turns.map(t=>t.A)),text=S.turns.map(t=>t.a).join(' '),del=score(A,{words:words(text),fillers:fillers(text),speakT:A.speakT||S.turns.reduce((s,t)=>s+t.secs,0),typed:S.typed}),fg=flags(A,{tabs:S.tabs,pasted:S.pasted});
 $('#main').innerHTML='<div class="card"><p class="mut">Preparing your report…</p></div>';let ev=null;
 try{ev=(await api('/vi/finish','POST',{role:S.role,kind:S.kind,durationS:(performance.now()-S.t0)/1000,turns:S.turns.map(t=>({q:t.q,a:t.a,probe:t.probe})),delivery:del,flags:{risk:fg.risk,items:fg.items}})).evaluation}catch(e){toast(e.message)}
 const seg=S.seg.slice();stopAll();report(del,fg,ev,seg)};
const LBL={eyeContact:'Eye contact',steadiness:'Head steadiness',pace:'Speaking pace',fluency:'Fluency (few fillers)',expressiveness:'Expressiveness',presence:'Face in view'},COL={ai:'var(--pri)',you:'var(--ok)',voice:'var(--bad)',quiet:'var(--line)'},NAME={ai:'Interviewer',you:'You',voice:'Voice without lip movement',quiet:'Silence'};
const bar=(l,v)=>`<div style="margin-bottom:10px"><div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600"><span>${l}</span><span class="mut">${v}%</span></div><div class="bar"><i style="width:${v}%"></i></div></div>`;
const li=a=>a&&a.length?'<ul style="margin:6px 0 12px;padding-left:20px">'+a.map(x=>`<li>${esc(x)}</li>`).join('')+'</ul>':'<p class="mut">None</p>';
const report=(del,fg,ev,seg)=>{const tot=seg.reduce((s,x)=>s+x.d,0)||1,share=k=>Math.round(100*seg.filter(x=>x.who===k).reduce((s,x)=>s+x.d,0)/tot);
 const sc=ev&&ev.scripted,pc=ev&&ev.probe_consistency;
 $('#main').innerHTML=`<div class="card"><div class="card-header" style="margin-bottom:0"><div><h2 style="margin:0">Interview report</h2><span class="mut">${esc(S.role)} · ${esc(S.kind)} round</span></div><button class="btn" data-act="video">New interview</button></div></div>
 <div class="grid" style="margin-bottom:14px"><div class="card kpi-card"><div class="kpi-label">Answer quality${ev&&!ev.ai?' (basic estimate)':''}</div><div class="big">${ev?ev.overall:'-'}<span class="mut" style="font-size:1rem"> / 100</span></div></div>
 <div class="card kpi-card"><div class="kpi-label">Delivery and presence</div><div class="big">${del.total}<span class="mut" style="font-size:1rem"> / 100</span></div><span class="mut">${del.wpm} words per minute · ${del.fillerPer100} fillers per 100 words</span></div>
 <div class="card kpi-card"><div class="kpi-label">Assistance indicators</div><div><span class="vi-r ${fg.risk}">${fg.risk.toUpperCase()}</span></div></div></div>
 ${ev?`<div class="card"><h3>Summary</h3><p>${esc(ev.summary||'')}</p><div class="grid-2"><div><b>Strengths</b>${li(ev.strengths)}</div><div><b>To improve</b>${li(ev.improvements)}</div></div>${ev.rubric?Object.entries(ev.rubric).map(([k,v])=>bar(esc(k.replace('_',' ')),Math.round(v*10))).join(''):''}</div>`:''}
 <div class="grid-2"><div class="card"><h3>Delivery breakdown</h3>${Object.entries(del.comps).map(([k,v])=>bar(LBL[k],v)).join('')||'<p class="mut">Not enough data.</p>'}<p class="mut" style="font-size:12.5px;margin:8px 0 0">These measure observable behaviour such as gaze, head movement, pace and fillers. They are for practice and do not measure how confident you really are.</p></div>
 <div class="card"><h3>Who spoke</h3><div class="vi-strip">${seg.map(x=>`<i title="${NAME[x.who]}" style="width:${100*x.d/tot}%;background:${COL[x.who]}"></i>`).join('')}</div>
 <p class="mut" style="margin:10px 0 0">Interviewer ${share('ai')}% · You ${share('you')}% · Silence ${share('quiet')}% · Voice without lip movement ${share('voice')}%</p></div></div>
 <div class="card"><h3>Human or assisted? Indicators for review</h3><p class="mut" style="margin-top:0">No tool can prove whether answers came from a person or an AI. These indicators combine behaviour on camera, window switching and the content of the answers. Treat them as prompts for a conversation, never as a verdict.</p>
 ${fg.items.length?fg.items.map(f=>`<div class="row"><div><b>${esc(f.title)}</b><div class="mut" style="font-size:13px">${esc(f.detail)}</div></div><span class="vi-r ${f.sev>=3?'high':f.sev==2?'medium':'low'}">${f.sev>=3?'High':f.sev==2?'Medium':'Low'}</span></div>`).join(''):'<p>No behavioural indicators were raised.</p>'}
 ${sc&&sc.likelihood!=='unknown'?`<div class="row"><div><b>Answers read as rehearsed or generated: ${esc(sc.likelihood)}</b><div class="mut" style="font-size:13px">${esc((sc.reasons||[]).join(' '))}</div></div></div>`:''}
 ${pc&&pc.consistent!==null&&pc.consistent!==undefined?`<div class="row"><div><b>Follow-up depth: ${pc.consistent?'consistent with the earlier answer':'weaker than the earlier answer'}</b><div class="mut" style="font-size:13px">${esc(pc.note||'')}</div></div></div>`:''}</div>
 <div class="card"><h3>Question by question</h3>${S.turns.map((t,i)=>{const e=ev&&ev.per_question&&ev.per_question[i],fb=t.fb;return`<div class="row" style="display:block"><span class="chip" style="margin:0 0 4px">${t.probe?'Follow-up':'Question '+(i+1)}${e?' · '+esc(e.score)+'/10':''}</span><div style="font-weight:600">${esc(t.q)}</div><p class="mut" style="margin:6px 0">${esc(t.a)}</p>${e&&e.comment?`<p style="margin:0">${esc(e.comment)}</p>`:fb?`<p style="margin:0"><b>Worked:</b> ${esc(fb.good||'')} <b>Improve:</b> ${esc(fb.improve||'')}</p>`:''}</div>`}).join('')}</div>`};
const hist=H=>H.length?H.map(h=>`<div class="row"><span>${new Date(h.created_at).toLocaleDateString()} · ${esc(h.role)} · ${esc(h.kind)}</span><span class="mut">answers ${h.overall==null?'-':h.overall} · delivery ${h.delivery==null?'-':h.delivery} · indicators ${esc(h.risk||'-')}</span></div>`).join(''):'<p class="mut">No sessions yet.</p>';
V.video=async function(){stopAll();S=fresh();const[R,H]=await Promise.all([fetch('/api/roleslist').then(r=>r.json()),api('/vi/sessions').catch(()=>[])]);
 $('#main').innerHTML=`<div class="card"><h2>AI Video Interview<span class="ai-badge">AI</span></h2><p class="mut">A one-on-one interview with an AI interviewer. It listens, watches your delivery (eye contact, steadiness, pace, filler words), tracks who is speaking and flags signs that answers may not be your own.</p>
 <div class="grid"><label class="field">Role<select id="vr">${R.map(x=>`<option${x===U.target_role?' selected':''}>${esc(x)}</option>`).join('')}</select></label><label class="field">Round<select id="vk"><option>Mixed</option><option>Technical</option><option>HR</option></select></label><label class="field">Questions<select id="vn"><option>3</option><option selected>5</option><option>6</option></select></label></div>
 <div class="fb-box" style="font-size:14px"><b>Before you start</b><ul style="margin:6px 0 0;padding-left:20px"><li>Use Chrome or Edge, good lighting and headphones, so the interviewer's voice is not picked up by your microphone.</li><li>Your video is analysed inside your browser and is never uploaded or recorded. Only your transcript and numeric scores are saved.</li><li>Speech recognition in Chrome and Edge sends your audio to the browser vendor's speech service.</li><li>Scores describe observable delivery and are for practice. They do not measure real confidence or honesty, and the assistance checks are indicators for human review, not proof.</li></ul></div>
 <label style="display:flex;gap:8px;align-items:flex-start;margin:12px 0;cursor:pointer"><input type="checkbox" id="vc" style="width:auto;margin:3px 0 0"><span>I understand and agree to use my camera and microphone for this practice interview.</span></label>
 <button class="btn" data-act="vistart">Start interview</button><span id="vmsg" class="mut" style="margin-left:10px"></span></div><div class="card"><h3>Previous sessions</h3>${hist(H)}</div>`};
Object.assign(ACT,{
 async vistart(b){if(!$('#vc').checked)return toast('Please tick the consent box to continue');
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)return toast('This browser cannot use the camera. Try Chrome or Edge.');
  b.disabled=true;const cfg={role:$('#vr').value,kind:$('#vk').value,n:+$('#vn').value};S=Object.assign(fresh(),cfg);
  try{$('#vmsg').textContent='Asking for camera and microphone…';await startMedia();$('#vmsg').textContent='Loading face analysis (first time takes a moment)…';
   try{S.lm=await loadFace()}catch(e){S.lm=null;toast('Face analysis could not load. Continuing with voice and answer checks only.')}
   room();S.vid=$('#vv');S.vid.srcObject=S.stream;await S.vid.play().catch(()=>{});S.running=true;S.t0=S.last=performance.now();S.calib=[];
   $('#vq').textContent='Look at the camera and stay quiet for 3 seconds so I can calibrate…';loop();await new Promise(r=>setTimeout(r,3000));calibrate();
   const j=await api('/vi/turn','POST',{role:S.role,kind:S.kind,n:S.n,history:[]});await speak(j.ack||'Welcome.');if(S.running)ask(j.next_question,false)}
  catch(e){stopAll();toast(e.name==='NotAllowedError'?'Camera or microphone permission was denied.':e.message);show('video')}finally{b.disabled=false}},
 async vidone(){if(S.busy||!S.listening)return;const a=curText();if(words(a)<3)return toast('Say or type a little more first');
  S.busy=true;S.listening=false;stopRec();$('#vdone').disabled=true;$('#vtx').textContent='Thinking…';
  S.turns.push({q:S.q,a,probe:S.isProbe,A:S.A,secs:(performance.now()-S.turnStart)/1000});
  try{const j=await api('/vi/turn','POST',{role:S.role,kind:S.kind,n:S.n,history:S.turns.map(t=>({q:t.q,a:t.a,probe:t.probe}))});
   if(j.feedback)S.turns[S.turns.length-1].fb=j.feedback;if(j.done||!j.next_question){S.busy=false;return finish()}
   await speak(j.ack||'Thank you.');S.busy=false;if(S.running)ask(j.next_question,j.probe)}
  catch(e){S.busy=false;S.turns.pop();S.listening=true;$('#vdone').disabled=false;startRec();toast(e.message)}},
 async virepeat(){if(!S.listening||S.ai||S.busy)return;S.listening=false;stopRec();S.final='';S.interim='';await speak(S.q);if(S.running)listen()},
 viend(){if(S.turns.length)return finish();stopAll();show('video')},
 video(){show('video')}});
const away=()=>{const n=Date.now();if(S.running&&n-S.lastAway>1500){S.tabs++;S.lastAway=n}};
document.addEventListener('visibilitychange',()=>{if(document.hidden)away()});window.addEventListener('blur',away);
const show0=show;show=function(k){if(k!=='video')stopAll();return show0(k)};
const init=()=>{if(!T)return;TABS.video='Video Interview';const cur=document.querySelector('#nav .on'),k=cur&&cur.dataset.k;nav();if(k){const b=document.querySelector(`#nav [data-k="${k}"]`);if(b)b.classList.add('on')}};
const boot1=boot;boot=async function(){await boot1();init()};init();
})();
