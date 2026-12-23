import React from "react";
import { ThreePillars } from "../gold-archetypes/Pillars3DFlipDirectory";

// 177 frames · 30 fps · 1920×1080
export const PillarsExample: React.FC = () => {
  return (
    <ThreePillars
      items={[{ title: "压缩", color: "#EF7747" }, { title: "传输", color: "#50E5BC" },
        { title: "还原", color: "#EBC658" }]}
      mode="overview" focusFrames={[35, 79, 124]}
      durationInFrames={177} theme="cinema" />
  );
};
