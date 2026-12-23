/// <reference lib="dom" />
import React, { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { FilmGrainOverlay } from "../core-kit/FilmGrainOverlay";
import { EASE, FONTS, phaseProgress, seededRand } from "../core-kit/motion";
import { frameSpan, durationOf, type CueSpan } from "../core-kit/cueTiming";

type Props = {
  slices?: number;
  durationInFrames?: number;
  open?: CueSpan;
  close?: CueSpan;
  heading?: string;
  caption?: string;
  fruit?: "orange" | "lime" | "grapefruit";
};
const colors = {
  orange: ["#FFCD54","#FA7617","#A33309","#FFDF78","#F99419","#FFB32A"],
  lime: ["#DFED61","#9CAB23","#445B17","#ECF397","#ACC937","#D9EB56"],
  grapefruit: ["#FFE2A2","#F8A248","#B34E25","#FFAE78","#E94A4B","#F77665"],
};
type Ctx = CanvasRenderingContext2D;
const PI = Math.PI;
const TAU = PI * 2;
function disc(c:Ctx,x:number,y:number,r:number,color:string|CanvasGradient) {
  c.beginPath(); c.arc(x,y,r,0,TAU); c.fillStyle=color; c.fill();
}

// Cross-sections of a sphere. The near plane is orthographically projected through
// an oblique view. The two tangent points on each rim delimit the visible peel.
function face(c:Ctx, seed:number, palette:string[]) {
  const [,, ,light,mid,hot] = palette;
  disc(c,0,0,1,"#FFDC91");
  disc(c,0,0,.984,"#FFF2CB");
  disc(c,0,0,.918,"#FFE3AE");
  c.rotate(seed*.016);
  const n = 10;
  for (let j=0; j<n; j++) {
    c.save();
    c.rotate(j*TAU/n);
    const a=PI/n-.016;
    c.beginPath();
    c.moveTo(.085,-.008); c.lineTo(.807,-.252);
    c.quadraticCurveTo(.87,-.276, .89,-.188);
    c.arc(0,0,.912,-a*.69,a*.69);
    c.quadraticCurveTo(.87,.27,.813,.248);
    c.lineTo(.085,.004);
    c.closePath();
    const juice=c.createLinearGradient(0,0,.935,.1);
    juice.addColorStop(0,light); juice.addColorStop(.29,hot);
    juice.addColorStop(.87,mid); juice.addColorStop(1,hot);
    c.fillStyle=juice; c.fill(); c.clip();
    for(let k=0;k<95;k++) {
      const key=j*367+seed*1301+k*9;
      const x=.10+.83*Math.sqrt(seededRand(key+3));
      const y=(seededRand(key+4)-.5)*x*.64;
      c.beginPath();
      c.ellipse(x,y,.018+.078*seededRand(key+1),.003+.008*seededRand(key+8),
        Math.atan2(y,x)+.12*(seededRand(key+2)-.5),0,TAU);
      c.fillStyle=seededRand(key)>.32?"rgba(255,251,200,0.35)":"rgba(151,47,8,0.13)";
      c.fill();
    }
    if (j===1 || j===7) {
      c.beginPath();c.ellipse(.35,-.018,.055,.022,-.09,0,TAU);
      c.fillStyle="#FFF9E5";c.fill();
    }
    c.restore();
  }
  disc(c,0,0,.09,"#FFF2CB");
  disc(c,0,0,.038,"#FAD691");
  const shine=c.createLinearGradient(-.8,-1,.65,.98);
  shine.addColorStop(0,"rgba(255,254,206,.38)");
  shine.addColorStop(.58,"rgba(255,182,98,.01)");
  shine.addColorStop(1,"rgba(106,25,0,.24)");
  disc(c,0,0,1,shine);
}

function draw(c:Ctx, count:number, t:number, spread:number, type:keyof typeof colors) {
  const palette=colors[type];
  const [top,mid,base]=palette;
  c.clearRect(0,0,1920,1080);
  c.save();
  c.translate(1125-74*spread,906);
  c.scale(1+.91*spread,.108);
  const shade=c.createRadialGradient(0,0,10,0,0,485);
  shade.addColorStop(0,"#031C19D9");shade.addColorStop(1,"#001D1800");
  disc(c,0,0,490,shade); c.restore();

  c.save();
  c.translate(1136-57*spread,514-14*spread+6*Math.sin(t*TAU));
  c.rotate(-.24+.052*Math.cos(t*TAU));
  const R=361-72*spread;
  const cos=.47+.12*spread, sin=Math.sqrt(1-cos*cos);
  // A narrow, curved band uses the exact radius of the sliced fruit at each x.
  const radius=(v:number)=>R*Math.sqrt(Math.max(.000001,1-v*v));
  for(let i=0;i<count;i++){
    const a=i*2/count-1, b=(i+1)*2/count-1;
    const center=(a+b)/2;
    const offset=(i/(count-1)-.5)*858*spread;
    const x0=sin*R*a+offset,x1=sin*R*b+offset;
    const r0=radius(a),r1=radius(b);
    c.save();
    c.translate(0,Math.sin(center*PI)*spread*21);
    const shell = c.createLinearGradient(0,-R,0,R);
    shell.addColorStop(0,top);shell.addColorStop(.34,mid);
    shell.addColorStop(.69,mid);shell.addColorStop(1,base);
    c.save();
    // Envelope of projected latitude circles, sampled vertically.
    const left:Array<[number,number]>=[],right:Array<[number,number]>=[];
    const maxR=radius(Math.min(Math.max(0,a),b));
    for(let k=0;k<=220;k++){
      const y=-maxR*Math.cos(PI*k/220);
      const rho=Math.sqrt(Math.max(0,R*R-y*y));
      const lo=Math.min(b*R,Math.max(a*R,-sin*rho));
      const hi=Math.min(b*R,Math.max(a*R, sin*rho));
      left.push([offset+sin*lo-cos*Math.sqrt(Math.max(0,rho*rho-lo*lo))-.6,y]);
      right.push([offset+sin*hi+cos*Math.sqrt(Math.max(0,rho*rho-hi*hi))+.6,y]);
    }
    c.beginPath();
    for(const [x,y] of [...left,...right.reverse()]) c.lineTo(x,y);
    c.closePath(); c.fillStyle=shell; c.fill(); c.clip();
    const glow=c.createRadialGradient(x0-R*.16,-R*.47,0,x0-R*.16,-R*.47,R*1.44);
    glow.addColorStop(0,"#FFFDAB6E");glow.addColorStop(.5,"#E68B1100");glow.addColorStop(1,"#3B070A80");
    c.fillStyle=glow;c.fillRect(x0-R,-R,R*3,2*R);
    for(let k=0;k<920;k++){
      const key=i*9749+k*4;
      const x=x0-R*cos+seededRand(key)*(2*cos*R+x1-x0);
      const y=(seededRand(key+1)*2-1)*R;
      disc(c,x,y,.46+1.25*seededRand(key+2),seededRand(key+3)<.5?"#FFE7915A":"#802B092F");
    }
    c.restore();
    if (b<1 && r1>2) {
      c.save(); c.translate(x1,0); c.scale(r1*cos,r1);
      face(c,i,palette); c.restore();
    }
    if(i>0 && r0>2 && spread>0){
      c.beginPath(); c.ellipse(x0,0,r0*cos,r0,0,PI/2,3*PI/2);
      c.lineWidth=2; c.strokeStyle="rgba(255,232,162,"+ .64*spread +")"; c.stroke();
    }
    c.restore();
  }
  c.restore();
}

export const CitrusStack: React.FC<Props> = ({
  slices=7, durationInFrames=150, open, close, fruit="orange",
  heading="切片", caption="一层一层，看见立体",
})=>{
  const ref=useRef<HTMLCanvasElement>(null);
  const frame=useCurrentFrame();
  const n=durationOf(durationInFrames,"CitrusStack");
  const [a,b]=frameSpan(open,[n*.07,n*.39],n,"open");
  const [c,d]=frameSpan(close,[n*.69,n*.95],n,"close");
  if (b>c || !Number.isInteger(slices) || slices<3 || slices>12) throw new Error("切片数须为 3–12，展开后才能合拢");
  const spread=phaseProgress(frame,a,b-a,EASE.cubicInOut)*(1-phaseProgress(frame,c,d-c,EASE.cubicInOut));
  useLayoutEffect(()=>{
    const ctx=ref.current?.getContext("2d");
    if(ctx)draw(ctx,slices,frame/n,spread,fruit);
  },[slices,frame,n,spread,fruit]);
  return <AbsoluteFill style={{background:"radial-gradient(ellipse at 57% 38%, #2C6754, #0D3B35 67%, #062823)",overflow:"hidden"}}>
    <div style={{position:"absolute",left:124,top:112,color:"#FFF1D3",fontFamily:FONTS.serif}}>
      <div style={{width:62,height:5,background:colors[fruit][0],marginBottom:27}}/>
      <div style={{fontSize:Math.min(111,560/Math.max(1,heading.length)),fontWeight:900,letterSpacing:3}}>{heading}</div>
      <div style={{marginTop:16,fontFamily:FONTS.sans,fontSize:34,letterSpacing:2,opacity:.87}}>{caption}</div>
    </div>
    <canvas ref={ref} width={1920} height={1080} style={{position:"absolute",inset:0,width:"100%",height:"100%"}}/>
    <div style={{position:"absolute",right:115,bottom:168,fontFamily:FONTS.serif,fontSize:78,color:"#FFEDC6",
      opacity:spread,transform:"translateY("+(1-spread)*22+"px)"}}>{String(slices).padStart(2,"0")} <span style={{fontSize:32}}>层</span></div>
    <FilmGrainOverlay opacity={.087}/>
  </AbsoluteFill>;
};
