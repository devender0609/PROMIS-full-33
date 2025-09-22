
const COLORS = { PF:'#2563eb', PI:'#ef4444', F:'#8b5cf6', A:'#f59e0b', D:'#10b981', SR:'#db2777' };
const DOMAINS=[
  {key:'PF', name:'Physical Function', pos:true},
  {key:'PI', name:'Pain Interference', pos:false},
  {key:'F',  name:'Fatigue', pos:false},
  {key:'A',  name:'Anxiety', pos:false},
  {key:'D',  name:'Depression', pos:false},
  {key:'SR', name:'Ability to Participate in Social Roles', pos:true},
];
const $ = s => document.querySelector(s);
function normKey(k){ return (k||'').toString().trim().toUpperCase(); }

// Item bank (14 items baseline, randomized; can extend to 16 later if needed)
const BANK = [
  {d:'PF', t:'Are you able to go up and down stairs at a normal pace?'},
  {d:'PF', t:'Are you able to carry a laundry basket up a flight of stairs?'},
  {d:'PI', t:'In the past 7 days, how much did pain interfere with your day-to-day activities?'},
  {d:'PI', t:'In the past 7 days, how much did pain interfere with your enjoyment of social activities?'},
  {d:'F',  t:'In the past 7 days, how fatigued did you feel?'},
  {d:'F',  t:'In the past 7 days, did you run out of energy?'},
  {d:'F',  t:'In the past 7 days, I felt tired.'},
  {d:'A',  t:'In the past 7 days, I felt fearful.'},
  {d:'A',  t:'In the past 7 days, I felt uneasy.'},
  {d:'A',  t:'In the past 7 days, I felt nervous.'},
  {d:'D',  t:'In the past 7 days, I felt hopeless.'},
  {d:'D',  t:'In the past 7 days, I felt depressed.'},
  {d:'D',  t:'In the past 7 days, I felt sad.'},
  {d:'SR', t:'I was able to keep up with my usual social activities with family and friends.'},
  {d:'SR', t:'I was able to participate in work or school responsibilities as needed.'},
  {d:'SR', t:'I could participate fully in my usual roles at work or school.'}
];
function shuffle(a){ return a.map(v=>[Math.random(),v]).sort((x,y)=>x[0]-y[0]).map(p=>p[1]); }
function scaleToT(avg){ return 20 + ((avg - 1) / 4) * 60; }

let CROSSWALK=null;
async function loadCrosswalk(){ const r=await fetch('models/crosswalk.json',{cache:'no-store'}); CROSSWALK=await r.json(); }
function mapT(key, t){
  const m = CROSSWALK.models[key];
  let x = t;
  if (m.reverse_input) x = 100 - x;
  // interpolate on integer grid
  const xs = m.x, ys = m.y;
  if (x<=xs[0]) return ys[0];
  if (x>=xs[xs.length-1]) return ys[ys.length-1];
  let i=0; while(!(x>=xs[i] && x<=xs[i+1])) i++;
  const v = ys[i] + (ys[i+1]-ys[i]) * ((x-xs[i])/(xs[i+1]-xs[i]));
  return Math.max(m.clip_min||20, Math.min(m.clip_max||80, v));
}

// Survey engine
let plan=[], idx=0, responses=[];
function pickPlan(){
  const target={A:3,D:3,F:3,PI:2,PF:2,SR:1};
  const by={A:[],D:[],F:[],PI:[],PF:[],SR:[]};
  shuffle(BANK).forEach(q=>{ const dk=normKey(q.d); if(by[dk]) by[dk].push({d:dk, t:q.t}); });
  let out=[]; Object.entries(target).forEach(([k,c])=>out=out.concat((by[k]||[]).slice(0,c)));
  return shuffle(out).slice(0,14);
}
function renderQ(){
  const q=plan[idx]; if(!q){ finish(); return; }
  $('#qtext').textContent=q.t;
  const ans=$('#answers'); ans.innerHTML='';
  const sets={
    PF:[['Unable',1],['Mostly unable',2],['Sometimes able',3],['Mostly able',4],['Completely able',5]],
    PI:[['Not at all',5],['A little bit',4],['Somewhat',3],['Quite a bit',2],['Very much',1]],
    F:[['Not at all',1],['A little',2],['Somewhat',3],['Quite a bit',4],['Very much',5]],
    A:[['Never',1],['Rarely',2],['Sometimes',3],['Often',4],['Always',5]],
    D:[['Never',1],['Rarely',2],['Sometimes',3],['Often',4],['Always',5]],
    SR:[['Unable',1],['Mostly unable',2],['Sometimes able',3],['Mostly able',4],['Completely able',5]]
  };
  (sets[q.d]||[]).forEach(([label,v])=>{
    const b=document.createElement('button'); b.className='opt'; b.textContent=label;
    b.onclick=()=>{
      responses.push({d:q.d,v});
      idx++;
      const pct = Math.min(100, Math.round((idx/plan.length)*100));
      $('#prog').textContent=pct+'%';
      if(idx>=plan.length) finish(); else renderQ();
    };
    ans.appendChild(b);
  });
}

function computeOurT(){
  const by={PF:[],PI:[],F:[],A:[],D:[],SR:[]};
  responses.forEach(r=>{ const k=normKey(r.d); if(by[k]) by[k].push(r.v); });
  const T={};
  DOMAINS.forEach(dom=>{
    const arr=by[dom.key];
    if(!arr.length) T[dom.key]=50;
    else { const avg=arr.reduce((a,b)=>a+b,0)/arr.length; const v=dom.pos?avg:(6-avg); T[dom.key]=scaleToT(v); }
  });
  return T;
}

function computeFinal(){
  const ours = computeOurT();
  const final={};
  Object.keys(ours).forEach(k=> final[k] = mapT(k, ours[k]) );
  return final;
}

// Results rendering
function yBar(v,h,pt,pb){ return pt + (h-pt-pb)*(1-(v/80)); }
function drawBars(T){
  const keys=DOMAINS.map(d=>d.key), w=1000,h=280,pl=80,pr=20,pt=26,pb=40, step=(w-pl-pr)/keys.length, bw=step*0.62;
  const y=(v)=>yBar(v,h,pt,pb);
  let svg=`<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">`;
  // Near-average (47–53) band labelled as MCID zone here (±3)
  const y53=y(53), y47=y(47);
  svg+=`<rect x="${pl}" y="${y53}" width="${w-pr-pl}" height="${Math.max(1,y47-y53)}" fill="var(--lav)"/>`;
  [50,40,60].forEach((v,i)=>{ const d=i===0?'6,6':'3,6'; const yy=y(v); svg+=`<line x1="${pl}" y1="${yy}" x2="${w-pr}" y2="${yy}" stroke="red" stroke-dasharray="${d}"/>`; });
  keys.forEach((k,i)=>{
    const v=T[k]; const x=pl+i*step+(step-bw)/2; const yy=y(v); const bh=h-pb-yy; const col=COLORS[k];
    svg+=`<rect x="${x}" y="${yy}" width="${bw}" height="${bh}" fill="${col}"/>`;
    svg+=`<text x="${x+bw/2}" y="${yy-8}" text-anchor="middle" font-size="12" fill="#334">${v.toFixed(1)}</text>`;
  });
  svg+='</svg>'; document.getElementById('bars').innerHTML=svg;
}

function drawTrend(hist){
  const w=1000,h=320,pl=70,pr=16,pt=24,pb=44;
  if(!hist.length){ document.getElementById('trend').innerHTML='<div class="caption">No prior surveys.</div>'; document.getElementById('legend').innerHTML=''; return; }
  const labels=hist.map(o=>new Date(o.t).toLocaleDateString());
  const xs=labels.map((_,i)=>pl+i*((w-pl-pr)/Math.max(1,labels.length-1)));
  const y=v=>pt+(h-pt-pb)*(1-(v/80));
  let svg=`<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">`;
  svg+=`<line x1="${pl}" y1="${h-pb}" x2="${w-pr}" y2="${h-pb}" stroke="#ccc"/>`;
  svg+=`<line x1="${pl}" y1="${pt}" x2="${pl}" y2="${h-pb}" stroke="#ccc"/>`;
  [50,40,60].forEach((v,i)=>{ const d=i===0?'6,6':'3,6'; const yy=y(v); svg+=`<line x1="${pl}" y1="${yy}" x2="${w-pr}" y2="${yy}" stroke="red" stroke-dasharray="${d}"/>`; });
  DOMAINS.forEach(dom=>{
    let path=''; const c=COLORS[dom.key];
    hist.forEach((p,i)=>{ const yy=y(p.scores[dom.key]); const x=xs[i]; path+=(i?'L':'M')+x+','+yy+' '; });
    svg+=`<path d="${path}" fill="none" stroke="${c}" stroke-width="2"/>`;
    hist.forEach((p,i)=>{
      const yy=y(p.scores[dom.key]); const x=xs[i];
      svg+=`<circle cx="${x}" cy="${yy}" r="5" fill="${c}"><title>${dom.name}: ${p.scores[dom.key].toFixed(1)} T on ${labels[i]}</title></circle>`;
    });
  });
  labels.forEach((lb,i)=>{ svg+=`<text x="${xs[i]}" y="${h-10}" font-size="11" fill="#334" text-anchor="middle">${lb}</text>`; });
  svg+='</svg>'; document.getElementById('trend').innerHTML=svg;
  document.getElementById('legend').innerHTML = DOMAINS.map(d=>`<span><span class="sw" style="background:${COLORS[d.key]}"></span>${d.name}</span>`).join('');
}

function finish(){
  document.getElementById('survey').classList.add('hidden');
  document.getElementById('results').classList.remove('hidden');
  const now=new Date();
  document.getElementById('ts').textContent=now.toLocaleString();
  document.getElementById('sid').textContent='PROMIS-'+now.getTime();

  const T = computeFinal();
  const rows=document.getElementById('rows'); rows.innerHTML='';
  DOMAINS.forEach(dom=>{
    const t=T[dom.key];
    const pos=(dom.key==='PF'||dom.key==='SR');
    let cls='none', cat='None–Mild';
    if (pos){
      if (t>=60){cls='none'; cat='High Function';}
      else if (t>=40){cls='none'; cat='None–Mild';}
      else if (t>=30){cls='mild'; cat='Mild Limitation';}
      else {cls='moderate'; cat='Moderate–Severe Limitation';}
    }else{
      if (t<40){cls='none'; cat='None–Mild';}
      else if (t<60){cls='moderate'; cat='Moderate';}
      else {cls='severe'; cat='Severe';}
    }
    const tr=document.createElement('tr');
    tr.innerHTML=`<td>${dom.name}</td><td><strong>${t.toFixed(1)}</strong></td><td><span class="badge ${cls}">${cat}</span></td><td>PROMIS T-score (mean 50, SD 10). Higher scores indicate ${pos?'BETTER function/ability':'MORE of the symptom/problem'}.</td>`;
    rows.appendChild(tr);
  });

  drawBars(T);

  // local history
  const key='promis_history'; const local=JSON.parse(localStorage.getItem(key)||'[]');
  local.push({t:now.toISOString(), scores:T});
  localStorage.setItem(key, JSON.stringify(local));
  drawTrend(local);

  document.getElementById('finishBtn').onclick = ()=> location.href='https://texasspineandscoliosis.com/';
  document.getElementById('emailBtn').onclick = ()=>{
    const lines = Array.from(rows.querySelectorAll('tr'))
      .map(tr=>Array.from(tr.querySelectorAll('td')).slice(0,2).map(td=>td.innerText).join(': ')).join('%0D%0A');
    location.href = `mailto:?subject=PROMIS Results&body=${lines}`;
  };
}

// Init
(async function init(){
  await loadCrosswalk();
  plan = (function(){
    const target={A:3,D:3,F:3,PI:2,PF:2,SR:1};
    const by={A:[],D:[],F:[],PI:[],PF:[],SR:[]};
    shuffle(BANK).forEach(q=>{ const dk=normKey(q.d); if(by[dk]) by[dk].push({d:dk, t:q.t}); });
    let out=[]; Object.entries(target).forEach(([k,c])=>out=out.concat((by[k]||[]).slice(0,c)));
    return shuffle(out).slice(0,14);
  })();
  idx=0; responses=[];
  document.getElementById('prog').textContent='0%';
  renderQ();
})(); 
