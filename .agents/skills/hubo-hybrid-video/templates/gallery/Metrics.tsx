import React from "react";
import { KineticExplodeMetricsStage } from "../motion-kit/HuBoComplexMotion";

// 118 frames · 30 fps · 1920×1080
export const MetricsExample: React.FC = () => {
  return (
    <KineticExplodeMetricsStage eyebrow="同一秒钟" sentence="能看见多少张" highlightToken="多少"
      metricsAtFrame={56}
      leftMetric={{ value:"12", caption:"每秒十二张" }}
      rightMetric={{ value:"60", caption:"每秒六十张", accent:"#C0312C" }} />
  );
};
