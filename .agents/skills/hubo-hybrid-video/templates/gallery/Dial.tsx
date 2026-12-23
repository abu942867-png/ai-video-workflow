import React from "react";
import { PrecisionVsSolarDialStage } from "../motion-kit/HuBoComplexMotion";

// 144 frames · 30 fps · 1920×1080
export const DialExample: React.FC = () => {
  return (
    <PrecisionVsSolarDialStage ovenFrame={8} seasonFrame={56} solarFrame={85}
      precisionLabel="按刻度配比" seasonLabel="二十四节气" motto="应时而食" />
  );
};
