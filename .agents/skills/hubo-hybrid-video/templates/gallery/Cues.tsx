import React from "react";
import { AbsoluteFill } from "remotion";
import { GlobalSvgFilters, StudioGalleryStage, EditorialMarker } from "../motion-kit/EditorialEngine";
import { cueForFrames } from "../data/wordAt";

// 84 frames · 30 fps · 1920×1080
export const CuesExample: React.FC = () => {
  // 演示按全片 [300,384) 定位，进正片时换成本镜的全局边界和本期词表。
  const cue = cueForFrames(300,384);
  const hit = cue.range("细节");
  return (
    <StudioGalleryStage variant="gallery">
      <GlobalSvgFilters />
      <AbsoluteFill style={{justifyContent:"center",alignItems:"center"}}>
        <div style={{fontSize:173,fontWeight:900,color:"#19191D"}}>
          看清<EditorialMarker delay={hit.startFrame} duration={hit.durationFrames}>细节</EditorialMarker>
        </div>
      </AbsoluteFill>
    </StudioGalleryStage>
  );
};
