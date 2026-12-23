import React from "react";
import { AbsoluteFill } from "remotion";
import { StudioGalleryStage, InkCrossSlash } from "../motion-kit/EditorialEngine";

// 72 frames · 30 fps · 1920×1080
export const SlashExample: React.FC = () => {
  return (
    <StudioGalleryStage variant="warm">
      <AbsoluteFill style={{justifyContent:"center",alignItems:"center"}}>
        <div style={{position:"relative",width:968,height:264,textAlign:"center",
            fontSize:153,fontWeight:900,lineHeight:"264px",color:"#191D23"}}>
          越多越好？
          <InkCrossSlash width={968} height={264} delay={23} duration={9} strokeWidth={22} />
        </div>
      </AbsoluteFill>
    </StudioGalleryStage>
  );
};
