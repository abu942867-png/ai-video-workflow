import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { SpatialCameraRig } from "../motion-kit/SpatialCameraRig";

// 100 frames · 30 fps · 1920×1080
export const RigExample: React.FC = () => {
  return (
    <AbsoluteFill style={{background:"#112B30", overflow:"hidden"}}>
      <SpatialCameraRig keyframes={[
        { frame:0, scale:.92, rotateY:12, x:80 }, { frame:53, scale:1.55, x:-55, y:105 },
        { frame:99, scale:1.7, x:-85, y:140, rotateX:-3 }
      ]}>
        <Img src={staticFile("assets/study-orbit.svg")} style={{width:1420,margin:"auto"}} />
      </SpatialCameraRig>
    </AbsoluteFill>
  );
};
