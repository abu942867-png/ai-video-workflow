import React from "react";
import { TiltedNewsScanHighlight } from "../gold-archetypes/TiltedNewsScanHighlight";

// 153 frames · 30 fps · 1920×1080
export const NewsExample: React.FC = () => {
  return (
    <TiltedNewsScanHighlight breadcrumb="摄影笔记  /  试验稿"
      headlinePrefix="摄影笔记　" headlineHighlight="快门留下了什么" headlineSuffix="？"
      metaDate="示意稿 · 原创插画" photoStrip="assets/study-print.svg"
      bodyLead="同一段转动中，" bodyHighlight="改变的是观察间隔。"
      bodyTail="把连续的位置排开，逐格看清红点的去向。"
      bodySecondParagraph="在相邻两次观察之间，转轮一直没有停下。"
      accentGlowHex="#D34E28" durationInFrames={153}
      whip={[34, 44]} highlightSweep={[40, 103]} pan={[111, 130]} />
  );
};
