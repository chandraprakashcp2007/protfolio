
const $=id=>document.getElementById(id),intro=$('intro'),cv=$('pt'),cx=cv.getContext('2d');
const ip=document.getElementById('ip');ip.parentNode.style.setProperty('--cut','url('+ip.src+')');document.getElementById('hp').src=ip.src;
const rm=matchMedia('(prefers-reduced-motion:reduce)').matches;let timer,raf;
let k=0;$('nm').innerHTML=['CHANDRA','PRAKASH'].map((w,i)=>`<span class="n${i+1}">`+[...w].map(ch=>`<span style="animation-delay:${4.5+(k++)*.05}s">${ch}</span>`).join('')+'</span>').join('');
let P=[];function seed(){cv.width=innerWidth;cv.height=innerHeight;P=Array.from({length:rm?0:90},()=>({a:Math.random()*6.28,r:Math.random(),s:.002+Math.random()*.004}))}
function draw(){cx.clearRect(0,0,cv.width,cv.height);const x0=cv.width*.62,y0=cv.height*.45;for(const p of P){p.r+=p.s*(1+p.r*3);if(p.r>1.2)p.r=0;const d=p.r*Math.max(cv.width,cv.height)*.7;cx.fillStyle=`rgba(255,${45+p.r*60|0},45,${Math.min(p.r*1.5,.8)})`;cx.fillRect(x0+Math.cos(p.a)*d,y0+Math.sin(p.a)*d,1+p.r*2.5,1+p.r*2.5)}raf=requestAnimationFrame(draw)}
function end(){clearTimeout(timer);cancelAnimationFrame(raf);intro.classList.add('out')}
function play(){scrollTo(0,0);intro.classList.remove('out','run');void intro.offsetWidth;seed();intro.classList.add('run');cancelAnimationFrame(raf);if(!rm)draw();clearTimeout(timer);timer=setTimeout(end,7200)}
function boot(){const go=()=>{if(document.visibilityState==='hidden'){document.addEventListener('visibilitychange',go,{once:true});return}requestAnimationFrame(()=>requestAnimationFrame(()=>{if(!intro.classList.contains('out'))play()}))};const im=intro.querySelector('img');Promise.race([im.decode?im.decode():Promise.resolve(),new Promise(r=>setTimeout(r,1200))]).catch(()=>{}).then(go)}
boot();
addEventListener('pageshow',e=>{if(e.persisted)play()});
$('skip').onclick=end;addEventListener('keydown',e=>{if(e.key==='Escape'&&!intro.classList.contains('out'))end()});
addEventListener('pointermove',e=>{document.querySelector('.figure').style.setProperty('--px',((e.clientX/innerWidth-.5)*-16)+'px');const t=document.querySelector('.tilt');t.style.setProperty('--ry',((e.clientX/innerWidth-.5)*8)+'deg');t.style.setProperty('--rx',((.5-e.clientY/innerHeight)*5)+'deg')},{passive:true});
$('rp').onclick=play;
let csrf=null,studioData=null,currentSection='profile',editing=null,formDirty=false;
const api=(u,m='GET',b)=>fetch(u,{method:m,credentials:'same-origin',headers:{...(b?{'Content-Type':'application/json'}:{}),...(csrf?{'X-CSRF-Token':csrf}:{})},body:b?JSON.stringify(b):undefined});
const definitions={
 profile:{label:'Profile & contact',fields:[['fullName','Display name'],['department','Department'],['headline','Professional headline'],['intro','About / introduction','textarea'],['email','Contact email','email'],['phone','Phone'],['location','Location'],['github','GitHub URL','url'],['linkedin','LinkedIn URL','url'],['website','Website URL','url']],uploads:[['photoUrl','photoMediaId','Profile photograph','image/*'],['resumeUrl','resumeMediaId','Resume (PDF)','application/pdf']]},
 projects:{label:'Projects',fields:[['title','Project title'],['description','Description','textarea'],['technologies','Technologies (comma separated)','textarea'],['link','Project URL','url'],['repo','Repository URL','url'],['demo','Demo / video URL','url'],['thumbnail','Thumbnail image URL','url'],['images','Gallery image URLs (one per line)','textarea']],uploads:[['thumbnail','','Upload thumbnail','image/*'],['images','','Add gallery images','image/*',true]]},
 certificates:{label:'Certifications',fields:[['title','Certificate title'],['issuer','Issuer'],['issueDate','Issue date'],['credentialUrl','Credential URL','url'],['documentUrl','Uploaded document URL','url'],['mediaId','Document media ID','hidden'],['description','Notes','textarea']],uploads:[['documentUrl','mediaId','Certificate PDF or image','application/pdf,image/*']]},
 internships:{label:'Internships',fields:[['role','Role'],['company','Company'],['startDate','Start date'],['endDate','End date'],['description','Description','textarea'],['link','Organization URL','url']]},
 skills:{label:'Skills',fields:[['name','Skill name'],['category','Category'],['level','Level / proficiency']]},
 education:{label:'Education',fields:[['institution','Institution'],['degree','Degree'],['field','Field of study'],['startDate','Start date'],['endDate','End date'],['description','Description','textarea']]},
 achievements:{label:'Achievements & awards',fields:[['title','Title'],['issuer','Issuer'],['date','Date'],['description','Description','textarea'],['link','Source URL','url']]},
 socialLinks:{label:'Social links',fields:[['label','Link label'],['url','URL','url']]},
 media:{label:'Media library',fields:[]}
};
const collections=['projects','certificates','internships','skills','education','achievements','socialLinks'];
const escUrl=u=>typeof u==='string'&&(/^(https:\/\/|\/api\/media\/file\/[0-9a-f-]{36}$)/i).test(u);
function node(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e}
function link(text,url){if(!escUrl(url))return null;const a=node('a',text,'btn');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a}
function empty(list,message){list.textContent='';list.append(node('p',message,'empty'))}
function card(title,lines,urls=[]){const box=node('article',undefined,'portfolio-card');box.append(node('h3',title||'Untitled','portfolio-title'));for(const line of lines.filter(Boolean))box.append(node('p',line));const actions=node('div',undefined,'portfolio-actions');for(const [label,url] of urls){const a=link(label,url);if(a)actions.append(a)}if(actions.childElementCount)box.append(actions);return box}
function renderPublic(c){
 document.querySelectorAll('[data-f]').forEach(e=>{const key=e.dataset.f;if(Object.hasOwn(c,key)){const value=typeof c[key]==='string'?c[key]:'';e.textContent=value;e.hidden=!value.trim()}});
 if(Object.hasOwn(c,'fullName')){const name=typeof c.fullName==='string'&&c.fullName.trim()?c.fullName:'Chandra Prakash';const words=name.trim().split(/\s+/);$('nm').setAttribute('aria-label',name);const heading=document.querySelector('.hero h1');heading.textContent=words.join('\n').toUpperCase();heading.style.whiteSpace='pre-line'}
  if(Object.hasOwn(c,'photoUrl')){const url=escUrl(c.photoUrl)?c.photoUrl:'assets/portrait.webp';$('hp').src=url;$('ip').src=url;ip.parentNode.style.setProperty('--cut','url('+url+')')}
 if(Object.hasOwn(c,'headline')){$('heroHeadline').hidden=!c.headline;$('heroHeadline').textContent=c.headline||''}
 if(Object.hasOwn(c,'department')){$('heroSummary').textContent='';$('heroSummary').append('Bachelor of Engineering',document.createElement('br'),node('span',c.department||''));$('heroSummary').lastChild.hidden=!c.department}
 const socials=$('soc');socials.textContent='';[['github','GitHub'],['linkedin','LinkedIn'],['website','Website']].forEach(([key,label])=>{const a=link(label,c[key]);if(a)socials.append(a)});(c.socialLinks||[]).forEach(item=>{const a=link(item.label,item.url);if(a&&item.published!==false)socials.append(a)});
 const contact=$('contactEmail');contact.textContent='';const email=Object.hasOwn(c,'email')?c.email:'chandraprakashcp2007@gmail.com';if(email){contact.append('Email: ');const a=node('a',email);a.href='mailto:'+email;a.style.color='#FF2D2D';contact.append(a)}
 $('contactMeta').textContent=[c.phone,c.location].filter(Boolean).join(' · ');
 const projects=$('projectsList');c.projects?.length?projects.replaceChildren(...c.projects.map(x=>{const images=[x.thumbnail,...String(x.images||'').split(/\n/)].map(s=>String(s||'').trim()).filter((url,i,all)=>escUrl(url)&&all.indexOf(url)===i);const box=card(x.title,[x.description,x.technologies], [['Project',x.link],['Repository',x.repo],['Demo',x.demo]]);if(images.length){const gallery=node('div',undefined,'project-gallery');images.forEach((url,i)=>{const img=node('img');img.src=url;img.alt=`${x.title||'Project'} image ${i+1}`;img.loading='lazy';gallery.append(img)});box.prepend(gallery)}return box})):empty(projects,'No projects published yet.');
 const certs=$('certificatesList');$('certCount').textContent=`CERTIFIED — ${c.certificates?.length||0}`;c.certificates?.length?certs.replaceChildren(...c.certificates.map(x=>card(x.title,[x.issuer,x.issueDate,x.description],[['View certificate',x.documentUrl],['Verify credential',x.credentialUrl]]))):empty(certs,'No certificates published yet.');
 const internships=$('internshipsList');c.internships?.length?internships.replaceChildren(...c.internships.map(x=>card(x.role,[x.company,[x.startDate,x.endDate].filter(Boolean).join(' — '),x.description].join('\n'),[['Organization',x.link]]))):empty(internships,'No internships published yet.');
 const skills=$('skillsList');if(c.skills?.length){const groups=new Map();c.skills.forEach(x=>{const key=x.category||'Skills';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(x.name)});skills.replaceChildren(...[...groups].map(([name,items])=>card(name,[items.join(' · ')])))}else empty(skills,'No skills published yet.');
 const education=$('educationList');c.education?.length?education.replaceChildren(...c.education.map(x=>card(x.institution,[x.degree,x.field,[x.startDate,x.endDate].filter(Boolean).join(' — '),x.description].filter(Boolean)))):empty(education,'No education entries published yet.');
 const achievements=$('achievementsList');c.achievements?.length?achievements.replaceChildren(...c.achievements.map(x=>card(x.title,[x.issuer,x.date,x.description],[['More details',x.link]]))):empty(achievements,'No achievements published yet.');
 const resume=$('resumeContent');resume.textContent='';if(c.resume?.url&&escUrl(c.resume.url)){const a=node('a','Download current resume','btn p');a.href=c.resume.url;a.target='_blank';a.rel='noopener noreferrer';a.download='resume';resume.append(a);if(c.resume.mimeType==='application/pdf'){const preview=node('a','Preview PDF','btn');preview.href=c.resume.url;preview.target='_blank';preview.rel='noopener noreferrer';resume.append(preview)}}else empty(resume,'No resume published yet.');
}
fetch('/api/content',{cache:'no-store'}).then(r=>r.ok?r.json():{}).then(renderPublic).catch(()=>{});
const dlg=$('dlg'),lf=$('lf'),studio=$('studio'),lmsg=$('lmsg'),studioMsg=$('studioMsg');
function flash(message,error=false){studioMsg.textContent=message;studioMsg.classList.toggle('error',error)}
async function loadStudio(){const r=await api('/api/studio');const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.error||await why(null,r));studioData=data;renderStudio();lf.hidden=true;studio.hidden=false}
$('lk').onclick=async()=>{lmsg.textContent='';flash('');dlg.showModal();try{const r=await api('/api/me');const d=await r.json();if(d.authenticated){csrf=d.csrf;await loadStudio()}else{lf.hidden=false;studio.hidden=true;if(d.expired)lmsg.textContent='Your session expired. Please sign in again.'}}catch(e){lf.hidden=false;studio.hidden=true;lmsg.textContent=e.message||await why(e)}};
dlg.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>dlg.close());
lf.onsubmit=async e=>{e.preventDefault();lmsg.textContent='';try{const r=await api('/api/login','POST',{password:$('pw').value});const d=await r.json().catch(()=>({}));if(r.ok){csrf=d.csrf;$('pw').value='';await loadStudio()}else lmsg.textContent=d.error||await why(null,r)}catch(x){lmsg.textContent=x.message||await why(x)}};
$('lo').onclick=async()=>{try{await api('/api/logout','POST',{})}catch(e){}csrf=null;studioData=null;lf.hidden=false;studio.hidden=true;dlg.close()};
const labelFor=k=>definitions[k]?.label||k;
function renderStudio(){
  formDirty=false;
 const nav=$('studioNav');nav.textContent='';['profile',...collections,'media'].forEach(key=>{const b=node('button',labelFor(key));b.type='button';b.className=key===currentSection?'active':'';b.onclick=()=>{currentSection=key;editing=null;renderStudio()};nav.append(b)});
 const summary=$('studioSummary');summary.textContent='';const counts=[['Published',collections.reduce((n,k)=>n+(studioData.collections[k]||[]).filter(x=>x.published).length,0)],['Drafts',collections.reduce((n,k)=>n+(studioData.collections[k]||[]).filter(x=>!x.published).length,0)],['Media assets',(studioData.media||[]).length]];
 counts.forEach(([label,value])=>{const box=node('div',undefined,'summary-card');box.append(node('strong',String(value)),node('span',label));summary.append(box)});
 $('studioAdd').hidden=currentSection==='profile'||currentSection==='media';
 $('studioSearch').oninput=renderList;$('studioFilter').onchange=renderList;$('studioSort').onchange=renderList;
 if(editing)renderEditor(editing);else{$('studioEditor').hidden=true;renderList()}
}
function renderList(){
 const list=$('studioList');list.textContent='';if(currentSection==='profile'){const box=card(studioData.profile.fullName||'Portfolio profile',[studioData.profile.headline,studioData.profile.department]);const b=node('button','Edit profile and contact','btn');b.type='button';b.onclick=()=>{editing={...studioData.profile,published:true};renderEditor(editing)};box.append(b);list.append(box);return}
 if(currentSection==='media'){const assets=studioData.media||[];if(!assets.length)return empty(list,'No uploaded media yet.');assets.forEach(asset=>{const box=node('article',undefined,'studio-entry');if(asset.mimeType.startsWith('image/')){const img=node('img');img.src=asset.url;img.alt=asset.filename;box.append(img)}const name=node('strong',asset.filename);box.append(name,node('small',`${asset.mimeType} · ${(asset.size/1024/1024).toFixed(2)} MB`));const a=link('Open',asset.url);if(a)box.append(a);const del=node('button','Remove asset','btn');del.type='button';del.onclick=()=>deleteMedia(asset);box.append(del);list.append(box)});return}
 let items=(studioData.collections[currentSection]||[]).slice();const query=$('studioSearch').value.toLowerCase(),filter=$('studioFilter').value;
 if(filter!=='all')items=items.filter(x=>filter==='published'?x.published:!x.published);
 items=items.filter(x=>JSON.stringify(x).toLowerCase().includes(query));if($('studioSort').value==='title')items.sort((a,b)=>itemTitle(a).localeCompare(itemTitle(b)));
 if(!items.length)return empty(list,'No matching entries. Use “Add new” to create one.');
 items.forEach(item=>{const row=node('article',undefined,'studio-entry');row.draggable=$('studioSort').value==='order';row.dataset.id=item.id;row.ondragstart=e=>e.dataTransfer.setData('text/plain',item.id);row.ondragover=e=>e.preventDefault();row.ondrop=e=>{e.preventDefault();reorder(item.id,e.dataTransfer.getData('text/plain'))};const title=node('strong',itemTitle(item));const status=node('span',item.published?'Published':'Draft',item.published?'pill published':'pill');const details=node('small',`${row.draggable?'Drag to reorder · ':''}${item.description||item.company||item.category||''}`);const actions=node('div',undefined,'entry-actions');const edit=node('button','Edit','btn');edit.type='button';edit.onclick=()=>{editing={...item};renderEditor(editing)};const del=node('button','Delete','btn');del.type='button';del.onclick=()=>deleteItem(item);actions.append(edit,del);row.append(title,status,details,actions);list.append(row)})
}
function itemTitle(x){return x.title||x.name||x.role||x.institution||x.label||'Untitled'}
async function reorder(targetId,draggedId){if(!targetId||!draggedId||targetId===draggedId)return;const items=studioData.collections[currentSection].slice().sort((a,b)=>a.sortOrder-b.sortOrder),from=items.findIndex(x=>x.id===draggedId),to=items.findIndex(x=>x.id===targetId);if(from<0||to<0)return;items.splice(to,0,items.splice(from,1)[0]);try{for(let i=0;i<items.length;i++){items[i].sortOrder=i;const r=await api(`/api/items/${currentSection}/${items[i].id}`,'PUT',items[i]);if(!r.ok)throw Error((await r.json()).error||'Could not save ordering')}studioData.collections[currentSection]=items;renderList();flash('Order saved.')}catch(e){flash(e.message,true)}}
function renderEditor(item){
 const form=$('studioEditor');form.textContent='';form.hidden=false;formDirty=false;form.onsubmit=e=>e.preventDefault();form.oninput=()=>{formDirty=true};form.append(node('h3',item.id?'Edit entry':'New entry'));
 const def=definitions[currentSection];for(const [key,label,type='text'] of def.fields){const control=type==='textarea'?node('textarea'):node('input');control.id='edit_'+key;control.name=key;control.type=type==='textarea'?'text':type;control.value=item[key]||'';if(type==='hidden'){form.append(control);continue}const l=node('label',label);l.htmlFor='edit_'+key;if(type==='textarea')control.rows=key==='intro'||key==='description'||key==='images'?5:3;if(type==='url'||type==='email')control.autocomplete='url';form.append(l,control)}
 for(const [urlKey,idKey] of def.uploads||[]){for(const key of [urlKey,idKey].filter(Boolean)){if(form.elements[key])continue;const hidden=node('input');hidden.type='hidden';hidden.name=key;hidden.value=item[key]||'';form.append(hidden)}}
 for(const [urlKey,idKey,label,accept,multiple] of def.uploads||[]){
  const wrap=node('div',undefined,'upload-field'),input=node('input'),status=node('span',label),preview=node('div',undefined,'upload-preview');
  input.type='file';input.accept=accept;input.multiple=!!multiple;input.setAttribute('aria-label',label);wrap.append(status,input);
  if(item[urlKey]){const asset=(studioData.media||[]).find(x=>x.id===item[idKey]);if(asset?.mimeType.startsWith('image/')){const img=node('img');img.src=item[urlKey];img.alt=`${label} preview`;preview.append(img)}const a=link('Preview current file',item[urlKey]);if(a)preview.append(a);wrap.append(preview)}
  input.onchange=async()=>{for(const file of input.files){try{
   status.textContent=`Uploading ${file.name}… 0%`;
   const asset=await upload(file,p=>status.textContent=`Uploading ${file.name}… ${p}%`);
   if(urlKey==='images'){const field=form.elements.images;field.value=[field.value,asset.url].filter(Boolean).join('\n')}
   else{form.elements[urlKey].value=asset.url;if(idKey&&form.elements[idKey])form.elements[idKey].value=asset.id}
   if(urlKey==='thumbnail'&&form.elements.thumbnail)form.elements.thumbnail.value=asset.url;
   preview.textContent='';if(asset.mimeType.startsWith('image/')){const img=node('img');img.src=asset.url;img.alt=`${file.name} preview`;preview.append(img)}
   const a=link('Preview uploaded file',asset.url);if(a)preview.append(a);if(!preview.parentNode)wrap.append(preview);
   status.textContent=`Uploaded ${file.name}`;studioData.media.unshift(asset)
  }catch(err){status.textContent=err.message;flash(err.message,true)}}};
  form.append(wrap)
 }
const actions=node('div',undefined,'editor-actions'),save=node('button','Save draft','btn'),publish=node('button','Publish','btn p'),cancel=node('button','Cancel','btn');[save,publish,cancel].forEach(b=>b.type='button');save.onclick=()=>saveEditor(false);publish.onclick=()=>saveEditor(true);cancel.onclick=()=>{if(formDirty&&!confirm('Discard unsaved changes?'))return;formDirty=false;editing=null;form.hidden=true;renderList()};actions.append(save,publish,cancel);form.append(actions);
}
async function saveEditor(publish){
 const form=$('studioEditor'),definition=definitions[currentSection],keys=definition.fields.map(([key])=>key);(definition.uploads||[]).forEach(([urlKey,idKey])=>keys.push(urlKey,...(idKey?[idKey]:[])));const values={};[...new Set(keys)].forEach(key=>{const input=form.elements[key];if(input)values[key]=input.value.trim()});if(currentSection==='profile'){try{const r=await api('/api/profile','POST',{profile:values,publish});const d=await r.json();if(!r.ok)throw Error(d.error||'Profile could not be saved');studioData.profile=values;if(publish){const c=await api('/api/content');renderPublic(await c.json())}flash(publish?'Profile published.':'Profile draft saved.');editing=null;form.hidden=true;renderStudio()}catch(e){flash(e.message,true)}return}
 const item={...values,id:editing?.id,published:publish,sortOrder:editing?.sortOrder??(studioData.collections[currentSection]||[]).length};
 try{const method=item.id?'PUT':'POST',url=`/api/items/${currentSection}${item.id?'/'+item.id:''}`,r=await api(url,method,item),d=await r.json();if(!r.ok)throw Error(d.error||'Entry could not be saved');const list=studioData.collections[currentSection],idx=list.findIndex(x=>x.id===d.id);if(idx<0)list.push(d);else list[idx]=d;editing=null;form.hidden=true;renderStudio();flash(publish?'Entry published.':'Draft saved.');if(publish){const c=await api('/api/content');renderPublic(await c.json())}}catch(e){flash(e.message,true)}
}
function upload(file,progress){return new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open('POST','/api/upload');xhr.withCredentials=true;xhr.setRequestHeader('Content-Type',file.type);xhr.setRequestHeader('X-File-Name',encodeURIComponent(file.name));if(csrf)xhr.setRequestHeader('X-CSRF-Token',csrf);xhr.upload.onprogress=e=>{if(e.lengthComputable)progress(Math.round(e.loaded/e.total*100))};xhr.onload=()=>{let data={};try{data=JSON.parse(xhr.responseText)}catch(e){}if(xhr.status>=200&&xhr.status<300)resolve(data);else reject(Error(data.error||`Upload failed (${xhr.status})`))};xhr.onerror=()=>reject(Error('Upload failed: check your connection.'));xhr.send(file)})}
async function deleteItem(item){if(!confirm(`Delete “${itemTitle(item)}”? This cannot be undone.`))return;try{const r=await api(`/api/items/${currentSection}/${item.id}`,'DELETE');const d=await r.json();if(!r.ok)throw Error(d.error||'Delete failed');studioData.collections[currentSection]=studioData.collections[currentSection].filter(x=>x.id!==item.id);renderList();flash('Entry deleted.');const c=await api('/api/content');renderPublic(await c.json())}catch(e){flash(e.message,true)}}
async function deleteMedia(asset){if(!confirm(`Remove uploaded asset “${asset.filename}”?`))return;try{const r=await api(`/api/media/${asset.id}`,'DELETE');const d=await r.json();if(!r.ok)throw Error(d.error||'Could not remove asset');studioData.media=studioData.media.filter(x=>x.id!==asset.id);renderList();flash('Media asset removed.')}catch(e){flash(e.message,true)}}
$('studioAdd').onclick=()=>{editing={};renderEditor(editing)};
addEventListener('beforeunload',e=>{if(formDirty){e.preventDefault();e.returnValue='';}});
const nav=$('nav'),ls=[...document.querySelectorAll('.links a')];
addEventListener('scroll',()=>nav.classList.toggle('s',scrollY>40),{passive:true});
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting)ls.forEach(a=>a.classList.toggle('on',a.hash==='#'+e.target.id))}),{rootMargin:'-45% 0px -50% 0px'});
document.querySelectorAll('main > *').forEach(s=>io.observe(s));

$('cf').onsubmit=e=>{e.preventDefault();e.target.querySelector('p').hidden=false};

async function why(e,r){const NOAPI='The server API is not available on this host (static-only deployment), so owner login cannot work here. The backend must be deployed too (see README, Vercel section).';
if(r&&r.status===404)return NOAPI;
try{const h=await fetch('/api/health',{cache:'no-store'});if(!(h.headers.get('content-type')||'').includes('json'))return NOAPI;
const d=await h.json();if(!d.ok)return 'Server problem: '+(d.problems||[]).join(' ');
return 'The server is reachable but the request failed ('+(r?r.status:'network error')+'). Please try again.'}
catch(x){return 'Cannot reach the server. Check your internet connection or try again shortly.'}}
