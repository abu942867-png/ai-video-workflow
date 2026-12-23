import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { quantize12fps } from "../motion-kit/editorialTokens";

// 91 frames · 30 fps · 1920×1080
export const StepsExample: React.FC = () => {
  const shift = -(quantize12fps(useCurrentFrame()) % 4) * 110;
  return (
    <AbsoluteFill style={{background:"#143432",justifyContent:"center",overflow:"hidden"}}>
      <div style={{position:"absolute",top:156,left:160,color:"#EEE3C5",fontSize:82,fontWeight:800}}>逐格送进</div>
      <div style={{display:"flex",background:"#EEDBB1",width:2640,height:342,alignItems:"center",
          transform:"translateX("+shift+"px)"}}>
        {Array.from({length:24},(_,i)=><div key={i} style={{width:110, flexShrink:0}}>
          {[0,1,2,3].map(row=><div key={row} style={{width:45,height:45,borderRadius:"50%",margin:"26px auto",
            background:row===0 || (i+row)%4?"#143432":"#DB562A"}}/>)}
        </div>)}
      </div>
      <div style={{position:"absolute",left:932,height:505,width:8,background:"#FA6937"}}/>
    </AbsoluteFill>
  );
};
