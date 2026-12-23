// Standalone xBloom control; no network access, no auto brew on reconnect.
const Bloom=(()=>{
 const P=Proto,service='0000e0ff-3c17-d293-8e48-14fe2e4da212',cmd='0000ffe1-0000-1000-8000-00805f9b34fb',notif='0000ffe2-0000-1000-8000-00805f9b34fb';
 const IDLE=[1,10,36,65],ARM=[30,31],ACTIVE=[16,34,35,59],DIRECT=[2,3],FAULT=[12,15];
 const recipes={
 '1:15 기본 (15g / 225ml)':{name:'1:15 기본',dose:15,grind:70,rpm:120,flow:3,pours:[[40,92,5],[120,92,5],[65,85,5]].map(([ml,temp,pause])=>({ml,temp,pause,pattern:'spiral'}))},
 '4:6 (20g / 300ml)':{name:'4:6 레시피',dose:20,grind:63,rpm:120,flow:3,pours:[[50,95,10],[70,93,12],[60,93,12],[60,89,12],[60,88,20]].map(([ml,temp,pause])=>({ml,temp,pause,pattern:'spiral'}))},
 'V60 01 · 4:6 (사진 · 20g/300ml)':{name:'V60 01 · 4:6 (xBloom 변환)',dose:20,grind:63,rpm:120,flow:3.5,pours:[35,30,30,20,0].map(pause=>({ml:60,temp:93,pause,pattern:'spiral'}))}
 };
 const imported=Object.create(null);
 try{let saved=JSON.parse(localStorage.getItem('bloom-imported-recipes')||'{}');for(let [k,r] of Object.entries(saved).slice(0,40)){if(k.startsWith('가져온 · ')){imported[k]=P.valid(r);recipes[k]=imported[k]}}}catch{}
 const clone=r=>JSON.parse(JSON.stringify(r)),native=false,now=()=>Date.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const slots=[0,1].map(i=>{let recipe=P.valid(recipes[Object.keys(recipes)[0]]);try{let r=JSON.parse(localStorage.getItem('bloom-recipe-'+i));if(r)recipe=P.valid(r)}catch{}return{i,recipe,connected:false,connecting:false,busy:false,op:'',mode:'',label:'',state:null,seq:0,lastState:0,lastWeight:0,weightGap:false,uncertain:false,stopPending:false,stopBase:0,stopAt:0,probes:0,initialProbes:0,lastProbe:0,operatorAt:0,operatorSeq:0,stopSent:false,rxFrames:0,rxState:0,rxWeight:0,rxAck:0,early:[],message:'블루투스 연결 대기',water:null,coffee:null,loaded:null,armedAt:0,gen:0,cancel:false,device:null,writer:null,checking:false}});
 let redrawPending=false;const change=()=>{if(redrawPending)return;redrawPending=true;setTimeout(()=>{redrawPending=false;if(typeof window!=='undefined')window.dispatchEvent(new Event('bloomchange'))},100)};
 const freshWeight=s=>s.connected&&s.lastWeight&&now()-s.lastWeight<3000;
 const liveWeight=s=>freshWeight(s)&&!s.weightGap;
 const operatorIdle=s=>s.state===null&&s.operatorAt&&s.operatorSeq===s.seq&&now()-s.operatorAt<60000&&liveWeight(s)&&!s.uncertain&&!s.stopPending;
 const realIdle=s=>s.connected&&IDLE.includes(s.state)&&!s.uncertain&&!s.stopPending&&s.lastState&&((now()-s.lastState<30000)||(s.lastWeight&&now()-s.lastWeight<3000&&!s.weightGap));
 const idle=s=>(realIdle(s)||operatorIdle(s))&&!s.busy&&!s.op&&!s.checking;
 const canVerify=s=>s.connected&&!s.busy&&!s.op&&!s.checking&&s.state===null&&freshWeight(s)&&!operatorIdle(s)&&(!s.uncertain||s.stopPending&&s.stopSent);
 function confirmIdle(i){let s=slots[i];if(!canVerify(s))throw Error('실시간 수신과 기기 상태를 확인하세요.');s.operatorAt=now();s.operatorSeq=s.seq;s.weightGap=false;s.stopPending=false;s.uncertain=false;s.stopSent=false;s.mode='';s.message='직접 확인된 대기 · 60초간 조작 가능';change()}

 const canStop=s=>s.connected&&!!(s.op||s.uncertain||s.stopPending||ACTIVE.includes(s.state)||ARM.includes(s.state)||DIRECT.includes(s.state));
 const canStart=s=>s.connected&&!s.busy&&!s.op&&!s.uncertain&&ARM.includes(s.state)&&s.armedAt&&now()-s.armedAt<120000;
 function snapshot(){return{armed_seconds:1,presets:Object.keys(recipes),machines:slots.map(s=>({connected:s.connected,connecting:s.connecting,busy:s.busy,checking:s.checking,idle:idle(s),can_stop:canStop(s),can_start:!!canStart(s),stop_pending:s.stopPending,uncertain:s.uncertain,can_verify:!!canVerify(s),operator_idle:!!operatorIdle(s),rx_frames:s.rxFrames,rx_state:s.rxState,rx_weight:s.rxWeight,rx_ack:s.rxAck,label:s.label,state:operatorIdle(s)?'직접 확인된 대기':P.statusNames[s.state]||'상태 미확인',status_note:s.stopPending?'정지 확인 중':s.op?s.op:operatorIdle(s)?'직접 확인된 대기':P.statusNames[s.state]||(liveWeight(s)?'실측 수신 · 대기 신호 미수신':'상태 미확인'),message:s.message,recipe:s.recipe,loaded_recipe:s.loaded,armed_name:s.loaded?.name||'',loaded_total:s.loaded?.total||0,water:s.water,coffee:s.coffee}))}}
 function setRecipe(i,r){let s=slots[i];if(s.busy||canStop(s))throw Error('기기를 정지한 후 적용하세요');s.recipe=P.valid(r);try{localStorage.setItem('bloom-recipe-'+i,JSON.stringify(s.recipe))}catch{}s.message='레시피 적용 완료';change()}
 function saveImported(i,r){
  let data=P.valid(r);let slot=slots[i];if(slot.busy||canStop(slot))throw Error('기기를 정지한 후 적용하세요');
  let base='가져온 · '+data.name,key=base,n=2;while(imported[key]&&JSON.stringify(imported[key])!==JSON.stringify(data))key=base+' ('+(n++)+')';
  if(!imported[key]&&Object.keys(imported).length>=40)throw Error('저장 레시피 40개 한도입니다.');
  let next={...imported,[key]:data};try{localStorage.setItem('bloom-imported-recipes',JSON.stringify(next))}catch(e){throw Error('레시피 저장 공간을 확인하세요.')}imported[key]=data;recipes[key]=data;setRecipe(i,data)
  slots[i].message='추출 도우미 레시피 적용 및 저장';change();return key;
 }
 function apply(i,key){if(!recipes[key])throw Error('레시피를 선택하세요');setRecipe(i,clone(recipes[key]))}
 function stopBase(s){s.stopPending=true;s.stopSent=false;s.operatorAt=0;s.uncertain=true;s.stopBase=s.seq;s.stopAt=now();s.probes=0;s.lastProbe=0;s.armedAt=0;change()}
 function finishStop(s){if(s.stopPending&&s.seq>s.stopBase&&IDLE.includes(s.state)){s.stopPending=false;s.uncertain=false;s.stopSent=false;s.mode='';s.message='정지 확인 완료 · 다음 기능 사용 가능'}else if(s.stopPending)s.message='정지 명령 전송 · 실제 대기 상태 확인 중';change()}
 function notify(i,hex){let s=slots[i];if(s.connecting&&!s.connected){if(s.early.length<64)s.early.push(hex);return}if(!s.connected)return;let e=P.parse(typeof hex==='string'?P.unhex(hex):hex);s.rxFrames++;if(e.type===0x56)s.rxAck++;if(e.state!==undefined){s.rxState++;s.operatorAt=0;s.seq++;s.state=e.state;s.lastState=now();s.weightGap=false;if(!ARM.includes(e.state))s.armedAt=0;if(FAULT.includes(e.state)&&s.op)s.cancel=true;if(IDLE.includes(e.state)&&!s.op&&!s.busy){if(s.stopPending)finishStop(s);else{s.uncertain=false;s.message=P.statusNames[s.state]}}}
 for(let k of ['water','coffee'])if(typeof e[k]==='number'){if(s.lastWeight&&now()-s.lastWeight>5000)s.weightGap=true;s.lastWeight=now();s.rxWeight++;s[k]=e[k]}
 }
 let requests=new Map(),reqId=0;
 function nativeEvent(i,type,value){let s=slots[i];if(type==='ready'){s.connected=true;s.connecting=false;s.label=value;s.message='연결됨 · 상태 확인';s.gen++;s.state=null;s.seq=0;s.lastState=0;s.lastWeight=0;s.weightGap=false;s.initialProbes=0;s.operatorAt=0;s.rxFrames=s.rxState=s.rxWeight=s.rxAck=0;s.uncertain=false;s.stopPending=false;s.stopSent=false;let early=s.early.splice(0);early.forEach(x=>notify(i,x));connectSession(s)}
 else if(type==='disconnected'||type==='error'){s.gen++;s.connected=false;s.connecting=false;s.early=[];s.operatorAt=0;s.busy=false;s.op='';s.uncertain=true;s.state=null;s.armedAt=0;s.loaded=null;s.message=value||'연결 끊김 · 머신에서 직접 정지';for(let [id,r] of requests)if(r.i===i){r.reject(Error(s.message));requests.delete(id)}change()}
 else if(type==='notify')notify(i,value);
 else if(type==='write'){let [id,ok]=value.split(':');let r=requests.get(+id);if(r){requests.delete(+id);ok==='ok'?r.resolve():r.reject(Error('BLE 전송 실패'))}}
 change()}
 globalThis.bloomNativeEvent=nativeEvent;
 async function write(s,a){let gen=s.gen;if(!s.connected)throw Error('블루투스 미연결');if(native){let id=++reqId;await new Promise((resolve,reject)=>{let t=setTimeout(()=>{requests.delete(id);reject(Error('BLE 전송 응답 없음'))},3500);requests.set(id,{i:s.i,resolve:()=>{clearTimeout(t);resolve()},reject:e=>{clearTimeout(t);reject(e)}});AndroidBloom.write(s.i,P.hex(a),id)})}else{if(!s.writer)throw Error('기기 미연결');try{await Promise.race([s.writer.writeValueWithoutResponse(Uint8Array.from(a)),sleep(3500).then(()=>{throw Error('BLE 응답 없음')})])}catch(e){try{s.device?.gatt?.disconnect()}catch{}throw e}}if(gen!==s.gen)throw Error('연결 변경')}
 async function connectSession(s){s.busy=true;try{await sleep(300);if(![...ACTIVE,...ARM,...DIRECT,...FAULT].includes(s.state)&&!realIdle(s)){await write(s,P.session());await sleep(500)}if(!realIdle(s))await write(s,P.query());s.lastProbe=now();s.initialProbes=1;s.message=realIdle(s)?'기기 대기 상태 확인 완료':'연결됨 · 실제 상태 자동 확인 중'}catch(e){s.message=e.message}finally{s.busy=false;change()}}
 async function toggle(i){let s=slots[i];if(s.busy||canStop(s))throw Error('먼저 실제 기기를 정지하세요');if(s.connected){if(native)AndroidBloom.disconnect(i);else s.device.gatt.disconnect();return}
 if(s.connecting)return;s.early=[];s.connecting=true;change();
 if(native){AndroidBloom.scan(i);return}
 try{if(!navigator.bluetooth)throw Error('안드로이드 Chrome 또는 설치형 앱에서 사용하세요.');let dev=await navigator.bluetooth.requestDevice({filters:[{namePrefix:'XBLOOM'},{namePrefix:'xBloom'},{services:[service]}],optionalServices:[service]});if(slots.some(x=>x.i!==i&&x.device?.id===dev.id&&x.connected))throw Error('다른 호기에 연결된 머신입니다');s.device=dev;dev.addEventListener('gattserverdisconnected',()=>nativeEvent(i,'disconnected','연결 끊김 · 머신에서 직접 정지'),{once:true});let server=await dev.gatt.connect(),svc=await server.getPrimaryService(service);s.writer=await svc.getCharacteristic(cmd);let nc=await svc.getCharacteristic(notif);nc.addEventListener('characteristicvaluechanged',e=>notify(i,[...new Uint8Array(e.target.value.buffer,e.target.value.byteOffset,e.target.value.byteLength)]));await nc.startNotifications();nativeEvent(i,'ready',dev.name||'xBloom Studio')}catch(e){try{s.device?.gatt?.disconnect()}catch{}s.connecting=false;s.message=e.message;change();throw e}}
 async function waitFor(s,test,ms){let end=now()+ms;while(now()<end){if(test())return true;if(!s.connected||s.cancel||((typeof document!=='undefined')&&document.hidden))return false;await sleep(80)}return false}
 async function checked(s,f){if(s.cancel||!s.connected||FAULT.includes(s.state)||((typeof document!=='undefined')&&document.hidden))throw Error('실행 중단');await write(s,f)}
 async function stopFrames(s,frames){stopBase(s);try{for(let f of frames){await write(s,f);await sleep(300)}s.stopSent=true}catch(e){s.message='정지 명령 확인 실패 · 기기에서 직접 정지';return}finally{finishStop(s)}}
 async function brew(s,kind){let prepared=kind==='start';if(prepared?!canStart(s):!idle(s))throw Error('실제 대기/레시피 수신 확인 후 실행하세요');s.operatorAt=0;s.busy=true;s.op=kind==='brew_only'?'분쇄 생략 준비':'레시피 전송 중';s.mode='recipe';s.cancel=false;change();let g=s.gen;
 try{if(!prepared){let {recipe,frames}=P.load(s.recipe,kind==='brew_only');s.loaded=null;s.water=null;s.coffee=null;s.armedAt=0;let base;
 for(let n=0;n<frames.length;n++){if(ACTIVE.includes(s.state)||DIRECT.includes(s.state))throw Error('기기가 동작 중');if(n===frames.length-1)base=s.seq;await checked(s,frames[n]);await sleep(n===1?2000:n===0?500:400)}
 if(!await waitFor(s,()=>s.seq>base&&ARM.includes(s.state),8000)||s.cancel)throw Error('레시피 수신 확인 실패 또는 취소');s.loaded=recipe;s.armedAt=now();s.message='수신 확인 완료';if(kind==='send')return}
 if(!ARM.includes(s.state)||s.cancel||s.gen!==g)throw Error('준비 상태가 변경되었습니다');s.op='추출 시작';s.armedAt=0;let base=s.seq;await checked(s,P.commit());if(!await waitFor(s,()=>s.seq>base&&[...ACTIVE,...IDLE,...FAULT].includes(s.state),8000)||s.cancel)throw Error('추출 응답 미확인 또는 취소');s.message=P.statusNames[s.state]||'기기 응답 수신'
 }catch(e){s.message=e.message;if(s.gen===g&&s.connected)await stopFrames(s,[P.cancel()])}finally{if(s.gen===g){s.busy=false;s.op='';if(s.stopPending)finishStop(s);change()}}}
 async function manual(s,kind,p){if(!idle(s))throw Error('실제 대기 상태 확인 후 실행하세요');let plan=kind==='grinder'?P.grinder(p):P.pour(p);s.operatorAt=0;s.busy=true;s.op=kind==='grinder'?'그라인더':'수동 추출';s.mode=kind;s.cancel=false;s.loaded=null;let g=s.gen;change();try{for(let f of plan.prepare){await checked(s,f);await sleep(800)}await checked(s,plan.start);s.message='동작 명령 전송 · 기기 확인';change();await waitFor(s,()=>false,plan.ms)}catch(e){s.message=e.message}finally{if(s.connected&&s.gen===g){await stopFrames(s,plan.end);s.busy=false;s.op='';if(s.stopPending)finishStop(s);change()}}}
 async function action(i,a,p={}){let s=slots[i];if(a==='stop'){if(!canStop(s))return;if(s.op){s.cancel=true;s.message='정지 요청 중';change();return}if(s.busy)return;s.busy=true;let frames=s.mode==='grinder'?P.grinder({grind:50,rpm:80,seconds:5}).end:s.mode==='pour'?P.pour({ml:10,temp:90,flow:3,pattern:'center'}).end:DIRECT.includes(s.state)?[...P.grinder({grind:50,rpm:80,seconds:5}).end,...P.pour({ml:10,temp:90,flow:3,pattern:'center'}).end]:[P.cancel()];try{await stopFrames(s,frames)}finally{s.busy=false;change()}return}
 if(a==='status'){await probe(s);return}
 if(a==='tare'){if(!idle(s))throw Error('대기 상태에서 영점을 잡으세요');s.busy=true;try{await write(s,P.tare());s.message='영점 요청 · 실제 무게 수신 대기'}finally{s.busy=false;change()}return}
 if(['send','send_start','brew_only','start'].includes(a))await brew(s,a);else if(['grinder','pour'].includes(a))await manual(s,a,p)}
 async function probe(s){if(!s.connected||s.busy||s.op||s.checking||ARM.includes(s.state)&&!s.uncertain)return;s.checking=true;s.lastProbe=now();try{if(s.stopPending){s.probes++;if(s.probes===2&&!( [...ACTIVE,...DIRECT].includes(s.state)&&s.lastState>s.stopAt)){await write(s,P.session());await sleep(500)}}else if(s.state===null||s.state===29){s.initialProbes++;if(s.initialProbes===3&&!operatorIdle(s)){await write(s,P.session());await sleep(500)}}if(s.stopPending||!realIdle(s)&&!operatorIdle(s))await write(s,P.query())}catch(e){s.message='상태 확인 실패 · 기기에서 확인'}finally{s.checking=false;change()}}
 function tick(){for(let s of slots){if(s.lastWeight&&now()-s.lastWeight>5000)s.weightGap=true;if(s.connected&&!s.busy&&!s.op&&!s.checking&&(s.stopPending||!realIdle(s)&&!operatorIdle(s))&&now()-s.lastProbe>(s.stopPending||s.state===null||s.state===29?2500:30000))probe(s)}}
 function init(){change()}
 return{slots,snapshot,init,toggle,action,apply,setRecipe,saveImported,tick,notify,nativeEvent,realIdle,confirmIdle}
})();
