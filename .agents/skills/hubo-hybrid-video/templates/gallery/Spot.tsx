import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { InvertedSpotlightMask } from "../motion-kit/EditorialEngine";

// 92 frames · 30 fps · 1920×1080
export const SpotExample: React.FC = () => {
  const frame = useCurrentFrame();
  const x = interpolate(frame, [0, 57, 91], [415, 1135, 1277]);
  const line = (color:string) => <AbsoluteFill style={{justifyContent:"center",alignItems:"center",
    color,fontWeight:900,fontSize:200}}>视 线 焦 点</AbsoluteFill>;
  return (
    <AbsoluteFill style={{background:"#F2E7D4"}}>
      <InvertedSpotlightMask width={1920} height={1080} circleX={x} circleY={534}
        circleRadius={303} circleBg="#163BA3" baseNode={line("#B9A991")}
        invertedNode={line("#FFF5D6")} />
    </AbsoluteFill>
  );
};
