import React from "react";
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CINEMA_PALETTE, ED_EASE, ED_FONTS, ED_SPRING, seededRand } from "./editorialTokens";

// Extracted from 中餐申遗成功 @ 35610f9. All event props use local sequence frames.
// The food-specific scenes retain their original motif. See the gallery for each role.
export const MotionBlurXFilter: React.FC<{ id: string; blurX: number }> = ({ id, blurX }) => (
  <svg width={0} height={0} style={{ position: "absolute" }}>
    <defs>
      <filter id={id} x="-25%" y="-10%" width="150%" height="120%">
        <feGaussianBlur in="SourceGraphic" stdDeviation={`${Math.max(0, blurX).toFixed(2)} 0`} />
      </filter>
    </defs>
  </svg>
);

/**
 * 1. 2.5D 视差横移 + 暖金圆印 + 水平动感模糊甩切（底部柔化避让 44px 字幕）
 */
export const ParallaxWhipHeroStage: React.FC<{
  line1: string;
  line2: string;
  punchWord: string;
  punchAtFrame: number;
  whipAtFrame: number;
  whipFinalWord: string;
  whipFinalSub: string;
  silhouetteImg: string;
}> = ({
  line1,
  line2,
  punchWord,
  punchAtFrame,
  whipAtFrame,
  whipFinalWord,
  whipFinalSub,
  silhouetteImg,
}) => {
  const filterId = "whip-" + React.useId().replace(/:/g, "");
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  if (frame >= whipAtFrame) {
    const wLocal = frame - whipAtFrame;
    const blurX = interpolate(wLocal, [0, 5, 13], [34, 10, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: ED_EASE.heavyOut,
    });
    const zoom = interpolate(wLocal, [0, 14, 70], [1.22, 1.0, 1.06], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: ED_EASE.heavyOut,
    });

    return (
      <AbsoluteFill
        style={{
          background: "radial-gradient(ellipse at 50% 46%, #F1EDE5 0%, #DFD9CD 58%, #A9A296 100%)",
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <MotionBlurXFilter id={filterId} blurX={blurX} />
        <div
          style={{
            textAlign: "center",
            transform: `scale(${zoom.toFixed(4)})`,
            filter: blurX > 0.4 ? `url(#${filterId})` : undefined,
            paddingBottom: 56,
          }}
        >
          <div
            style={{
              fontFamily: ED_FONTS.serif,
              fontSize: 22,
              letterSpacing: "0.38em",
              color: CINEMA_PALETTE.vermilion,
              fontWeight: 800,
              marginBottom: 20,
            }}
          >
            {whipFinalSub}
          </div>
          <div
            style={{
              fontFamily: ED_FONTS.serif,
              fontSize: 184,
              fontWeight: 900,
              color: CINEMA_PALETTE.ink,
              letterSpacing: "0.08em",
              lineHeight: 1.0,
              textShadow: "0 18px 44px rgba(0,0,0,0.14)",
            }}
          >
            {whipFinalWord}
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  const bgPanX = interpolate(frame, [0, Math.max(1, whipAtFrame)], [90, -140], {
    extrapolateRight: "clamp",
  });
  const fgPanX = interpolate(frame, [0, Math.max(1, whipAtFrame)], [460, -120], {
    extrapolateRight: "clamp",
    easing: ED_EASE.smooth,
  });
  const sealP =
    frame >= punchAtFrame
      ? spring({ frame: frame - punchAtFrame, fps, config: ED_SPRING.stampDrop })
      : 0;

  return (
    <AbsoluteFill
      style={{
        background: "radial-gradient(ellipse at 50% 48%, #F3F0E8 0%, #E2DDD3 62%, #B5AFA2 100%)",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          transform: `translateX(${bgPanX.toFixed(1)}px)`,
          paddingBottom: 50,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 64 }}>
          <div style={{ textAlign: "left" }}>
            <div
              style={{
                fontFamily: ED_FONTS.serif,
                fontSize: 56,
                fontWeight: 800,
                color: CINEMA_PALETTE.inkMuted,
                letterSpacing: "0.08em",
                marginBottom: 14,
              }}
            >
              {line1}
            </div>
            <div
              style={{
                fontFamily: ED_FONTS.serif,
                fontSize: 132,
                fontWeight: 900,
                color: CINEMA_PALETTE.vermilion,
                letterSpacing: "0.06em",
                lineHeight: 1.0,
              }}
            >
              {line2}
            </div>
          </div>

          {frame >= punchAtFrame && (
            <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <div
                style={{
                  position: "absolute",
                  width: 340,
                  height: 340,
                  borderRadius: "50%",
                  background: `radial-gradient(circle, ${CINEMA_PALETTE.gold} 0%, rgba(212,168,67,0.88) 72%, rgba(212,168,67,0) 100%)`,
                  transform: `scale(${interpolate(sealP, [0, 1], [0.15, 1])})`,
                  opacity: interpolate(sealP, [0, 1], [0, 0.92]),
                }}
              />
              <div
                style={{
                  position: "relative",
                  fontFamily: ED_FONTS.serif,
                  fontSize: 148,
                  fontWeight: 900,
                  color: CINEMA_PALETTE.ink,
                  letterSpacing: "0.06em",
                  transform: `scale(${interpolate(sealP, [0, 1], [1.35, 1])})`,
                }}
              >
                {punchWord}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 前景高速视差真实光影陶罐（保留真实暖陶质感，严禁压成黑影糊块！） */}
      <Img
        src={staticFile(silhouetteImg)}
        style={{
          position: "absolute",
          bottom: 142,
          left: "50%",
          height: 350,
          width: "auto",
          transform: `translateX(${(fgPanX - 180).toFixed(1)}px)`,
          filter: "contrast(1.06) saturate(0.95) drop-shadow(0 20px 36px rgba(32,24,18,0.28))",
          opacity: 0.96,
          pointerEvents: "none",
        }}
      />
    </AbsoluteFill>
  );
};

/**
 * 2. 前景实体深度遮罩 + 黑白绯红极性反转 + 逐句否决划斩（刀更快 / 菜更贵 / 吉尼斯）+ 甩镜「千家万户」
 */
export interface StrikeNote {
  atFrame: number;
  label: string;
}

export const KineticPolarityMaskStage: React.FC<{
  invertAtFrame: number;
  whipAtFrame: number;
  lightMarquee: string;
  darkMarquee: string;
  lightHero: string;
  darkHero: string;
  lightSub?: string;
  darkSub?: string;
  foregroundImg: string;
  strikeNotes?: StrikeNote[];
  whipChars: [string, string, string, string];
  whipSubtitle: string;
}> = ({
  invertAtFrame,
  whipAtFrame,
  lightMarquee,
  darkMarquee,
  lightHero,
  darkHero,
  lightSub,
  darkSub,
  foregroundImg,
  strikeNotes = [],
  whipChars,
  whipSubtitle,
}) => {
  const filterId = "whip-" + React.useId().replace(/:/g, "");
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  if (frame >= whipAtFrame) {
    const wLocal = frame - whipAtFrame;
    const blurX = interpolate(wLocal, [0, 7, 16], [28, 8, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: ED_EASE.heavyOut,
    });
    const slideX = interpolate(wLocal, [0, 14], [420, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: ED_EASE.heavyOut,
    });
    return (
      <AbsoluteFill
        style={{
          background: "linear-gradient(180deg, #E8E4DC 0%, #D9D3C7 62%, #B8B1A4 100%)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <MotionBlurXFilter id={filterId} blurX={blurX} />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "radial-gradient(ellipse at 50% 45%, rgba(244,240,232,0.5) 0%, rgba(16,15,14,0.32) 100%)",
            pointerEvents: "none",
          }}
        />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 44,
            transform: `translateX(${slideX.toFixed(1)}px)`,
            filter: blurX > 0.4 ? `url(#${filterId})` : undefined,
            paddingBottom: 60,
          }}
        >
          {whipChars.map((ch, idx) => {
            const cDelay = idx * 4;
            const p = spring({ frame: Math.max(0, wLocal - cDelay), fps, config: ED_SPRING.stampDrop });
            const op = interpolate(wLocal, [cDelay, cDelay + 5], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            return (
              <div
                key={idx}
                style={{
                  position: "relative",
                  opacity: op,
                  transform: `scale(${interpolate(p, [0, 1], [1.42, 1])}) translateY(${interpolate(p, [0, 1], [24, 0])}px)`,
                }}
              >
                <span
                  style={{
                    fontFamily: ED_FONTS.serif,
                    fontSize: 270,
                    fontWeight: 900,
                    color: idx >= 2 ? CINEMA_PALETTE.vermilion : CINEMA_PALETTE.ink,
                    lineHeight: 0.95,
                    textShadow: "0 18px 40px rgba(0,0,0,0.16)",
                  }}
                >
                  {ch}
                </span>
              </div>
            );
          })}
        </div>
        <div
          style={{
            position: "absolute",
            bottom: 164,
            fontFamily: ED_FONTS.serif,
            fontSize: 34,
            fontWeight: 700,
            letterSpacing: "0.28em",
            color: CINEMA_PALETTE.inkMuted,
            opacity: interpolate(wLocal, [14, 24], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
          }}
        >
          {whipSubtitle}
        </div>
      </AbsoluteFill>
    );
  }

  const isDark = frame >= invertAtFrame;
  const local = isDark ? frame - invertAtFrame : frame;
  const marqueeX = -((frame * 9.5) % 1080);
  const heroPop = spring({ frame: local, fps, config: ED_SPRING.stampDrop });
  const fgScale = interpolate(local, [0, 180], [1.0, 1.09], { extrapolateRight: "clamp" });
  const flashOp =
    isDark && local < 4 ? interpolate(local, [0, 3], [0.85, 0], { extrapolateRight: "clamp" }) : 0;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: isDark ? "#08080A" : "#EBE7DF",
        overflow: "hidden",
      }}
    >
      {/* Layer 1: 高速横向滚动底纹 */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          whiteSpace: "nowrap",
          transform: `translateX(${marqueeX.toFixed(1)}px)`,
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            fontFamily: ED_FONTS.editorialEn,
            fontSize: 400,
            fontWeight: 900,
            fontStyle: "italic",
            letterSpacing: "0.02em",
            color: isDark ? "rgba(182, 34, 28, 0.44)" : "rgba(38, 128, 108, 0.22)",
            lineHeight: 0.9,
          }}
        >
          {(isDark ? darkMarquee : lightMarquee).repeat(4)}
        </div>
      </div>

      {/* Layer 2: 顶天立地巨幅主汉字 */}
      <AbsoluteFill
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          paddingBottom: 102,
        }}
      >
        <div
          style={{
            fontFamily: ED_FONTS.serif,
            fontSize: Math.min(290, 1260 / Math.max(1,Array.from(isDark ? darkHero : lightHero).length)),
            fontWeight: 900,
            letterSpacing: "0.14em",
            color: isDark ? "#F5F1E8" : "#111114",
            transform: `scale(${interpolate(heroPop, [0, 1], [1.26, 1])})`,
            textShadow: isDark
              ? "0 20px 80px rgba(0,0,0,0.85)"
              : "0 12px 42px rgba(235,231,223,0.7)",
          }}
        >
          {isDark ? darkHero : lightHero}
        </div>
      </AbsoluteFill>

      {/* Layer 3: 前景剪影与文字保留少量交叠 */}
      <AbsoluteFill
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          pointerEvents: "none",
        }}
      >
        <Img
          src={staticFile(foregroundImg)}
          style={{
            height: 474,
            width: "auto",
            objectFit: "contain",
            transform: `scale(${fgScale.toFixed(3)}) translateY(259px)`,
            filter: isDark
              ? "grayscale(0.25) contrast(1.22) brightness(0.92) drop-shadow(0 28px 46px rgba(0,0,0,0.92))"
              : "grayscale(0.88) contrast(1.32) brightness(0.82) drop-shadow(0 24px 38px rgba(0,0,0,0.42))",
          }}
        />
      </AbsoluteFill>

      {/* 暗房阶段逐句否决划斩条（「刀更快 ×」「菜更贵 ×」「吉尼斯纪录 ×」） */}
      {isDark && strikeNotes.length > 0 && (
        <div
          style={{
            position: "absolute",
            left: 100,
            right: 100,
            bottom: 148,
            display: "flex",
            justifyContent: "center",
            gap: 58,
          }}
        >
          {strikeNotes.map((sn) => {
            if (frame < sn.atFrame) return null;
            const sLocal = frame - sn.atFrame;
            const p = spring({ frame: sLocal, fps, config: ED_SPRING.crisp });
            const slash = interpolate(sLocal, [5, 13], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: ED_EASE.heavyOut,
            });
            return (
              <div
                key={sn.label}
                style={{
                  position: "relative",
                  fontFamily: ED_FONTS.serif,
                  fontSize: 38,
                  fontWeight: 800,
                  color: "rgba(244,240,232,0.58)",
                  letterSpacing: "0.14em",
                  opacity: interpolate(p, [0, 1], [0, 1]),
                  transform: `translateY(${interpolate(p, [0, 1], [20, 0])}px)`,
                }}
              >
                {sn.label}
                <div
                  style={{
                    position: "absolute",
                    left: -10,
                    right: -10,
                    top: "52%",
                    height: 3.5,
                    backgroundColor: CINEMA_PALETTE.vermilionBright,
                    transform: `scaleX(${slash}) rotate(-4deg)`,
                    transformOrigin: "left center",
                  }}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* 顶部极简眉标 */}
      <div
        style={{
          position: "absolute",
          top: 72,
          left: 0,
          right: 0,
          textAlign: "center",
          fontFamily: ED_FONTS.serif,
          fontSize: 24,
          fontWeight: 700,
          letterSpacing: "0.34em",
          color: isDark ? CINEMA_PALETTE.goldSoft : CINEMA_PALETTE.inkMuted,
        }}
      >
        {isDark ? darkSub : lightSub}
      </div>

      <AbsoluteFill
        style={{
          background: isDark
            ? "radial-gradient(ellipse at 50% 48%, rgba(0,0,0,0) 44%, rgba(5,5,7,0.78) 100%)"
            : "radial-gradient(ellipse at 50% 48%, rgba(0,0,0,0) 50%, rgba(20,18,16,0.28) 100%)",
          pointerEvents: "none",
        }}
      />
      {flashOp > 0.01 && (
        <AbsoluteFill style={{ backgroundColor: "#F5F1E8", opacity: flashOp, pointerEvents: "none" }} />
      )}
    </AbsoluteFill>
  );
};

/**
 * 3. 【中餐原创专属动效】中华名菜堪舆金墨长卷 × 拍案震桌 × 百菜墨卷漩涡 → 光学失焦「天书」
 * 吸收胡波「虚拟相机沿空间轨迹逐点追踪 → 急速拉远 → 失焦塌缩」运动物理，
 * 彻底丢掉科技流程图方块，改用「古瓷青花圆盘印徽 + 金墨毛笔弧线 + 真实中华八大菜系 24 道名菜瀑布 + 拍桌子震荡波」！
 */
export interface BanquetDishNode {
  id: string;
  regionChar: string;
  dishName: string;
  reaction: string;
  x: number;
  y: number;
  enterFrame: number;
  isHero?: boolean;
}

export const CLASSIC_CHINESE_DISHES = [
  "佛跳墙", "东坡肉", "麻婆豆腐", "虾饺皇", "葱烧海参", "叫花鸡",
  "剁椒鱼头", "臭鳜鱼", "清炖狮子头", "过桥米线", "水煮牛肉", "九转大肠",
  "白切鸡", "西湖醋鱼", "毛氏红烧肉", "松鼠鳜鱼", "宫保鸡丁", "烧鹅",
  "德州扒鸡", "开水白菜", "龙井虾仁", "荔枝肉", "小炒黄牛肉", "一品锅",
];

export const CulinaryScrollConstellationStage: React.FC<{
  dishes: BanquetDishNode[];
  slamAtFrame: number;
  zoomOutFrame: number;
  eightCuisinesFrame: number;
  collapseFrame: number;
  orbitLabels?: readonly string[];
  seals?: readonly string[];
  closingLine?: string;
  closingTitle?: string;
}> = ({ dishes, slamAtFrame, zoomOutFrame, eightCuisinesFrame, collapseFrame,
  orbitLabels = CLASSIC_CHINESE_DISHES, seals = ["川", "鲁", "粤", "苏", "浙", "闽", "湘", "徽"],
  closingLine = "八大菜系 · 一张风味地图", closingTitle = "百 味" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  if (!dishes.length || dishes.some((d,i) => i>0 && d.enterFrame <= dishes[i-1].enterFrame)) {
    throw new Error("dishes 不能为空，enterFrame 须按出场顺序递增");
  }
  let focusX = dishes[0].x;
  let focusY = dishes[0].y;
  for (let i = 1; i < dishes.length; i++) {
    const prev = dishes[i - 1];
    const cur = dishes[i];
    if (frame >= cur.enterFrame - 6) {
      const t = interpolate(frame, [cur.enterFrame - 6, cur.enterFrame + 10], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: ED_EASE.smooth,
      });
      focusX = prev.x + (cur.x - prev.x) * t;
      focusY = prev.y + (cur.y - prev.y) * t;
    }
  }

  const zoomOutP = interpolate(frame, [zoomOutFrame, zoomOutFrame + 18], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ED_EASE.heavyOut,
  });
  const camX = focusX * (1 - zoomOutP);
  const camY = focusY * (1 - zoomOutP);
  const camScale = interpolate(zoomOutP, [0, 1], [1.56, 0.88]);

  // 「全得拍桌子」6 帧真实物理震桌冲击（仅此一瞬间触发，沉稳有力不晃眼！）
  const slamLocal = frame - slamAtFrame;
  const slamY =
    slamLocal >= 0 && slamLocal < 10
      ? Math.sin(slamLocal * 1.9) * interpolate(slamLocal, [0, 10], [18, 0])
      : 0;
  const slamRingR =
    slamLocal >= 0
      ? interpolate(slamLocal, [0, 22], [40, 520], { extrapolateRight: "clamp", easing: ED_EASE.heavyOut })
      : 0;
  const slamRingOp =
    slamLocal >= 0
      ? interpolate(slamLocal, [0, 22], [0.75, 0], { extrapolateRight: "clamp" })
      : 0;

  // 八大菜系名菜墨幕涌出
  const cascadeP = interpolate(frame, [eightCuisinesFrame, eightCuisinesFrame + 28], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ED_EASE.heavyOut,
  });

  // 「两眼一抹黑 → 天书」光学失焦塌缩
  const collapseBlur =
    frame >= collapseFrame
      ? interpolate(frame, [collapseFrame, collapseFrame + 14], [0, 15], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: ED_EASE.rackFocus,
        })
      : 0;
  const collapseDim =
    frame >= collapseFrame
      ? interpolate(frame, [collapseFrame, collapseFrame + 14], [1, 0.18], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 1;



  return (
    <AbsoluteFill style={{ backgroundColor: "#0A0908", overflow: "hidden" }}>
      {/* 暗漆描金暖晕底场 */}
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(ellipse 74% 64% at 50% 46%, rgba(196,154,69,0.14) 0%, rgba(18,15,12,0.72) 58%, #070605 100%)",
        }}
      />

      {/* 虚拟 2D 堪舆金墨长卷画布 */}
      <AbsoluteFill
        style={{
          transform: `translateY(${slamY.toFixed(1)}px) scale(${camScale.toFixed(4)}) translate(${(-camX).toFixed(1)}px, ${(-camY).toFixed(1)}px)`,
          transformOrigin: "50% 47%",
          filter: collapseBlur > 0.2 ? `blur(${collapseBlur.toFixed(2)}px)` : undefined,
          opacity: collapseDim,
        }}
      >
        {/* 极细中式堪舆同心罗盘金线 + 金墨飞白连接弧线 + 拍案震荡环 */}
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          <circle cx={960} cy={465} r={210} fill="none" stroke="rgba(212,168,67,0.11)" strokeWidth={1} />
          <circle cx={960} cy={465} r={410} fill="none" stroke="rgba(212,168,67,0.09)" strokeWidth={1} strokeDasharray="4 10" />
          <circle cx={960} cy={465} r={620} fill="none" stroke="rgba(212,168,67,0.06)" strokeWidth={1} />

          {/* 金墨曲线笔迹依次牵引每道代表名菜 */}
          {dishes.slice(1).map((d, idx) => {
            const prev = dishes[idx];
            const drawP = interpolate(frame, [d.enterFrame - 6, d.enterFrame + 10], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: ED_EASE.heavyOut,
            });
            if (drawP <= 0.01) return null;
            const mx = (prev.x + d.x) / 2 + Math.sin((idx + 1) * 1.9) * 85;
            const my = (prev.y + d.y) / 2 - 48;
            const pathD = `M ${960 + prev.x} ${465 + prev.y} Q ${960 + mx} ${465 + my} ${960 + d.x} ${465 + d.y}`;
            return (
              <path
                key={d.id}
                d={pathD}
                fill="none"
                stroke={CINEMA_PALETTE.gold}
                strokeWidth={3}
                strokeLinecap="round"
                strokeOpacity={0.62 * drawP}
                strokeDasharray="1200"
                strokeDashoffset={1200 * (1 - drawP)}
              />
            );
          })}

          {/* 拍案震桌声波金环 */}
          {slamRingOp > 0.01 && (
            <circle
              cx={960}
              cy={465}
              r={slamRingR}
              fill="none"
              stroke={CINEMA_PALETTE.vermilionBright}
              strokeWidth={4}
              opacity={slamRingOp}
            />
          )}
        </svg>

        {/* 八大菜系 24 道真实名菜飞瀑背景层（说到「八大菜系几万道菜」时涌满画卷，营造压迫感！） */}
        {cascadeP > 0.01 && (
          <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
            {orbitLabels.map((name, idx) => {
              const ang = (idx / orbitLabels.length) * Math.PI * 2 + (frame - eightCuisinesFrame) * 0.005;
              const ring = idx % 2 === 0 ? 485 : 640;
              const px = 960 + Math.cos(ang) * ring * 1.18;
              const py = 465 + Math.sin(ang) * ring * 0.62;
              const itemP = interpolate(cascadeP, [idx * 0.02, Math.min(1, idx * 0.02 + 0.35)], [0, 1], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              });
              return (
                <div
                  key={name}
                  style={{
                    position: "absolute",
                    left: px,
                    top: py,
                    transform: `translate(-50%, -50%) scale(${interpolate(itemP, [0, 1], [0.6, 1])})`,
                    opacity: itemP * 0.68,
                    fontFamily: ED_FONTS.serif,
                    fontSize: 28,
                    fontWeight: 700,
                    color: idx % 3 === 0 ? CINEMA_PALETTE.goldSoft : CINEMA_PALETTE.ivoryMuted,
                    letterSpacing: "0.14em",
                    whiteSpace: "nowrap",
                  }}
                >
                  {name}
                </div>
              );
            })}

            {/* 八大菜系朱红篆印环绕中心 */}
            {seals.map((ch, idx) => {
              const ang = (idx / seals.length) * Math.PI * 2 - Math.PI / 2;
              const sx = 960 + Math.cos(ang) * 335;
              const sy = 465 + Math.sin(ang) * 235;
              const sp = interpolate(cascadeP, [idx * 0.04, Math.min(1, idx * 0.04 + 0.3)], [0, 1], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              });
              return (
                <div
                  key={ch}
                  style={{
                    position: "absolute",
                    left: sx,
                    top: sy,
                    width: 64,
                    height: 64,
                    marginLeft: -32,
                    marginTop: -32,
                    border: `2px solid ${CINEMA_PALETTE.vermilionBright}`,
                    backgroundColor: "rgba(176,46,38,0.22)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontFamily: ED_FONTS.serif,
                    fontSize: 34,
                    fontWeight: 900,
                    color: CINEMA_PALETTE.ivory,
                    opacity: sp,
                    transform: `scale(${interpolate(sp, [0, 1], [1.6, 1])})`,
                  }}
                >
                  {ch}
                </div>
              );
            })}
          </div>
        )}

        {/* 主角名菜青瓷描金圆盘印徽（绝非科技玻璃卡片！） */}
        {dishes.map((d) => {
          if (frame < d.enterFrame - 2) return null;
          const p = spring({ frame: Math.max(0, frame - d.enterFrame), fps, config: ED_SPRING.stampDrop });
          const diameter = d.isHero ? 248 : 210;
          return (
            <div
              key={d.id}
              style={{
                position: "absolute",
                left: 960 + d.x,
                top: 465 + d.y,
                width: diameter,
                height: diameter,
                marginLeft: -diameter / 2,
                marginTop: -diameter / 2,
                borderRadius: "50%",
                background:
                  "radial-gradient(circle at 35% 30%, #24211D 0%, #141210 68%, #0A0908 100%)",
                border: `2px solid ${d.isHero ? CINEMA_PALETTE.gold : "rgba(212,168,67,0.58)"}`,
                boxShadow:
                  "0 22px 60px rgba(0,0,0,0.85), inset 0 0 0 8px rgba(212,168,67,0.1)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                opacity: interpolate(p, [0, 1], [0, 1]),
                transform: `scale(${interpolate(p, [0, 1], [1.32, 1])})`,
              }}
            >
              {/* 朱红地域单字印记 */}
              <div
                style={{
                  width: 34,
                  height: 34,
                  backgroundColor: CINEMA_PALETTE.vermilion,
                  color: CINEMA_PALETTE.ivory,
                  fontFamily: ED_FONTS.serif,
                  fontSize: 21,
                  fontWeight: 900,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 10,
                }}
              >
                {d.regionChar}
              </div>
              <div
                style={{
                  fontFamily: ED_FONTS.serif,
                  fontSize: d.isHero ? 36 : 32,
                  fontWeight: 900,
                  color: CINEMA_PALETTE.ivory,
                  letterSpacing: "0.08em",
                }}
              >
                {d.dishName}
              </div>
              <div
                style={{
                  marginTop: 6,
                  fontFamily: ED_FONTS.sans,
                  fontSize: 18,
                  color: CINEMA_PALETTE.goldSoft,
                  letterSpacing: "0.08em",
                }}
              >
                {d.reaction}
              </div>
            </div>
          );
        })}
      </AbsoluteFill>

      {/* 光学失焦塌缩定格：「{closingTitle}」 */}
      {frame >= collapseFrame && (
        <AbsoluteFill
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            paddingBottom: 60,
          }}
        >
          <div
            style={{
              fontFamily: ED_FONTS.serif,
              fontSize: 32,
              letterSpacing: "0.28em",
              color: CINEMA_PALETTE.goldSoft,
              marginBottom: 18,
              opacity: interpolate(frame, [collapseFrame, collapseFrame + 10], [0, 1], { extrapolateRight: "clamp" }),
            }}
          >
            {closingLine}
          </div>
          <div
            style={{
              fontFamily: ED_FONTS.serif,
              fontSize: 192,
              fontWeight: 900,
              color: CINEMA_PALETTE.ivory,
              letterSpacing: "0.26em",
              textShadow: "0 18px 80px rgba(0,0,0,0.96)",
              opacity: interpolate(frame, [collapseFrame + 4, collapseFrame + 14], [0, 1], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              }),
            }}
          >
            {closingTitle}
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

/**
 * 4. 【中餐原创专属动效】黑漆描金非遗册封长卷 × 3D 微距相机追随金箔笔锋 × 朱红方印落款
 * 吸收胡波《跨领域学习 114–121s》的「深 3D 微距镜头追随展开文字 → 摆正拉远落章」运动语法，
 * 彻底抛弃圆角 AI 聊天输入框外壳，改用传统「黑漆描金乌丝栏长卷 + 卷轴木轴 + 金箔流光笔锋 + 篆刻方印」！
 */
export const ImperialScrollInscription3D: React.FC<{
  headerText: string;
  mainTitle: string;
  officialSubtitle: string;
  metaLeft: string;
  metaRight: string;
  pullbackFrame: number;
  sealLines: [string, string];
}> = ({ headerText, mainTitle, officialSubtitle, metaLeft, metaRight, pullbackFrame, sealLines }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const revealP = interpolate(frame, [4, Math.max(20, pullbackFrame - 6)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const pullP = interpolate(frame, [pullbackFrame, pullbackFrame + 22], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ED_EASE.heavyOut,
  });

  // 3D 微距相机沿金箔展开笔锋从左向右平移追焦，随后摆正拉远露出整卷长卷与朱红国印！
  const trackX = interpolate(revealP, [0, 1], [340, -310]) * (1 - pullP);
  const trackY = interpolate(revealP, [0, 1], [24, -14]) * (1 - pullP);
  const scale = interpolate(pullP, [0, 1], [1.62, 0.98]);
  const rotX = interpolate(pullP, [0, 1], [22, 7]);
  const rotY = interpolate(pullP, [0, 1], [-17, -4]);
  const rotZ = interpolate(pullP, [0, 1], [-7.5, -1.0]);

  const sealP =
    frame >= pullbackFrame + 8
      ? spring({ frame: frame - (pullbackFrame + 8), fps, config: ED_SPRING.stampDrop })
      : 0;
  const sealRingP = interpolate(frame, [pullbackFrame + 10, pullbackFrame + 28], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ED_EASE.heavyOut,
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#060607",
        perspective: 1400,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(ellipse 68% 60% at 50% 46%, rgba(212,168,67,0.16) 0%, rgba(12,10,8,0.85) 60%, #050506 100%)",
        }}
      />

      {/* 3D 深视角黑漆描金传统长卷（0 聊天框圆角、0 代码光标！） */}
      <div
        style={{
          position: "relative",
          width: 1480,
          minHeight: 410,
          padding: "56px 96px 52px",
          background: "linear-gradient(160deg, #161412 0%, #0E0D0C 55%, #0A0908 100%)",
          borderTop: "2px solid rgba(212,168,67,0.68)",
          borderBottom: "2px solid rgba(212,168,67,0.68)",
          boxShadow: "0 52px 140px rgba(0,0,0,0.95)",
          transform: `translate(${trackX.toFixed(1)}px, ${trackY.toFixed(1)}px) scale(${scale.toFixed(4)}) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) rotateZ(${rotZ.toFixed(2)}deg)`,
          transformStyle: "preserve-3d",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        {/* 左右紫檀卷轴木杆装饰边 */}
        <div
          style={{
            position: "absolute",
            left: 0,
            top: -14,
            bottom: -14,
            width: 24,
            background: "linear-gradient(90deg, #2B1D14, #523826, #21150E)",
            borderRight: "1px solid rgba(212,168,67,0.5)",
          }}
        />
        <div
          style={{
            position: "absolute",
            right: 0,
            top: -14,
            bottom: -14,
            width: 24,
            background: "linear-gradient(90deg, #21150E, #523826, #2B1D14)",
            borderLeft: "1px solid rgba(212,168,67,0.5)",
          }}
        />

        {/* 古籍乌丝栏细金竖界格底纹 */}
        <div
          style={{
            position: "absolute",
            inset: "22px 44px",
            backgroundImage:
              "repeating-linear-gradient(90deg, rgba(212,168,67,0.06) 0px, rgba(212,168,67,0.06) 1px, transparent 1px, transparent 68px)",
            border: "1px solid rgba(212,168,67,0.18)",
            pointerEvents: "none",
          }}
        />

        {/* 卷首题签 */}
        <div
          style={{
            position: "relative",
            fontFamily: ED_FONTS.serif,
            fontSize: 21,
            letterSpacing: "0.34em",
            color: CINEMA_PALETTE.goldSoft,
          }}
        >
          {headerText}
        </div>

        {/* 核心鎏金大名录（沿金箔光晕笔锋从左向右丝滑显影！） */}
        <div style={{ position: "relative", margin: "28px 0" }}>
          <div
            style={{
              fontFamily: ED_FONTS.serif,
              fontSize: 82,
              fontWeight: 900,
              color: CINEMA_PALETTE.goldSoft,
              letterSpacing: "0.14em",
              marginBottom: 14,
              clipPath: `inset(0 ${Math.max(0, 100 - revealP * 320).toFixed(1)}% 0 0)`,
            }}
          >
            {mainTitle}
          </div>

          <div style={{ position: "relative", display: "inline-block" }}>
            <div
              style={{
                fontFamily: ED_FONTS.serif,
                fontSize: 48,
                fontWeight: 800,
                color: CINEMA_PALETTE.ivory,
                letterSpacing: "0.08em",
                lineHeight: 1.38,
                clipPath: `inset(0 ${(100 - revealP * 100).toFixed(1)}% 0 0)`,
              }}
            >
              {officialSubtitle}
            </div>

            {/* 移动金箔流光笔锋（替代冷冰冰的代码光标！） */}
            {frame < pullbackFrame && (
              <div
                style={{
                  position: "absolute",
                  top: -8,
                  bottom: -8,
                  left: `${(revealP * 100).toFixed(1)}%`,
                  width: 36,
                  marginLeft: -18,
                  background:
                    "radial-gradient(ellipse at center, rgba(230,199,122,0.85) 0%, rgba(212,168,67,0.22) 55%, transparent 100%)",
                  pointerEvents: "none",
                }}
              />
            )}
          </div>
        </div>

        {/* 卷尾打包规模落款 */}
        <div
          style={{
            position: "relative",
            paddingTop: 22,
            borderTop: "1px solid rgba(212,168,67,0.24)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontFamily: ED_FONTS.serif,
            fontSize: 24,
            color: CINEMA_PALETTE.ivoryMuted,
            letterSpacing: "0.14em",
          }}
        >
          <span>{metaLeft}</span>
          <span style={{ color: CINEMA_PALETTE.goldSoft, paddingRight: 150 }}>{metaRight}</span>
        </div>

        {/* 右下角传统朱红篆刻方印（「申遗 / 通过」，落印伴随柔和印泥扩散环） */}
        {frame >= pullbackFrame + 8 && (
          <div
            style={{
              position: "absolute",
              right: 84,
              bottom: 48,
              width: 112,
              height: 112,
              border: `4px solid ${CINEMA_PALETTE.vermilionBright}`,
              backgroundColor: "rgba(176,46,38,0.18)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: ED_FONTS.serif,
              fontSize: 34,
              fontWeight: 900,
              lineHeight: 1.15,
              letterSpacing: "0.14em",
              color: CINEMA_PALETTE.vermilionBright,
              opacity: interpolate(sealP, [0, 1], [0, 0.96]),
              transform: `rotate(-5deg) scale(${interpolate(sealP, [0, 1], [1.9, 1])})`,
              boxShadow: "0 0 34px rgba(212,64,52,0.34)",
            }}
          >
            <div>{sealLines[0]}</div>
            <div>{sealLines[1]}</div>
            {/* 落印冲击金红环 */}
            <div
              style={{
                position: "absolute",
                inset: -24,
                border: `1.5px solid ${CINEMA_PALETTE.vermilionBright}`,
                opacity: (1 - sealRingP) * 0.7,
                transform: `scale(${interpolate(sealRingP, [0, 1], [0.9, 1.55])})`,
              }}
            />
          </div>
        )}
      </div>

      <AbsoluteFill
        style={{
          background:
            "radial-gradient(ellipse 72% 66% at 50% 48%, rgba(6,6,8,0) 44%, rgba(6,6,8,0.82) 100%)",
          pointerEvents: "none",
        }}
      />
    </AbsoluteFill>
  );
};

/**
 * 5. 极简墨点扩张为中央电影纵窗 + 横向扫字 + 纸底瞬转暗房 + 破窗爆出「东方饮食宇宙」
 */
export const CenterPortalInvertStage: React.FC<{
  sweepText: string;
  invertAtFrame: number;
  burstAtFrame: number;
  burstHeadline: string;
  burstSub: string;
  portalImg1: string;
  portalImg2: string;
}> = ({
  sweepText,
  invertAtFrame,
  burstAtFrame,
  burstHeadline,
  burstSub,
  portalImg1,
  portalImg2,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  if (invertAtFrame <= 16 || burstAtFrame <= invertAtFrame) throw new Error("开窗至少 17 帧，翻转后才能揭底");
  const isDark = frame >= invertAtFrame;
  const isBurst = frame >= burstAtFrame;

  const portalW = interpolate(frame, [0, 10, 26, invertAtFrame + 10], [8, 42, 340, 480], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ED_EASE.heavyOut,
  });
  const portalH = interpolate(frame, [0, 10, 26, invertAtFrame + 10], [8, 42, 460, 620], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ED_EASE.heavyOut,
  });
  const portalRadius = interpolate(frame, [10, 24], [50, 4], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const sweepClip = interpolate(frame, [12, 34], [0, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ED_EASE.heavyOut,
  });
  const burstP = isBurst ? spring({ frame: frame - burstAtFrame, fps, config: ED_SPRING.stampDrop }) : 0;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: isDark ? "#08090C" : "#ECE8E0",
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 60,
          right: 60,
          top: 80,
          transform: "translateY(0)",
          textAlign: "center",
          fontFamily: ED_FONTS.serif,
          fontSize: Math.min(86, 1550 / Math.max(1, Array.from(sweepText).length)),
          fontWeight: 900,
          letterSpacing: "0.01em",
          color: isDark ? "rgba(244,240,232,0.91)" : "#161513",
          whiteSpace: "nowrap",
          clipPath: `inset(0 ${(100 - sweepClip).toFixed(1)}% 0 0)`,
          opacity: isBurst ? 0 : 1,
        }}
      >
        {sweepText}
      </div>

      <div
        style={{
          position: "relative",
          width: portalW,
          height: portalH,
          borderRadius: portalRadius,
          overflow: "hidden",
          backgroundColor: "#0D0E12",
          boxShadow: isDark
            ? "0 36px 110px rgba(0,0,0,0.92), 0 0 0 1px rgba(212,168,67,0.34)"
            : "0 24px 70px rgba(0,0,0,0.34)",
          marginTop: 20,
          transform: "scale(" + (1 + .29*burstP) + ")",
        }}
      >
        {frame >= 14 && (
          <Img
            src={staticFile(isBurst ? portalImg2 : portalImg1)}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              opacity: interpolate(frame, [14, 24], [0, 1], { extrapolateRight: "clamp" }),
              transform: `scale(${interpolate(frame, [14, 200], [1.06, 1.18], { extrapolateRight: "clamp" })})`,
            }}
          />
        )}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "linear-gradient(180deg, rgba(6,6,8,0.12) 0%, rgba(6,6,8,0.62) 100%)",
          }}
        />
      </div>

      {isBurst && (
        <div
          style={{
            position: "absolute",
            left: 20,
            right: 20,
            top: "50%",
            transform: `translateY(-54%) scale(${interpolate(burstP, [0, 1], [0.68, 1])})`,
            textAlign: "center",
            opacity: interpolate(burstP, [0, 1], [0, 1]),
          }}
        >
          <div
            style={{
              fontFamily: ED_FONTS.serif,
              fontSize: Math.min(108,380 / Math.max(1, Array.from(burstHeadline).length)),
              fontWeight: 900,
              color: CINEMA_PALETTE.ivory,
              letterSpacing: "0.08em",
              textShadow: "0 12px 54px rgba(0,0,0,0.96), 0 2px 14px rgba(0,0,0,0.98)",
            }}
          >
            {burstHeadline}
          </div>
          <div
            style={{
              marginTop: 18,
              fontFamily: ED_FONTS.serif,
              fontSize: 32,
              fontWeight: 700,
              color: CINEMA_PALETTE.goldSoft,
              letterSpacing: "0.24em",
              textShadow: "0 4px 20px rgba(0,0,0,0.95)",
            }}
          >
            {burstSub}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};

/**
 * 6. 【中餐原创专属动效】西方冷调精密机械刻度盘 → 瞬融绽放 3D 倾斜旋转二十四节气天文日晷
 * 精准贴合台词：「西方做菜讲究科学配比 烤箱几度 盐放几克 → 而中国人讲究不时不食 老天爷哪个节气给什么菜咱们就吃什么」
 */
export const PrecisionVsSolarDialStage: React.FC<{
  ovenFrame: number;
  seasonFrame: number;
  solarFrame: number;
  precisionLabel?: string;
  seasonLabel?: string;
  motto?: string;
  terms?: readonly {term: string; food: string}[];
}> = ({ ovenFrame, seasonFrame, solarFrame, precisionLabel = "科学配比", seasonLabel = "二十四节气", motto = "不时不食", terms }) => {
  const frame = useCurrentFrame();

  const morphP = interpolate(frame, [seasonFrame - 2, seasonFrame + 16], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ED_EASE.heavyOut,
  });

  // 机械游标步进卡位（模拟精密烤箱温度计与电子克秤）
  const ovenDeg = Math.round(
    interpolate(frame, [ovenFrame - 4, ovenFrame + 16], [120, 180], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: ED_EASE.heavyOut,
    })
  );
  const saltG = interpolate(frame, [ovenFrame + 8, ovenFrame + 28], [0.5, 3.5], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ED_EASE.heavyOut,
  });

  // 3D 倾斜旋转二十四节气天文星盘
  const dialRot = interpolate(frame, [seasonFrame, seasonFrame + 240], [-18, 42], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const solarTerms = terms ?? [
    { term: "立春", food: "春笋" },
    { term: "谷雨", food: "香椿" },
    { term: "芒种", food: "青梅" },
    { term: "小暑", food: "鲜藕" },
    { term: "白露", food: "肥蟹" },
    { term: "霜降", food: "柿子" },
    { term: "立冬", food: "羊肉" },
    { term: "冬至", food: "饺子" },
  ];

  // 从冷灰精密实验纸底平滑过渡到暖宣纸古金天文底场
  return (
    <AbsoluteFill
      style={{
        background:
          morphP > 0.5
            ? "radial-gradient(ellipse at 50% 46%, #F3EFE6 0%, #DFD8C8 56%, #9E9484 100%)"
            : "radial-gradient(ellipse at 50% 46%, #ECEFF2 0%, #D5DBE1 58%, #959CA5 100%)",
        overflow: "hidden",
        perspective: 1200,
      }}
    >
      {/* Phase 1: 西方精密机械刻度盘（退场时柔和缩小虚化） */}
      {morphP < 0.96 && (
        <AbsoluteFill
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            paddingBottom: 60,
            opacity: 1 - morphP,
            transform: `scale(${interpolate(morphP, [0, 1], [1, 0.86])})`,
            filter: morphP > 0.1 ? `blur(${(morphP * 10).toFixed(1)}px)` : undefined,
          }}
        >
          <div
            style={{
              fontFamily: ED_FONTS.serif,
              fontSize: 22,
              letterSpacing: "0.34em",
              color: CINEMA_PALETTE.porcelainBlue,
              marginBottom: 30,
            }}
          >
            {precisionLabel}
          </div>

          {/* 极简精密刻度尺 SVG */}
          <svg width={960} height={110} viewBox="0 0 960 110" style={{ marginBottom: 22 }}>
            <line x1={60} y1={55} x2={900} y2={55} stroke="rgba(20,24,30,0.3)" strokeWidth={1.5} />
            {Array.from({ length: 43 }).map((_, idx) => {
              const x = 60 + idx * 20;
              const isMaj = idx % 5 === 0;
              return (
                <line
                  key={idx}
                  x1={x}
                  y1={isMaj ? 32 : 44}
                  x2={x}
                  y2={55}
                  stroke={isMaj ? "#1D2430" : "rgba(29,36,48,0.35)"}
                  strokeWidth={isMaj ? 2 : 1}
                />
              );
            })}
            {/* 移动精密游标指针 */}
            <polygon
              points={`${60 + (ovenDeg - 100) * 6.5},58 ${50 + (ovenDeg - 100) * 6.5},78 ${70 + (ovenDeg - 100) * 6.5},78`}
              fill={CINEMA_PALETTE.porcelainBlue}
            />
          </svg>

          <div style={{ display: "flex", alignItems: "baseline", gap: 96 }}>
            <div style={{ textAlign: "center" }}>
              <div
                style={{
                  fontFamily: ED_FONTS.impactEn,
                  fontSize: 148,
                  color: CINEMA_PALETTE.ink,
                  fontVariantNumeric: "tabular-nums",
                  lineHeight: 0.96,
                }}
              >
                {ovenDeg}°C
              </div>
              <div style={{ marginTop: 12, fontFamily: ED_FONTS.sans, fontSize: 39, color: CINEMA_PALETTE.inkMuted }}>
                烤箱精确温控
              </div>
            </div>

            <div style={{ width: 1.5, height: 140, backgroundColor: "rgba(20,24,30,0.18)" }} />

            <div style={{ textAlign: "center" }}>
              <div
                style={{
                  fontFamily: ED_FONTS.impactEn,
                  fontSize: 148,
                  color: CINEMA_PALETTE.porcelainBlue,
                  fontVariantNumeric: "tabular-nums",
                  lineHeight: 0.96,
                }}
              >
                {saltG.toFixed(1)}g
              </div>
              <div style={{ marginTop: 12, fontFamily: ED_FONTS.sans, fontSize: 39, color: CINEMA_PALETTE.inkMuted }}>
                食盐克重计量
              </div>
            </div>
          </div>
        </AbsoluteFill>
      )}

      {/* Phase 2: 3D 倾斜旋转{seasonLabel}天文日晷 + 节令时蔬点亮 */}
      {morphP > 0.05 && (
        <AbsoluteFill
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            opacity: morphP,
            paddingBottom: 50,
          }}
        >
          {/* 3D 倾斜旋转天体日晷盘 */}
          <div
            style={{
              position: "relative",
              width: 780,
              height: 780,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transform: `rotateX(22deg) scale(${interpolate(morphP, [0, 1], [0.76, 1.04])})`,
              transformStyle: "preserve-3d",
            }}
          >
            <svg
              width={780}
              height={780}
              viewBox="-390 -390 780 780"
              style={{
                position: "absolute",
                transform: `rotate(${dialRot.toFixed(2)}deg)`,
              }}
            >
              <circle cx={0} cy={0} r={345} fill="none" stroke="rgba(36,92,58,0.28)" strokeWidth={1.6} />
              <circle cx={0} cy={0} r={270} fill="none" stroke="rgba(212,168,67,0.62)" strokeWidth={1.5} strokeDasharray="5 8" />
              <circle cx={0} cy={0} r={175} fill="rgba(243,239,230,0.55)" stroke="rgba(20,20,23,0.18)" strokeWidth={1.2} />
              {Array.from({ length: 24 }).map((_, i) => {
                const a = (i / 24) * Math.PI * 2;
                return (
                  <line
                    key={i}
                    x1={Math.cos(a) * 270}
                    y1={Math.sin(a) * 270}
                    x2={Math.cos(a) * 345}
                    y2={Math.sin(a) * 345}
                    stroke={i % 3 === 0 ? CINEMA_PALETTE.pine : "rgba(20,20,23,0.2)"}
                    strokeWidth={i % 3 === 0 ? 2.2 : 1}
                  />
                );
              })}
            </svg>

            {/* 八大核心节气 + 时令食材随盘旋动亮起 */}
            {solarTerms.map((st, idx) => {
              const ang = ((idx / solarTerms.length) * 360 + dialRot) * (Math.PI / 180);
              const px = Math.cos(ang) * 308;
              const py = Math.sin(ang) * 308;
              const showFood = frame >= solarFrame;
              return (
                <div
                  key={st.term}
                  style={{
                    position: "absolute",
                    left: "50%",
                    top: "50%",
                    transform: `translate(${(px - 44).toFixed(1)}px, ${(py - 28).toFixed(1)}px)`,
                    width: 88,
                    textAlign: "center",
                  }}
                >
                  <div
                    style={{
                      fontFamily: ED_FONTS.serif,
                      fontSize: 32,
                      fontWeight: 900,
                      color: CINEMA_PALETTE.pine,
                    }}
                  >
                    {st.term}
                  </div>
                  {showFood && (
                    <div
                      style={{
                        marginTop: 2,
                        fontFamily: ED_FONTS.sans,
                        fontSize: 26,
                        fontWeight: 700,
                        color: CINEMA_PALETTE.vermilion,
                      }}
                    >
                      {st.food}
                    </div>
                  )}
                </div>
              );
            })}

            {/* 日晷正中稳重矗立「{motto}」 */}
            <div style={{ position: "relative", textAlign: "center" }}>
              <div
                style={{
                  fontFamily: ED_FONTS.serif,
                  fontSize: 28,
                  letterSpacing: "0.32em",
                  color: CINEMA_PALETTE.pine,
                  marginBottom: 8,
                }}
              >
                {seasonLabel}
              </div>
              <div
                style={{
                  fontFamily: ED_FONTS.serif,
                  fontSize: 88,
                  fontWeight: 900,
                  color: CINEMA_PALETTE.ink,
                  letterSpacing: "0.1em",
                  lineHeight: 1.0,
                }}
              >
                {motto}
              </div>
            </div>
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

/**
 * 7. 【中餐原创专属动效】冷调四人分餐格 → 暖灯余烬破格 + 3D 俯仰倾角 + 瓷盘聚合成旋转红木大圆桌与六双乌木筷向心共夹
 * 吸收胡波「分→合 + 几何涟漪 + 3D 拉远」运动语法，彻底抛弃粉红圆点「老师/学生」外皮，100% 为「分餐 vs 大圆桌一双筷子」台词定制！
 */
export const TableGatherChoreographyStage: React.FC<{
  gatherAtFrame: number;
  apartLabel?: string;
  togetherLabel?: string;
  centerpiece?: string;
}> = ({ gatherAtFrame, apartLabel = "分餐 · 一人一盘", togetherLabel = "合餐 · 围桌共享", centerpiece = "团圆" }) => {
  const frame = useCurrentFrame();

  const p = interpolate(frame, [gatherAtFrame, gatherAtFrame + 28], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ED_EASE.heavyOut,
  });

  // 3D 俯仰角：分餐时冷漠正俯视 (0°) → 圆桌时温暖 3D 俯角 (28°) + 圆盘缓慢旋转！
  const rotX = interpolate(p, [0, 1], [0, 28]);
  const lazySusanRot = interpolate(frame, [gatherAtFrame, gatherAtFrame + 180], [0, 32], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // 4 个独立分餐冷盘初始位置 (2x2 冷漠分割) → 丝滑归位聚拢成大圆桌中心热菜！
  const isolatedCoords = [
    { x: -300, y: -155 },
    { x: 300, y: -155 },
    { x: -300, y: 155 },
    { x: 300, y: 155 },
  ];

  // 6 碗围绕旋转大圆桌的热菜 + 6 双从四周向心伸出的乌木筷子
  const bowlAngles = [0, 60, 120, 180, 240, 300];
  const chopstickP = interpolate(p, [0.42, 1.0], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ED_EASE.heavyOut,
  });

  return (
    <AbsoluteFill
      style={{
        background:
          p < 0.35
            ? "radial-gradient(ellipse at 50% 46%, #ECEFF3 0%, #D4DAE2 62%, #8F98A3 100%)"
            : "radial-gradient(ellipse at 50% 45%, #3B2418 0%, #1C120D 52%, #080605 100%)",
        perspective: 1200,
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {/* 顶部标题随画面冷暖自动翻色 */}
      <div
        style={{
          position: "absolute",
          top: 78,
          left: 0,
          right: 0,
          textAlign: "center",
          fontFamily: ED_FONTS.serif,
          fontSize: 60,
          fontWeight: 900,
          letterSpacing: "0.24em",
          color: p < 0.35 ? CINEMA_PALETTE.ink : CINEMA_PALETTE.goldSoft,
        }}
      >
        {p < 0.35 ? apartLabel : togetherLabel}
      </div>

      {/* 3D 餐桌舞台 */}
      <div
        style={{
          position: "relative",
          width: 1400,
          height: 760,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          transform: "translateY(24px) scale(1.19) " + `rotateX(${rotX.toFixed(2)}deg)`,
          transformStyle: "preserve-3d",
        }}
      >
        {/* 冷漠分餐十字隔离线（随聚拢柔和消散） */}
        {p < 0.8 && (
          <svg
            width={1400}
            height={760}
            style={{ position: "absolute", inset: 0, opacity: Math.max(0, 1 - p * 1.6) }}
          >
            <line x1={700} y1={130} x2={700} y2={630} stroke="rgba(25,30,38,0.22)" strokeWidth={1.5} strokeDasharray="6 8" />
            <line x1={260} y1={380} x2={1140} y2={380} stroke="rgba(25,30,38,0.22)" strokeWidth={1.5} strokeDasharray="6 8" />
          </svg>
        )}

        {/* 温润红木大圆桌与玻璃转盘（从中心绽放升起） */}
        {p > 0.12 && (
          <div
            style={{
              position: "absolute",
              width: 560,
              height: 560,
              borderRadius: "50%",
              background:
                "radial-gradient(circle at 42% 35%, #5A281A 0%, #3A1810 62%, #220D08 100%)",
              border: `3px solid ${CINEMA_PALETTE.gold}`,
              boxShadow:
                "0 38px 110px rgba(0,0,0,0.88), 0 0 90px rgba(212,168,67,0.26)",
              opacity: interpolate(p, [0.12, 0.5], [0, 1], { extrapolateRight: "clamp" }),
              transform: `scale(${interpolate(p, [0.12, 1], [0.42, 1.0])}) rotate(${lazySusanRot.toFixed(2)}deg)`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {/* 内圈旋转玻璃转盘 + 6 碗共享热菜 */}
            <div
              style={{
                width: 370,
                height: 370,
                borderRadius: "50%",
                border: "1.5px solid rgba(230,199,122,0.45)",
                background: "rgba(255,232,190,0.06)",
                position: "relative",
              }}
            >
              {bowlAngles.map((deg) => {
                const rad = (deg * Math.PI) / 180;
                const bx = 185 + Math.cos(rad) * 116;
                const by = 185 + Math.sin(rad) * 116;
                return (
                  <div
                    key={deg}
                    style={{
                      position: "absolute",
                      left: bx - 34,
                      top: by - 34,
                      width: 68,
                      height: 68,
                      borderRadius: "50%",
                      background: "radial-gradient(circle at 35% 30%, #F5EFE4 0%, #D9CDB8 72%, #A6957C 100%)",
                      border: "2px solid rgba(212,168,67,0.65)",
                      boxShadow: "0 8px 20px rgba(0,0,0,0.5)",
                    }}
                  >
                    <div
                      style={{
                        position: "absolute",
                        inset: 10,
                        borderRadius: "50%",
                        background:
                          deg % 120 === 0
                            ? "radial-gradient(circle, #B83A28, #6E1C12)"
                            : "radial-gradient(circle, #C88C38, #7A4B16)",
                      }}
                    />
                  </div>
                );
              })}

              {/* 桌面中心汤盅 */}
              <div
                style={{
                  position: "absolute",
                  left: 185 - 42,
                  top: 185 - 42,
                  width: 84,
                  height: 84,
                  borderRadius: "50%",
                  background: "radial-gradient(circle at 35% 30%, #F8F3EA 0%, #D8CBB4 100%)",
                  border: `2.5px solid ${CINEMA_PALETTE.gold}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontFamily: ED_FONTS.serif,
                  fontSize: 28,
                  fontWeight: 900,
                  color: CINEMA_PALETTE.vermilion,
                  transform: `rotate(${(-lazySusanRot).toFixed(2)}deg)`,
                }}
              >
                {centerpiece}
              </div>
            </div>
          </div>
        )}

        {/* 六双乌木金顶筷子从四周向心共夹（精准呼应「一张圆桌 一双筷子」！） */}
        {chopstickP > 0.02 &&
          bowlAngles.map((deg) => {
            const rad = ((deg + 30) * Math.PI) / 180;
            const reach = interpolate(chopstickP, [0, 1], [430, 295]);
            const cx = 700 + Math.cos(rad) * reach;
            const cy = 380 + Math.sin(rad) * reach;
            return (
              <div
                key={`chop-${deg}`}
                style={{
                  position: "absolute",
                  left: cx,
                  top: cy,
                  transform: `translate(-50%, -50%) rotate(${deg + 120}deg)`,
                  opacity: chopstickP,
                  display: "flex",
                  gap: 6,
                }}
              >
                <div
                  style={{
                    width: 6,
                    height: 126,
                    borderRadius: 3,
                    background: `linear-gradient(180deg, ${CINEMA_PALETTE.gold} 0%, #241913 24%, #110C09 100%)`,
                    boxShadow: "0 4px 12px rgba(0,0,0,0.65)",
                  }}
                />
                <div
                  style={{
                    width: 6,
                    height: 126,
                    borderRadius: 3,
                    background: `linear-gradient(180deg, ${CINEMA_PALETTE.gold} 0%, #241913 24%, #110C09 100%)`,
                    transform: "rotate(3deg)",
                    boxShadow: "0 4px 12px rgba(0,0,0,0.65)",
                  }}
                />
              </div>
            );
          })}

        {/* 初期 4 个独立分餐白瓷盘（聚拢时平滑飞向中心并融入圆桌） */}
        {p < 0.72 &&
          isolatedCoords.map((pt, idx) => {
            const curX = pt.x * (1 - p);
            const curY = pt.y * (1 - p);
            const op = interpolate(p, [0.35, 0.72], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
            return (
              <div
                key={idx}
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  width: 154,
                  height: 154,
                  marginLeft: -77,
                  marginTop: -77,
                  borderRadius: "50%",
                  background: "radial-gradient(circle at 34% 30%, #FFFFFF 0%, #E3E7EC 72%, #C4CBD4 100%)",
                  border: "1.5px solid rgba(30,36,44,0.22)",
                  boxShadow: "0 14px 30px rgba(20,28,38,0.16)",
                  opacity: op,
                  transform: `translate(${curX.toFixed(1)}px, ${curY.toFixed(1)}px) scale(${interpolate(p, [0, 0.72], [1, 0.52])})`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <div
                  style={{
                    width: 96,
                    height: 96,
                    borderRadius: "50%",
                    border: "1px solid rgba(30,36,44,0.14)",
                  }}
                />
              </div>
            );
          })}
      </div>
    </AbsoluteFill>
  );
};

/**
 * 8. 厦门评审落槌声波震荡环 + 单字三维爆裂电磁聚拢 + 5 帧硬拉焦双联巨柱「46 | NO.1」
 */
export const KineticExplodeMetricsStage: React.FC<{
  eyebrow: string;
  sentence: string;
  highlightToken: string;
  metricsAtFrame: number;
  leftMetric: { value: string; caption: string; accent?: string };
  rightMetric: { value: string; caption: string; accent?: string };
}> = ({ eyebrow, sentence, highlightToken, metricsAtFrame, leftMetric, rightMetric }) => {
  const frame = useCurrentFrame();

  if (frame >= metricsAtFrame) {
    const mLocal = frame - metricsAtFrame;
    const blur = interpolate(mLocal, [0, 6], [16, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: ED_EASE.rackFocus,
    });
    const drift = interpolate(mLocal, [0, 150], [1.0, 1.07], { extrapolateRight: "clamp" });

    return (
      <AbsoluteFill
        style={{
          backgroundColor: "#070709",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        <AbsoluteFill
          style={{
            background:
              "radial-gradient(ellipse 64% 58% at 50% 48%, rgba(212,168,67,0.14) 0%, rgba(10,10,14,0.8) 65%, #060608 100%)",
          }}
        />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 150,
            transform: `scale(${drift.toFixed(4)})`,
            filter: blur > 0.2 ? `blur(${blur.toFixed(2)}px)` : undefined,
            paddingBottom: 60,
          }}
        >
          {[leftMetric, rightMetric].map((m, idx) => (
            <div key={idx} style={{ textAlign: "center" }}>
              <div
                style={{
                  fontFamily: ED_FONTS.sans,
                  fontSize: 40,
                  letterSpacing: "0.26em",
                  color: CINEMA_PALETTE.ivoryMuted,
                  marginBottom: 46,
                }}
              >
                {m.caption}
              </div>
              <div
                style={{
                  fontFamily: ED_FONTS.impactEn,
                  fontSize: Math.min(284,1090/Math.max(1,Array.from(m.value).length)),
                  fontWeight: 900,
                  lineHeight: 0.92,
                  letterSpacing: "-0.02em",
                  color: m.accent ?? CINEMA_PALETTE.ivory,
                  textShadow: "0 18px 70px rgba(0,0,0,0.92)",
                  transform: "scaleY(1.16)",
                }}
              >
                {m.value}
              </div>
            </div>
          ))}
        </div>
      </AbsoluteFill>
    );
  }

  // 评审落槌金色声波震荡环 + 单字爆裂聚拢
  const chars = Array.from(sentence);
  const tokenOffset = sentence.indexOf(highlightToken);
  if (!highlightToken || tokenOffset < 0) throw new Error("highlightToken 须为句内的连续原文");
  const hlStartIdx = Array.from(sentence.slice(0, tokenOffset)).length;
  const hlEndIdx = hlStartIdx >= 0 ? hlStartIdx + Array.from(highlightToken).length : -1;
  const wipeP = interpolate(frame, [14, 24], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ED_EASE.heavyOut,
  });
  const gavelRingP = interpolate(frame, [2, 34], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ED_EASE.heavyOut,
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#070709",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        paddingBottom: 60,
      }}
    >
      {/* 厦门评审槌落槌同心金色声波环 */}
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
        {[0, 0.14, 0.28].map((delay, i) => {
          const rp = interpolate(gavelRingP, [delay, Math.min(1, delay + 0.72)], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
          return (
            <circle
              key={i}
              cx={960}
              cy={510}
              r={40 + rp * 680}
              fill="none"
              stroke={CINEMA_PALETTE.gold}
              strokeWidth={2.5 - i * 0.6}
              opacity={(1 - rp) * 0.52}
            />
          );
        })}
      </svg>

      <div
        style={{
          fontFamily: ED_FONTS.serif,
          fontSize: 40,
          letterSpacing: "0.34em",
          color: CINEMA_PALETTE.goldSoft,
          marginBottom: 42,
          opacity: interpolate(frame, [6, 14], [0, 0.9], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
        }}
      >
        {eyebrow}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", position: "relative" }}>
        {chars.map((ch, idx) => {
          const t = interpolate(frame, [0, 11], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: ED_EASE.heavyOut,
          });
          const ox = (seededRand(idx * 23 + 7) - 0.5) * 620 * (1 - t);
          const oy = (seededRand(idx * 37 + 13) - 0.5) * 260 * (1 - t);
          const sc = 1 + (seededRand(idx * 41) * 1.8 + 0.6) * (1 - t);
          const blur = 10 * (1 - t);
          const isHl = hlStartIdx >= 0 && idx >= hlStartIdx && idx < hlEndIdx;

          return (
            <span
              key={idx}
              style={{
                display: "inline-block",
                fontFamily: ED_FONTS.serif,
                fontSize: Math.min(136, 1550 / chars.length),
                fontWeight: 900,
                padding: isHl ? "4px 2px" : "0 1px",
                backgroundColor: isHl && wipeP > 0.3 ? CINEMA_PALETTE.gold : "transparent",
                color: isHl && wipeP > 0.3 ? CINEMA_PALETTE.ink : CINEMA_PALETTE.ivory,
                transform: `translate(${ox.toFixed(1)}px, ${oy.toFixed(1)}px) scale(${sc.toFixed(3)})`,
                filter: blur > 0.3 ? `blur(${blur.toFixed(1)}px)` : undefined,
              }}
            >
              {ch}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
