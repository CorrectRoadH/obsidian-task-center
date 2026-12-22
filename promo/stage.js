// Shared by every film. A film defines draw(t), a pure function of time in seconds, so any frame can be drawn on its own.
// Preview: open the film with ?lang=zh&play
const lang=new URLSearchParams(location.search).get('lang')==='zh'?'zh':'en';document.documentElement.lang=lang;
const $=q=>document.querySelector(q),C=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),L=(a,b,k)=>a+(b-a)*k;
const soft=x=>x*x*x*(x*(6*x-15)+10),out=x=>1-Math.pow(1-x,4),P=(t,a,d,f=soft)=>f(C((t-a)/d));
const pulse=(t,a,b,i=.2,o=.35)=>P(t,a,i)*(1-P(t,b,o));
const edge=g=>`rgb(${L(54,138,g)},${L(54,108,g)},${L(54,240,g)})`;
const el={},card=(id,[title,meta],cls='')=>{const e=document.createElement('div');e.className='card '+cls;e.id=id;e.innerHTML=`<i></i><div class="t">${title}</div><div class="m">${meta}</div>`;$('#board').append(e);el[id]=e};
const put=(id,x,y,{o=1,g=0,z=1,s=1,lift=0}={})=>{const e=el[id];e.style.opacity=o;e.style.zIndex=z;e.style.borderColor=edge(g);e.style.boxShadow=lift>.01?`0 ${16*lift}px ${38*lift}px rgba(0,0,0,${.5*lift})`:'none';e.style.transform=`translate(${x}px,${y}px) scale(${s})`};
const week=(days,cw)=>{$('#board').innerHTML=days.map((d,i)=>`<div class="bg" id="bg${i}" style="left:${i*cw}px;width:${cw}px"></div>${i?`<div class="ln" style="left:${i*cw}px"></div>`:''}<div class="dow ${i?'':'today'}" style="left:${i*cw+14}px">${d}<b>${11+i}</b></div><div class="st" id="st${i}" style="right:${(days.length-1-i)*cw+10}px"></div>`).join('')};
// The agent window: the typed request, then log rows of [time, class, bullet, html].
const bash=c=>`<b>Bash</b>(obsidian task-center:${c})`,nb=x=>`<span class="nb">${x}</span>`,call=(t,c,res)=>[[t-.15,'c','⏺',bash(c)],[t+.08,'r','⎿','ok  '+res]];
function agent(ask,log){
 document.body.insertAdjacentHTML('beforeend','<div id="cc" class="win"><div class="bar"><b style="color:#d97757">✻</b>&nbsp; Claude Code</div><div id="scr"><div id="log" class="mono"></div></div><div id="inp" class="mono">&gt; <span id="typed"></span><span id="caret"></span></div></div>');
 log=[[1.6,'u','>',ask],...log];$('#log').innerHTML=log.map(x=>`<div class="${x[1]}"><em style="${x[1]=='c'?'color:#7fc99a':''}">${x[2]}</em>${x[3]}</div>`).join('');
 const rows=[...$('#log').children],LH=rows.map(e=>e.offsetHeight),VH=$('#scr').offsetHeight-32;
 return t=>{
  let H=0;log.forEach((x,i)=>{rows[i].style.opacity=P(t,x[0],.18,out);H+=LH[i]*P(t,x[0]-.08,.34)});$('#log').style.transform=`translateY(${-Math.max(0,H-VH)}px)`;
  $('#typed').textContent=t<1.6?ask.slice(0,Math.round(ask.length*C((t-.35)/1.05))):'';$('#caret').style.opacity=t<1.6||t*1.6%1<.55?1:0;
 };
}
function stage({T,HEAD,CUT,DURATION,draw,score}){
 document.body.insertAdjacentHTML('beforeend',`<div id="heads">${T.heads.map(h=>`<div class="h">${h}</div>`).join('')}</div><div id="end"><div id="e1">${T.end}</div><div id="e2">Task Center for Obsidian</div><div id="e3">${T.foot}</div></div>`);
 window.DURATION=DURATION;window.SCORE=score;
 window.render=t=>{
  const off=P(t,CUT-.1,.45);
  T.heads.forEach((_,i)=>{const e=$('#heads').children[i],a=i?P(t,HEAD[i],.42,out):1,b=P(t,HEAD[i+1]-.12,.24);e.style.opacity=a*(1-b);e.style.transform=`translateY(${(1-a)*34-b*22}px)`});
  document.querySelectorAll('.win').forEach(e=>{e.style.opacity=1-off;e.style.transform=`scale(${1-.035*off})`});
  draw(t);
  $('#end').style.visibility=t<CUT+.1?'hidden':'visible';[['#e1',.2],['#e2',.45],['#e3',.58]].forEach(([q,a])=>{const k=P(t,CUT+a,.5,out);$(q).style.opacity=k;$(q).style.transform=`translateY(${(1-k)*28}px)`});
 };
 render(0);
 if(location.search.includes('play')){const t0=performance.now();(function f(){render((performance.now()-t0)/1000%DURATION);requestAnimationFrame(f)})()}
}
