export function voice(socket){
  const peers=new Map();let stream;
  const make=id=>{
    const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]}),audio=new Audio();
    pc.onicecandidate=e=>e.candidate&&socket.emit('signal',{to:id,data:{ice:e.candidate}});
    pc.ontrack=e=>{audio.srcObject=e.streams[0]||new MediaStream([e.track]);audio.play().catch(()=>addEventListener('pointerdown',()=>audio.play(),{once:true}));};
    stream?.getTracks().forEach(t=>pc.addTrack(t,stream));
    const p={pc,audio,queue:[]};peers.set(id,p);return p;
  };
  const send=(to,pc)=>socket.emit('signal',{to,data:{sdp:pc.localDescription}});
  socket.on('signal',async({from,data})=>{
    const p=peers.get(from)||make(from),{pc}=p;
    if(data.ice){pc.remoteDescription?await pc.addIceCandidate(data.ice):p.queue.push(data.ice);return;}
    await pc.setRemoteDescription(data.sdp);
    for(const c of p.queue.splice(0))await pc.addIceCandidate(c);
    if(data.sdp.type==='offer'){await pc.setLocalDescription(await pc.createAnswer());send(from,pc);}
  });
  socket.on('left',id=>{peers.get(id)?.pc.close();peers.delete(id);});
  return{
    async init(){try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});stream.getTracks()[0].enabled=false;return true;}catch{return false;}},
    async call(id){const{pc}=make(id);if(!stream)pc.addTransceiver('audio');await pc.setLocalDescription(await pc.createOffer());send(id,pc);},
    toggle(){const t=stream?.getTracks()[0];if(t)t.enabled=!t.enabled;return !!t?.enabled;}
  };
}
