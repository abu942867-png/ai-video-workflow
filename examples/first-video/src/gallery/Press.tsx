import React from 'react';
import { RunLengthPress } from '../motion-kit/RunLengthPress';

// 177 frames · 30 fps · 1920×1080
export const PressExample: React.FC = () => (
  <RunLengthPress
    runs={[
      { length: 5, color: '#E45734' },
      { length: 8, color: '#078478' },
      { length: 3, color: '#4853BD' },
    ]}
    beats={[24, 79, 124]}
    durationInFrames={177}
  />
);
