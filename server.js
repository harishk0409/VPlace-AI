try{const o=require('dotenv').config({override:true});if(o.error)console.log('[env] No .env file found in',process.cwd())}catch{console.log('[env] dotenv is not installed. Run: npm install dotenv')}
const express=require('express'),{Pool}=require('pg'),bcrypt=require('bcryptjs'),jwt=require('jsonwebtoken'),crypto=require('node:crypto');
const nodemailer=require('nodemailer');
const multer=require('multer'),pdfParse=require('pdf-parse'),mammoth=require('mammoth');
const SCHOOLS=require('./schools');
let anthropic=null;
try{if(process.env.ANTHROPIC_API_KEY){const A=require('@anthropic-ai/sdk');anthropic=new A({apiKey:process.env.ANTHROPIC_API_KEY})}}catch(e){console.error('AI disabled:',e.message)}
const GEMINI=(process.env.GEMINI_API_KEY||'').replace(/^\uFEFF/,'').trim().replace(/^["']|["']$/g,'').trim();
const aiOn=()=>!!(GEMINI||anthropic);
// One LLM entry point. Gemini (free tier, 1M-token context) is used if GEMINI_API_KEY is set, otherwise Claude.
async function geminiCall(model,system,messages,max,json){
 const res=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{method:'POST',
  headers:{'Content-Type':'application/json','x-goog-api-key':GEMINI},
  body:JSON.stringify({systemInstruction:{parts:[{text:system}]},
   contents:messages.map(m=>({role:m.role==='assistant'?'model':'user',parts:[{text:m.content}]})),
   generationConfig:{maxOutputTokens:Math.max(max*4,4096),temperature:0.7,...(json?{responseMimeType:'application/json'}:{})}})});
 const j=await res.json().catch(()=>({}));
 if(!res.ok){const e=Error((j.error&&j.error.message)||('Gemini error '+res.status));e.status=res.status;throw e}
 const c=j.candidates&&j.candidates[0];
 const t=c&&c.content&&c.content.parts?c.content.parts.map(p=>p.text||'').join('').trim():'';
 if(!t){const e=Error('The AI returned an empty reply. Try again.');e.status=503;throw e}
 return t}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function llm(system,messages,max=1000,json=false){
 if(GEMINI){
  const main=process.env.GEMINI_MODEL||'gemini-3.5-flash',backup=process.env.GEMINI_FALLBACK_MODEL||'gemini-3.5-flash-lite';
  let last;
  // retry the main model twice with a short pause, then try the lighter fallback model twice
  for(const [model,tries] of [[main,2],[backup,2]]){
   if(model===backup&&backup===main&&last)break;
   for(let i=0;i<tries;i++){
    try{return await geminiCall(model,system,messages,max,json)}
    catch(e){last=e;if(![429,500,503,504].includes(e.status))throw e;await sleep(800*(i+1))}}}
  throw Error(last&&last.status===429?'The free AI quota is used up for now. Try again in a minute.':'The AI is busy right now. Try again in a few seconds.')}
 const m=await anthropic.messages.create({model:process.env.CLAUDE_MODEL||'claude-sonnet-4-6',max_tokens:max,system,messages});
 return m.content.map(b=>b.text||'').join('').trim()}
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024}});
const db=new Pool({connectionString:process.env.DATABASE_URL||'postgres://placement:placement@localhost:5432/placement'});
const SECRET=process.env.JWT_SECRET||'dev-secret-change-me';
if(process.env.NODE_ENV==='production'&&(!process.env.JWT_SECRET||SECRET.length<32||SECRET==='dev-secret-change-me'))throw Error('Set a JWT_SECRET with at least 32 characters before starting in production');
const app=express();app.disable('x-powered-by');app.use((q,r,n)=>{r.set('X-Content-Type-Options','nosniff');r.set('Referrer-Policy','strict-origin-when-cross-origin');r.set('X-Frame-Options','DENY');n()});app.use(express.json({limit:'1mb'}));app.use(express.static('public'));
// Vercel serves files in public/ from its CDN and does not run express.static.
// Redirect the site root to the static HTML entry point for Express deployments.
app.get('/',(q,r)=>r.redirect(302,'/index.html'));
const wrap=f=>(q,r)=>f(q,r).catch(e=>{console.error(e);r.status(500).json({error:'Server error'})});
const auth=(q,r,n)=>{try{q.uid=jwt.verify((q.headers.authorization||'').slice(7),SECRET).id;n()}catch{r.status(401).json({error:'Please log in again'})}};
const sess=u=>({token:jwt.sign({id:u.id},SECRET,{expiresIn:'30d'}),user:{id:u.id,name:u.name,email:u.email,target_role:u.target_role,dept:u.dept||null,programme:u.programme||null}});
const ROLES={
'Software Engineer':['data structures','algorithms','java','python','c++','git','sql','oop','operating systems','system design','rest','testing'],
'Full Stack Developer':['javascript','react','node','html','css','sql','mongodb','rest','git','typescript','docker','postgres'],
'Data Analyst':['sql','python','excel','tableau','power bi','statistics','pandas','visualization','numpy'],
'Data Scientist':['python','machine learning','pandas','numpy','statistics','sql','tensorflow','scikit-learn','deep learning'],
'DevOps Engineer':['linux','docker','kubernetes','aws','ci/cd','jenkins','terraform','git','bash','monitoring'],
'QA / Test Engineer':['selenium','testing','java','python','sql','api testing','postman','automation','jira']};
const TOPIC_SKILL={Arrays:'data structures',Strings:'algorithms',Stacks:'data structures','Linked List':'data structures',Trees:'data structures',Graphs:'algorithms',DP:'algorithms',Searching:'algorithms',Heaps:'data structures',Design:'system design'};
const d=x=>x.toISOString().slice(0,10);
const has=async(sql,p)=>(await db.query(sql,p)).rowCount>0;
app.get('/api/health',async(q,r)=>{try{await db.query('select 1');r.json({status:'ok',database:'connected'})}catch{r.status(503).json({status:'unavailable',database:'disconnected'})}});
app.get('/api/schools',(q,r)=>r.json(SCHOOLS));

app.post('/api/register',wrap(async(q,r)=>{
 const{email,password,target_role,school,programme}=q.body,name=(q.body.name||'').trim(),bad={};
 if(!name)bad.name='Name is required';
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email||''))bad.email='Enter a valid email address';
 if(!password||password.length<6)bad.password='Password must be at least 6 characters';
 if(!Object.hasOwn(SCHOOLS,school))bad.school='Choose your school';
 else if(!SCHOOLS[school].includes(programme))bad.programme='Choose a programme in your school';
 if(Object.keys(bad).length)return r.status(400).json({errors:bad,error:'Please fix the highlighted fields'});
 try{const u=(await db.query('insert into users(name,email,pw,target_role,dept,programme) values($1,lower($2),$3,$4,$5,$6) returning *',[name,email,await bcrypt.hash(password,10),ROLES[target_role]?target_role:'Software Engineer',school,programme])).rows[0];r.json(sess(u))}
 catch(e){if(e.code==='23505')return r.status(409).json({errors:{email:'This email is already registered'},error:'Email already registered'});throw e}}));
app.get('/api/profile',auth,wrap(async(q,r)=>{const u=(await db.query('select id,name,email,target_role,dept,programme,email_morning,email_evening from users where id=$1',[q.uid])).rows[0];if(!u)return r.sendStatus(404);r.json(u)}));
app.put('/api/profile',auth,wrap(async(q,r)=>{const name=String(q.body.name||'').trim(),{school,programme,target_role}=q.body,bad={};if(!name)bad.name='Name is required';if(!Object.hasOwn(SCHOOLS,school))bad.school='Choose your school';else if(!SCHOOLS[school].includes(programme))bad.programme='Choose a programme in your school';if(!ROLES[target_role])bad.target_role='Choose a target role';if(Object.keys(bad).length)return r.status(400).json({errors:bad,error:'Please fix the highlighted fields'});const u=(await db.query('update users set name=$1,dept=$2,programme=$3,target_role=$4,email_morning=coalesce($5,email_morning),email_evening=coalesce($6,email_evening) where id=$7 returning id,name,email,target_role,dept,programme,email_morning,email_evening',[name,school,programme,target_role,typeof q.body.email_morning==='boolean'?q.body.email_morning:null,typeof q.body.email_evening==='boolean'?q.body.email_evening:null,q.uid])).rows[0];r.json(u)}));
app.post('/api/login',wrap(async(q,r)=>{const u=(await db.query('select * from users where email=lower($1)',[q.body.email||''])).rows[0];
 if(!u)return r.status(401).json({error:"User doesn't exist",code:'no_user'});
 if(!await bcrypt.compare(q.body.password||'',u.pw))return r.status(401).json({error:'Wrong email or password'});r.json(sess(u))}));
app.post('/api/password/forgot',wrap(async(q,r)=>{
 const email=String(q.body.email||'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))return r.status(400).json({error:'Enter a valid email address'});
 const u=(await db.query('select id,email,name from users where email=$1',[email])).rows[0];
 if(!u)return r.json({ok:true,message:'If an account exists for that email, a reset link will arrive shortly.'});
 const recent=await db.query("select count(*)::int n from password_reset_tokens where user_id=$1 and created_at>now()-interval '1 hour'",[u.id]);
 if(recent.rows[0].n>=3)return r.json({ok:true,message:'If an account exists for that email, a reset link will arrive shortly.'});
 const {SMTP_HOST,SMTP_USER,SMTP_PASS}=process.env;
 if(!(SMTP_HOST&&SMTP_USER&&SMTP_PASS))return r.status(503).json({error:'Password reset email is not configured yet. Contact the administrator.'});
 const token=crypto.randomBytes(32).toString('base64url'),tokenHash=crypto.createHash('sha256').update(token).digest('hex');
 await db.query('update password_reset_tokens set used_at=now() where user_id=$1 and used_at is null',[u.id]);
 await db.query("insert into password_reset_tokens(user_id,token_hash,expires_at) values($1,$2,now()+interval '30 minutes')",[u.id,tokenHash]);
 const port=+(process.env.SMTP_PORT||465),mail=nodemailer.createTransport({host:SMTP_HOST,port,secure:port===465,auth:{user:SMTP_USER,pass:SMTP_PASS}});
 const configuredBase=process.env.PUBLIC_APP_URL||(process.env.VERCEL_URL?`https://${process.env.VERCEL_URL}`:null);
 const base=String(configuredBase||((q.get('x-forwarded-proto')||q.protocol)+'://'+q.get('host'))).replace(/\/+$/,'');
 const link=base+'/?reset='+encodeURIComponent(token);
 try{await mail.sendMail({from:process.env.MAIL_FROM||(process.env.SMTP_USER?`VPlace AI <${process.env.SMTP_USER}>`:undefined),to:u.email,subject:'Reset your VPlace AI password',text:`Hello ${u.name},\n\nWe received a request to reset your VPlace AI password. Use this link within 30 minutes:\n${link}\n\nIf you did not request this, you can ignore this email.`,html:`<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#172b3c"><h2>Reset your VPlace AI password</h2><p>Hello ${String(u.name).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))},</p><p>Use the button below to choose a new password. This link expires in 30 minutes and can only be used once.</p><p><a href="${link}" style="display:inline-block;background:#385b7b;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">Reset password</a></p><p>If you did not request this, you can ignore this email.</p></div>`});}
 catch(e){await db.query('delete from password_reset_tokens where token_hash=$1',[tokenHash]);throw e}
 r.json({ok:true,message:'If an account exists for that email, a reset link will arrive shortly.'});
}));
app.post('/api/password/reset',wrap(async(q,r)=>{
 const token=String(q.body.token||''),password=String(q.body.password||'');
 if(token.length<40||token.length>100)return r.status(400).json({error:'This reset link is invalid or expired. Request a new one.'});
 if(password.length<8)return r.status(400).json({error:'Use at least 8 characters for your new password.'});
 const tokenHash=crypto.createHash('sha256').update(token).digest('hex');
 const client=await db.connect();
 try{
  await client.query('begin');
  const result=await client.query('select user_id from password_reset_tokens where token_hash=$1 and used_at is null and expires_at>now() for update',[tokenHash]);
  if(!result.rowCount){await client.query('rollback');return r.status(400).json({error:'This reset link is invalid or expired. Request a new one.'})}
  const hash=await bcrypt.hash(password,12),userId=result.rows[0].user_id;
  await client.query('update users set pw=$1 where id=$2',[hash,userId]);
  await client.query('update password_reset_tokens set used_at=now() where user_id=$1 and used_at is null',[userId]);
  await client.query('commit');
 }catch(e){await client.query('rollback');throw e}finally{client.release()}
 r.json({ok:true,message:'Your password has been updated. Sign in with your new password.'});
}));
app.put('/api/role',auth,wrap(async(q,r)=>{if(ROLES[q.body.role])await db.query('update users set target_role=$1 where id=$2',[q.body.role,q.uid]);r.json({ok:1})}));
app.get('/api/roleslist',(q,r)=>r.json(Object.keys(ROLES)));
const SAVED_TABLE={coding:'problems',aptitude:'mcq',interview:'interview'};
app.get('/api/saved',auth,wrap(async(q,r)=>r.json((await db.query("select s.kind,s.ref_id id,s.created_at,coalesce(p.title,m.q,i.q) question,coalesce(p.topic,m.topic,i.category) topic,p.difficulty,p.lc_no,m.options,m.answer,m.expl,i.tip,i.answer interview_answer,case when p.id is not null then 'https://leetcode.com/problems/'||p.slug||'/' end url from saved_practice s left join problems p on s.kind='coding' and p.id=s.ref_id left join mcq m on s.kind='aptitude' and m.id=s.ref_id left join interview i on s.kind='interview' and i.id=s.ref_id where s.user_id=$1 order by s.created_at desc",[q.uid])).rows)));
app.post('/api/saved/:kind/:id',auth,wrap(async(q,r)=>{const table=SAVED_TABLE[q.params.kind],id=Number(q.params.id);if(!table||!Number.isSafeInteger(id)||id<1)return r.status(400).json({error:'Invalid saved item'});if(!await has(`select 1 from ${table} where id=$1`,[id]))return r.sendStatus(404);await db.query('insert into saved_practice(user_id,kind,ref_id) values($1,$2,$3) on conflict do nothing',[q.uid,q.params.kind,id]);r.json({saved:true})}));
app.delete('/api/saved/:kind/:id',auth,wrap(async(q,r)=>{if(!SAVED_TABLE[q.params.kind])return r.status(400).json({error:'Invalid saved item'});await db.query('delete from saved_practice where user_id=$1 and kind=$2 and ref_id=$3',[q.uid,q.params.kind,q.params.id]);r.json({saved:false})}));

app.get('/api/dashboard',auth,wrap(async(q,r)=>{
 const [activityRows,topicsRows,cRows,recentRows]=await Promise.all([
  db.query("select to_char(created_at,'YYYY-MM-DD') d,count(*)::int c from (select created_at from attempts where user_id=$1 union all select created_at from mock_interview_answers where user_id=$1) activity group by 1",[q.uid]),
  db.query("select topic,count(*)::int n,round(100*avg(correct::int))::int acc from attempts where user_id=$1 and kind<>'interview' group by 1 order by 1",[q.uid]),
  db.query("select count(distinct ref_id) filter(where kind='coding')::int coding,count(*) filter(where kind='mcq')::int mcq,count(*) filter(where kind='mcq' and correct)::int mcqok,(count(distinct ref_id) filter(where kind='interview')+(select count(*) from mock_interview_answers where user_id=$1))::int itv from attempts where user_id=$1",[q.uid]),
  db.query(`select * from (
    select a.kind,a.topic,a.correct,a.created_at,coalesce(p.title,m.q,i.q,a.topic,'Practice activity') label
    from attempts a left join problems p on a.kind='coding' and p.id=a.ref_id left join mcq m on a.kind='mcq' and m.id=a.ref_id left join interview i on a.kind='interview' and i.id=a.ref_id where a.user_id=$1
    union all
    select 'interview'::text kind,s.role topic,true correct,m.created_at,m.question label
    from mock_interview_answers m join mock_interview_sessions s on s.id=m.session_id and s.user_id=m.user_id where m.user_id=$1
  ) recent order by created_at desc limit 6`,[q.uid])
 ]);
 const activity=activityRows.rows;
 const m=Object.fromEntries(activity.map(x=>[x.d,x.c])),now=new Date(),day=86400000;
 let s=0,t=new Date(now);if(!m[d(t)])t=new Date(+t-day);while(m[d(t)]){s++;t=new Date(+t-day)}
 const ds=Object.keys(m).sort();let best=0,run=0,prev=null;
 for(const k of ds){run=prev&&(new Date(k)-new Date(prev))===day?run+1:1;best=Math.max(best,run);prev=k}
 const last14=[...Array(14)].map((_,i)=>{const k=d(new Date(+now-(13-i)*day));return{d:k.slice(5),c:m[k]||0}});
 const idle=ds.length?Math.floor((new Date(d(now))-new Date(ds[ds.length-1]))/day):null;
 const topics=topicsRows.rows,c=cRows.rows[0];
 const components={coding:Math.round(Math.min(c.coding/25,1)*50),aptitude:Math.round((c.mcq?c.mcqok/c.mcq:0)*Math.min(c.mcq/10,1)*30),interview:Math.round(Math.min(c.itv/12,1)*20)};
 const ready=components.coding+components.aptitude+components.interview;
 r.json({streak:s,best,idle,last14,topics,...c,ready,components,recent:recentRows.rows,weak:topics.filter(x=>x.acc<60).map(x=>x.topic)})}));

// ---- Coding: solve + revision toggles ----
app.get('/api/problems',auth,wrap(async(q,r)=>r.json((await db.query(
 "select p.*,'https://leetcode.com/problems/'||slug||'/' url,"+
 "exists(select 1 from attempts a where a.user_id=$1 and a.kind='coding' and a.ref_id=p.id) solved,"+
 "exists(select 1 from problem_revision v where v.user_id=$1 and v.problem_id=p.id) revision,"+
 "exists(select 1 from saved_practice s where s.user_id=$1 and s.kind='coding' and s.ref_id=p.id) saved from problems p order by id",[q.uid])).rows)));
app.post('/api/problems/:id/solve',auth,wrap(async(q,r)=>{const p=(await db.query('select * from problems where id=$1',[q.params.id])).rows[0];if(!p)return r.sendStatus(404);
 const w=[q.uid,p.id];
 if(await has("select 1 from attempts where user_id=$1 and kind='coding' and ref_id=$2",w)){await db.query("delete from attempts where user_id=$1 and kind='coding' and ref_id=$2",w);return r.json({solved:false})}
 await db.query("insert into attempts(user_id,kind,ref_id,topic,correct) values($1,'coding',$2,$3,true)",[q.uid,p.id,p.topic]);await completeAgentTask(q.uid,'coding_review',{id:p.id});r.json({solved:true})}));
app.post('/api/problems/:id/revision',auth,wrap(async(q,r)=>{const w=[q.uid,q.params.id];
 if(await has('select 1 from problem_revision where user_id=$1 and problem_id=$2',w)){await db.query('delete from problem_revision where user_id=$1 and problem_id=$2',w);return r.json({revision:false})}
 await db.query('insert into problem_revision(user_id,problem_id) values($1,$2)',w);r.json({revision:true})}));

// ---- Aptitude: practice, hint, test ----
app.get('/api/mcq/topics',auth,wrap(async(q,r)=>r.json((await db.query('select distinct topic from mcq order by topic')).rows.map(x=>x.topic))));
app.get('/api/mcq/missed',auth,wrap(async(q,r)=>{
 const rows=await db.query(`select m.id,m.topic,m.q,m.options,m.answer,m.expl,last.created_at last_attempt
   from (select distinct on(ref_id) ref_id,correct,created_at from attempts
     where user_id=$1 and kind='mcq' order by ref_id,created_at desc,id desc) last
   join mcq m on m.id=last.ref_id where last.correct=false order by last.created_at desc limit 50`,[q.uid]);
 r.json(rows.rows);
}));
app.get('/api/mcq/modules',auth,wrap(async(q,r)=>r.json((await db.query('select am.*,(select count(*)::int from mcq where topic=any(am.topics)) questions from aptitude_modules am order by course,module_no')).rows)));
app.get('/api/mcq/next',auth,wrap(async(q,r)=>{const topic=String(q.query.topic||'').trim().slice(0,80)||null,module=String(q.query.module||'').trim().slice(0,40)||null,course=String(q.query.course||'').trim().slice(0,120)||null,params=[q.uid,topic,module,course];
 const filter="($2::text is null or mcq.topic=$2) and ($3::text is null or exists(select 1 from aptitude_modules am where am.id=$3 and mcq.topic=any(am.topics))) and ($4::text is null or exists(select 1 from aptitude_modules am where am.course=$4 and mcq.topic=any(am.topics)))";
 let m=(await db.query(`select id,topic,q,options,hint,exists(select 1 from saved_practice s where s.user_id=$1 and s.kind='aptitude' and s.ref_id=mcq.id) saved from mcq where ${filter} and not exists(select 1 from attempts a where a.user_id=$1 and a.kind='mcq' and a.ref_id=mcq.id) order by random() limit 1`,params)).rows[0];
 if(!m)m=(await db.query(`select id,topic,q,options,hint,exists(select 1 from saved_practice s where s.user_id=$1 and s.kind='aptitude' and s.ref_id=mcq.id) saved from mcq where ${filter} order by (select count(*) from attempts a where a.user_id=$1 and a.kind='mcq' and a.ref_id=mcq.id),random() limit 1`,params)).rows[0];r.json(m||null)}));
app.post('/api/mcq/:id/answer',auth,wrap(async(q,r)=>{const m=(await db.query('select * from mcq where id=$1',[q.params.id])).rows[0];if(!m)return r.sendStatus(404);const ok=+q.body.choice===m.answer;
 await db.query("insert into attempts(user_id,kind,ref_id,topic,correct) values($1,'mcq',$2,$3,$4)",[q.uid,m.id,m.topic,ok]);if(ok)await completeAgentTask(q.uid,'practice_topic',{topic:m.topic});r.json({correct:ok,answer:m.answer,expl:m.expl})}));
app.get('/api/mcq/test',auth,wrap(async(q,r)=>{const topic=String(q.query.topic||'').trim().slice(0,80)||null,module=String(q.query.module||'').trim().slice(0,40)||null,course=String(q.query.course||'').trim().slice(0,120)||null;r.json((await db.query("select id,topic,q,options from mcq where ($1::text is null or topic=$1) and ($2::text is null or exists(select 1 from aptitude_modules am where am.id=$2 and mcq.topic=any(am.topics))) and ($3::text is null or exists(select 1 from aptitude_modules am where am.course=$3 and mcq.topic=any(am.topics))) order by random() limit 25",[topic,module,course])).rows)}));
app.post('/api/mcq/test/submit',auth,wrap(async(q,r)=>{
 const ids=[...new Set((Array.isArray(q.body.ids)?q.body.ids:[]).map(Number).filter(Number.isInteger))].slice(0,25),a=q.body.answers||{};
 if(!ids.length)return r.status(400).json({error:'No questions submitted'});
 const rows=(await db.query('select * from mcq where id=any($1)',[ids])).rows,by=Object.fromEntries(rows.map(x=>[x.id,x]));
 let score=0;const results=[],choices=[],validIds=[];
 for(const id of ids){const m=by[id];if(!m)continue;const raw=a[id],choice=raw===undefined?null:+raw,ok=choice===m.answer;if(ok)score++;
  validIds.push(m.id);choices.push(Number.isInteger(choice)?choice:null);
  results.push({q:m.q,options:m.options,answer:m.answer,choice,expl:m.expl})}
 if(validIds.length)await db.query(`insert into attempts(user_id,kind,ref_id,topic,correct)
  select $1,'mcq',m.id,m.topic,coalesce(x.choice=m.answer,false) from unnest($2::int[],$3::int[]) x(id,choice) join mcq m on m.id=x.id`,[q.uid,validIds,choices]);
 for(const m of rows.filter(x=>a[x.id]!==undefined&&Number(a[x.id])===x.answer))await completeAgentTask(q.uid,'practice_topic',{topic:m.topic});
 r.json({score,total:results.length,results})}));

// ---- Interview: sample answers + toggle ----
app.get('/api/interview',auth,wrap(async(q,r)=>r.json((await db.query("select i.*,exists(select 1 from attempts a where a.user_id=$1 and a.kind='interview' and a.ref_id=i.id) done,exists(select 1 from saved_practice s where s.user_id=$1 and s.kind='interview' and s.ref_id=i.id) saved from interview i order by id",[q.uid])).rows)));
app.post('/api/interview/:id/done',auth,wrap(async(q,r)=>{const w=[q.uid,q.params.id];
 if(await has("select 1 from attempts where user_id=$1 and kind='interview' and ref_id=$2",w)){await db.query("delete from attempts where user_id=$1 and kind='interview' and ref_id=$2",w);return r.json({done:false})}
 await db.query("insert into attempts(user_id,kind,ref_id,topic,correct) values($1,'interview',$2,'Interview',true)",w);r.json({done:true})}));

// ---- Resume: keyword score + optional AI review ----
async function analyze(uid,rawText,roleIn){
 const text=(rawText||'').toLowerCase(),role=ROLES[roleIn]?roleIn:'Software Engineer',req=ROLES[role];
 const found=req.filter(k=>text.includes(k)),missing=req.filter(k=>!found.includes(k));
 const checks=[[/[\w.+-]+@[\w-]+\.\w+/.test(text),'Add a professional email address'],[/\+?\d[\d\s-]{8,}/.test(text),'Add a phone number'],[/education|b\.?tech|b\.?e\b|degree/.test(text),'Add an Education section'],
 [/project/.test(text),'Add a Projects section with 2-3 projects'],[/intern|experience|worked/.test(text),'Add internships or experience'],[/\d+\s?(%|x|users|ms|k\b)/.test(text),'Quantify impact (e.g. "cut latency by 30%")'],[/github|linkedin/.test(text),'Link your GitHub and LinkedIn'],[text.split(/\s+/).length>=150,'Resume looks short; add detail on projects and skills']];
 const tips=checks.filter(c=>!c[0]).map(c=>c[1]),score=Math.round(found.length/req.length*60+checks.filter(c=>c[0]).length/checks.length*40);
 await db.query('insert into resumes(user_id,role,score) values($1,$2,$3)',[uid,role,score]);await completeAgentTask(uid,'resume');
 const all=Object.values(ROLES).flat();await db.query('update users set skills=$1 where id=$2',[[...new Set(all.filter(k=>text.includes(k)))],uid]);
 return{score,found,missing,tips,role}}
async function aiReview(text,role){
 if(!aiOn())return{error:'AI review is off: set GEMINI_API_KEY in .env and restart the server.'};
 try{const t=await llm('You are a placement-prep resume reviewer for students. Reply with ONLY valid JSON, no markdown.',
  [{role:'user',content:`Target role: ${role}. Review this resume. Return JSON: {"summary":"","strengths":[],"weaknesses":[],"suggestions":[],"keywords_to_add":[]}\n\nRESUME:\n${text.slice(0,30000)}`}],1500,true);
  return asJSON(t)}
 catch(e){console.error(e);return{error:'AI review failed: '+(e.message||'unknown error')}}}
app.post('/api/resume/analyze',auth,wrap(async(q,r)=>r.json(await analyze(q.uid,q.body.text,q.body.role))));
app.post('/api/resume/upload',auth,(q,r,n)=>upload.single('resume')(q,r,e=>e?r.status(400).json({error:e.code==='LIMIT_FILE_SIZE'?'File is over 5 MB':e.message}):n()),
 wrap(async(q,r)=>{if(!q.file)return r.status(400).json({error:'Choose a PDF or DOCX file first'});
  const n=q.file.originalname.toLowerCase();let text;
  try{if(n.endsWith('.pdf'))text=(await pdfParse(q.file.buffer)).text;else if(n.endsWith('.docx'))text=(await mammoth.extractRawText({buffer:q.file.buffer})).value;
   else return r.status(400).json({error:'Only .pdf and .docx files are supported. Save .doc files as .docx first.'})}
  catch{return r.status(400).json({error:'Could not open this file. Is it damaged or password protected?'})}
  text=(text||'').trim();if(text.length<100)return r.status(400).json({error:'No readable text found. Scanned or image-only PDFs are not supported.'});
  const role=ROLES[q.body.role]?q.body.role:'Software Engineer';
  const [base,ai]=await Promise.all([analyze(q.uid,text,role),aiReview(text,role)]);
  r.json({...base,ai,chars:text.length})}));

app.get('/api/roles',auth,wrap(async(q,r)=>{const [userRows,solvedRows]=await Promise.all([db.query('select skills from users where id=$1',[q.uid]),db.query("select distinct topic from attempts where user_id=$1 and kind='coding'",[q.uid])]);const u=userRows.rows[0]||{};
 const solved=solvedRows.rows.map(x=>TOPIC_SKILL[x.topic]).filter(Boolean);
 const have=new Set([...(u.skills||[]),...solved]);
 r.json(Object.entries(ROLES).map(([role,req])=>({role,match:Math.round(100*req.filter(k=>have.has(k)).length/req.length),missing:req.filter(k=>!have.has(k))})).sort((a,b)=>b.match-a.match))}));
// ---- AI layer: mock interview, doubt solver, study plan, coach chat ----
const hits=new Map();
const aiGate=(q,r,n)=>{
 if(!aiOn())return r.status(503).json({error:'AI is off: set GEMINI_API_KEY in .env and restart the server.'});
 const now=Date.now(),a=(hits.get(q.uid)||[]).filter(t=>now-t<60000);
 if(a.length>=20)return r.status(429).json({error:'Too many AI requests. Wait a minute and try again.'});
 a.push(now);hits.set(q.uid,a);n()};
const ask=(system,messages,max=1000,json=false)=>llm(system,messages,max,json);
const asJSON=t=>{
 let raw=String(t||'').replace(/```(?:json)?/gi,'').trim();
 // Models sometimes add a short preamble after the fenced response. Extract one
 // balanced JSON object while respecting braces inside quoted strings.
 const start=raw.indexOf('{');if(start>0)raw=raw.slice(start);
 let end=-1,depth=0,inString=false,escape=false;
 for(let i=0;i<raw.length;i++){const c=raw[i];if(inString){if(escape)escape=false;else if(c==='\\')escape=true;else if(c==='"')inString=false;continue}if(c==='"'){inString=true;continue}if(c==='{')depth++;else if(c==='}'&&--depth===0){end=i+1;break}}
 if(end>0)raw=raw.slice(0,end);
 try{return JSON.parse(raw)}catch(first){
  // Repair common near-JSON slips (unquoted keys and trailing commas) without
  // rewriting string values or attempting risky free-form interpretation.
  const repaired=raw.replace(/([{,]\s*)([A-Za-z_$][\w$-]*)(\s*:)/g,'$1"$2"$3').replace(/,\s*([}\]])/g,'$1');
  try{return JSON.parse(repaired)}catch{const e=new Error('The AI returned a malformed structured response. Please retry.');e.cause=first;throw e}
 }
};
const clean=(msgs,keep=20)=>(Array.isArray(msgs)?msgs:[]).filter(m=>m&&(m.role==='user'||m.role==='assistant')&&typeof m.content==='string'&&m.content.trim())
 .slice(-keep).map(m=>({role:m.role,content:m.content.slice(0,4000)}));
const aiFail=(r,e)=>{console.error(e);r.status(502).json({error:'AI request failed: '+(e.message||'unknown error')})};
async function userCtx(uid){
 const [uRows,topicRows,solvedRows,availableRows,targetRows]=await Promise.all([db.query('select name,target_role,skills from users where id=$1',[uid]),db.query("select topic,count(*)::int n,round(100*avg(correct::int))::int acc from attempts where user_id=$1 and kind='mcq' group by 1 order by 3",[uid]),db.query("select p.topic,count(*)::int n from attempts a join problems p on p.id=a.ref_id where a.user_id=$1 and a.kind='coding' group by 1",[uid]),db.query('select distinct topic from mcq order by topic limit 30'),db.query('select company,job_title,job_description from readiness_targets where user_id=$1',[uid])]);
 const u=uRows.rows[0]||{},topics=topicRows.rows,solved=solvedRows.rows;
 const req=ROLES[u.target_role]||ROLES['Software Engineer'],have=new Set([...(u.skills||[]),...solved.map(x=>TOPIC_SKILL[x.topic]).filter(Boolean)]);
 const job=targetRows.rows[0]||{},jobText=String(job.job_description||'').toLowerCase();
 return{name:(u.name||'').split(' ')[0],role:u.target_role||'Software Engineer',aptitude:topics,availableAptitudeTopics:availableRows.rows.map(x=>x.topic),coding:solved,missing:req.filter(k=>!have.has(k)),target:{company:job.company||'',job_title:job.job_title||'',required_skills:[...new Set(Object.values(ROLES).flat())].filter(k=>jobText.includes(k)),description:jobText?job.job_description.slice(0,5000):''}}}

const AGENT_TOOLS={
 skill_gaps:{description:'Inspect role skill gaps and aptitude accuracy.',run:async(uid,ctx)=>ctx},
 due_reviews:{description:'Find coding problems due for spaced review.',run:async(uid)=> (await db.query(`select p.id,p.title,p.topic,p.difficulty,coalesce(v.due,min(a.created_at)::date+1) due
  from attempts a join problems p on p.id=a.ref_id and a.kind='coding' left join reviews v on v.user_id=a.user_id and v.problem_id=p.id
  where a.user_id=$1 group by p.id,v.due having coalesce(v.due,min(a.created_at)::date+1)<=current_date order by due limit 8`,[uid])).rows},
 missed_aptitude:{description:'Find aptitude questions where the latest answer was incorrect.',run:async(uid)=> (await db.query(`select m.id,m.topic,m.q,last.created_at from
  (select distinct on(ref_id) ref_id,correct,created_at from attempts where user_id=$1 and kind='mcq' order by ref_id,created_at desc,id desc) last
  join mcq m on m.id=last.ref_id where last.correct=false order by last.created_at desc limit 8`,[uid])).rows},
 applications:{description:'Inspect open application deadlines and follow-ups.',run:async(uid)=> (await db.query(`select id,company,role,status,deadline_on,follow_up_on from applications where user_id=$1 and status not in ('offer','rejected') order by coalesce(follow_up_on,deadline_on,date '9999-12-31') limit 8`,[uid])).rows},
 activity:{description:'Summarize recent practice and daily activity.',run:async(uid)=> (await db.query(`select kind,topic,count(*)::int activities,max(created_at) last_at from attempts where user_id=$1 and created_at>=now()-interval '14 days' group by kind,topic order by max(created_at) desc limit 12`,[uid])).rows}
};
const AGENT_ACTIONS=new Set(['practice_topic','coding_review','mock_interview','applications','resume']);
async function completeAgentTask(uid,action,match={}){
 const filters=[`user_id=$1`,`action=$2`,`status in ('pending','started')`],args=[uid,action];
 if(match.topic){args.push(match.topic);filters.push(`args->>'topic'=$${args.length}`)}
 if(match.id){args.push(String(match.id));filters.push(`args->>'id'=$${args.length}`)}
 await db.query(`update agent_tasks set status='done',updated_at=now() where ${filters.join(' and ')}`,args);
}
async function latestAgentRun(uid){
 const run=(await db.query('select id,goal,weekly_minutes,summary,tool_trace,created_at from agent_runs where user_id=$1 order by id desc limit 1',[uid])).rows[0];
 if(!run)return null;
 run.tasks=(await db.query('select id,day_no,title,reason,action,args,status,updated_at from agent_tasks where user_id=$1 and run_id=$2 order by day_no,id',[uid,run.id])).rows;
 return run;
}
app.get('/api/agent/latest',auth,wrap(async(q,r)=>r.json(await latestAgentRun(q.uid))));
app.get('/api/agent/history',auth,wrap(async(q,r)=>r.json((await db.query('select id,goal,weekly_minutes,summary,created_at from agent_runs where user_id=$1 order by id desc limit 20',[q.uid])).rows)));
app.get('/api/agent/runs/:id',auth,wrap(async(q,r)=>{const id=Number(q.params.id);if(!Number.isSafeInteger(id)||id<1)return r.status(400).json({error:'Invalid run id'});const run=(await db.query('select id,goal,weekly_minutes,summary,tool_trace,created_at from agent_runs where id=$1 and user_id=$2',[id,q.uid])).rows[0];if(!run)return r.sendStatus(404);run.tasks=(await db.query('select id,day_no,title,reason,action,args,status,updated_at from agent_tasks where run_id=$1 and user_id=$2 order by day_no,id',[id,q.uid])).rows;r.json(run)}));
app.post('/api/agent/plan',auth,aiGate,wrap(async(q,r)=>{
 const goal=String(q.body.goal||'').trim().slice(0,600),minutes=Number(q.body.minutes||150);
 if(goal.length<8)return r.status(400).json({error:'Describe your placement goal in at least 8 characters.'});
 if(!Number.isInteger(minutes)||minutes<30||minutes>840)return r.status(400).json({error:'Choose between 30 and 840 minutes per week.'});
 const profile=await userCtx(q.uid),catalog=Object.entries(AGENT_TOOLS).map(([name,t])=>({name,description:t.description}));
 try{
  let selection={};try{selection=asJSON(await ask('You are the observe phase of a placement-preparation agent. Choose up to 4 read-only tools from the supplied catalog that best help the student goal. Return ONLY JSON: {"tools":["tool_name"]}. Never invent tool names.',[{role:'user',content:JSON.stringify({goal,profile,tools:catalog})}],350,true))}catch(e){console.warn('Agent tool selection fallback:',e.message)}
  const selected=[...new Set((Array.isArray(selection.tools)?selection.tools:[]).filter(name=>Object.hasOwn(AGENT_TOOLS,name)))].slice(0,4);
  const names=selected.length?selected:['skill_gaps','due_reviews','missed_aptitude','applications'];
  const observations=Object.fromEntries(await Promise.all(names.map(async name=>[name,await AGENT_TOOLS[name].run(q.uid,profile)])));
  const trace=names.map(name=>{const v=observations[name];let findings;if(name==='skill_gaps')findings=`${v.missing.length} role skill gaps${v.missing.length?': '+v.missing.slice(0,5).join(', '):''} · ${v.aptitude.length?`${v.aptitude.length} aptitude topics tracked`:`no aptitude history yet; ${profile.availableAptitudeTopics?.length||0} topics available to start`}`;else if(name==='due_reviews')findings=v.length?`${v.length} reviews due: ${v.slice(0,4).map(x=>x.title+' ('+x.topic+')').join(', ')}`:'No coding reviews due';else if(name==='missed_aptitude')findings=v.length?`${v.length} recent misses: ${[...new Set(v.map(x=>x.topic))].join(', ')}`:'No recent missed questions';else if(name==='applications')findings=v.length?`${v.length} open applications: ${v.slice(0,4).map(x=>x.company+' · '+x.status).join(', ')}`:'No open applications recorded';else findings=v.length?`${v.reduce((n,x)=>n+x.activities,0)} activities in the last 14 days across ${v.length} areas`:'No practice activity recorded in the last 14 days';return{tool:name,description:AGENT_TOOLS[name].description,findings}});
  const system=`You are VPlace Placement Agent. You have completed a read-only observe phase and must now create an actionable 5-day preparation plan for the student's goal. Return ONLY JSON: {"summary":"one short personalized explanation","tasks":[{"day":1,"title":"","reason":"","action":"practice_topic|coding_review|mock_interview|applications|resume","args":{}}]}. Create 5-8 specific actions across five days, respecting ${minutes} minutes per week. Personalize for the target company/job and recognized job skills when provided; use the student's missing role skills and low-accuracy topics. If they have no aptitude history, start with a topic from availableAptitudeTopics. Each title should name a concrete topic, skill, or deliverable; avoid generic tasks. Do not invent completed progress. For practice_topic args use {"topic":"a topic from availableAptitudeTopics or observations"}; coding_review args use {"id":an observed due-review id}; mock_interview args use {"round":"Technical|HR|Mixed"}; applications and resume need empty args. Do not create external messages, send emails, edit profiles, or promise hiring outcomes.`;
  let result={};try{result=asJSON(await ask(system,[{role:'user',content:JSON.stringify({goal,profile,observations})}],1300,true))}catch(e){console.warn('Agent plan fallback:',e.message)}
  const reviews=observations.due_reviews||[],topics=new Set([...(profile.availableAptitudeTopics||[]),...(profile.aptitude||[]).map(x=>x.topic),...(observations.missed_aptitude||[]).map(x=>x.topic)]),tasks=[];
  for(const item of (Array.isArray(result.tasks)?result.tasks:[]).slice(0,10)){
   const action=String(item.action||''),day=Number(item.day),args=item.args&&typeof item.args==='object'?item.args:{};
   if(!AGENT_ACTIONS.has(action)||!Number.isInteger(day)||day<1||day>5)continue;
   let cleanArgs={};
   if(action==='practice_topic'){const topic=String(args.topic||'');if(!topics.has(topic))continue;cleanArgs={topic}}
   if(action==='coding_review'){const id=Number(args.id);if(!reviews.some(x=>Number(x.id)===id))continue;cleanArgs={id}}
   if(action==='mock_interview'){cleanArgs={round:['Technical','HR','Mixed'].includes(args.round)?args.round:'Mixed'}}
   tasks.push({day,title:String(item.title||'').trim().slice(0,180)||'Continue placement preparation',reason:String(item.reason||'').trim().slice(0,400),action,args:cleanArgs});
  }
  if(!tasks.length){const topic=[...topics][0];if(topic)tasks.push({day:1,title:`Strengthen ${topic}`,reason:'Selected from your recorded aptitude practice so your next session builds on real progress.',action:'practice_topic',args:{topic}});if(reviews[0])tasks.push({day:2,title:`Review ${reviews[0].title}`,reason:'This coding problem is due for spaced review.',action:'coding_review',args:{id:Number(reviews[0].id)}});tasks.push({day:3,title:'Complete a focused mock interview',reason:'Build interview fluency and identify your next improvement area.',action:'mock_interview',args:{round:'Mixed'}});if(!tasks.some(t=>t.action==='practice_topic'))tasks.push({day:4,title:'Review your resume against your target role',reason:'Keep role alignment and evidence of impact current.',action:'resume',args:{}});tasks.push({day:5,title:'Review applications and upcoming follow-ups',reason:'Keep placement opportunities and next steps visible.',action:'applications',args:{}})}
  const c=await db.connect();let runId;
  try{await c.query('begin');runId=(await c.query('insert into agent_runs(user_id,goal,weekly_minutes,summary,tool_trace) values($1,$2,$3,$4,$5) returning id',[q.uid,goal,minutes,String(result.summary||'').slice(0,800),JSON.stringify(trace)])).rows[0].id;
   for(const t of tasks)await c.query('insert into agent_tasks(run_id,user_id,day_no,title,reason,action,args) values($1,$2,$3,$4,$5,$6,$7)',[runId,q.uid,t.day,t.title,t.reason,t.action,JSON.stringify(t.args)]);
   await c.query('commit');
  }catch(e){await c.query('rollback').catch(()=>{});throw e}finally{c.release()}
  r.status(201).json(await latestAgentRun(q.uid));
 }catch(e){if(e.statusCode)return aiFail(r,e);return aiFail(r,e)}
}));
app.patch('/api/agent/tasks/:id',auth,wrap(async(q,r)=>{
 const status=String(q.body.status||'');if(!['started','done','skipped'].includes(status))return r.status(400).json({error:'Choose started, done, or skipped.'});const id=Number(q.params.id);if(!Number.isSafeInteger(id)||id<1)return r.status(400).json({error:'Invalid task id'});
 const row=await db.query('update agent_tasks set status=$3,updated_at=now() where id=$1 and user_id=$2 returning id,status',[id,q.uid,status]);
 if(!row.rowCount)return r.sendStatus(404);r.json(row.rows[0]);
}));

// Saved AI mock-interview history belongs to the signed-in student.
app.get('/api/mock-interviews',auth,wrap(async(q,r)=>{
 const rows=await db.query(`select s.id,s.role,s.round,s.created_at,s.ended_at,
   count(a.id)::int answers,round(avg(a.score),1) average,
   coalesce(json_agg(json_build_object('question',a.question,'answer',a.answer,'score',a.score,'good',a.feedback_good,'improve',a.feedback_improve,'ideal',a.ideal_answer,'created_at',a.created_at) order by a.created_at) filter(where a.id is not null),'[]'::json) details
   from mock_interview_sessions s left join mock_interview_answers a on a.session_id=s.id and a.user_id=s.user_id
   where s.user_id=$1 group by s.id order by s.created_at desc limit 20`,[q.uid]);
 r.json(rows.rows);
}));
app.post('/api/mock-interviews',auth,wrap(async(q,r)=>{
 const role=String(q.body.role||'').trim(),round=String(q.body.round||'');
 if(!ROLES[role])return r.status(400).json({error:'Choose a supported target role'});
 if(!['Mixed','Technical','HR'].includes(round))return r.status(400).json({error:'Choose a valid interview round'});
 const row=(await db.query('insert into mock_interview_sessions(user_id,role,round) values($1,$2,$3) returning id,role,round,created_at',[q.uid,role,round])).rows[0];r.status(201).json(row);
}));
app.post('/api/mock-interviews/:id/answers',auth,wrap(async(q,r)=>{
 const session=await db.query('select id from mock_interview_sessions where id=$1 and user_id=$2 and ended_at is null',[q.params.id,q.uid]);
 if(!session.rowCount)return r.status(404).json({error:'Interview session not found or already ended'});
 const question=String(q.body.question||'').trim(),answer=String(q.body.answer||'').trim(),score=Number(q.body.score);
 if(!question||question.length>5000||answer.length<5||answer.length>12000||!Number.isFinite(score)||score<0||score>10)return r.status(400).json({error:'Interview answer or feedback is invalid'});
 const f=q.body.feedback||{};
 const saved=(await db.query(`insert into mock_interview_answers(session_id,user_id,question,answer,score,feedback_good,feedback_improve,ideal_answer)
   values($1,$2,$3,$4,$5,$6,$7,$8) returning id,created_at`,[q.params.id,q.uid,question,answer,score,String(f.good||'').slice(0,5000),String(f.improve||'').slice(0,5000),String(f.ideal||'').slice(0,12000)])).rows[0];
 r.status(201).json(saved);
}));
app.patch('/api/mock-interviews/:id/end',auth,wrap(async(q,r)=>{
 const row=await db.query('update mock_interview_sessions set ended_at=coalesce(ended_at,now()) where id=$1 and user_id=$2 returning id,ended_at',[q.params.id,q.uid]);
 if(!row.rowCount)return r.sendStatus(404);if((await db.query('select 1 from mock_interview_answers where session_id=$1 and user_id=$2 limit 1',[q.params.id,q.uid])).rowCount)await completeAgentTask(q.uid,'mock_interview');r.json(row.rows[0]);
}));

// Mock interviewer. The client keeps the history and sends it back each turn.
app.post('/api/ai/interview',auth,aiGate,wrap(async(q,r)=>{
 const role=ROLES[q.body.role]?q.body.role:'Software Engineer',kind=['Technical','HR','Mixed'].includes(q.body.kind)?q.body.kind:'Mixed';
 const history=clean(q.body.history,24),start=!history.length;
 const sys=`You are a friendly but rigorous campus-placement interviewer for a ${role} fresher. Interview type: ${kind}.
Ask ONE question at a time, suited to an Indian engineering student. Increase difficulty gradually and use follow-ups when an answer is shallow.
Evaluate each spoken-answer transcript for technical correctness, relevance, structure, specificity and completeness. Score answer content only; do not infer confidence, personality, honesty or competence from appearance or voice.
Reply with ONLY valid JSON: {"feedback":null or {"score":1-10,"good":"","improve":"","ideal":"a short model answer"},"next_question":""}.
On the first turn feedback is null. After each candidate answer, give honest feedback on the previous answer, then ask the next question.`;
 const first={role:'user',content:'Start the interview.'};
 try{const t=await ask(sys,start?[first]:history[0].role==='assistant'?[first,...history]:history,900,true);
  r.json(asJSON(t))}catch(e){aiFail(r,e)}}));

// Audio-only answer evaluation. Raw audio is held in memory for this request,
// passed to Gemini for scoring, and never stored in the application database.
app.post('/api/ai/interview/audio',auth,upload.single('answer'),wrap(async(q,r)=>{
 if(!GEMINI)return r.status(503).json({error:'Direct audio interview evaluation needs GEMINI_API_KEY configured.'});
 if(!q.file)return r.status(400).json({error:'No microphone audio was received.'});
 if(q.file.size>5*1024*1024)return r.status(413).json({error:'Answer audio is over 5 MB. Keep each response under about one minute.'});
 const role=ROLES[q.body.role]?q.body.role:'Software Engineer',kind=['Technical','HR','Mixed'].includes(q.body.kind)?q.body.kind:'Mixed',question=String(q.body.question||'').slice(0,3000);
 let history=[];try{history=clean(JSON.parse(q.body.history||'[]'),12)}catch{}
 const mime=['audio/webm','audio/mp4','audio/ogg','audio/wav'].find(x=>String(q.file.mimetype||'').startsWith(x))||'audio/webm';
 const system=`You are a professional one-on-one campus placement interviewer for a ${role} fresher. Interview type: ${kind}. Evaluate the candidate's spoken answer to the supplied question. Score answer content only from 0 to 10 using correctness, relevance, structure, specificity and completeness. Separately describe observable audio delivery such as pace, pauses, audibility, clarity and filler words. Never infer confidence, honesty, personality, emotion, intelligence or employability from voice. Give one concise strength, one actionable improvement and a short model answer. Then ask one realistic next question and adapt it to the answer. Return only JSON: {"feedback":{"score":0,"good":"","improve":"","ideal":"","delivery":""},"next_question":"","word_count":0,"filler_count":0}. Do not return a transcript.`;
 const model=process.env.GEMINI_MODEL||'gemini-2.5-flash';
 const contents=[...history.map(x=>({role:x.role==='assistant'?'model':'user',parts:[{text:x.content}]})),{role:'user',parts:[{text:`Current interview question: ${question}\nEvaluate the attached spoken answer. Previous interview context is included above.`},{inlineData:{mimeType:mime,data:q.file.buffer.toString('base64')}}]}];
 try{
  const response=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':GEMINI},body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents,generationConfig:{responseMimeType:'application/json',maxOutputTokens:1200,temperature:.35}})});
  const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error?.message||`Gemini audio request failed (${response.status})`);
  const raw=data.candidates?.[0]?.content?.parts?.map(x=>x.text||'').join('').trim();if(!raw)throw Error('Gemini returned no audio feedback. Try a shorter answer.');
  const result=asJSON(raw);if(!result.feedback||!Number.isFinite(Number(result.feedback.score)))throw Error('Gemini returned an invalid interview score.');
  result.feedback.score=Math.max(0,Math.min(10,Number(result.feedback.score)));result.feedback.delivery=String(result.feedback.delivery||'');result.word_count=Math.max(0,Math.min(2000,Number(result.word_count)||0));result.filler_count=Math.max(0,Math.min(200,Number(result.filler_count)||0));r.json(result);
 }catch(e){console.error('[interview-audio] evaluation failed:',e.message);r.status(502).json({error:'Could not evaluate this recording. Check the AI key, connection and audio format, then try again.'})}
}));

// Explain an MCQ, give a nudge, or answer a follow-up. Answer text comes from the DB, never from the client.
app.post('/api/ai/explain',auth,aiGate,wrap(async(q,r)=>{
 const type=q.body.type==='problem'?'problem':'mcq',mode=['explain','hint','followup'].includes(q.body.mode)?q.body.mode:'explain';
 const follow=String(q.body.followup||'').slice(0,1000);
 let ctx;
 if(type==='mcq'){
  const m=(await db.query('select * from mcq where id=$1',[+q.body.id||0])).rows[0];if(!m)return r.sendStatus(404);
  const ch=Number.isInteger(+q.body.choice)&&q.body.choice!==null&&q.body.choice!==''?+q.body.choice:null;
  ctx=`Aptitude question (${m.topic}): ${m.q}\nOptions: ${m.options.map((o,i)=>`${i}) ${o}`).join(' | ')}\n`+(mode==='hint'?'The student has NOT answered yet, so do not reveal the answer.':`Correct option: ${m.answer}. Reference explanation: ${m.expl}\nStudent chose: ${ch===null?'nothing':ch}.`)}
 else{
  const p=(await db.query('select * from problems where id=$1',[+q.body.id||0])).rows[0];if(!p)return r.sendStatus(404);
  ctx=`LeetCode problem: ${p.lc_no||''} ${p.title} (${p.topic}, ${p.difficulty}).`}
 const sys=`You are a patient placement tutor. Be concise (under 180 words), use plain text with short steps, no markdown headers.
`+(mode==='hint'?'Give one nudge toward the method, never the final answer or code.':type==='problem'?'Explain the pattern, the approach in plain words, and time/space complexity. Do not write full code unless asked.':'Explain why the correct option is right and why the student\'s choice was wrong, and give a trick to solve such questions faster.');
 try{const reply=await ask(sys,[{role:'user',content:ctx+(mode==='followup'&&follow?`\nStudent's follow-up question: ${follow}`:'')}],700);r.json({reply})}
 catch(e){aiFail(r,e)}}));

// Personalised plan from real progress data
app.get('/api/ai/plan',auth,aiGate,wrap(async(q,r)=>{
 const c=await userCtx(q.uid);
 const sys='You are a placement coach. Reply with ONLY valid JSON: {"headline":"","days":[{"day":"Day 1","focus":"","tasks":["",""]}],"advice":""}. Make a realistic 5-day plan of 2-3 specific tasks per day, each under 20 words. Prioritise weak aptitude topics (accuracy below 60%), missing role skills and unsolved coding patterns. Be encouraging and concrete.';
 try{r.json(asJSON(await ask(sys,[{role:'user',content:JSON.stringify(c)}],1200,true)))}catch(e){aiFail(r,e)}}));

// Floating coach chat
app.post('/api/ai/chat',auth,aiGate,wrap(async(q,r)=>{
 const messages=clean(q.body.messages,16);
 if(!messages.length||messages[messages.length-1].role!=='user')return r.status(400).json({error:'Send a question first'});
 const c=await userCtx(q.uid);
 const sys=`You are VPlace Coach, an assistant inside a placement-prep portal for VIT students. Student: ${c.name}, target role ${c.role}. Weak or missing skills: ${c.missing.slice(0,6).join(', ')||'none'}. Aptitude accuracy by topic: ${c.aptitude.map(x=>x.topic+' '+x.acc+'%').join(', ')||'no data yet'}.
Help with coding, aptitude, interviews, resumes and career questions. Keep answers practical and under 200 words unless asked for more. Plain text, light formatting only.`;
 try{r.json({reply:await ask(sys,messages,800)})}catch(e){aiFail(r,e)}}));
app.get('/api/ai/status',auth,(q,r)=>r.json({on:aiOn()}));
require('./engine')({app,db,auth,wrap,ROLES});
require('./video')({app,db,auth,wrap,ask,asJSON,aiOn});
const emailReports=require('./email-reports')(db);
// Vercel Cron invokes these endpoints once per scheduled report; the secret
// prevents external callers from triggering bulk email sends.
app.get('/api/cron/reports/:kind',wrap(async(q,r)=>{
 const secret=process.env.CRON_SECRET;
 if(!secret||q.headers.authorization!==`Bearer ${secret}`)return r.sendStatus(401);
 if(!['morning','evening'].includes(q.params.kind))return r.status(400).json({error:'Invalid report kind'});
 const result=await emailReports.runScheduled(q.params.kind);
 if(!result.enabled)return r.status(503).json({error:'Email is not configured'});
 r.json(result);
}));
require('./admin-tools')(app,{db,auth,wrap,emailReports,aiOn,ask,asJSON});
app.listen(process.env.PORT||3000,()=>{console.log('http://localhost:'+(process.env.PORT||3000));console.log('[ai] provider:',GEMINI?'Gemini ('+(process.env.GEMINI_MODEL||'gemini-3.5-flash')+')':anthropic?'Claude':'OFF (no GEMINI_API_KEY found)')});
