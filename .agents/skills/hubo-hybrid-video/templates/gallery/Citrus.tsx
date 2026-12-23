import React from "react";
import { CitrusStack } from "../motion-kit/CitrusStack";

// 150 frames · 30 fps · 1920×1080
export const CitrusExample: React.FC = () => {
  return (
    <CitrusStack fruit="orange" slices={7} durationInFrames={150}
      heading="切片" caption="一层一层，看见立体"
      open={[10, 58]} close={[104, 143]} />
  );
};
