// Adaptive learning engine: skill model, spaced repetition, next-step recommendations,
// application tracker, JD matcher and placement-cell analytics.
module.exports=({app,db,auth,wrap,ROLES})=>{
const DW={Easy:1,Medium:2,Hard:3},HALF=14,STEPS=[1,3,7,14,30],ST=['wishlist','applied','oa','interview','offer','rejected'];
const Q=(s,p)=>db.query(s,p).then(r=>r.rows);
const admin=async(q,r,n)=>{try{const u=(await Q('select role from users where id=$1',[q.uid]))[0];u&&u.role==='admin'?n():r.status(403).json({error:'Admins only'})}catch(e){r.status(500).json({error:'Server error'})}};
app.get('/api/me/role',auth,wrap(async(q,r)=>{const u=(await Q('select role from users where id=$1',[q.uid]))[0];r.json({role:u&&u.role||'student'})}));
app.get('/api/targets',auth,wrap(async(q,r)=>{const u=(await Q('select daily_target,weekly_target,targets_configured from users where id=$1',[q.uid]))[0];r.json({daily:u?.daily_target||3,weekly:u?.weekly_target||15,configured:!!u?.targets_configured})}));
app.put('/api/targets',auth,wrap(async(q,r)=>{const daily=Number(q.body.daily),weekly=Number(q.body.weekly);if(!Number.isInteger(daily)||daily<1||daily>99||!Number.isInteger(weekly)||weekly<1||weekly>999)return r.status(400).json({error:'Targets must be whole numbers within the allowed range'});await db.query('update users set daily_target=$1,weekly_target=$2,targets_configured=true where id=$3',[daily,weekly,q.uid]);r.json({ok:true})}));
// Mastery per topic (0-100): recency-decayed, difficulty-weighted accuracy x evidence (how much was practised).
const skills=async uid=>{
 const [A,problemRows]=await Promise.all([Q("select a.kind,a.topic,a.correct,a.created_at,coalesce(p.difficulty,'Easy') diff from attempts a left join problems p on a.kind='coding' and p.id=a.ref_id where a.user_id=$1 and a.kind<>'interview'",[uid]),Q('select topic,count(*)::int n from problems group by 1')]);
 const tot=Object.fromEntries(problemRows.map(x=>[x.topic,x.n])),m={},now=Date.now();
 for(const a of A){const t=m[a.topic]||(m[a.topic]={topic:a.topic,sw:0,sc:0,solved:0,answered:0,last:0}),base=DW[a.diff]||1,age=(now-new Date(a.created_at))/864e5;
  t.sw+=base;if(a.correct)t.sc+=base*Math.pow(.5,age/HALF);a.kind==='coding'?t.solved++:t.answered++;t.last=Math.max(t.last,+new Date(a.created_at))}
 for(const k in tot)if(!m[k])m[k]={topic:k,sw:0,sc:0,solved:0,answered:0,last:0};
 return Object.values(m).map(t=>{const need=t.solved?Math.max(3,tot[t.topic]||3):5,conf=Math.min(1,(t.solved||t.answered)/need);
  return{topic:t.topic,mastery:t.sw?Math.round(100*t.sc/t.sw*conf):0,solved:t.solved,answered:t.answered,lastPracticed:t.last?new Date(t.last).toISOString():null}}).sort((a,b)=>a.mastery-b.mastery)};
const dueReviews=async uid=>{
 await db.query("insert into reviews(user_id,problem_id,box,due) select a.user_id,a.ref_id,1,(min(a.created_at)::date+1) from attempts a where a.user_id=$1 and a.kind='coding' group by a.user_id,a.ref_id on conflict do nothing",[uid]);
 return Q("select p.id,p.title,p.topic,p.difficulty,'https://leetcode.com/problems/'||p.slug||'/' url,v.box,v.due from reviews v join problems p on p.id=v.problem_id where v.user_id=$1 and v.due<=current_date and exists(select 1 from attempts a where a.user_id=$1 and a.kind='coding' and a.ref_id=v.problem_id) order by v.due,v.box",[uid])};
app.get('/api/skills',auth,wrap(async(q,r)=>r.json(await skills(q.uid))));
app.get('/api/readiness/target',auth,wrap(async(q,r)=>{const row=(await Q('select company,job_title,job_description,updated_at from readiness_targets where user_id=$1',[q.uid]))[0];r.json(row||{company:'',job_title:'',job_description:''})}));
app.put('/api/readiness/target',auth,wrap(async(q,r)=>{const company=String(q.body.company||'').trim(),job_title=String(q.body.job_title||'').trim(),job_description=String(q.body.job_description||'').trim();if(company.length>120||job_title.length>120||job_description.length>20000)return r.status(400).json({error:'Company and job title must be under 120 characters; job description under 20,000.'});const row=(await db.query(`insert into readiness_targets(user_id,company,job_title,job_description,updated_at) values($1,$2,$3,$4,now()) on conflict(user_id) do update set company=excluded.company,job_title=excluded.job_title,job_description=excluded.job_description,updated_at=now() returning company,job_title,job_description,updated_at`,[q.uid,company,job_title,job_description])).rows[0];r.json(row)}));
app.get('/api/readiness',auth,wrap(async(q,r)=>{
 const [profile,aptitude,mock,resume,target,aptTopics,codingRows,apps]=await Promise.all([
  Q('select name,dept,programme,target_role,skills from users where id=$1',[q.uid]),
  Q("select count(*)::int n,coalesce(round(100*avg(correct::int)),0)::int accuracy from attempts where user_id=$1 and kind='mcq'",[q.uid]),
  Q('select count(*)::int answers,coalesce(round(avg(score)),0)::int score from mock_interview_answers where user_id=$1',[q.uid]),
  Q('select score from resumes where user_id=$1 order by created_at desc limit 1',[q.uid]),
  Q('select company,job_title,job_description,updated_at from readiness_targets where user_id=$1',[q.uid]),
  Q("select topic,count(*)::int n,round(100*avg(correct::int))::int accuracy from attempts where user_id=$1 and kind='mcq' group by topic order by accuracy",[q.uid]),
  Q("select count(distinct ref_id)::int n from attempts where user_id=$1 and kind='coding'",[q.uid]),
  Q("select count(*)::int n,count(*) filter(where deadline_on is not null or follow_up_on is not null)::int planned,count(*) filter(where status in ('oa','interview','offer'))::int advanced from applications where user_id=$1",[q.uid])
 ]);
 const p=profile[0]||{},t=target[0]||{company:'',job_title:'',job_description:''},required=ROLES[p.target_role]||ROLES['Software Engineer'],owned=new Set(p.skills||[]),found=required.filter(k=>owned.has(k)),miss=required.filter(k=>!owned.has(k));
 const lowTopics=aptTopics.filter(x=>x.n>=3&&x.accuracy<70),masteredTopics=aptTopics.filter(x=>x.n>=5&&x.accuracy>=80);
 const jd=t.job_description.toLowerCase(),jobSkills=[...new Set(Object.values(ROLES).flat())].filter(k=>jd.includes(k)),jdMatched=jobSkills.filter(k=>owned.has(k));
 const stages=[
  {key:'profile',title:'Placement profile',score:p.name&&p.dept&&p.programme&&p.target_role?100:0,evidence:p.target_role?`${p.target_role} · ${p.dept||'School not set'} · ${p.programme||'Programme not set'}`:'Complete your school, programme and target role.',action:p.target_role?'Profile is set. Keep it current as your goal changes.':'Complete your profile and choose a target role.',tab:'profile'},
  {key:'role_skills',title:'Role skill coverage',score:required.length?Math.round(found.length/required.length*100):0,evidence:`${found.length} of ${required.length} target-role skills appear in your analyzed resume.`,action:miss.length?`Build evidence for: ${miss.slice(0,5).join(', ')}.`:'Your resume covers the role skill keywords; validate them with projects and interview explanations.',tab:'res'},
  {key:'coding',title:'Coding and problem solving',score:Math.min(100,Math.round((codingRows[0]?.n||0)/25*100)),evidence:`${codingRows[0]?.n||0} distinct problems solved; target pathway uses 25 problems as a practice benchmark.`,action:(codingRows[0]?.n||0)<25?'Work through core patterns and explain time and space complexity for each solution.':'Continue with timed mixed-pattern sets and revisit spaced reviews.',tab:'coding'},
  {key:'aptitude',title:'Aptitude and reasoning',score:Math.min(100,Math.round((aptitude[0].accuracy||0)*Math.min(1,aptitude[0].n/30))),evidence:`${aptitude[0].accuracy}% accuracy across ${aptitude[0].n} questions; benchmark requires 30 attempts for full evidence.`,action:lowTopics.length?`Prioritize low-accuracy topics: ${lowTopics.slice(0,4).map(x=>`${x.topic} (${x.accuracy}%)`).join(', ')}.`:aptitude[0].n<30?'Build a broader evidence base with timed practice across all syllabus areas.':'Maintain accuracy with mixed timed practice.',tab:'apt'},
  {key:'interview',title:'Communication and interviews',score:Math.min(100,Math.round((mock[0].score||0)*Math.min(1,mock[0].answers/12)*10)),evidence:`${mock[0].answers} saved mock answers · ${mock[0].score}/10 average; benchmark uses 12 answers.`,action:mock[0].answers<12?'Complete mock interview rounds and practice concise STAR-format examples.':'Review weaker feedback and repeat answers with stronger evidence and outcomes.',tab:'mock'},
  {key:'resume',title:'Resume quality',score:resume[0]?.score||0,evidence:resume[0]?`Latest resume analysis score: ${resume[0].score}/100.`:'No resume analysis recorded yet.',action:resume[0]?'Improve the lowest-scoring resume sections and tailor evidence to your target role.':'Analyze or build a resume with quantified projects, impact, skills and links.',tab:'res'},
  {key:'applications',title:'Application execution',score:Math.min(100,Math.round(Math.min(1,apps[0].n/5)*60+Math.min(1,apps[0].planned/3)*40)),evidence:`${apps[0].n} opportunities tracked · ${apps[0].planned} with a deadline or follow-up · ${apps[0].advanced} reached an online test, interview or offer stage.`,action:apps[0].n<5?'Track relevant openings, eligibility, deadlines and follow-up dates in your application board.':'Keep every application current and prepare a tailored next step for each active stage.',tab:'apps'},
  {key:'company',title:'Company and job alignment',score:jobSkills.length?Math.round(jdMatched.length/jobSkills.length*100):0,evidence:jobSkills.length?`${t.company||'Target job'} · ${jdMatched.length} of ${jobSkills.length} recognized skills found in your analyzed resume.`:jd?`${t.company||'Target job'} description saved, but no skills from the supported keyword set were detected; review its requirements manually.`:'No target job description saved; company-specific alignment is not assessed.',action:jobSkills.length?`Close gaps in: ${jobSkills.filter(k=>!owned.has(k)).slice(0,6).join(', ')||'validate each listed skill with a project or interview example'}.`:jd?'Compare the job requirements manually or update the description; this system only detects skills in its supported role vocabulary.':'Save a target company, job title and current job description below to expose company-specific gaps.',tab:'jd'}
 ];
 stages.forEach(x=>{x.status=x.score>=80?'Strong evidence':x.score>=45?'Developing':'Needs evidence'});
 const weights={profile:4,role_skills:18,coding:18,aptitude:14,interview:14,resume:13,company:10,applications:9};const score=Math.round(stages.reduce((n,x)=>n+x.score*weights[x.key]/100,0));
 const priorities=[...stages].filter(x=>x.score<80).sort((a,b)=>a.score-b.score).slice(0,4);
 r.json({score,role:p.target_role||'Software Engineer',stages,priorities,lowTopics,masteredTopics,target:t,disclaimer:'This is an evidence-based preparation snapshot, not a guarantee of selection. Company requirements, interviewers and hiring decisions vary.'});
}));
app.get('/api/next',auth,wrap(async(q,r)=>{
 const [due,model]=await Promise.all([dueReviews(q.uid),skills(q.uid)]),out=[];
 due.slice(0,2).forEach(p=>out.push({type:'review',problem:p,reason:`Due for review (box ${p.box}): spaced repetition keeps solved problems fresh`}));
 const weak=model.filter(s=>s.mastery<70).slice(0,2);
 if(weak.length){
  const candidates=await Q(`select s.topic,p.id,p.title,p.difficulty,'https://leetcode.com/problems/'||p.slug||'/' url
   from unnest($1::text[],$2::text[]) with ordinality s(topic,want,ord)
   left join lateral (select p.id,p.title,p.difficulty,p.slug from problems p
    where p.topic=s.topic and not exists(select 1 from attempts a where a.user_id=$3 and a.kind='coding' and a.ref_id=p.id)
    order by (p.difficulty=s.want) desc,p.id limit 1) p on true order by s.ord`,
   [weak.map(s=>s.topic),weak.map(s=>s.mastery<35?'Easy':'Medium'),q.uid]);
  for(const s of weak){const p=candidates.find(x=>x.topic===s.topic&&x.id!==null);
   out.push(p?{type:'practice',topic:s.topic,mastery:s.mastery,problem:p,reason:`${s.topic} mastery is ${s.mastery}%: this is the best next problem`}:{type:'quiz',topic:s.topic,mastery:s.mastery,reason:`${s.topic} mastery is ${s.mastery}%: try aptitude questions on it`})}
 }
 r.json(out.slice(0,3))}));
app.get('/api/reviews/due',auth,wrap(async(q,r)=>r.json(await dueReviews(q.uid))));
app.post('/api/reviews/:id',auth,wrap(async(q,r)=>{const v=(await Q('select box from reviews where user_id=$1 and problem_id=$2',[q.uid,q.params.id]))[0];if(!v)return r.sendStatus(404);
 const box=q.body.remembered?Math.min(v.box+1,5):1;await db.query('update reviews set box=$3,due=current_date+$4::int where user_id=$1 and problem_id=$2',[q.uid,q.params.id,box,STEPS[box-1]]);r.json({box,nextInDays:STEPS[box-1]})}));
const validDate=v=>{if(v===null||v===''||v===undefined)return true;if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const d=new Date(v+'T00:00:00Z');return !Number.isNaN(+d)&&d.toISOString().slice(0,10)===v};
app.get('/api/applications',auth,wrap(async(q,r)=>r.json(await Q("select a.*,(select coalesce(json_agg(to_jsonb(e) order by e.created_at desc),'[]'::json) from application_events e where e.application_id=a.id and e.user_id=a.user_id) history from applications a where a.user_id=$1 order by (a.follow_up_on is null),a.follow_up_on,a.updated_at desc",[q.uid]))));
app.post('/api/applications',auth,wrap(async(q,r)=>{const{company,role,status='applied',notes='',deadline_on=null,follow_up_on=null}=q.body;if(!String(company||'').trim())return r.status(400).json({error:'Company is required'});if(!ST.includes(status))return r.status(400).json({error:'Invalid status'});if(!validDate(deadline_on)||!validDate(follow_up_on))return r.status(400).json({error:'Use valid YYYY-MM-DD dates'});
 const c=await db.connect();try{await c.query('begin');const a=(await c.query('insert into applications(user_id,company,role,status,notes,deadline_on,follow_up_on) values($1,$2,$3,$4,$5,$6,$7) returning *',[q.uid,String(company).trim(),role||'',status,notes,deadline_on||null,follow_up_on||null])).rows[0];await c.query('insert into application_events(application_id,user_id,old_status,new_status,note) values($1,$2,null,$3,$4)',[a.id,q.uid,status,'Application created']);await c.query('commit');r.json({...a,history:[{old_status:null,new_status:status,note:'Application created',created_at:new Date().toISOString()}]})}catch(e){await c.query('rollback').catch(()=>{});throw e}finally{c.release()}}));
app.patch('/api/applications/:id',auth,wrap(async(q,r)=>{const{status,notes,deadline_on,follow_up_on}=q.body;if(status&&!ST.includes(status))return r.status(400).json({error:'Invalid status'});if(deadline_on!==undefined&&!validDate(deadline_on)||follow_up_on!==undefined&&!validDate(follow_up_on))return r.status(400).json({error:'Use valid YYYY-MM-DD dates'});
 const before=(await Q('select status from applications where id=$1 and user_id=$2',[q.params.id,q.uid]))[0];if(!before)return r.sendStatus(404);const fields=['updated_at=now()'],values=[q.params.id,q.uid];const put=(column,value)=>{values.push(value);fields.push(`${column}=$${values.length}`)};if(status)put('status',status);if(notes!==undefined)put('notes',notes);if(deadline_on!==undefined)put('deadline_on',deadline_on||null);if(follow_up_on!==undefined)put('follow_up_on',follow_up_on||null);
 const x=await Q(`update applications set ${fields.join(',')} where id=$1 and user_id=$2 returning *`,values);if(status&&status!==before.status)await db.query('insert into application_events(application_id,user_id,old_status,new_status,note) values($1,$2,$3,$4,$5)',[q.params.id,q.uid,before.status,status,String(q.body.event_note||'').slice(0,1000)]);r.json(x[0])}));
app.delete('/api/applications/:id',auth,wrap(async(q,r)=>{await db.query('delete from applications where id=$1 and user_id=$2',[q.params.id,q.uid]);r.json({ok:1})}));
app.post('/api/jd/match',auth,wrap(async(q,r)=>{const t=(q.body.text||'').toLowerCase();if(t.length<30)return r.status(400).json({error:'Paste the job description first'});
 const need=[...new Set(Object.values(ROLES).flat())].filter(k=>t.includes(k)),have=new Set(((await Q('select skills from users where id=$1',[q.uid]))[0].skills)||[]),got=need.filter(k=>have.has(k));
 r.json({required:need,have:got,missing:need.filter(k=>!have.has(k)),match:need.length?Math.round(100*got.length/need.length):0})}));
app.get('/api/admin/overview',auth,admin,wrap(async(q,r)=>{
 const rows=await Q("select u.id,u.name,u.email,coalesce(u.dept,'Unassigned') dept,coalesce(u.programme,'Unspecified') programme,count(distinct a.ref_id) filter(where a.kind='coding')::int coding,count(*) filter(where a.kind='mcq')::int mcq,count(*) filter(where a.kind='mcq' and a.correct)::int mcqok,max(a.created_at) last from users u left join attempts a on a.user_id=u.id where coalesce(u.role,'student')='student' group by u.id order by u.id"),now=Date.now();
 const students=rows.map(s=>{const idle=s.last?Math.floor((now-new Date(s.last))/864e5):null,acc=s.mcq?Math.round(100*s.mcqok/s.mcq):null,risk=[];
  if(idle===null)risk.push('Never started');else if(idle>=3)risk.push(`Inactive ${idle} days`);if(acc!==null&&s.mcq>=5&&acc<50)risk.push('Low aptitude accuracy');
  return{id:s.id,name:s.name,email:s.email,dept:s.dept,programme:s.programme,coding:s.coding,aptitudeAccuracy:acc,daysIdle:idle,risk}});
 const byDept={};students.forEach(s=>{const d=byDept[s.dept]||(byDept[s.dept]={dept:s.dept,students:0,active7:0,coding:0});d.students++;d.coding+=s.coding;if(s.daysIdle!==null&&s.daysIdle<=7)d.active7++});
 r.json({summary:{total:students.length,active7:students.filter(s=>s.daysIdle!==null&&s.daysIdle<=7).length,atRisk:students.filter(s=>s.risk.length).length},byDept:Object.values(byDept).map(d=>({...d,avgCoding:+(d.coding/d.students).toFixed(1)})),students})}));
app.delete('/api/admin/students/:id',auth,admin,wrap(async(q,r)=>{
 const id=Number(q.params.id);
 if(!Number.isSafeInteger(id)||id<1)return r.status(400).json({error:'Invalid student id'});
 if(id===q.uid)return r.status(400).json({error:'You cannot remove your own account'});
 const c=await db.connect();
 try{
  await c.query('begin');
  const target=(await c.query('select id,name,role from users where id=$1 for update',[id])).rows[0];
  if(!target){await c.query('rollback');return r.status(404).json({error:'Student not found'})}
  if(target.role==='admin'){await c.query('rollback');return r.status(400).json({error:'Admin accounts cannot be removed here'})}
  const tables=(await c.query(`select c.table_name from information_schema.columns c join information_schema.tables t
   on t.table_schema=c.table_schema and t.table_name=c.table_name and t.table_type='BASE TABLE'
   where c.table_schema='public' and c.column_name='user_id'`)).rows;
  for(const {table_name} of tables)await c.query(`delete from "${table_name.replace(/"/g,'""')}" where user_id=$1`,[id]);
  await c.query('delete from users where id=$1',[id]);
  await c.query('commit');
  r.json({ok:true,removed:target.name});
 }catch(e){await c.query('rollback').catch(()=>{});throw e}
 finally{c.release()}
}));
};
