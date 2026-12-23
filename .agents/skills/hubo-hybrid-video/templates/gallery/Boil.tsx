import React from "react";
import { AbsoluteFill } from "remotion";
import { TornPaperScrap } from "../motion-kit/EditorialEngine";

// 68 frames · 30 fps · 1920×1080
export const BoilExample: React.FC = () => {
  return (
    <AbsoluteFill style={{background:"#244736"}}>
      <TornPaperScrap x={451} y={342} width={1020} minHeight={338} rotate={-5} delay={4} tone="newsprint">
        <div style={{fontSize:123,fontWeight:900,textAlign:"center",paddingTop:62}}>纸上笔记</div>
      </TornPaperScrap>
    </AbsoluteFill>
  );
};
