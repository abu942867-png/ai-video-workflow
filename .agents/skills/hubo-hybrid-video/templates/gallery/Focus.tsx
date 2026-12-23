import React from "react";
import { AbsoluteFill } from "remotion";
import { OpticalFocusReveal } from "../motion-kit/EditorialEngine";

// 66 frames · 30 fps · 1920×1080
export const FocusExample: React.FC = () => {
  return (
    <AbsoluteFill style={{background:"#102D39", justifyContent:"center", alignItems:"center"}}>
      <OpticalFocusReveal delay={6} duration={24} fromBlur={52} fromScale={1.28} idleOpacity={.36}>
        <span style={{fontSize:244,fontWeight:900,color:"#FAEDD0",fontFamily:"SimSun, serif"}}>焦点</span>
      </OpticalFocusReveal>
    </AbsoluteFill>
  );
};
