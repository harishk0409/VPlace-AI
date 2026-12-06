try{require('dotenv').config()}catch{}
const express=require('express'),{Pool}=require('pg'),bcrypt=require('bcryptjs'),jwt=require('jsonwebtoken');
const multer=require('multer'),pdfParse=require('pdf-parse'),mammoth=require('mammoth');
let anthropic=null;
try{if(process.env.ANTHROPIC_API_KEY){const A=require('@anthropic-ai/sdk');anthropic=new A({apiKey:process.env.ANTHROPIC_API_KEY})}}catch(e){console.error('AI disabled:',e.message)}
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024}});
const db=new Pool({connectionString:process.env.DATABASE_URL||'postgres://placement:placement@localhost:5432/placement'});
const SECRET=process.env.JWT_SECRET||'dev-secret-change-me';
const app=express();app.use(express.json({limit:'1mb'}));app.use(express.static('public'));
const wrap=f=>(q,r)=>f(q,r).catch(e=>{console.error(e);r.status(500).json({error:'Server error'})});
const auth=(q,r,n)=>{try{q.uid=jwt.verify((q.headers.authorization||'').slice(7),SECRET).id;n()}catch{r.status(401).json({error:'Please log in again'})}};
const sess=u=>({token:jwt.sign({id:u.id},SECRET,{expiresIn:'30d'}),user:{id:u.id,name:u.name,email:u.email,target_role:u.target_role}});
const ROLES={
'Software Engineer':['data structures','algorithms','java','python','c++','git','sql','oop','operating systems','system design','rest','testing'],
'Full Stack Developer':['javascript','react','node','html','css','sql','mongodb','rest','git','typescript','docker','postgres'],
'Data Analyst':['sql','python','excel','tableau','power bi','statistics','pandas','visualization','numpy'],
'Data Scientist':['python','machine learning','pandas','numpy','statistics','sql','tensorflow','scikit-learn','deep learning'],
'DevOps Engineer':['linux','docker','kubernetes','aws','ci/cd','jenkins','terraform','git','bash','monitoring'],
'QA / Test Engineer':['selenium','testing','java','python','sql','api testing','postman','automation','jira']};
const TOPIC_SKILL={Arrays:'data structures',Strings:'algorithms',Stacks:'data structures','Linked List':'data structures',Trees:'data structures',Graphs:'algorithms',DP:'algorithms',Searching:'algorithms',Heaps:'data structures',Design:'system design'};
const d=x=>x.toISOString().slice(0,25);
const has=async(sql,p)=>(await db.query(sql,p)).rowCount>0;

app.post('/api/register',wrap(async(q,r)=>{
 const{email,password,target_role}=q.body,name=(q.body.name||'').trim(),bad={};
 if(!name)bad.name='Name is required';
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email||''))bad.email='Enter a valid email address';
 if(!password||password.length<6)bad.password='Password must be at least 6 characters';
 if(Object.keys(bad).length)return r.status(400).json({errors:bad,error:'Please fix the highlighted fields'});
 try{const u=(await db.query('insert into users(name,email,pw,target_role) values($1,lower($2),$3,$4) returning *',[name,email,await bcrypt.hash(password,10),ROLES[target_role]?target_role:'Software Engineer'])).rows[0];r.json(sess(u))}
 catch(e){if(e.code==='23505')return r.status(409).json({errors:{email:'This email is already registered'},error:'Email already registered'});throw e}}));
app.post('/api/login',wrap(async(q,r)=>{const u=(await db.query('select * from users where email=lower($1)',[q.body.email||''])).rows[0];
 if(!u)return r.status(401).json({error:"User doesn't exist",code:'no_user'});
 if(!await bcrypt.compare(q.body.password||'',u.pw))return r.status(401).json({error:'Wrong email or password'});r.json(sess(u))}));
app.put('/api/role',auth,wrap(async(q,r)=>{if(ROLES[q.body.role])await db.query('update users set target_role=$1 where id=$2',[q.body.role,q.uid]);r.json({ok:1})}));
app.get('/api/roleslist',(q,r)=>r.json(Object.keys(ROLES)));

app.get('/api/dashboard',auth,wrap(async(q,r)=>{
 const rows=(await db.query("select to_char(created_at,'YYYY-MM-DD') d,count(*)::int c from attempts where user_id=$1 group by 1",[q.uid])).rows;
 const m=Object.fromEntries(rows.map(x=>[x.d,x.c])),now=new Date(),day=86400000;
 let s=0,t=new Date(now);if(!m[d(t)])t=new Date(+t-day);while(m[d(t)]){s++;t=new Date(+t-day)}
 const ds=Object.keys(m).sort();let best=0,run=0,prev=null;
 for(const k of ds){run=prev&&(new Date(k)-new Date(prev))===day?run+1:1;best=Math.max(best,run);prev=k}
 const last14=[...Array(14)].map((_,i)=>{const k=d(new Date(+now-(13-i)*day));return{d:k.slice(5),c:m[k]||0}});
 const idle=ds.length?Math.floor((new Date(d(now))-new Date(ds[ds.length-1]))/day):null;
 const topics=(await db.query("select topic,count(*)::int n,round(100*avg(correct::int))::int acc from attempts where user_id=$1 and kind<>'interview' group by 1 order by 1",[q.uid])).rows;
 const c=(await db.query("select count(distinct ref_id) filter(where kind='coding')::int coding,count(*) filter(where kind='mcq')::int mcq,count(*) filter(where kind='mcq' and correct)::int mcqok,count(distinct ref_id) filter(where kind='interview')::int itv from attempts where user_id=$1",[q.uid])).rows[0];
 const ready=Math.min(100,Math.round(Math.min(c.coding/25,1)*50+(c.mcq?c.mcqok/c.mcq:0)*Math.min(c.mcq/10,1)*30+Math.min(c.itv/12,1)*20));
 r.json({streak:s,best,idle,last14,topics,...c,ready,weak:topics.filter(x=>x.acc<60).map(x=>x.topic)})}));

// ---- Coding: solve + revision toggles ----
app.get('/api/problems',auth,wrap(async(q,r)=>r.json((await db.query(
 "select p.*,'https://leetcode.com/problems/'||slug||'/' url,"+
 "exists(select 1 from attempts a where a.user_id=$1 and a.kind='coding' and a.ref_id=p.id) solved,"+
 "exists(select 1 from problem_revision v where v.user_id=$1 and v.problem_id=p.id) revision from problems p order by id",[q.uid])).rows)));
app.post('/api/problems/:id/solve',auth,wrap(async(q,r)=>{const p=(await db.query('select * from problems where id=$1',[q.params.id])).rows[0];if(!p)return r.sendStatus(404);
 const w=[q.uid,p.id];
 if(await has("select 1 from attempts where user_id=$1 and kind='coding' and ref_id=$2",w)){await db.query("delete from attempts where user_id=$1 and kind='coding' and ref_id=$2",w);return r.json({solved:false})}
 await db.query("insert into attempts(user_id,kind,ref_id,topic,correct) values($1,'coding',$2,$3,true)",[q.uid,p.id,p.topic]);r.json({solved:true})}));
app.post('/api/problems/:id/revision',auth,wrap(async(q,r)=>{const w=[q.uid,q.params.id];
 if(await has('select 1 from problem_revision where user_id=$1 and problem_id=$2',w)){await db.query('delete from problem_revision where user_id=$1 and problem_id=$2',w);return r.json({revision:false})}
 await db.query('insert into problem_revision(user_id,problem_id) values($1,$2)',w);r.json({revision:true})}));

// ---- Aptitude: practice, hint, test ----
app.get('/api/mcq/next',auth,wrap(async(q,r)=>r.json((await db.query("select id,topic,q,options,hint from mcq order by (select count(*) from attempts a where a.user_id=$1 and a.kind='mcq' and a.ref_id=mcq.id),random() limit 1",[q.uid])).rows[0])));
app.post('/api/mcq/:id/answer',auth,wrap(async(q,r)=>{const m=(await db.query('select * from mcq where id=$1',[q.params.id])).rows[0];if(!m)return r.sendStatus(404);const ok=+q.body.choice===m.answer;
 await db.query("insert into attempts(user_id,kind,ref_id,topic,correct) values($1,'mcq',$2,$3,$4)",[q.uid,m.id,m.topic,ok]);r.json({correct:ok,answer:m.answer,expl:m.expl})}));
app.get('/api/mcq/test',auth,wrap(async(q,r)=>r.json((await db.query('select id,topic,q,options from mcq order by random() limit 25')).rows)));
app.post('/api/mcq/test/submit',auth,wrap(async(q,r)=>{
 const ids=(Array.isArray(q.body.ids)?q.body.ids:[]).map(Number).filter(Number.isInteger).slice(0,25),a=q.body.answers||{};
 if(!ids.length)return r.status(400).json({error:'No questions submitted'});
 const rows=(await db.query('select * from mcq where id=any($1)',[ids])).rows,by=Object.fromEntries(rows.map(x=>[x.id,x]));
 let score=0;const results=[];
 for(const id of ids){const m=by[id];if(!m)continue;const raw=a[id],choice=raw===undefined?null:+raw,ok=choice===m.answer;if(ok)score++;
  await db.query("insert into attempts(user_id,kind,ref_id,topic,correct) values($1,'mcq',$2,$3,$4)",[q.uid,m.id,m.topic,ok]);
  results.push({q:m.q,options:m.options,answer:m.answer,choice,expl:m.expl})}
 r.json({score,total:results.length,results})}));

// ---- Interview: sample answers + toggle ----
app.get('/api/interview',auth,wrap(async(q,r)=>r.json((await db.query("select i.*,exists(select 1 from attempts a where a.user_id=$1 and a.kind='interview' and a.ref_id=i.id) done from interview i order by id",[q.uid])).rows)));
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
 await db.query('insert into resumes(user_id,role,score) values($1,$2,$3)',[uid,role,score]);
 const all=Object.values(ROLES).flat();await db.query('update users set skills=$1 where id=$2',[[...new Set(all.filter(k=>text.includes(k)))],uid]);
 return{score,found,missing,tips,role}}
async function aiReview(text,role){
 if(!anthropic)return{error:'AI review is off: set ANTHROPIC_API_KEY in .env and restart the server.'};
 try{const m=await anthropic.messages.create({model:process.env.CLAUDE_MODEL||'claude-sonnet-4-6',max_tokens:1500,
  system:'You are a placement-prep resume reviewer for students. Reply with ONLY valid JSON, no markdown.',
  messages:[{role:'user',content:`Target role: ${role}. Review this resume. Return JSON: {"summary":"","strengths":[],"weaknesses":[],"suggestions":[],"keywords_to_add":[]}\n\nRESUME:\n${text.slice(0,15000)}`}]});
  return JSON.parse(m.content.map(b=>b.text||'').join('').replace(/```json|```/g,'').trim())}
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

app.get('/api/roles',auth,wrap(async(q,r)=>{const u=(await db.query('select skills from users where id=$1',[q.uid])).rows[0];
 const solved=(await db.query("select distinct topic from attempts where user_id=$1 and kind='coding'",[q.uid])).rows.map(x=>TOPIC_SKILL[x.topic]).filter(Boolean);
 const have=new Set([...(u.skills||[]),...solved]);
 r.json(Object.entries(ROLES).map(([role,req])=>({role,match:Math.round(100*req.filter(k=>have.has(k)).length/req.length),missing:req.filter(k=>!have.has(k))})).sort((a,b)=>b.match-a.match))}));
app.listen(process.env.PORT||3000,()=>console.log('http://localhost:'+(process.env.PORT||3000)));
