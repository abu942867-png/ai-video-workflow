import React from "react";
import { Composition, registerRoot } from "remotion";
import { RelayExample } from "./Relay";
import { PressExample } from "./Press";
const Gallery: React.FC = () => <>
  <Composition id="Relay" component={RelayExample} width={1920} height={1080} durationInFrames={177} fps={30} />
  <Composition id="Press" component={PressExample} width={1920} height={1080} durationInFrames={177} fps={30} />
</>;
registerRoot(Gallery);
