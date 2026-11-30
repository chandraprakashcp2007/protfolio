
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
const F=['department','headline','intro','github','linkedin'];let csrf=null;
const api=(u,m='GET',b)=>fetch(u,{method:m,credentials:'same-origin',headers:{'Content-Type':'application/json',...(csrf?{'X-CSRF-Token':csrf}:{})},body:b?JSON.stringify(b):undefined});
function apply(c){document.querySelectorAll('[data-f]').forEach(e=>{const v=c[e.dataset.f];if(v){e.textContent=v;e.hidden=false}});
const s=$('soc');s.textContent='';[['github','GitHub'],['linkedin','LinkedIn']].forEach(([k,n])=>{if(/^https:\/\//.test(c[k]||'')){const a=document.createElement('a');a.href=c[k];a.textContent=n;a.target='_blank';a.rel='noopener noreferrer';s.appendChild(a)}})}
fetch('/api/content').then(r=>r.ok?r.json():{}).then(apply).catch(()=>{});
const dlg=$('dlg'),lf=$('lf'),pf=$('pf');
function view(panel){lf.hidden=panel;pf.hidden=!panel}
async function fill(){const r=await api('/api/content');const c=r.ok?await r.json():{};F.forEach(f=>$('f_'+f).value=c[f]||'')}
$('lk').onclick=async()=>{$('lmsg').textContent='';$('pmsg').textContent='';dlg.showModal();
try{const r=await api('/api/me');if(!r.ok)throw 0;const d=await r.json();if(d.authenticated){csrf=d.csrf;await fill();view(true)}else{view(false);if(d.expired)$('lmsg').textContent='Your session expired. Please sign in again.'}}
catch(e){view(false);$('lmsg').textContent=await why(e)}};
dlg.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>dlg.close());
lf.onsubmit=async e=>{e.preventDefault();const m=$('lmsg');m.textContent='';
try{const r=await api('/api/login','POST',{password:$('pw').value});const d=await r.json().catch(()=>({}));
if(r.ok){csrf=d.csrf;$('pw').value='';await fill();view(true)}else m.textContent=d.error||await why(null,r)}
catch(x){m.textContent=await why(x)}};
pf.onsubmit=async e=>{e.preventDefault();const b={};F.forEach(f=>b[f]=$('f_'+f).value);const m=$('pmsg');m.textContent='';
try{const r=await api('/api/content','PUT',b);const d=await r.json().catch(()=>({}));if(r.ok){apply(d);m.style.color='#7ee787';m.textContent='Saved.'}else{m.style.color='';m.textContent=d.error||await why(null,r)}}
catch(x){m.style.color='';m.textContent=await why(x)}};
$('lo').onclick=async()=>{try{await api('/api/logout','POST')}catch(e){}csrf=null;view(false);dlg.close()};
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
