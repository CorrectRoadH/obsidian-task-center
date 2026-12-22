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
