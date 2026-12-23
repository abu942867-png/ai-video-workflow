import React from "react";
import { AbsoluteFill, Img, staticFile, interpolate, useCurrentFrame } from "remotion";
import { ContinuousCameraRig } from "../motion-kit/EditorialEngine";

// 94 frames · 30 fps · 1920×1080
export const ParallaxExample: React.FC = () => {
  const shift = interpolate(useCurrentFrame(),[0,93],[250,-185]);
  return (
    <AbsoluteFill style={{background:"#14222C",overflow:"hidden"}}>
      <ContinuousCameraRig scaleFrom={1} scaleTo={1.12} panXFrom={-16} panXTo={24}>
        <Img src={staticFile("assets/study-print.svg")} style={{width:"105%",height:"100%",objectFit:"cover"}} />
        <Img src={staticFile("assets/study-lens.svg")} style={{position:"absolute",left:810+shift,top:160,
          width:1010,filter:"blur(2px)"}} />
      </ContinuousCameraRig>
    </AbsoluteFill>
  );
};
