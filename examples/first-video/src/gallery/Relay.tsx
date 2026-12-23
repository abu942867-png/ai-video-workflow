import React from "react";
import { RunLengthRelay } from "../motion-kit/RunLengthRelay";

// 177 frames · 30 fps · 1920×1080
export const RelayExample: React.FC = () => {
  return (
    <RunLengthRelay durationInFrames={177} beats={[24, 79, 124]}
      runs={[{length:5, color:"#FF9154"}, {length:8, color:"#C5A4FA"}, {length:3, color:"#64E7C5"}]} />
  );
};
