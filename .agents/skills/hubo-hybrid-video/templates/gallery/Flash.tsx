import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { WhipPanFlash } from "../motion-kit/EditorialEngine";

// 68 frames · 30 fps · 1920×1080
export const FlashExample: React.FC = () => {
  const frame = useCurrentFrame();
  const x = interpolate(frame,[0,25,33,34,43,67],[50,0,-790,790,0,-50]);
  const blur = Math.max(0, 18 - Math.abs(frame-33.5)*3);
  return (
    <AbsoluteFill style={{background:frame<34?"#EEDCB4":"#123C42",overflow:"hidden"}}>
      <AbsoluteFill style={{justifyContent:"center", alignItems:"center", fontSize:228,fontWeight:900,
          color:frame<34?"#352419":"#F1D780", transform:"translateX("+x+"px)", filter:"blur("+blur+"px)"}}>
        {frame < 34 ? "昨日" : "今天"}
      </AbsoluteFill>
      <WhipPanFlash atFrame={30} duration={8} tone="paper" />
    </AbsoluteFill>
  );
};
