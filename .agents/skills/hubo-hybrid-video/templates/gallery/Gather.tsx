import React from "react";
import { TableGatherChoreographyStage } from "../motion-kit/HuBoComplexMotion";

// 120 frames · 30 fps · 1920×1080
export const GatherExample: React.FC = () => {
  return (
    <TableGatherChoreographyStage gatherAtFrame={33}
      apartLabel="分坐四处" togetherLabel="围坐一桌" centerpiece="团聚" />
  );
};
