import React from "react";
import { AbsoluteFill } from "remotion";
import { GlobalSvgFilters, DryBrushStrip } from "../motion-kit/EditorialEngine";

// 62 frames · 30 fps · 1920×1080
export const BrushExample: React.FC = () => {
  return (
    <AbsoluteFill style={{background:"#151919", justifyContent:"center", alignItems:"center"}}>
      <GlobalSvgFilters />
      <DryBrushStrip tone="yellow" delay={8} duration={17} padding="34px 80px">
        <span style={{fontSize:152,fontWeight:900,color:"#161717"}}>看这一句</span>
      </DryBrushStrip>
    </AbsoluteFill>
  );
};
