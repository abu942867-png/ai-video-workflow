import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { ThermalMeatReceipt } from "../motion-kit/FeedbackPropsEngine";

// 112 frames · 30 fps · 1920×1080
export const TicketExample: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{background:"#27513E",alignItems:"center",justifyContent:"center"}}>
      <ThermalMeatReceipt width={760} title="一张照片的成本 · 算例"
        rows={[{idx:"01",label:"纸张",value:"2 元"},{idx:"02",label:"冲印",value:"5 元"},
          {idx:"03",label:"装裱",value:"30 元",alert:true},{idx:"04",label:"合计",value:"37 元"}]}
        revealedCount={Math.min(4,1+Math.floor(frame/17))} stampDelay={70} stampText="已合计" />
    </AbsoluteFill>
  );
};
