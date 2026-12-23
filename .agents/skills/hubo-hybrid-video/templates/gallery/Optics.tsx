import React from "react";
import { AbsoluteFill, Img, staticFile, interpolate, useCurrentFrame } from "remotion";
import { GlobalSvgFilters, CinemaFilmOverlay } from "../motion-kit/EditorialEngine";

// 77 frames · 30 fps · 1920×1080
export const OpticsExample: React.FC = () => {
  const p = interpolate(useCurrentFrame(),[8,47],[0,1],{extrapolateLeft:"clamp",extrapolateRight:"clamp"});
  return (
    <AbsoluteFill style={{background:"#DDAB56",justifyContent:"center",alignItems:"center"}}>
      <GlobalSvgFilters />
      <Img src={staticFile("assets/study-lens.svg")} style={{width:1190}} />
      <CinemaFilmOverlay vignette={p*.62} grainOpacity={p*.15} />
    </AbsoluteFill>
  );
};
