import React from "react";
import { ParallaxWhipHeroStage } from "../motion-kit/HuBoComplexMotion";

// 138 frames · 30 fps · 1920×1080
export const WhipExample: React.FC = () => {
  return (
    <ParallaxWhipHeroStage line1="照片里" line2="藏着什么"
      punchWord="光" punchAtFrame={34} whipAtFrame={86}
      whipFinalWord="时间" whipFinalSub="一次曝光，留下一个瞬间"
      silhouetteImg="assets/study-lens.svg" />
  );
};
