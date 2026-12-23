import React from "react";
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from "remotion";
import { FONTS, EASE, phaseProgress } from "../core-kit/motion";
import { frameList, durationOf } from "../core-kit/cueTiming";

type Props = {
  durationInFrames?: number;
  sampleEvery?: number;
  switchFrame?: number;
  turnTenths?: 6 | 7 | 8 | 9;
  ink?: string;
  marker?: string;
  markerName?: string;
};

const Wheel:React.FC<{turns:number;ink:string;marker:string;small?:boolean}>=({turns,ink,marker,small})=>
  <svg viewBox="-410 -410 820 820" style={{width:"100%",height:"100%",overflow:"visible"}}>
    <circle r={389} fill={ink} />
    <circle r={368} fill="none" stroke="#F9F2E2" strokeWidth={2} opacity={.6}/>
    <g transform={"rotate("+turns*360+")"}>
      {Array.from({length:60},(_,i)=>
        <path key={i} transform={"rotate("+6*i+")"} d={"M0 -355 V"+ (i%6 ? -342 : -328)}
          stroke="#fff5de" strokeWidth={i%6 ? 3:7} opacity=".82"/>)}
      <circle r={298} fill="#F3EDDE"/>
      {Array.from({length:10},(_,i)=>
        <path key={i} fill={ink} transform={"rotate("+i*36+")"}
          d="M -17 -16 Q -86 -121 -36 -292 Q 0 -321 17 -304 Q -14 -160 32 -40 Z"/>)}
      <circle r={72} fill={ink}/>
      <circle r={33} fill="#F2E9D4"/>
      <circle r={16} fill={marker}/>
      <path d="M -15 -45 L -34 -289 Q-40 -325 0 -328 Q40 -325 34 -289 L 15 -45 Z" fill={marker}/>
      <circle cy={-271} r={small ? 92 : 62} fill={marker} stroke="#FFF2D8" strokeWidth={10}/>
      <circle cy={-271} r={12} fill="#FFF2D8"/>
    </g>
  </svg>;

/** Same wheel, same velocity. Only the observation cadence changes. */
export const ShutterWheel:React.FC<Props>=({
  durationInFrames=168, sampleEvery=15, turnTenths=9, switchFrame,
  ink="#163AAD",marker="#E9552F", markerName=marker==="#E9552F"?"红点":"圆点",
})=>{
  const frame=useCurrentFrame();
  const duration=durationOf(durationInFrames,"ShutterWheel");
  if (!Number.isInteger(sampleEvery)||sampleEvery<4 || sampleEvery*3>=duration) {
    throw new Error("采样间隔须为至少 4 帧的整数，时长应大于三个采样间隔");
  }
  if (![6,7,8,9].includes(turnTenths)) throw new Error("每次转过的角度应为 0.6 至 0.9 圈");
  const change = switchFrame ?? sampleEvery*Math.max(1,Math.floor(duration*.4/sampleEvery));
  frameList([change],duration,"switchFrame");
  if(change+sampleEvery*2>=duration) throw new Error("切入采样后至少保留两次步进");
  const delta=turnTenths/10;
  const sampled = frame>=change;
  // Advance on a sample boundary, never blend the stepped observation.
  const capture=sampled ? change+Math.floor((frame-change)/sampleEvery)*sampleEvery : frame;
  const turns=capture*delta/sampleEvery;
  const enter=phaseProgress(frame,change-4,10,EASE.cubicInOut);
  const angle=(turns-.25)*Math.PI*2;
  const dx=Math.cos(angle),dy=Math.sin(angle);
  const pointerX=568+dx*270, pointerY=502+dy*270;
  const prev=phaseProgress(frame,change-7,7,EASE.cubicInOut);
  return <AbsoluteFill style={{backgroundColor:"#F0EBDA",fontFamily:FONTS.sans,color:ink,overflow:"hidden"}}>
    <Img src={staticFile("assets/paper_fiber_warm_1920x1080.jpg")} style={{position:"absolute",width:"100%",height:"100%",mixBlendMode:"multiply",opacity:.44}}/>
    <div style={{position:"absolute",width:816,height:816,left:160,top:94,filter:"drop-shadow(4px 12px 8px #37270424)"}}>
      <Wheel turns={turns} ink={ink} marker={marker}/>
    </div>
    {sampled && <svg width={1920} height={1080} style={{position:"absolute",inset:0}}>
      <circle cx={pointerX} cy={pointerY} r={73+17*((frame-change)%sampleEvery)/sampleEvery}
        fill="none" stroke={marker} strokeWidth={6} opacity={1-((frame-change)%sampleEvery)/sampleEvery}/>
    </svg>}
    <div style={{position:"absolute",left:1090,top:182,width:700}}>
      <div style={{height:58,display:"flex",alignItems:"center",gap:20}}>
        <span style={{display:"inline-block",width:22,height:22,borderRadius:"50%",backgroundColor:marker}}/>
        <span style={{fontSize:35,letterSpacing:2,fontWeight:700}}>盯住{markerName}</span>
      </div>
      <div style={{fontWeight:900,fontSize:115,lineHeight:1.26,letterSpacing:-3,marginTop:36,
        opacity:sampled?enter:1-prev,transform:"translateY("+((sampled?1-enter:prev)*18)+"px)"}}>
        {sampled?"看起来倒转":"顺时针转"}
      </div>
      <div style={{marginTop:28,height:2,width:612,backgroundColor:ink,opacity:.42}}/>
      <div style={{fontSize:41,marginTop:36,fontWeight:700}}>
        {sampled ? "每隔 "+sampleEvery+" 帧观察一次" : "连续观察转轮"}
      </div>
      <div style={{fontSize:35,marginTop:16,lineHeight:1.6}}>
        {sampled ? "往前 "+turnTenths*36+"° 和后退 "+(10-turnTenths)*36+"° 落在同一处" : "每 "+sampleEvery+" 帧向前转 "+turnTenths*36+"°"}
      </div>
      <div style={{display:"flex",gap:16,marginTop:62}}>
        {Array.from({length:4},(_,i)=>{
          const t=change+i*sampleEvery;
          const opacity = frame>=t ? 1 : .12;
          return <div key={i} style={{width:140,height:140,opacity}}>
            <Wheel turns={t*delta/sampleEvery} ink={ink} marker={marker} small/>
          </div>;
        })}
      </div>
    </div>
  </AbsoluteFill>;
};
