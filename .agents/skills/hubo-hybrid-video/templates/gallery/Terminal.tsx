import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { Apple3DStage, RealIDEWindow } from "../motion-kit/AppleTerminalEngine";
import { RealJsonTerminal } from "../motion-kit/FeedbackPropsEngine";

// 127 frames · 30 fps · 1920×1080
export const TerminalExample: React.FC = () => {
  const f = useCurrentFrame();
  const ok = f >= 57;
  return (
    <AbsoluteFill style={{background:"#162939",alignItems:"center",justifyContent:"center"}}>
      <Apple3DStage rotateY={-9+f*.09} scale={.91}>
        <RealIDEWindow activeFile="src/frames.ts" files={["src/frames.ts","src/output.ts"]} scannedIdx={0}
          codeLines={[{no:1,tokens:[{text:"const fps = 30;"}]},
            {no:2,kind:ok?"add":"del",tokens:[{text:ok ? "const frames = 2 * fps;" : "const frames = 2;"}]}]}
          terminalLines={[{text:"2 seconds @ 30 fps"}]} statusText={ok?"PASS":"ERROR"} statusTone={ok?"ok":"error"} />
      </Apple3DStage>
      <div style={{position:"absolute",right:230,top:420,transform:"scale(1.2)"}}>
        <RealJsonTerminal title="preview.json" width={600}
          lines={[{key:"expected",val:"60"},{key:"frames",val:ok?"60":"2",highlight:ok?"ok":"error"}]} />
      </div>
    </AbsoluteFill>
  );
};
