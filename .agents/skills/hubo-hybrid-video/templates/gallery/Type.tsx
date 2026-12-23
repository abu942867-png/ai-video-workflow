import React from "react";
import { AbsoluteFill } from "remotion";
import { StudioGalleryStage, OpticalFocusReveal, ChromaticText } from "../motion-kit/EditorialEngine";
import { tallEditorialTitle } from "../motion-kit/editorialTokens";

// 79 frames · 30 fps · 1920×1080
export const TypeExample: React.FC = () => {
  return (
    <StudioGalleryStage variant="gallery">
      <AbsoluteFill style={{justifyContent:"center",alignItems:"center",gap:58}}>
        <span style={tallEditorialTitle(54)}>墨点如何变成画面</span>
        <OpticalFocusReveal delay={4} duration={21}>
          <ChromaticText text="印 刷" fontSize={271} color="#111F2A" aberration={4} />
        </OpticalFocusReveal>
      </AbsoluteFill>
    </StudioGalleryStage>
  );
};
