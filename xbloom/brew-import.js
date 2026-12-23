// Read-only adapter for Cafe LeeU's existing LEEU BREW share links.
// All data is encoded in the fragment; no network requests or machine commands.
const BrewImport=(()=>{
 const allowed=new Set(['factory402-sketch.github.io','leeu-brew-ratio.ovoidhazel2.chatgpt.site']);
 const integer=(v,lo,hi,l)=>{if(typeof v!=='number'||!Number.isInteger(v)||v<lo||v>hi)throw Error(l+' 확인');return v};
 const positive=(v,l)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<=0||v>100000)throw Error(l+' 확인');return v};
 const round2=v=>Math.round((v+1e-10)*100)/100;
 const distribute=(total,n)=>Array.from({length:n},(_,i)=>round2(total*(i+1)/n)-round2(total*i/n)).map(round2);
 function sourcePlan(r){
  if(!r||typeof r!=='object'||Array.isArray(r)||typeof r.name!=='string'||!r.name.trim()||r.name.length>512)throw Error('레시피 이름 확인');
  const v=r.values;if(!Array.isArray(v)||v.length!==6)throw Error('원두량·물량·푸어 시간 데이터 확인');
  const dose=positive(v[0],'원두량'),water=positive(v[1],'총 물량'),n=integer(v[2],2,10,'푸어 횟수'),bloom=integer(v[3],10,120,'뜸'),interval=integer(v[4],10,120,'간격'),drain=integer(v[5],15,180,'마무리');
  if(![2,3,4,5,6,10].includes(n))throw Error('푸어 횟수 확인');
  let times=[0,...Array.from({length:n-1},(_,i)=>bloom+i*interval)],finish=times[times.length-1]+drain;
  let amounts=Array.isArray(r.amounts)?Array.from({length:n},(_,i)=>r.amounts[i]==null?null:positive(r.amounts[i],'회차 물량')):[];
  if(!amounts.length||amounts.every(x=>x===null)){
   if(r.profile==='ultra'&&JSON.stringify(v.slice(2))==='[4,45,30,70]'){let cum=[45,120,185,245];amounts=cum.map((a,i)=>round2(round2(water*a/245)-round2(water*(cum[i-1]||0)/245)));times=[0,45,75,110];finish=180}
   else amounts=distribute(water,n);
  }else{
   let rem=water-amounts.reduce((a,b)=>a+(b||0),0),blanks=amounts.filter(x=>x===null).length;
   if(blanks){if(rem<=0)throw Error('부분 물량 합계 확인');let d=distribute(rem,blanks);amounts=amounts.map(x=>x===null?d.shift():x)}
   else if(Math.abs(rem)>1e-7)throw Error('회차 물량 합계와 총 물량이 다릅니다.');
  }
  if(amounts.some(x=>x<=0))throw Error('푸어 물량 확인');
  let temps=Array.from({length:n},(_,i)=>Array.isArray(r.temperatures)&&r.temperatures[i]!=null?positive(r.temperatures[i],'온도'):null);
  return {dose,water,amounts,temps,times,finish};
 }
 function parse(input){
  if(typeof input!=='string'||input.length>12000)throw Error('공유 링크 길이를 확인하세요.');
  let t=input.trim(); // Android Share may contain a title and a URL on separate lines.
  if(!/^https:\/\//.test(t)||/\s/.test(t)){let matches=t.match(/https:\/\/[^\s]+/g)||[];if(matches.length!==1)throw Error('추출 도우미 공유 링크를 붙여넣으세요.');t=matches[0]}
  let u;try{u=new URL(t)}catch{throw Error('공유 링크가 올바르지 않습니다.')}
  if(u.protocol!=='https:'||!allowed.has(u.hostname)||u.username||u.password||u.port||!['','/','/index.html'].includes(u.pathname)||!u.hash.startsWith('#recipe='))throw Error('카페이유 추출 도우미 레시피 공유 링크만 지원합니다.');
  let r;try{r=JSON.parse(decodeURIComponent(u.hash.slice(8)))}catch{throw Error('공유 링크의 레시피 데이터가 올바르지 않습니다.')}
  if(!r||r.v!==1)throw Error('지원하지 않는 레시피 버전입니다.');sourcePlan(r);return r;
 }
 function convert(r,settings){
  const plan=sourcePlan(r),{dose,water,amounts,temps,times,finish}=plan;
  if(amounts.length>6)throw Error('xBloom은 현재 최대 6회까지만 지원합니다.');
  const ultra=r.profile==='ultra',adjustments=[];
  if(ultra){if(String(settings.missingTemp??'').trim()==='')throw Error('울트라 라이트 원본 96~98°C 대신 사용할 40~95°C 온도를 입력하세요.');integer(Number(settings.missingTemp),40,95,'변경 온도');adjustments.push('원본 96~98°C → xBloom '+Number(settings.missingTemp)+'°C (전체 회차)');}
  if(r.manual||['스위치 닫','밸브를 닫','스위치를 닫','스위치 3단','침지/투과','밸브 조작'].some(x=>String(r.memo||'').slice(0,300).includes(x)))throw Error('밸브 전환 등 수동 조작 레시피는 자동 변환하지 않습니다.');
  if([dose,water,...amounts].some(x=>Math.abs(x-Math.round(x))>1e-7))throw Error('소수 g/ml 단위는 현재 지원하지 않습니다.');
  let flow=Number(settings.flow);if(!Number.isFinite(flow)||flow<3||flow>3.5)throw Error('유량 3.0~3.5 ml/s');
  if(!['center','spiral','ring'].includes(settings.pattern))throw Error('푸어 패턴 확인');
  let pours=amounts.map((ml,i)=>{let temp=ultra?Number(settings.missingTemp):temps[i];if(temp===null){if(String(settings.missingTemp??'').trim()==='')throw Error('원본에 없는 온도 보완값을 입력하세요.');temp=Number(settings.missingTemp)}
   integer(temp,40,95,'온도');let gap=(times[i+1]??finish)-times[i],wait=gap-ml/flow;if(wait<-.00001)throw Error((i+1)+'차 원본 시간 간격이 유량 대비 부족합니다. 레시피를 수동 조정하세요.');
   let pause=Math.max(0,Math.floor(wait+.5));integer(pause,0,120,'대기');return {ml:Math.round(ml),temp,pause,pattern:settings.pattern}});
  const recipe={name:r.name.slice(0,70),dose:Math.round(dose),grind:integer(Number(settings.grind),1,80,'분쇄도'),rpm:integer(Number(settings.rpm),60,120,'RPM'),flow,pours};
  let result;try{result=Proto.valid(recipe)}catch(e){
   if(e.message!=='기기가 정확히 표현할 수 없는 비율입니다')throw e;
   // The machine encodes total as dose × a 0.1 ratio. Try only a one-ml
   // change to the last pour, visible in preview; never mutate the source.
   for(const delta of [-1,1]){
    let last=pours.length-1,ml=pours[last].ml+delta,gap=finish-times[last],wait=gap-ml/flow;
    if(ml<1||ml>200||wait<0)continue;
    let adjusted=pours.map((p,i)=>i===last?{...p,ml,pause:Math.floor(wait+.5)}:p);
    try{result=Proto.valid({...recipe,pours:adjusted});adjustments.push('총 물량 '+water+' → '+result.total+'ml (기기 비율 단위, 마지막 회차 '+pours[last].ml+' → '+ml+'ml)');break}catch{}
   }
   if(!result)throw e;
  }
  return {...result,adjustments};
 }
 return {parse,convert,sourcePlan};
})();
if(typeof module!=='undefined')module.exports=BrewImport;
