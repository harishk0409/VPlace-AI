// Adds the video interview to server.js and public/index.html, and moves admin-tools.js out of public/.
// Run from the project root:  node scripts/apply-video-integration.js
// Safe to run more than once. Originals are saved in .patch-backup/ (add that folder to .gitignore).
const fs=require('fs'),path=require('path'),root=process.cwd(),P=(...a)=>path.join(root,...a),read=f=>fs.readFileSync(f,'utf8');
const need=f=>{if(!fs.existsSync(f)){console.error('Not found: '+f+'. Run this from your project root.');process.exit(1)}};
const bak=P('.patch-backup');fs.mkdirSync(bak,{recursive:true});
const backup=f=>fs.copyFileSync(f,path.join(bak,path.basename(f)+'.'+Date.now()));
const log=[];
for(const f of [P('video.js'),P('public','video-interview.js')])if(!fs.existsSync(f))console.warn('WARNING: copy '+path.relative(root,f)+' into place first.');

// ---- server.js ----
const sv=P('server.js');need(sv);let s=read(sv);const s0=s;
if(!s.includes("require('./video')")){
 const m=s.match(/^[^\n]*require\('\.\/engine'\)[^\n]*$/m);
 if(!m)console.error("Could not find the require('./engine') line. Add this before app.listen yourself:\nrequire('./video')({app,db,auth,wrap,ask,asJSON,aiOn});");
 else{if(s.indexOf('const ask=')>s.indexOf(m[0])||s.indexOf('const ask=')<0)console.warn("WARNING: 'ask' is not defined above the engine line; move the video line below it.");
  s=s.replace(m[0],m[0]+"\nrequire('./video')({app,db,auth,wrap,ask,asJSON,aiOn});");log.push('server.js: mounted video.js')}
}else log.push('server.js: video.js already mounted');
const oldReq="require('./public/admin-tools')";
if(s.includes(oldReq)){
 const from=P('public','admin-tools.js'),to=P('admin-tools.js');
 if(fs.existsSync(from)&&!fs.existsSync(to)){
  backup(from);let a=read(from);
  const own=a.match(/require\((['"])\.\/[^'"]+\1\)/g)||[];
  a=a.replace(/require\((['"])\.\.\//g,'require($1./');
  fs.writeFileSync(to,a);fs.unlinkSync(from);s=s.split(oldReq).join("require('./admin-tools')");
  log.push('moved public/admin-tools.js to the project root (it was downloadable from the website)');
  if(own.length)console.warn('CHECK: these requires used to point inside public/ and may need a path fix in admin-tools.js: '+own.join(', '));
 }else log.push('admin-tools.js: not moved (already moved or file missing)');
}
if(s!==s0){backup(sv);fs.writeFileSync(sv,s)}

// ---- public/index.html ----
const ix=P('public','index.html');need(ix);let h=read(ix);
if(!h.includes('video-interview.js')){
 const tag='<script src="video-interview.js"></script>',a=/<script src="admin-mode\.js"><\/script>/;
 if(a.test(h))h=h.replace(a,m=>m+'\n  '+tag);else if(h.includes('</body>'))h=h.replace('</body>',()=>'  '+tag+'\n</body>');else{console.error('No </body> in index.html; add '+tag+' yourself.');process.exit(1)}
 backup(ix);fs.writeFileSync(ix,h);log.push('index.html: added video-interview.js');
}else log.push('index.html: already includes video-interview.js');
console.log(log.join('\n')+'\nDone. Restart the server, hard-refresh the browser, and run "git diff" to review.');
