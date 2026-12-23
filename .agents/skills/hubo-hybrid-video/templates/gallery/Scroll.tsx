import React from "react";
import { ImperialScrollInscription3D } from "../motion-kit/HuBoComplexMotion";

// 124 frames · 30 fps · 1920×1080
export const ScrollExample: React.FC = () => {
  return (
    <ImperialScrollInscription3D headerText="风物手记" mainTitle="四时食记"
      officialSubtitle="二十四节气里的餐桌" metaLeft="卷一" metaRight="春分"
      pullbackFrame={61} sealLines={["春", "分"]} />
  );
};
