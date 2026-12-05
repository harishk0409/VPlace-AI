const express=require('express'),{Pool}=require('pg'),bcrypt=require('bcryptjs'),jwt=require('jsonwebtoken');
const db=new Pool({connectionString:process.env.DATABASE_URL||'postgres://placement:placement@localhost:5432/placement'});
const SECRET=process.env.JWT_SECRET||'dev-secret-change-me';
const path=require('path');
const app=express();app.use(express.json({limit:'1mb'}));app.use(express.static(path.join(__dirname,'public')));
const wrap=f=>(q,r)=>f(q,r).catch(e=>{console.error(e);if(e.code==='23503')return r.status(401).json({error:'Session expired. Please log in again.'});r.status(500).json({error:'Server error'})});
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
const d=x=>x.toISOString().slice(0,10);
app.post('/api/register',wrap(async(q,r)=>{
 const{email,password,target_role}=q.body,name=(q.body.name||'').trim(),bad={};
 if(!name)bad.name='Name is required';
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email||''))bad.email='Enter a valid email address';
 if(!password||password.length<6)bad.password='Password must be at least 6 characters';
 if(Object.keys(bad).length)return r.status(400).json({errors:bad,error:'Please fix the highlighted fields'});
 try{const u=(await db.query('insert into users(name,email,pw,target_role) values($1,lower($2),$3,$4) returning *',[name,email,await bcrypt.hash(password,10),ROLES[target_role]?target_role:'Software Engineer'])).rows[0];r.json(sess(u))}
 catch(e){if(e.code==='23505')return r.status(409).json({errors:{email:'This email is already registered'},error:'Email already registered'});throw e}}));
app.post('/api/login',wrap(async(q,r)=>{const u=(await db.query('select * from users where email=lower($1)',[q.body.email||''])).rows[0];
 if(!u)return r.status(404).json({code:'no_user',error:"User doesn't exist"});
 if(!await bcrypt.compare(q.body.password||'',u.pw))return r.status(401).json({errors:{password:'Wrong password'},error:'Wrong password'});r.json(sess(u))}));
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
app.get('/api/problems',auth,wrap(async(q,r)=>r.json((await db.query("select p.*,'https://leetcode.com/problems/'||slug||'/' url,exists(select 1 from attempts a where a.user_id=$1 and a.kind='coding' and a.ref_id=p.id) solved,exists(select 1 from problem_flags f where f.user_id=$1 and f.problem_id=p.id and f.revision) revision from problems p order by id",[q.uid])).rows)));
app.post('/api/problems/:id/solve',auth,wrap(async(q,r)=>{const p=(await db.query('select * from problems where id=$1',[q.params.id])).rows[0];if(!p)return r.sendStatus(404);
 const del=await db.query("delete from attempts where user_id=$1 and kind='coding' and ref_id=$2",[q.uid,p.id]);
 if(!del.rowCount)await db.query("insert into attempts(user_id,kind,ref_id,topic,correct) values($1,'coding',$2,$3,true)",[q.uid,p.id,p.topic]);
 r.json({solved:!del.rowCount})}));
app.post('/api/problems/:id/revision',auth,wrap(async(q,r)=>{const x=await db.query("insert into problem_flags(user_id,problem_id,revision) values($1,$2,true) on conflict(user_id,problem_id) do update set revision=not problem_flags.revision returning revision",[q.uid,q.params.id]);r.json({revision:x.rows[0].revision})}));
app.get('/api/mcq/next',auth,wrap(async(q,r)=>r.json((await db.query("select id,topic,q,options,hint from mcq order by (select count(*) from attempts a where a.user_id=$1 and a.kind='mcq' and a.ref_id=mcq.id),random() limit 1",[q.uid])).rows[0])));
app.post('/api/mcq/:id/answer',auth,wrap(async(q,r)=>{const m=(await db.query('select * from mcq where id=$1',[q.params.id])).rows[0];if(!m)return r.sendStatus(404);const ok=+q.body.choice===m.answer;
 await db.query("insert into attempts(user_id,kind,ref_id,topic,correct) values($1,'mcq',$2,$3,$4)",[q.uid,m.id,m.topic,ok]);r.json({correct:ok,answer:m.answer,expl:m.expl})}));
app.get('/api/mcq/test',auth,wrap(async(q,r)=>r.json((await db.query("select id,topic,q,options from mcq order by random() limit 10")).rows)));
app.post('/api/mcq/test/submit',auth,wrap(async(q,r)=>{const ids=(q.body.ids||[]).map(Number).filter(Number.isInteger),a=q.body.answers||{};
 const rows=(await db.query('select * from mcq where id=any($1::int[])',[ids])).rows;let score=0;const results=[];
 for(const m of rows){const c=a[m.id]===undefined?null:+a[m.id],ok=c===m.answer;if(ok)score++;
  await db.query("insert into attempts(user_id,kind,ref_id,topic,correct) values($1,'mcq',$2,$3,$4)",[q.uid,m.id,m.topic,ok]);
  results.push({q:m.q,options:m.options,choice:c,answer:m.answer,correct:ok,expl:m.expl})}
 r.json({score,total:rows.length,results})}));
app.get('/api/interview',auth,wrap(async(q,r)=>r.json((await db.query("select i.*,exists(select 1 from attempts a where a.user_id=$1 and a.kind='interview' and a.ref_id=i.id) done from interview i order by id",[q.uid])).rows)));
app.post('/api/interview/:id/done',auth,wrap(async(q,r)=>{const del=await db.query("delete from attempts where user_id=$1 and kind='interview' and ref_id=$2",[q.uid,q.params.id]);
 if(!del.rowCount)await db.query("insert into attempts(user_id,kind,ref_id,topic,correct) values($1,'interview',$2,'Interview',true)",[q.uid,q.params.id]);r.json({done:!del.rowCount})}));
app.post('/api/resume/analyze',auth,wrap(async(q,r)=>{const text=(q.body.text||'').toLowerCase(),role=ROLES[q.body.role]?q.body.role:'Software Engineer',req=ROLES[role];
 const found=req.filter(k=>text.includes(k)),missing=req.filter(k=>!found.includes(k));
 const checks=[[/[\w.+-]+@[\w-]+\.\w+/.test(text),'Add a professional email address'],[/\+?\d[\d\s-]{8,}/.test(text),'Add a phone number'],[/education|b\.?tech|b\.?e\b|degree/.test(text),'Add an Education section'],
 [/project/.test(text),'Add a Projects section with 2-3 projects'],[/intern|experience|worked/.test(text),'Add internships or experience'],[/\d+\s?(%|x|users|ms|k\b)/.test(text),'Quantify impact (e.g. "cut latency by 30%")'],[/github|linkedin/.test(text),'Link your GitHub and LinkedIn'],[text.split(/\s+/).length>=150,'Resume looks short; add detail on projects and skills']];
 const tips=checks.filter(c=>!c[0]).map(c=>c[1]),score=Math.round(found.length/req.length*60+checks.filter(c=>c[0]).length/checks.length*40);
 await db.query('insert into resumes(user_id,role,score) values($1,$2,$3)',[q.uid,role,score]);
 const all=Object.values(ROLES).flat();await db.query('update users set skills=$1 where id=$2',[[...new Set(all.filter(k=>text.includes(k)))],q.uid]);
 r.json({score,found,missing,tips})}));
app.get('/api/roles',auth,wrap(async(q,r)=>{const u=(await db.query('select skills from users where id=$1',[q.uid])).rows[0];
 const solved=(await db.query("select distinct topic from attempts where user_id=$1 and kind='coding'",[q.uid])).rows.map(x=>TOPIC_SKILL[x.topic]).filter(Boolean);
 const have=new Set([...u.skills,...solved]);
 r.json(Object.entries(ROLES).map(([role,req])=>({role,match:Math.round(100*req.filter(k=>have.has(k)).length/req.length),missing:req.filter(k=>!have.has(k))})).sort((a,b)=>b.match-a.match))}));
app.listen(process.env.PORT||3000,()=>console.log('http://localhost:'+(process.env.PORT||3000)));
