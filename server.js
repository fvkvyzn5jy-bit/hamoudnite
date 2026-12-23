import express from 'express';
import {createServer} from 'http';
import {Server} from 'socket.io';
import QR from 'qrcode';
const app=express(),http=createServer(app),io=new Server(http),rooms=new Map();
for(const f of ['index.html','game.js','voice.js'])app.get(f==='index.html'?'/':'/'+f,(q,r)=>r.sendFile(process.cwd()+'/'+f));
app.get('/qr/:code',async(q,r)=>r.type('png').send(await QR.toBuffer('HAMOUD:'+q.params.code.toUpperCase(),{width:600})));
const DMG={scar:30,shotgun:70,smg:15},GAP={scar:150,shotgun:800,smg:80},HP={wood:100,stone:200,metal:300};
const rnd=()=>Math.round(Math.random()*30-15);
io.on('connection',s=>{
  let room,me,last=0;
  const all=(e,d)=>io.to(room.code).emit(e,d);
  const stats=()=>all('players',Object.values(room.players));
  s.on('join',({code,name},cb)=>{
    if(room||typeof cb!=='function')return;
    code=String(code||'').toUpperCase().slice(0,6);
    if(!code){
      do code=Math.random().toString(36).slice(2,7).toUpperCase();while(rooms.has(code));
      rooms.set(code,{code,host:s.id,players:{},walls:{},chests:[0,1,2,3,4,5].map(id=>({id,x:rnd(),z:rnd(),open:false}))});
    }
    const r=rooms.get(code);
    if(!r||Object.keys(r.players).length>=8)return cb({error:'الغرفة غير موجودة أو ممتلئة'});
    room=r;s.join(code);
    me=r.players[s.id]={id:s.id,name:String(name||'لاعب').slice(0,14),hp:100,sh:0,x:rnd()/3,z:rnd()/3,kills:0};
    cb({code,id:s.id,host:r.host===s.id,me,walls:Object.values(r.walls),chests:r.chests,peers:Object.keys(r.players).filter(i=>i!==s.id)});
    stats();
  });
  s.on('move',p=>{if(me&&me.hp>0&&Number.isFinite(p?.x)&&Number.isFinite(p?.z)){me.x=p.x;me.z=p.z;s.to(room.code).emit('moved',{id:s.id,x:p.x,z:p.z});}});
  s.on('shot',({weapon,target,wall}={})=>{
    if(!me||me.hp<=0||!Object.hasOwn(DMG,weapon)||Date.now()-last<GAP[weapon]*.8)return;
    last=Date.now();
    const d=DMG[weapon],w=Object.hasOwn(room.walls,wall)&&room.walls[wall],t=Object.hasOwn(room.players,target)&&room.players[target];
    if(w){w.hp-=d;if(w.hp<=0)delete room.walls[wall];all('wall',w);}
    else if(t&&t!==me&&t.hp>0){
      const a=Math.min(t.sh,d);t.sh-=a;t.hp=Math.max(0,t.hp-(d-a));
      if(!t.hp){me.kills++;all('feed',`${me.name} أقصى ${t.name}`);}
      stats();
    }
  });
  s.on('build',b=>{
    if(!me||me.hp<=0||!Object.hasOwn(HP,b?.mat)||!['wall','floor','ramp'].includes(b.type)||![b.x,b.z,b.r].every(Number.isFinite))return;
    const key=[b.type,b.x,b.z,b.r].join('_');
    if(room.walls[key]||Object.keys(room.walls).length>=200)return;
    all('wall',room.walls[key]={key,type:b.type,x:b.x,z:b.z,r:b.r,mat:b.mat,hp:HP[b.mat]});
    s.emit('spent',b.mat);
  });
  s.on('open',id=>{
    const c=room?.chests[id];
    if(!c||c.open||me.hp<=0||Math.hypot(c.x-me.x,c.z-me.z)>3.5)return;
    c.open=true;me.sh=Math.min(100,me.sh+50);me.hp=Math.min(100,me.hp+25);
    all('opened',id);
    s.emit('loot',['scar','shotgun','smg'][Math.floor(Math.random()*3)]);
    stats();
  });
  const revive=p=>{if(p&&p.hp<=0){p.hp=100;p.sh=0;stats();}};
  s.on('qr',text=>{if(me&&text==='HAMOUD:'+room.code)revive(me);});
  s.on('hostRevive',()=>{if(room?.host===s.id)Object.values(room.players).forEach(revive);});
  s.on('signal',({to,data}={})=>{if(room&&Object.hasOwn(room.players,to))io.to(to).emit('signal',{from:s.id,data});});
  s.on('disconnect',()=>{
    if(!room)return;
    delete room.players[s.id];all('left',s.id);
    if(room.host===s.id)room.host=Object.keys(room.players)[0];
    if(!room.host)rooms.delete(room.code);else{io.to(room.host).emit('host');stats();}
  });
});
http.listen(process.env.SERVER_PORT||process.env.PORT||3000,()=>console.log('حمودنايت شغالة'));
