import React, { useId } from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { durationOf, frameList } from '../core-kit/cueTiming';
import { EASE, FONTS, phaseProgress } from '../core-kit/motion';

export interface RunLengthPressProps {
  runs?: readonly { color: string; length: number }[];
  durationInFrames?: number;
  /** Starts of reading, sending and printing, in local frames. */
  beats?: readonly [number, number, number];
  headings?: readonly [string, string, string];
}

const defaults = [
  { length: 5, color: '#E45734' },
  { length: 8, color: '#078478' },
  { length: 3, color: '#4853BD' },
] as const;
const ivory = '#FFF0C9';
const dark = '#0A2F32';
const road = 1120;
const sequence = (n: number) => Array.from({ length: n }, (_, i) => i);
const at = (f: number, a: number, b: number) => Math.max(0, Math.min(1, (f - a) / (b - a)));

/** Fixed input and output strips. The travelling slip carries only the (colour, count) pairs. */
export const RunLengthPress: React.FC<RunLengthPressProps> = ({
  runs = defaults,
  durationInFrames = 177,
  beats,
  headings = ['把同色的格子数一遍', '只传颜色和个数', '按个数，一格格印回来'],
}) => {
  const frame = useCurrentFrame();
  const duration = durationOf(durationInFrames, 'RunLengthPress');
  const [read, send, print] = frameList(
    beats ?? [0.135, 0.446, 0.7].map((n) => Math.round(n * duration)),
    duration,
    '读头',
  );
  if (send - read < 10 || print - send < 10 || duration - print < 10)
    throw new Error('读入、传送和打印各需要至少 10 帧');
  const total = runs.reduce((n, r) => n + r.length, 0);
  if (
    runs.length < 2 ||
    runs.length > 4 ||
    total > 20 ||
    total < 6 ||
    runs.some(
      (r, i) =>
        !Number.isInteger(r.length) ||
        r.length < 1 ||
        !/^#[\da-f]{6}$/i.test(r.color) ||
        r.color.toUpperCase() === runs[i - 1]?.color.toUpperCase(),
    )
  )
    throw new Error('纸带需要 2–4 组相邻不同的 #RRGGBB 墨色、共 6–20 个像素');
  const uid = 'p' + useId().replace(/\W/g, '');
  const fill = (id: string) => `url(#${uid}${id})`;
  const codes = runs.map((run, i) => ({ ...run, start: runs.slice(0, i).reduce((n, r) => n + r.length, 0) }));
  const dots = codes.flatMap((r) => sequence(r.length).map(() => ({ color: r.color })));
  const pitch = 1460 / total;
  const side = Math.min(92, pitch - 7);
  const strokeAt = (start: number, stop: number) => {
    const t = at(frame, start, stop);
    return t + 0.52 * (t * t * (3 - 2 * t) - t);
  };
  const reading = strokeAt(read, send - (send - read) * 0.22);
  const printing = strokeAt(print, print + (duration - print) * 0.73);
  const transit = phaseProgress(frame, send, (print - send) * 0.9, EASE.cubicInOut);
  const bounce = Math.sin(transit * Math.PI);
  const eject = phaseProgress(frame, read * 0.36, Math.max(5, read * 0.72), EASE.cubicOut);
  const receiptY = 527 + (road - 275) * transit - 194 * (1 - eject);
  const groupWidth = 1000 / runs.length;
  const roller = (x: number) => (
    <g transform={`translate(${x} 0)`}>
      <rect x="-36" y="-102" width="80" height="224" rx="15" fill="#130F0A" opacity=".25" />
      <rect
        x="-39"
        y="-112"
        width="78"
        height="224"
        rx="14"
        fill={fill('steel')}
        stroke="#60594D"
        strokeWidth="3"
      />
      <rect x="-22" y="-80" width="44" height="160" rx="8" fill="#0E3336" />
      <rect x="-7" y="-66" width="14" height="132" rx="7" fill="#F94C17" />
      <rect x="-3" y="-64" width="5" height="125" rx="3" fill="#FFCC84" />
      {[-94, 94].map((y) => (
        <circle key={y} cy={y} r="7" fill="#444330" stroke="#DDD1B2" strokeWidth="2" />
      ))}
    </g>
  );

  const printer = (receiver: boolean) => {
    const p = receiver ? printing : reading;
    const x = 155 + 1610 * p;
    return (
      <g transform={`translate(0 ${receiver ? road + 706 : 378})`}>
        <rect x="97" y="-150" width="1742" height="323" rx="96" fill="#030F12" opacity=".54" />
        <rect
          x="88"
          y="-155"
          width="1744"
          height="314"
          rx="86"
          fill="#102622"
          stroke="#061317"
          strokeWidth="5"
        />
        <rect
          x="88"
          y="-160"
          width="1744"
          height="299"
          rx="78"
          fill={fill('paint')}
          stroke="#F5DCA8"
          strokeWidth="2"
        />
        <rect
          x="152"
          y="-109"
          width="1616"
          height="218"
          rx="42"
          fill="#1B2A27"
          stroke="#C8BA96"
          strokeWidth="7"
        />
        <rect x="-8" y="-70" width="1936" height="140" fill={ivory} />
        <rect x="-8" y="-70" width="1936" height="140" fill={fill('perforation')} />
        <g>
          {dots.map(({ color }, i) => {
            const cx = 230 + pitch * (i + 0.5);
            return (
              <rect
                key={i}
                x={cx - side / 2}
                y={-side / 2}
                width={side}
                height={side}
                rx="5"
                fill={color}
                opacity={!receiver ? 1 : Math.max(0, Math.min(1, (x - cx + 25) / 50))}
              />
            );
          })}
          <rect x="0" y="-70" width="1920" height="140" fill={fill('fiber')} opacity=".42" />
        </g>
        {sequence(81).map((i) => (
          <path
            key={i}
            d={`M${200 + i * 19} -83v-${i % 5 === 0 ? 15 : 7}`}
            stroke="#E6CCA0"
            strokeWidth={i % 5 === 0 ? 3 : 2}
          />
        ))}
        {[141, 1779].flatMap((cx) =>
          [-104, 104].map((cy) => (
            <g key={cx + '-' + cy} transform={`translate(${cx} ${cy}) rotate(-42)`}>
              <circle r="12" fill={fill('steel')} stroke="#474033" strokeWidth="3" />
              <path d="M-9 0H9" stroke="#493C35" strokeWidth="4" />
            </g>
          )),
        )}
        <rect x="216" y="81" width="1488" height="17" rx="8" fill={fill('rail')} />
        {roller(x)}
        <rect
          x="384"
          y={receiver ? -154 : 133}
          width="1152"
          height="22"
          rx="11"
          fill="#031A19"
          stroke="#504940"
          strokeWidth="3"
        />
      </g>
    );
  };

  const slip = (
    <g clipPath={fill('feed')}>
      <g transform={`translate(${960 + 22 * bounce} ${receiptY}) rotate(${-4 * bounce})`}>
        <rect x="-526" y="19" width="1080" height="316" fill="#041113" rx="6" opacity=".45" />
        <path
          d={`M-540 -15 H540 V312 ${sequence(72)
            .map(() => 'l-7.5 -7.5 -7.5 7.5')
            .join(' ')} Z`}
          fill="#F5E5BF"
        />
        <rect x="-540" width="1080" height="296" fill={fill('fiber')} />
        <rect x="-540" width="1080" height="52" fill={fill('slot')} opacity={1 - transit} />
        <g fill={dark} fontSize="36" fontWeight="700" letterSpacing="3">
          <text x="-486" y="77">
            {total} 格
          </text>
          <text x="486" y="77" textAnchor="end">
            {runs.length} 条记录
          </text>
          <path d="M-357 63H277l-15 -13m15 13 -15 13" stroke={dark} strokeWidth="3" fill="none" />
        </g>
        <path
          d="M-486 101H486 M-486 260H486"
          stroke={dark}
          strokeDasharray="9 8"
          opacity=".52"
          strokeWidth="3"
        />
        {codes.map((r, i) => {
          const recorded = Math.max(
            0,
            Math.min(r.length, Math.floor((155 + 1610 * reading - 230) / pitch + 0.5) - r.start),
          );
          const reveal = recorded > 0;
          const w = groupWidth;
          const emitting =
            printing > 0 &&
            printing < 1 &&
            155 + 1610 * printing > 230 + r.start * pitch &&
            155 + 1610 * printing <= 230 + (r.start + r.length) * pitch;
          return (
            <g key={i} transform={`translate(${-500 + w * (i + 0.5)} 180)`}>
              {i > 0 && <path d={`M${-w / 2} -55v110`} opacity=".3" stroke={dark} strokeWidth="3" />}
              {reveal && (
                <g transform={`scale(${Math.min(1, w / 268)})`}>
                  <rect x="-116" y="-39" width="78" height="78" rx="5" fill={r.color} />
                  <text
                    x="40"
                    y="31"
                    fontSize={r.length >= 10 ? 72 : 86}
                    fontWeight="900"
                    fill={dark}
                    fontFamily={FONTS.mono}
                    textAnchor="middle"
                  >
                    ×{recorded}
                  </text>
                  {emitting && (
                    <path d="M-115 54H115" stroke={r.color} strokeWidth="9" strokeLinecap="round" />
                  )}
                </g>
              )}
            </g>
          );
        })}
      </g>
    </g>
  );
  return (
    <AbsoluteFill style={{ background: dark }}>
      <svg viewBox="0 0 1920 1080" width="100%" height="100%" fontFamily={FONTS.sans}>
        <defs>
          <linearGradient id={uid + 'cap'} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#082A2D" />
            <stop offset=".8" stopColor="#0B3234" />
            <stop offset="1" stopColor="#0D3437" stopOpacity="0" />
          </linearGradient>
          <radialGradient id={uid + 'table'}>
            <stop stopColor="#236060" />
            <stop offset="1" stopColor="#082A2D" />
          </radialGradient>
          <linearGradient id={uid + 'paint'} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#FFF0C3" />
            <stop offset=".08" stopColor="#CABA96" />
            <stop offset=".38" stopColor="#CBBA91" />
            <stop offset=".72" stopColor="#8B7752" />
            <stop offset=".9" stopColor="#D6BF93" />
            <stop offset="1" stopColor="#766343" />
          </linearGradient>
          <linearGradient id={uid + 'steel'}>
            {['#514C44', '#C5B696', '#FCF9E4', '#826F57', '#C4B59C', '#605F53'].map((color, i) => (
              <stop key={i} offset={i / 5} stopColor={color} />
            ))}
          </linearGradient>
          <linearGradient id={uid + 'rail'} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="#E3DBCA" />
            <stop offset="1" stopColor="#59554E" />
          </linearGradient>
          <linearGradient id={uid + 'slot'} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#402D17" stopOpacity=".63" />
            <stop offset="1" stopColor="#664823" stopOpacity="0" />
          </linearGradient>
          <pattern id={uid + 'fiber'} patternUnits="userSpaceOnUse" width="19" height="23">
            <path d="M0 10l5 1m8 7l3 -1M7 3l-2 -1" stroke="#39200E" strokeWidth="1.4" opacity=".15" />
            <circle cx="13" cy="8" r="1.1" fill="white" opacity=".45" />
          </pattern>
          <pattern id={uid + 'perforation'} patternUnits="userSpaceOnUse" width="44" height="140" y="-70">
            <rect x="12" y="5" width="18" height="10" rx="3" fill={dark} />
            <rect x="12" y="125" width="18" height="10" rx="3" fill={dark} />
          </pattern>
          <clipPath id={uid + 'feed'}>
            <rect x="-50" y="522" width="2020" height={road + 43} />
          </clipPath>
        </defs>
        <rect width="1920" height="1080" fill={fill('table')} />
        <g transform={`translate(0 ${-road * transit})`}>
          {[255, 1665].map((cx, i) => (
            <g key={i} transform={`translate(${cx} 0)`}>
              <path d="M0 500V1750" stroke="#86AD98" opacity=".22" strokeWidth="3" strokeDasharray="12 12" />
              {sequence(5).map((j) => (
                <path
                  key={j}
                  d={`M-30 ${965 + j * 85}l30 26 30 -26`}
                  stroke="#FFE09C"
                  strokeWidth="10"
                  fill="none"
                  opacity={0.68 * bounce}
                />
              ))}
            </g>
          ))}
          {printer(false)}
          {slip}
          {printer(true)}
        </g>
        <rect width="1920" height="211" fill={fill('cap')} />
        {headings.map((title, i) => {
          const start = [0, send, print][i],
            end = [send, print, duration][i];
          const enter = i ? at(frame, start, start + 5) : 1;
          const exit = i < 2 ? at(frame, end - 4, end) : 0;
          return (
            <g
              key={i}
              opacity={enter * (1 - exit)}
              transform={`translate(0 ${(1 - enter) * 20 - exit * 16})`}
            >
              <text
                x="135"
                y="143"
                fontSize={Math.min(92, 1350 / title.length)}
                fontWeight="900"
                fill={ivory}
              >
                {title}
              </text>
              <text
                x="1770"
                y="137"
                textAnchor="end"
                fontSize="48"
                fontFamily={FONTS.mono}
                fontWeight="700"
                fill="#EBC976"
              >
                0{i + 1} / 03
              </text>
            </g>
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};
