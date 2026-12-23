import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { StudioGalleryStage } from "../motion-kit/EditorialEngine";

// 83 frames · 30 fps · 1920×1080
export const PaperExample: React.FC = () => {
  return (
    <StudioGalleryStage variant="warm" scaleFrom={.96} scaleTo={1.09} panXFrom={-44} panXTo={40}>
      <AbsoluteFill style={{justifyContent:"center",alignItems:"center"}}>
        <Img src={staticFile("assets/study-print.svg")} style={{width:1110, border:"32px solid #FFFCEB",
          transform:"rotate(-4deg)", filter:"drop-shadow(5px 20px 14px #2A201C42)"}} />
      </AbsoluteFill>
    </StudioGalleryStage>
  );
};
