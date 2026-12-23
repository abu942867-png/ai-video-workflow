import React from "react";
import { SunlightBlindsChapterCard } from "../gold-archetypes/SunlightBlindsChapterCard";

// 108 frames · 30 fps · 1920×1080
export const BlindsExample: React.FC = () => {
  return (
    <SunlightBlindsChapterCard kicker="第二步" title="把时间切开"
      underlayEn="Intervals" accentColor="#165D70" showEdgeMosaic
      reveal={[0, 27]} durationInFrames={108} />
  );
};
