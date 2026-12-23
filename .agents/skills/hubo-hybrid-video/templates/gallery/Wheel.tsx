import React from "react";
import { ShutterWheel } from "../motion-kit/ShutterWheel";

// 168 frames · 30 fps · 1920×1080
export const WheelExample: React.FC = () => {
  return (
    <ShutterWheel sampleEvery={15} switchFrame={60}
      turnTenths={9} durationInFrames={168} />
  );
};
