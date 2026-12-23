import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import {voice} from './voice.js';
const $=id=>document.getElementById(id),socket=io(),vc=voice(socket);
const W={scar:{n:'SCAR',gap:150,mag:30},shotgun:{n:'Shotgun',gap:800,mag:6},smg:{n:'SMG',gap:80,mag:35}};
const MAT={wood:['خشب',0xb07a3f,100],stone:['حجر',0x9a9a9a,200],metal:['حديد',0x6d8fa8,300]};
const PIECE={wall:'جدار',floor:'أرضية',ramp:'درج'};
let me,myId,code,weapon='scar',ammo={scar:30,shotgun:6,smg:35},res={wood:100,stone:60,metal:40},building=false,piece='wall',mat='wood';
let yaw=0,pitch=0,orient,firing=false,walking=false,scanning=false,last=0,reloading=false,hold,audio;
const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(70,1,.1,100);
const gl=new THREE.WebGLRenderer({canvas:$('c'),alpha:true,powerPreference:'high-performance'});
gl.setPixelRatio(Math.min(devicePixelRatio,1.5));
const resize=()=>{gl.setSize(innerWidth,innerHeight,false);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();};
addEventListener('resize',resize);resize();cam.position.y=1.6;
scene.add(new THREE.HemisphereLight(0xffffff,0x334466,2.5));
const walls=new Map(),players=new Map(),chests=new Map(),box=new THREE.BoxGeometry(1,1,1);
const mesh=(color,sx,sy,sz,extra={})=>{const m=new THREE.Mesh(box,new THREE.MeshLambertMaterial({color,...extra}));m.scale.set(sx,sy,sz);scene.add(m);return m;};
const drop=m=>{if(m){m.removeFromParent();m.traverse(o=>o.material?.dispose());}};
function shape(m,b){
  m.scale.set(3,b.type==='wall'?3:.2,b.type==='wall'?.2:b.type==='ramp'?4.24:3);
  m.position.set(b.x,b.type==='wall'?1.5:b.type==='ramp'?1.5:.05,b.z);
  m.rotation.set(b.type==='ramp'?Math.PI/4:0,b.r,0,'YXZ');
}
const ghost=mesh(0x37b6ff,1,1,1,{transparent:true,opacity:.35});ghost.visible=false;
function plan(){
  const r=Math.round(yaw/(Math.PI/2))*(Math.PI/2),f=[-Math.round(Math.sin(r)),-Math.round(Math.cos(r))],k=piece==='wall'?1.5:3;
  return{type:piece,mat,r,x:Math.round(me.x/3)*3+f[0]*k,z:Math.round(me.z/3)*3+f[1]*k};
}
function beep(freq,time=.08,vol=.15){
  if(!audio)return;const o=audio.createOscillator(),g=audio.createGain();
  o.type='sawtooth';o.frequency.value=freq;g.gain.setValueAtTime(vol,audio.currentTime);
  g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+time);
  o.connect(g).connect(audio.destination);o.start();o.stop(audio.currentTime+time);
}
const say=t=>{$('msg').textContent=t;clearTimeout(say.t);say.t=setTimeout(()=>$('msg').textContent='',2500);};
function hud(){
  if(!me)return;
  $('top').textContent=`👥 ${[...players.values()].filter(p=>p.hp>0).length+(me.hp>0)}  🪵${res.wood} 🧱${res.stone} ⚙️${res.metal}  #${code}`;
  $('shb').style.width=me.sh+'%';$('hpb').style.width=me.hp+'%';$('sht').textContent='🛡️ '+me.sh;$('hpt').textContent='❤️ '+me.hp;
  for(const s of $('slots').children){const k=s.dataset.w;s.className=k===weapon?'on':'';s.textContent=`${W[k].n} ${ammo[k]}`;guns[k].visible=k===weapon;}
  if(me.hp<=0)$('msg').textContent='تم إقصاؤك! روح لغرفة الرسبون';
}
scene.add(cam);
const rig=new THREE.Group();cam.add(rig);
const part=(parent,color,sx,sy,sz,x,y,z,rx=0)=>{const m=mesh(color,sx,sy,sz);m.position.set(x,y,z);m.rotation.x=rx;parent.add(m);return m;};
const guns={};
for(const [k,body,len] of [['scar',0xb59a62,.26],['shotgun',0x5a3a24,.34],['smg',0x333a48,.14]]){
  const G=guns[k]=new THREE.Group();rig.add(G);
  part(G,body,.05,.07,.24,0,0,0);part(G,0x15161a,.022,.022,len,0,.012,-.12-len/2);
  part(G,0x15161a,.03,.11,.05,0,-.08,-.04,.25);part(G,body,.04,.06,.12,0,-.015,.17,.1);
  part(G,0x15161a,.015,.035,.05,0,.052,-.02);
  part(G,0xc98d68,.06,.055,.065,.005,-.07,.07);part(G,0xc98d68,.065,.05,.07,-.012,-.045,-.13);
  part(G,0x27406b,.075,.075,.3,.07,-.14,.22,.45);part(G,0x27406b,.07,.07,.32,-.11,-.13,.02,.35).rotation.y=-.55;
}
const flash=new THREE.Mesh(new THREE.OctahedronGeometry(.05),new THREE.MeshBasicMaterial({color:0xffe27a}));flash.visible=false;rig.add(flash);
let kick=0,jx=0,jy=0;
function bang(dur,vol){
  if(!audio)return;const n=audio.sampleRate*dur,buf=audio.createBuffer(1,n,audio.sampleRate),d=buf.getChannelData(0);
  for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*(1-i/n)**3;
  const s=audio.createBufferSource(),gain=audio.createGain();s.buffer=buf;gain.gain.value=vol;s.connect(gain).connect(audio.destination);s.start();
}
function spark(at,color){
  for(let i=0;i<5;i++){const m=mesh(color,.06,.06,.06);m.position.copy(at).add(new THREE.Vector3().randomDirection().multiplyScalar(.2));setTimeout(()=>drop(m),160);}
}
function reload(){
  if(reloading||ammo[weapon]===W[weapon].mag)return;
  reloading=true;const w=weapon;say('إعادة تعبئة...');beep(200,.3);setTimeout(()=>beep(420,.08),1200);
  setTimeout(()=>{ammo[w]=W[w].mag;reloading=false;hud();},1500);
}
const ray=new THREE.Raycaster();
let ar=false,people=[],seen=0;
const frame=document.createElement('div');frame.style.cssText='position:fixed;border:3px solid #ff3040;border-radius:10px;pointer-events:none;display:none';$('hud').append(frame);
const load=src=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=no;document.head.append(s);});
async function detector(){
  try{
    say('جاري تحميل كاشف الأشخاص...');
    await load('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js');
    await load('https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js');
    const model=await window.cocoSsd.load({base:'lite_mobilenet_v2'}),v=$('v');
    say('الكاشف جاهز، صوّب على خصمك');
    const look=async()=>{
      try{if(v.videoWidth&&!document.hidden){people=(await model.detect(v)).filter(d=>d.class==='person'&&d.score>.5);seen=performance.now();}}catch{}
      setTimeout(look,120);
    };
    look();
  }catch{say('ما تحمّل كاشف الأشخاص، حدّث الصفحة');}
}
function aimed(){
  if(!ar||performance.now()-seen>600)return;
  const v=$('v'),cx=v.videoWidth/2,cy=v.videoHeight/2;
  return people.find(({bbox:[x,y,w,h]})=>cx>x+w*.1&&cx<x+w*.9&&cy>y&&cy<y+h);
}
function outline(){
  const v=$('v'),p=people[0];
  if(!p||performance.now()-seen>600){frame.style.display='none';return;}
  const k=Math.max(innerWidth/v.videoWidth,innerHeight/v.videoHeight),[x,y,w,h]=p.bbox;
  Object.assign(frame.style,{display:'block',left:(innerWidth-v.videoWidth*k)/2+x*k+'px',top:(innerHeight-v.videoHeight*k)/2+y*k+'px',width:w*k+'px',height:h*k+'px'});
}
function fire(){
  if(!me||me.hp<=0||reloading||performance.now()-last<W[weapon].gap)return;
  last=performance.now();
  if(building){const b=plan();if(res[b.mat]>=10)socket.emit('build',b);else say('المواد خلصت');firing=false;return;}
  if(!ammo[weapon])return reload();
  ammo[weapon]--;bang(weapon==='shotgun'?.45:.18,weapon==='smg'?.3:.55);kick=weapon==='shotgun'?1.8:1;pitch+=.012;navigator.vibrate?.(30);
  flash.position.set(0,.012,weapon==='shotgun'?-.5:weapon==='smg'?-.29:-.41);flash.visible=true;setTimeout(()=>flash.visible=false,50);
  ray.setFromCamera({x:0,y:0},cam);ray.far=weapon==='shotgun'?15:60;
  scene.updateMatrixWorld();
  const hit=ray.intersectObjects([...walls.values(),...(ar?[]:[...players.values()].filter(p=>p.hp>0).map(p=>p.mesh))])[0];
  const alive=[...players].filter(([,p])=>p.hp>0);
  const person=!hit?.object.userData.key&&aimed()&&alive.length===1?alive[0][0]:undefined;
  const target=person||hit?.object.userData.id;
  if(hit)spark(hit.point,0xffc83d);
  if(target){$('x').style.color='#f33';setTimeout(()=>$('x').style.color='',150);say('إصابة!');}
  socket.emit('shot',{weapon,target,wall:hit?.object.userData.key});
  const end=hit?hit.point:ray.ray.at(30,new THREE.Vector3());
  const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([flash.getWorldPosition(new THREE.Vector3()),end]),new THREE.LineBasicMaterial({color:0xffd76a}));
  scene.add(line);setTimeout(()=>{drop(line);line.geometry.dispose();},60);
  if(!ammo[weapon])reload();hud();
}
function addWall(w){
  let m=walls.get(w.key);
  if(w.hp<=0){drop(m);walls.delete(w.key);beep(50,.3);return;}
  if(!m){m=mesh(MAT[w.mat][1],1,1,1,{transparent:true});shape(m,w);m.userData.key=w.key;walls.set(w.key,m);}
  else{const x=m.position.x;m.position.x+=.12;setTimeout(()=>m.position.x=x,70);}
  m.material.opacity=.4+.6*w.hp/MAT[w.mat][2];
}
socket.on('wall',addWall);
socket.on('spent',m=>{res[m]-=10;hud();});
socket.on('players',list=>{
  for(const p of list){
    if(p.id===myId){if(me.hp<=0&&p.hp>0){say('رجعت للحياة!');scanning=false;}if(p.hp+p.sh<me.hp+me.sh){$('hurt').style.opacity=1;setTimeout(()=>$('hurt').style.opacity=0,250);navigator.vibrate?.(120);}Object.assign(me,{hp:p.hp,sh:p.sh});continue;}
    let o=players.get(p.id);
    if(!o){const man=new THREE.Group();scene.add(man);for(const [c,sx,sy,sz,x,y] of [[0xd9364a,.55,.65,.3,0,1.15],[0xc98d68,.3,.3,.3,0,1.65],[0x222a40,.22,.8,.25,-.15,.42],[0x222a40,.22,.8,.25,.15,.42],[0xd9364a,.15,.65,.18,-.37,1.15],[0xd9364a,.15,.65,.18,.37,1.15]])part(man,c,sx,sy,sz,x,y,0).userData.id=p.id;o={mesh:man};players.set(p.id,o);o.mesh.position.set(p.x,0,p.z);}
    o.hp=p.hp;o.mesh.visible=!ar&&p.hp>0;
  }
  hud();
});
socket.on('moved',p=>players.get(p.id)?.mesh.position.set(p.x,0,p.z));
socket.on('left',id=>{drop(players.get(id)?.mesh);players.delete(id);hud();});
socket.on('opened',id=>{drop(chests.get(id));chests.delete(id);beep(600,.4);});
socket.on('loot',w=>{weapon=w;ammo[w]=W[w].mag;for(const m in res)res[m]+=30;say('حصلت '+W[w].n+' ودرع ومواد');hud();});
socket.on('feed',t=>$('feed').textContent=t);
socket.on('host',()=>$('revive').hidden=$('qr').hidden=false);
socket.on('disconnect',()=>{say('انقطع الاتصال، جاري إعادة التحميل');setTimeout(()=>location.reload(),2500);});
const q=new THREE.Quaternion(),e=new THREE.Euler(),fix=new THREE.Quaternion(-Math.SQRT1_2,0,0,Math.SQRT1_2),Z=new THREE.Vector3(0,0,1),Y=new THREE.Vector3(0,1,0);
async function start(create){
  $('err').textContent='';
  if(!create&&!$('code').value.trim())return $('err').textContent='اكتب كود الغرفة';
  audio??=new (window.AudioContext||window.webkitAudioContext)();
  try{
    const D=window.DeviceOrientationEvent;
    if(!D?.requestPermission||await D.requestPermission()==='granted')
      addEventListener('deviceorientation',o=>{if(o.alpha!==null)orient=o;});
  }catch{}
  try{$('v').srcObject=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});ar=true;}
  catch{scene.background=new THREE.Color(0x101a33);if(!scene.getObjectByName('grid')){const g=new THREE.GridHelper(60,20,0xffc83d,0x37b6ff);g.name='grid';scene.add(g);}}
  const mic=await vc.init();
  socket.emit('join',{code:create?'':$('code').value.trim(),name:$('name').value},r=>{
    if(r.error)return $('err').textContent=r.error;
    ({code,me}=r);myId=r.id;
    r.walls.forEach(addWall);
    for(const c of r.chests)if(!c.open){const m=mesh(0xffc83d,.9,.6,.6,{emissive:0x805500});m.position.set(c.x,.3,c.z);chests.set(c.id,m);const beam=mesh(0xffd76a,.15,8,.2,{transparent:true,opacity:.25,emissive:0xffc83d});beam.position.set(0,4,0);m.add(beam);part(m,0x8a5a12,1.06,.25,1.06,0,.55,0);m.userData.chest=c.id;}
    $('menu').hidden=true;if(ar)detector();$('hud').hidden=false;$('revive').hidden=$('qr').hidden=!r.host;
    r.peers.forEach(vc.call);
    if(!mic)say('المايك غير مسموح، بتسمع فقط');
    hud();
  });
}
$('create').onclick=()=>start(true);$('join').onclick=()=>start(false);
const press=(id,down,up)=>{$(id).onpointerdown=down;if(up)$(id).onpointerup=$(id).onpointercancel=$(id).onpointerleave=up;};
press('fire',()=>{firing=true;fire();},()=>firing=false);
const stick=$('stick'),move=p=>{const r=stick.getBoundingClientRect();let x=(p.clientX-r.left-60)/45,y=(p.clientY-r.top-60)/45;const l=Math.max(1,Math.hypot(x,y));jx=x/l;jy=y/l;$('knob').style.translate=`${jx*36}px ${jy*36}px`;};
stick.onpointerdown=p=>{stick.setPointerCapture(p.pointerId);move(p);};
stick.onpointermove=p=>{if(stick.hasPointerCapture(p.pointerId))move(p);};
stick.onpointerup=stick.onpointercancel=()=>{jx=jy=0;$('knob').style.translate='';};
press('open',()=>{
  const near=[...chests].find(([,m])=>Math.hypot(m.position.x-me.x,m.position.z-me.z)<3);
  if(!near)return say('ما فيه صندوق قريب');
  say('جاري الفتح...');hold=setTimeout(()=>socket.emit('open',near[0]),1000);
},()=>clearTimeout(hold));
$('reload').onclick=reload;
for(const s of $('slots').children)s.onclick=()=>{weapon=s.dataset.w;hud();};
const cycle=(o,v)=>{const k=Object.keys(o);return k[(k.indexOf(v)+1)%k.length];};
$('mode').onclick=()=>{building=!building;$('mode').textContent=building?'⚔️ قتال':'🔨 بناء';$('fire').textContent=building?'🧱':'🔫';rig.visible=!building;};
$('piece').onclick=()=>{piece=cycle(PIECE,piece);$('piece').textContent=PIECE[piece];};
$('mat').onclick=()=>{mat=cycle(MAT,mat);$('mat').textContent=MAT[mat][0];};
$('mic').onclick=()=>$('mic').textContent=vc.toggle()?'🎙️✔':'🎙️✖';
$('revive').onclick=()=>socket.emit('hostRevive');
$('qr').onclick=()=>open('/qr/'+code,'_blank');
const snap=document.createElement('canvas'),ctx=snap.getContext('2d',{willReadFrequently:true});
$('scan').onclick=()=>{if(!$('v').srcObject||!window.jsQR)return say('المسح يحتاج كاميرا، اطلب من المضيف يحييك');scanning=true;say('وجّه الكاميرا على الرمز');};
setInterval(()=>{
  const v=$('v');if(!scanning||!v.videoWidth)return;
  snap.width=480;snap.height=480*v.videoHeight/v.videoWidth;ctx.drawImage(v,0,0,snap.width,snap.height);
  const found=window.jsQR(ctx.getImageData(0,0,snap.width,snap.height).data,snap.width,snap.height);
  if(found)socket.emit('qr',found.data);
},300);
let drag;
$('c').onpointerdown=p=>drag=p;
addEventListener('pointerup',()=>drag=null);
$('c').onpointermove=p=>{if(!drag)return;yaw-=(p.clientX-drag.clientX)*.005;pitch=Math.max(-1.3,Math.min(1.3,pitch-(p.clientY-drag.clientY)*.005));drag=p;};
const keys={};
addEventListener('keydown',k=>{keys[k.code]=true;if(k.code==='Space'&&me){k.preventDefault();fire();}});
addEventListener('keyup',k=>keys[k.code]=false);
let prev=0,sent=0;const dir=new THREE.Vector3();
gl.setAnimationLoop(t=>{
  const dt=Math.min((t-prev)/1000,.05);prev=t;
  let heading=yaw;
  if(orient){
    const rad=THREE.MathUtils.degToRad;
    e.set(rad(orient.beta),rad(orient.alpha),-rad(orient.gamma),'YXZ');
    cam.quaternion.setFromEuler(e).multiply(fix).multiply(q.setFromAxisAngle(Z,-rad(screen.orientation?.angle||0)));
    cam.quaternion.premultiply(q.setFromAxisAngle(Y,yaw));
    cam.getWorldDirection(dir);heading=Math.atan2(-dir.x,-dir.z);
  }else cam.rotation.set(pitch,yaw,0,'YXZ');
  if(me){
    const fw=keys.KeyW?1:-jy,side=jx;
    if((fw||side)&&me.hp>0){
      me.x+=(-Math.sin(heading)*fw+Math.cos(heading)*side)*3*dt;me.z+=(-Math.cos(heading)*fw-Math.sin(heading)*side)*3*dt;
      if(t-sent>100){socket.emit('move',{x:me.x,z:me.z});sent=t;}
    }
    kick*=.82;
    const bob=fw||side?Math.sin(t*.012)*.008:Math.sin(t*.002)*.003;
    rig.position.set(.09,-.19+bob-(reloading?.12:0),-.48+kick*.06);rig.rotation.set(kick*.14+(reloading?-.7:0),.04,0);
    cam.position.set(me.x,1.6,me.z);
    if(firing&&!building)fire();
    ghost.visible=building&&me.hp>0;
    if(ghost.visible){const o=yaw;yaw=heading;shape(ghost,plan());yaw=o;}
  }
  outline();gl.render(scene,cam);
});
addEventListener('pagehide',()=>{$('v').srcObject?.getTracks().forEach(t=>t.stop());gl.setAnimationLoop(null);socket.disconnect();});
addEventListener('pageshow',p=>p.persisted&&location.reload());
