import React from "react";
import { CenterPortalInvertStage } from "../motion-kit/HuBoComplexMotion";

// 151 frames · 30 fps · 1920×1080
export const PortalExample: React.FC = () => {
  return (
    <CenterPortalInvertStage sweepText="一束光的旅程"
      invertAtFrame={52} burstAtFrame={103}
      burstHeadline="成像" burstSub="从镜头，到感光面"
      portalImg1="assets/study-lens.svg" portalImg2="assets/study-print.svg" />
  );
};
