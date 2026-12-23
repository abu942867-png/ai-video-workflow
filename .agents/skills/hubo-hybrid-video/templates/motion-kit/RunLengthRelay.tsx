import React from "react";
import {AbsoluteFill,useCurrentFrame} from "remotion";
import {durationOf,frameList} from "../core-kit/cueTiming";
import {EASE,FONTS,phaseProgress} from "../core-kit/motion";

export type ColorRun={color:string; length:number};
export interface RelayProps {
  runs?: readonly ColorRun[];
  durationInFrames?: number;
  /** Onsets of encode, transmit, decode. All times local to this shot. */
  beats?: readonly [number,number,number];
  title?: string;
}
const mix=(from:number,to:number,p:number)=>from+(to-from)*p;
const sample=[
  {length:5,color:"#FF9154"},{length:8,color:"#C5A4FA"},{length:3,color:"#64E7C5"}
] as const;

/** Visualize run lengths, not bytes. The same pixels travel continuously through all three states. */
export const RunLengthRelay:React.FC<RelayProps>=({
  runs=sample,durationInFrames=177,beats,title="同一排像素，怎么传过去？",
})=>{
  const frame=useCurrentFrame();
  const duration=durationOf(durationInFrames,"RunLengthRelay");
  const total=runs.reduce((n,r)=>n+r.length,0);
  if (runs.length<2 || runs.length>5 || total>24 || total<6 || runs.some((r,i)=>
    !Number.isInteger(r.length)||r.length<1||!/^#[0-9a-f]{6}$/i.test(r.color)||
    r.color.toLowerCase()===runs[i-1]?.color.toLowerCase())) {
    throw new Error("需 2–5 组、共 6–24 个像素，使用相邻不同的 #RRGGBB 颜色和正整数长度");
  }
  const [a,b,c]=frameList(beats??[.14,.44,.7].map(p=>Math.floor(p*duration)),duration,"beats");
  if (Math.min(b-a,c-b,duration-c)<6) throw new Error("每步至少留出 6 帧");
  const collect=phaseProgress(frame,a,(b-a)*.68,EASE.cubicInOut);
  const send=phaseProgress(frame,b,(c-b)*.87,EASE.cubicInOut);
  const unpack=phaseProgress(frame,c,(duration-c)*.66,EASE.cubicInOut);
  const grouped=collect*(1-unpack);
  const label=Math.max(0, Math.min(1, (grouped-.67)*3.2));
  const active=frame<a ? -1 : frame<b ? 0 : frame<c ? 1 : 2;
  const pitch=1560/total, packet=Math.min(126,490/runs.length);
  const center=mix(493,1427,send);
  const data=runs.map((r,j)=>{
    const start=runs.slice(0,j).reduce((sum,x)=>sum+x.length,0);
    const target=center+(j-(runs.length-1)/2)*packet;
    const raw=180+(start+r.length/2)*pitch;
    const x=mix(raw,target,grouped);
    return {...r,start,raw,x,target};
  });
  const header=active<0 ? title : [
    "连续同色，记下个数","传输颜色和个数","按个数逐一还原"
  ][active];
  const line=active<0 ? total+" 个像素" : [
    total+" 个像素 → "+runs.length+" 组记录",runs.length+" 组记录保持原来的顺序",
    runs.length+" 组记录 → "+total+" 个像素"
  ][active];
  const step=active<0 ? 0 : frame-[a,b,c][active];
  const punch=active<0?0:1-phaseProgress(step,0,8,EASE.cubicOut);
  return <AbsoluteFill style={{background:"radial-gradient(ellipse at 56% 38%,#342845,#171323 71%,#120F1B)",
    overflow:"hidden",color:"#FBF0D9",fontFamily:FONTS.sans}}>
    <div style={{position:"absolute",left:150,top:110,fontSize:39,fontWeight:700,color:"#C5A4FA",letterSpacing:5}}>
      {active<0?"游程编码":["01　压缩","02　传输","03　还原"][active]}
    </div>
    <div style={{position:"absolute",left:142,top:177,fontWeight:900,fontSize:Math.min(113,1580/header.length),
      transform:"translateY("+Math.round(punch*16)+"px)",opacity:1-.22*punch,letterSpacing:-2}}>{header}</div>
    <svg viewBox="0 0 1920 1080" style={{position:"absolute",inset:0}}>
      <g opacity={.4}>
        <path stroke="#88789D" d="M136 615 H1784" strokeDasharray="5 12" strokeWidth={3}/>
        {Array.from({length:total+1},(_,i)=><path key={i} stroke="#AB99C2" strokeWidth={2}
          d={"M"+(180+i*pitch)+" 752v"+(i===0||i===total?22:12)}/>)}
      </g>
      <g opacity={grouped}>
        {[748,1172].map(x=><path key={x} stroke="#E5D8FC" strokeWidth={4} fill="none"
          d={"M"+x+" 463v73m0 152v73"}/>)}
        <path d="M847 614H1063 M1036 590L1063 614L1036 638" stroke="#FDF0CE" strokeWidth={6} fill="none"/>
      </g>
      {data.map((run,j)=>{
        const w=mix(pitch*.93,packet*.89,grouped);
        const h=mix(Math.min(143,pitch*1.34),146,grouped);
        const half=run.length*pitch/2-6;
        const lum=[1,3,5].map(n=>parseInt(run.color.slice(n,n+2),16)).reduce((n,v,i)=>n+v*[.299,.587,.114][i],0);
        return <g key={j}>
          <g opacity={1-Math.min(1,grouped*4)}>
            <path stroke={run.color} strokeWidth={3} fill="none" d={"M"+(run.raw-half)+" 493 v-14 h"+(2*half)+" v14"}/>
            <text textAnchor="middle" x={run.raw} y={445} fill={run.color} fontSize={55} fontWeight={800}>{run.length}</text>
          </g>
          {Array.from({length:run.length},(_,i)=>{
            const x=mix(180+(run.start+i+.5)*pitch,run.target,grouped)-w/2;
            const y=608-h/2-Math.sin(grouped*Math.PI)*50*Math.sin(Math.PI*(i+.5)/run.length);
            return <g key={i}>
              <rect x={x} y={y+12} width={w} height={h} rx={7} fill={run.color} opacity={.35}/>
              <rect x={x} y={y} width={w} height={h} rx={7} fill={run.color}/>
              <path d={"M"+(x+7)+" "+(y+4)+" h"+(w-14)} stroke="#FFF" opacity=".46" strokeWidth={4}/>
            </g>;
          })}
          <text x={run.x} y={630} opacity={label} textAnchor="middle" fontWeight={900}
            fontSize={68} fill={lum<134?"white":"#1A1427"}>{run.length}</text>
        </g>;
      })}
    </svg>
    <div style={{position:"absolute",top:835,width:"100%",textAlign:"center",fontSize:53,fontWeight:700}}>
      {line}
    </div>
  </AbsoluteFill>;
};
