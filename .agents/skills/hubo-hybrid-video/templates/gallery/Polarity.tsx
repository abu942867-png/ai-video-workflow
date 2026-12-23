import React from "react";
import { KineticPolarityMaskStage } from "../motion-kit/HuBoComplexMotion";

// 145 frames · 30 fps · 1920×1080
export const PolarityExample: React.FC = () => {
  return (
    <KineticPolarityMaskStage invertAtFrame={46} whipAtFrame={98}
      lightMarquee="DAYLIGHT" darkMarquee="DARKROOM"
      lightHero="白昼" darkHero="暗房"
      foregroundImg="assets/study-lens.svg"
      whipChars={["留", "住", "光", "线"]} whipSubtitle="曝光的瞬间" />
  );
};
