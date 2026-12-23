import React from "react";
import { ThreePillars } from "../gold-archetypes/Pillars3DFlipDirectory";

// 69 frames · 30 fps · 1920×1080
export const RevisitExample: React.FC = () => {
  return (
    <ThreePillars
      items={[{ title: "压缩", color: "#EF7747" }, { title: "传输", color: "#50E5BC" },
        { title: "还原", color: "#EBC658" }]}
      mode="callback" fromIndex={1} focusIndex={2} focusFrames={[5]}
      transitionFrames={18} durationInFrames={69} theme="cinema" />
  );
};
