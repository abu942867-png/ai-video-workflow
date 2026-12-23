import React from "react";
import { CulinaryScrollConstellationStage } from "../motion-kit/HuBoComplexMotion";

// 187 frames · 30 fps · 1920×1080
export const AtlasExample: React.FC = () => {
  return (
    <CulinaryScrollConstellationStage dishes={[
        { id:"a", regionChar:"鲁", dishName:"葱烧海参", reaction:"咸鲜", x:-430,y:-112,enterFrame:0 },
        { id:"b", regionChar:"粤", dishName:"白切鸡", reaction:"清淡", x:0,y:135,enterFrame:28, isHero:true },
        { id:"c", regionChar:"川", dishName:"麻婆豆腐", reaction:"麻辣", x:430,y:-93,enterFrame:56 }
      ]} slamAtFrame={75} zoomOutFrame={82} eightCuisinesFrame={100}
      collapseFrame={148} closingLine="从三道菜，到一张风味地图" closingTitle="百 味" />
  );
};
