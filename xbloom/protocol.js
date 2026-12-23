// GPL-3.0, adapted from xBloom-bleUI 2.0.1 / LEEU BLOOM desktop.
const Proto=(()=>{
 const le=(n,k)=>Array.from({length:k},(_,i)=>(n>>>(8*i))&255);
 const f32=n=>{let b=new ArrayBuffer(4);new DataView(b).setFloat32(0,n,true);return [...new Uint8Array(b)]};
 const crc=arr=>{let c=0;for(let b of arr){c^=b;for(let i=0;i<8;i++)c=(c&1)?(c>>>1)^0x8408:c>>>1}return c};
 const finish=b=>[...b,...le(crc(b),2)];
 const frame=(c,q,p)=>finish([0x58,1,1,c,q,...le(11+p.length,2),0,0,...p]);
 const direct=(c,p=[],type=1)=>finish([0x58,1,type,...le(c,2),...le(12+p.length,4),1,...p]);
 const session=()=>frame(0xa4,0x1f,[1,0xb9,0,0,0,1,0,0,0]);
 const query=()=>frame(0x56,0x1f,[1]);const commit=()=>frame(0x42,0x1f,[1]);const cancel=()=>frame(0x47,0x9e,[1]);
 const int=(n,min,max,label)=>{if(typeof n!=='number'||!Number.isInteger(n)||n<min||n>max)throw Error(label+' '+min+'~'+max+' 확인');return n};
 const fl=n=>{if(!Number.isFinite(n)||n<3||n>3.5)throw Error('유량 3.0~3.5 확인');return n};
 const pat=p=>{if(!['center','ring','spiral'].includes(p))throw Error('패턴 확인');return p};
 const valid=r=>{
  let dose=int(+r.dose,5,30,'원두량'),grind=int(+r.grind,0,80,'분쇄도'),rpm=int(+r.rpm,60,120,'RPM'),flow=fl(+r.flow);
  if(!Array.isArray(r.pours)||r.pours.length<2||r.pours.length>6)throw Error('푸어링 2~6회');
  let pours=r.pours.map(p=>({ml:int(+p.ml,1,200,'물량'),temp:int(+p.temp,40,95,'온도'),pause:int(+p.pause,0,120,'대기'),pattern:pat(p.pattern),rpm,flow}));
  let total=pours.reduce((a,p)=>a+p.ml,0);int(total,50,400,'총 물량');
  let tail=Array.from({length:255},(_,i)=>i+1).sort((a,b)=>Math.abs(a-total/dose*10)-Math.abs(b-total/dose*10)||a-b).find(t=>Math.trunc(Math.fround(Math.fround(Math.fround(t)/Math.fround(10))*Math.fround(dose)))===total);
  if(!tail)throw Error('기기가 정확히 표현할 수 없는 비율입니다');
  return {name:String(r.name||'레시피').trim().slice(0,70),dose,grind,rpm,flow,pours,total,tail}
 };
 const load=(r,skip=false)=>{
  let d=valid({...r,grind:skip?0:r.grind}),a6=Array(13).fill(0);a6[0]=1;a6[9]=d.dose;let seg=[];
  d.pours.forEach((p,i)=>{let remaining=p.ml,pat={center:0,ring:1,spiral:2}[p.pattern],agit=pat===0?1:0;while(remaining>127){seg.push(127,p.temp,pat,agit);remaining-=127}seg.push(remaining,p.temp,pat,agit,(256-p.pause)&255,0,i?0:d.rpm,Math.round(d.flow*10))});
  return {recipe:d,frames:[session(),query(),frame(0xa6,31,a6),frame(0xa8,31,[1,...f32(110),...f32(90)]),frame(d.grind?0x41:0x44,31,[1,seg.length,...seg,d.grind||0xfe,d.tail])]};
 };
 const statusNames={1:'대기',10:'대기',12:'물 부족',15:'원두 부족',16:'추출 중',29:'레시피 수신 중',30:'기기 확인 대기',31:'레시피 준비',34:'시작 중',35:'추출 중',36:'준비 완료',59:'추출 중',65:'추출 완료',2:'직접 제어 모드',3:'직접 제어 모드'};
 const parse=a=>{if(a.length<10||a[0]!==88)return{};let t=a[3],i=a[9]===193?9:a.indexOf(193,5);if(i<0)return{type:t};if(t===87&&i+1<a.length-2)return{type:t,state:a[i+1]};if((t===75||t===21)&&i+5<=a.length){let v=new DataView(Uint8Array.from(a.slice(i+1,i+5)).buffer).getFloat32(0,true)*(t===75?.001:1);if(Number.isFinite(v)&&v>=-.5&&v<=2000)return{type:t,[t===75?'water':'coffee']:Math.max(0,Math.round(v*100)/100)}}return{type:t}};
 const mode=()=>finish([88,1,2,0xf7,0x2c,...le(16,4),1,0,0,0,0]);
 const grinder=p=>{let g=int(+p.grind,1,80,'분쇄도'),r=int(+p.rpm,60,120,'RPM'),sec=int(+p.seconds,5,30,'시간');return{prepare:[mode(),direct(0x1f46,[...le(g,4),...le(r,4)])],start:direct(0x1f54),end:[direct(0x0db1),direct(0x1f4c)],ms:sec*1000}};
 const pour=p=>{let ml=int(+p.ml,10,200,'물량'),temp=int(+p.temp,40,95,'온도'),flow=fl(+p.flow),code={center:0,ring:1,spiral:3}[pat(p.pattern)];return{prepare:[mode(),direct(0x1f47,[...le(code,4),...f32(temp*10)]),direct(0x119e,le(temp*10,4))],start:direct(0x119a,[...f32(flow*10),...f32(ml*10),...f32(temp*10),0,0,0,0,...le(code,4)]),end:[direct(0x119b),direct(0x1f4d)],ms:Math.min(90000,(ml/flow+15)*1000)}};
 const hex=a=>a.map(v=>v.toString(16).padStart(2,'0')).join('');
 const unhex=s=>{if(typeof s!=='string'||s.length%2||!/^[0-9a-f]+$/i.test(s))return[];return s.match(/../g).map(v=>parseInt(v,16))};
 return {valid,load,session,query,commit,cancel,grinder,pour,tare:()=>direct(0x2134),statusNames,parse,hex,unhex,crc,frame}
})();
if(typeof module!=='undefined')module.exports=Proto;
