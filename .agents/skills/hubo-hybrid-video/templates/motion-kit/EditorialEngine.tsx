// Editorial primitives extracted from 骂AI是电子裁缝. Mount GlobalSvgFilters once per composition.
import React from "react";
import {
  AbsoluteFill,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  ED_COLORS,
  ED_EASE,
  ED_FONTS,
  ED_SPRING,
  posterBoil,
  quantize12fps,
} from "./editorialTokens";

/**
 * 全局 SVG 物理滤镜与高端印刷网点图案库（干枯毛笔飞白、粗糙墨迹、16mm 胶片颗粒、半调印刷网点）
 */
export const GlobalSvgFilters: React.FC = () => {
  return (
    <svg
      width="0"
      height="0"
      style={{ position: "absolute", width: 0, height: 0, pointerEvents: "none" }}
    >
      <defs>
        {/* 干枯毛笔飞白横扫毛边滤镜 */}
        <filter id="dry-brush-edge" x="-12%" y="-25%" width="124%" height="150%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.018 0.16"
            numOctaves="3"
            seed="7"
            result="noise"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="16"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>

        {/* 手工油墨/荧光笔粗犷笔触微粗糙边 */}
        <filter id="rough-ink" x="-8%" y="-12%" width="116%" height="124%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.055"
            numOctaves="2"
            seed="13"
            result="inkNoise"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="inkNoise"
            scale="5.0"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>

        {/* 胡波《全才》同款：高质感印刷半调斜向细网点填充（深墨版 & 克莱因蓝版） */}
        <pattern
          id="halftone-ink"
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(35)"
        >
          <rect width="6" height="6" fill="#2A2D35" />
          <circle cx="3" cy="3" r="1.9" fill="#0B0C10" />
        </pattern>

        <pattern
          id="halftone-blue"
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(35)"
        >
          <rect width="6" height="6" fill="#2846FA" />
          <circle cx="3" cy="3" r="1.75" fill="#1024B8" />
        </pattern>

        <pattern
          id="halftone-red"
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(35)"
        >
          <rect width="6" height="6" fill="#D93028" />
          <circle cx="3" cy="3" r="1.75" fill="#9E1612" />
        </pattern>
      </defs>
    </svg>
  );
};

/**
 * 全局动态 16mm 胶片有机颗粒与柔和光学暗角（预生成无缝颗粒贴图 + 确定性帧移位，比全屏 feTurbulence 快 3~5 倍！）
 */
export const CinemaFilmOverlay: React.FC<{
  vignette?: number;
  grainOpacity?: number;
}> = ({ vignette = 0.24, grainOpacity = 0.042 }) => {
  const frame = useCurrentFrame();
  const step = Math.floor(frame / 2);
  // 确定性伪随机偏移，每 2 帧跳变一次形成真实 16mm 银盐动态颗粒感
  const ox = (step * 73) % 256;
  const oy = (step * 139) % 256;

  return (
    <AbsoluteFill style={{ pointerEvents: "none", zIndex: 85 }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: grainOpacity * 2.2,
          backgroundImage: `url(${staticFile("assets/film_grain_256.png")})`,
          backgroundRepeat: "repeat",
          backgroundSize: "256px 256px",
          backgroundPosition: `${ox}px ${oy}px`,
          mixBlendMode: "overlay",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(ellipse 84% 78% at 50% 48%, transparent 60%, rgba(12,13,18,0.62) 100%)",
          opacity: vignette,
        }}
      />
    </AbsoluteFill>
  );
};

/**
 * 持续摄像机推拉与漂移容器
 */
export const ContinuousCameraRig: React.FC<{
  scaleFrom?: number;
  scaleTo?: number;
  panXFrom?: number;
  panXTo?: number;
  panYFrom?: number;
  panYTo?: number;
  rotFrom?: number;
  rotTo?: number;
  easing?: (t: number) => number;
  children: React.ReactNode;
}> = ({
  scaleFrom = 1.0,
  scaleTo = 1.06,
  panXFrom = 0,
  panXTo = 0,
  panYFrom = 0,
  panYTo = 0,
  rotFrom = 0,
  rotTo = 0,
  easing = ED_EASE.smooth,
  children,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const t = interpolate(frame, [0, Math.max(1, durationInFrames)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing,
  });
  const s = interpolate(t, [0, 1], [scaleFrom, scaleTo]);
  const x = interpolate(t, [0, 1], [panXFrom, panXTo]);
  const y = interpolate(t, [0, 1], [panYFrom, panYTo]);
  const r = interpolate(t, [0, 1], [rotFrom, rotTo]);

  return (
    <AbsoluteFill
      style={{
        transform: `scale(${s}) translate(${x}px, ${y}px) rotate(${r}deg)`,
        transformOrigin: "50% 50%",
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

/**
 * 胡波旗舰画廊白棚 / 暖档案纸 / 复古版画朱红 / 精致炭灰棚 舞台底座
 * 带微妙斜织纸纹与顶光棚拍柔和渐变，零廉价网格与杂乱像素块！
 */
export const StudioGalleryStage: React.FC<{
  variant?: "gallery" | "warm" | "vermilion" | "charcoal";
  subtleGrid?: boolean;
  scaleFrom?: number;
  scaleTo?: number;
  panXFrom?: number;
  panXTo?: number;
  children?: React.ReactNode;
}> = ({
  variant = "gallery",
  subtleGrid = false,
  scaleFrom = 1.04,
  scaleTo = 1.09,
  panXFrom = 0,
  panXTo = -14,
  children,
}) => {
  const safeScaleFrom = Math.max(1.04, scaleFrom);
  const safeScaleTo = Math.max(1.06, scaleTo);
  const bgColor =
    variant === "warm"
      ? ED_COLORS.paperWarm
      : variant === "vermilion"
      ? ED_COLORS.editorialRed
      : variant === "charcoal"
      ? ED_COLORS.studioCharcoal
      : ED_COLORS.studioPaper;

  const isDark = variant === "charcoal" || variant === "vermilion";

  return (
    <AbsoluteFill style={{ backgroundColor: bgColor, overflow: "hidden" }}>
      <ContinuousCameraRig
        scaleFrom={safeScaleFrom}
        scaleTo={safeScaleTo}
        panXFrom={panXFrom}
        panXTo={panXTo}
      >
        {/* 真实微距纸纤维底纹 */}
        <Img
          src={staticFile("assets/paper_texture_cold_gray.jpg")}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: variant === "charcoal" ? 0.08 : variant === "vermilion" ? 0.16 : 0.42,
            mixBlendMode: variant === "charcoal" ? "screen" : "multiply",
            filter: variant === "warm" ? "sepia(0.18) brightness(1.06)" : "contrast(1.04) brightness(1.04)",
          }}
        />

        {/* 致敬胡波开场棚拍细腻斜纹纸质肌理 */}
        {!isDark && (
          <AbsoluteFill
            style={{
              backgroundImage:
                "repeating-linear-gradient(-45deg, rgba(17,18,22,0.016) 0px, rgba(17,18,22,0.016) 2px, transparent 2px, transparent 8px)",
            }}
          />
        )}

        {/* 柔和摄影棚顶置柔光箱漫射光（中央通透提亮，四角细腻过渡） */}
        <AbsoluteFill
          style={{
            background:
              variant === "charcoal"
                ? "radial-gradient(ellipse 72% 66% at 50% 44%, rgba(255,255,255,0.07) 0%, rgba(10,12,18,0.48) 100%)"
                : variant === "vermilion"
                ? "radial-gradient(ellipse 74% 66% at 50% 42%, rgba(255,140,100,0.14) 0%, rgba(65,8,8,0.34) 100%)"
                : "radial-gradient(ellipse 76% 68% at 48% 42%, rgba(255,255,255,0.56) 0%, rgba(185,186,190,0.18) 68%, rgba(110,114,122,0.32) 100%)",
          }}
        />

        {subtleGrid && (
          <AbsoluteFill
            style={{
              backgroundImage: isDark
                ? "linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)"
                : "linear-gradient(rgba(17,18,22,0.042) 1px, transparent 1px), linear-gradient(90deg, rgba(17,18,22,0.042) 1px, transparent 1px)",
              backgroundSize: "96px 96px",
            }}
          />
        )}
      </ContinuousCameraRig>
      {children}
    </AbsoluteFill>
  );
};

/** 兼容旧引用 */
export const ColdPaperStage: React.FC<{
  dark?: boolean;
  pixelPattern?: boolean;
  showGrid?: boolean;
  scaleFrom?: number;
  scaleTo?: number;
  panXFrom?: number;
  panXTo?: number;
  children?: React.ReactNode;
}> = ({ dark = false, showGrid = false, scaleFrom, scaleTo, panXFrom, panXTo, children }) => (
  <StudioGalleryStage
    variant={dark ? "charcoal" : "gallery"}
    subtleGrid={showGrid}
    scaleFrom={scaleFrom}
    scaleTo={scaleTo}
    panXFrom={panXFrom}
    panXTo={panXTo}
  >
    {children}
  </StudioGalleryStage>
);

/**
 * 光学失焦→合焦显现容器（胡波 0.8s 核心摄影质感：从虚焦 bokeh 丝滑推入锐利焦平面！）
 */
export const OpticalFocusReveal: React.FC<{
  delay?: number;
  duration?: number;
  fromBlur?: number;
  fromY?: number;
  fromScale?: number;
  idleOpacity?: number;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({
  delay = 0,
  duration = 16,
  fromBlur = 22,
  fromY = 18,
  fromScale = 0.96,
  idleOpacity = 0,
  style,
  children,
}) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [delay, delay + duration], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ED_EASE.snapOut,
  });
  const blur = interpolate(p, [0, 1], [fromBlur, 0]);
  const op = interpolate(p, [0, 0.7, 1], [idleOpacity, Math.max(idleOpacity, 0.92), 1]);
  const y = interpolate(p, [0, 1], [fromY, 0]);
  const sc = interpolate(p, [0, 1], [fromScale, 1]);

  return (
    <div
      style={{
        opacity: op,
        transform: `translateY(${y}px) scale(${sc})`,
        filter: blur > 0.2 ? `blur(${blur.toFixed(2)}px)` : "none",
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/**
 * 胡波《值钱》同款：光学反色黑圆聚光遮罩（圆内文字自动反色为荧光黄/高对比印刷色！）
 */
export const InvertedSpotlightMask: React.FC<{
  width: number;
  height: number;
  circleX: number;
  circleY: number;
  circleRadius: number;
  circleBg?: string;
  baseNode: React.ReactNode;
  invertedNode: React.ReactNode;
  style?: React.CSSProperties;
}> = ({
  width,
  height,
  circleX,
  circleY,
  circleRadius,
  circleBg = "#111216",
  baseNode,
  invertedNode,
  style,
}) => {
  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        ...style,
      }}
    >
      {/* 底层原色大字 */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {baseNode}
      </div>

      {/* 光学反色圆形遮罩层 */}
      {circleRadius > 1 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            clipPath: `circle(${circleRadius.toFixed(1)}px at ${circleX}px ${circleY}px)`,
            backgroundColor: circleBg,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {invertedNode}
        </div>
      )}
    </div>
  );
};

/**
 * 胡波《全才》同款：高耸印刷半调网点巨字（SVG Pattern 精细点阵质感 + 柔软投影）
 */
export const HalftoneGiantText: React.FC<{
  text: string;
  fontSize: number;
  tone?: "ink" | "blue" | "red";
  width?: number;
  height?: number;
  letterSpacing?: number;
  style?: React.CSSProperties;
}> = ({
  text,
  fontSize,
  tone = "ink",
  width = 1200,
  height = 460,
  letterSpacing = -4,
  style,
}) => {
  const fillId =
    tone === "blue"
      ? "url(#halftone-blue)"
      : tone === "red"
      ? "url(#halftone-red)"
      : "url(#halftone-ink)";
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{
        overflow: "visible",
        filter: "drop-shadow(0 18px 26px rgba(17,18,22,0.14))",
        ...style,
      }}
    >
      <text
        x="50%"
        y="56%"
        textAnchor="middle"
        dominantBaseline="middle"
        fill={fillId}
        fontFamily={ED_FONTS.serif}
        fontSize={fontSize}
        fontWeight="900"
        letterSpacing={letterSpacing}
      >
        {text}
      </text>
    </svg>
  );
};

/**
 * 胡波《全才》同款：画廊极细线框 + 四角实体黑锚点 + 动态光学虚实拉焦框
 */
export const StudioWireframeBox: React.FC<{
  width: number;
  height: number;
  blurPx?: number;
  opacity?: number;
  caption?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({ width, height, blurPx = 0, opacity = 1, caption, style, children }) => {
  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        opacity,
        ...style,
      }}
    >
      {/* 极细画廊线框 */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          border: "1px solid rgba(17,18,22,0.22)",
          pointerEvents: "none",
        }}
      />
      {/* 对角极简黑方锚点 */}
      <div style={{ position: "absolute", left: -4, top: -4, width: 8, height: 8, backgroundColor: ED_COLORS.inkBlack }} />
      <div style={{ position: "absolute", right: -4, bottom: -4, width: 8, height: 8, backgroundColor: ED_COLORS.inkBlack }} />

      {/* 内容区（受真实光学虚实控制） */}
      <div
        style={{
          position: "absolute",
          inset: 14,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          filter: blurPx > 0.25 ? `blur(${blurPx.toFixed(2)}px)` : "none",
        }}
      >
        {children}
      </div>

      {caption && (
        <div
          style={{
            position: "absolute",
            left: 0,
            bottom: -44,
            fontFamily: ED_FONTS.serif,
            fontSize: 28,
            fontWeight: 900,
            color: ED_COLORS.inkBlack,
            borderBottom: "2px solid rgba(17,18,22,0.55)",
            paddingBottom: 3,
            filter: blurPx > 0.25 ? `blur(${(blurPx * 0.6).toFixed(2)}px)` : "none",
          }}
        >
          {caption}
        </div>
      )}
    </div>
  );
};

/**
 * 棚拍真实地面长斜影（让所有实体道具与剪影物理落地，彻底告别贴纸悬浮感！）
 */
export const FloorCastShadow: React.FC<{
  width: number;
  height?: number;
  skewX?: number;
  opacity?: number;
  style?: React.CSSProperties;
}> = ({ width, height = 56, skewX = -46, opacity = 0.24, style }) => (
  <div
    style={{
      width,
      height,
      background: `radial-gradient(ellipse 56% 52% at 50% 50%, rgba(12,14,20,${opacity}) 0%, rgba(12,14,20,${opacity * 0.35}) 55%, transparent 100%)`,
      transform: `skewX(${skewX}deg)`,
      pointerEvents: "none",
      ...style,
    }}
  />
);

/**
 * 胡波《分工制》同款：真人口播画廊级实体海报挂卡片（替代杂乱双侧黑黄标签条！）
 */
export const GalleryPosterCard: React.FC<{
  delay?: number;
  width?: number;
  height?: number;
  kicker?: string;
  title: string;
  accentColor?: string;
  side?: "right" | "left";
  children?: React.ReactNode;
}> = ({
  delay = 0,
  width = 430,
  height = 540,
  kicker,
  title,
  accentColor = ED_COLORS.editorialRed,
  side = "right",
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const local = Math.max(0, frame - delay);
  if (frame < delay) return null;

  const pop = spring({ frame: local, fps, config: ED_SPRING.paperSlide });
  const driftY = interpolate(local, [0, 120], [0, -10], { extrapolateRight: "clamp" });
  const slideFrom = side === "right" ? 72 : -72;

  return (
    <div
      style={{
        position: "absolute",
        [side]: 92,
        top: 190,
        width,
        height,
        opacity: interpolate(local, [0, 8], [0, 1], { extrapolateRight: "clamp" }),
        transform: `translate(${interpolate(pop, [0, 1], [slideFrom, 0])}px, ${driftY}px)`,
        backgroundColor: "#F6F5F0",
        borderRadius: 6,
        boxShadow: "0 30px 72px rgba(0,0,0,0.44), 0 0 0 1px rgba(255,255,255,0.45)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        zIndex: 20,
      }}
    >
      <Img
        src={staticFile("assets/paper_texture_cold_gray.jpg")}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          opacity: 0.25,
          mixBlendMode: "multiply",
          pointerEvents: "none",
        }}
      />
      <div style={{ position: "relative", zIndex: 2, padding: "28px 28px 0", textAlign: "center" }}>
        {kicker && (
          <div
            style={{
              fontFamily: ED_FONTS.sans,
              fontSize: 16,
              fontWeight: 700,
              color: accentColor,
              letterSpacing: "0.14em",
              marginBottom: 8,
            }}
          >
            {kicker}
          </div>
        )}
        <div
          style={{
            fontFamily: ED_FONTS.serif,
            fontSize: 58,
            fontWeight: 900,
            color: ED_COLORS.inkBlack,
            letterSpacing: "0.02em",
            lineHeight: 1.08,
          }}
        >
          {title}
        </div>
      </div>
      <div style={{ position: "relative", flex: 1, zIndex: 3, overflow: "hidden" }}>{children}</div>
    </div>
  );
};

/**
 * 真实 RGB 光学色散高耸海报大字（精调微色散，克制高级印刷错版感）
 */
export const ChromaticText: React.FC<{
  text: string;
  fontSize: number;
  color?: string;
  fontFamily?: string;
  aberration?: number;
  scaleX?: number;
  scaleY?: number;
  letterSpacing?: string;
  boil?: boolean;
  boilSeed?: number;
  style?: React.CSSProperties;
}> = ({
  text,
  fontSize,
  color = ED_COLORS.inkBlack,
  fontFamily = ED_FONTS.serif,
  aberration = 2.6,
  scaleX = 0.85,
  scaleY = 1.24,
  letterSpacing = "-0.02em",
  boil = false,
  boilSeed = 1,
  style,
}) => {
  const frame = useCurrentFrame();
  const b = boil ? posterBoil(frame, boilSeed, 0.9, 0.16) : { x: 0, y: 0, rot: 0 };

  const base: React.CSSProperties = {
    fontFamily,
    fontSize,
    fontWeight: 900,
    letterSpacing,
    lineHeight: 0.98,
    whiteSpace: "nowrap",
  };

  return (
    <span
      style={{
        position: "relative",
        display: "inline-block",
        transform: `translate(${b.x}px, ${b.y}px) rotate(${b.rot}deg) scale(${scaleX}, ${scaleY})`,
        transformOrigin: "center center",
        ...style,
      }}
    >
      {aberration > 0.2 && (
        <span
          aria-hidden
          style={{
            ...base,
            position: "absolute",
            left: -aberration,
            top: -aberration * 0.2,
            color: "#FF1E38",
            opacity: 0.48,
            mixBlendMode: "multiply",
            pointerEvents: "none",
          }}
        >
          {text}
        </span>
      )}
      {aberration > 0.2 && (
        <span
          aria-hidden
          style={{
            ...base,
            position: "absolute",
            left: aberration,
            top: aberration * 0.2,
            color: "#1B52FF",
            opacity: 0.48,
            mixBlendMode: "multiply",
            pointerEvents: "none",
          }}
        >
          {text}
        </span>
      )}
      <span style={{ ...base, position: "relative", color }}>{text}</span>
    </span>
  );
};

/**
 * 干枯毛笔飞白横扫底条（投影严格贴合毛边，无矩形暗框）
 */
export const DryBrushStrip: React.FC<{
  children: React.ReactNode;
  tone?: "white" | "black" | "yellow" | "red";
  delay?: number;
  duration?: number;
  padding?: string;
  rotate?: number;
  driftX?: number;
  driftY?: number;
  style?: React.CSSProperties;
}> = ({
  children,
  tone = "white",
  delay = 0,
  duration = 12,
  padding = "10px 34px",
  rotate = -0.8,
  driftX = 0,
  driftY = -6,
  style,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const local = Math.max(0, frame - delay);
  const sweep = interpolate(frame, [delay, delay + duration], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ED_EASE.snapOut,
  });
  const op = interpolate(frame, [delay, delay + 4], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const life = interpolate(local, [0, Math.max(1, durationInFrames - delay)], [0, 1], {
    extrapolateRight: "clamp",
  });

  const bg =
    tone === "black"
      ? "#12141A"
      : tone === "yellow"
      ? ED_COLORS.markerYellow
      : tone === "red"
      ? ED_COLORS.editorialRed
      : "#F8F7F4";

  return (
    <div
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        padding,
        opacity: op,
        transform: `translate(${life * driftX}px, ${life * driftY}px) rotate(${rotate}deg)`,
        clipPath: `inset(-25% ${(1 - sweep) * 100}% -25% -15%)`,
        filter:
          tone === "yellow"
            ? "drop-shadow(0 6px 14px rgba(17,18,22,0.14))"
            : "drop-shadow(0 10px 22px rgba(17,18,22,0.22))",
        ...style,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: "0 -14px",
          backgroundColor: bg,
          filter: "url(#dry-brush-edge)",
          zIndex: 0,
        }}
      />
      <div style={{ position: "relative", zIndex: 2, display: "flex", alignItems: "center" }}>
        {children}
      </div>
    </div>
  );
};

/**
 * 粗犷荧光笔毛边扫词
 */
export const EditorialMarker: React.FC<{
  children: React.ReactNode;
  delay?: number;
  duration?: number;
  color?: string;
  ink?: string;
}> = ({
  children,
  delay = 6,
  duration = 14,
  color = ED_COLORS.markerYellow,
  ink = ED_COLORS.inkBlack,
}) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [delay, delay + duration], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ED_EASE.marker,
  });
  return (
    <span
      style={{
        position: "relative",
        display: "inline-block",
        padding: "2px 14px",
        color: ink,
        zIndex: 1,
      }}
    >
      <span
        style={{
          position: "absolute",
          left: -6,
          top: 2,
          bottom: 2,
          width: `calc(${p * 100}% + 12px)`,
          backgroundColor: color,
          zIndex: -1,
          transform: "skewX(-5deg) rotate(-0.6deg)",
          filter: "url(#dry-brush-edge)",
        }}
      />
      {children}
    </span>
  );
};

const TORN_CLIPS = [
  "polygon(0% 3%, 8% 1%, 19% 4%, 33% 1%, 48% 3%, 66% 0%, 81% 3%, 93% 1%, 100% 4%, 99% 96%, 88% 99%, 74% 96%, 57% 99%, 41% 96%, 24% 99%, 11% 97%, 0% 99%)",
  "polygon(1% 1%, 15% 4%, 29% 0%, 45% 3%, 63% 1%, 79% 4%, 94% 0%, 100% 3%, 98% 98%, 83% 95%, 69% 99%, 52% 96%, 35% 99%, 17% 95%, 1% 98%)",
];

export const TornPaperScrap: React.FC<{
  x: number;
  y: number;
  width: number;
  minHeight?: number;
  rotate?: number;
  delay?: number;
  tone?: "white" | "dark" | "newsprint";
  boilSeed?: number;
  clipVariant?: number;
  zIndex?: number;
  children: React.ReactNode;
}> = ({
  x,
  y,
  width,
  minHeight = 100,
  rotate = 0,
  delay = 0,
  tone = "white",
  boilSeed = 1,
  clipVariant = 0,
  zIndex = 10,
  children,
}) => {
  const frame = useCurrentFrame();
  if (frame < delay) return null;
  const local = frame - delay;
  const snapScale = interpolate(quantize12fps(local), [0, 2], [1.1, 1.0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const boil = posterBoil(frame, boilSeed, 0.75, 0.14);

  const bg =
    tone === "dark" ? "#161820" : tone === "newsprint" ? "#EAE6DC" : "#FAF9F5";

  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width,
        minHeight,
        zIndex,
        transform: `translate(${boil.x}px, ${boil.y}px) rotate(${rotate + boil.rot}deg) scale(${snapScale})`,
        filter: "drop-shadow(0 16px 28px rgba(10,12,18,0.18))",
      }}
    >
      <div
        style={{
          position: "relative",
          width: "100%",
          minHeight,
          backgroundColor: bg,
          clipPath: TORN_CLIPS[clipVariant % TORN_CLIPS.length],
          overflow: "hidden",
        }}
      >
        <Img
          src={staticFile("assets/paper_texture_cold_gray.jpg")}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: tone === "dark" ? 0.08 : 0.22,
            mixBlendMode: tone === "dark" ? "screen" : "multiply",
            pointerEvents: "none",
          }}
        />
        <div style={{ position: "relative", zIndex: 2 }}>{children}</div>
      </div>
    </div>
  );
};

/**
 * 粗犷朱砂红手绘马克笔斜线 / 叉号疾划
 */
export const InkCrossSlash: React.FC<{
  width: number;
  height: number;
  delay?: number;
  duration?: number;
  color?: string;
  strokeWidth?: number;
  singleSlash?: boolean;
}> = ({
  width,
  height,
  delay = 0,
  duration = 10,
  color = ED_COLORS.editorialRed,
  strokeWidth = 9,
  singleSlash = false,
}) => {
  const frame = useCurrentFrame();
  const p1 = interpolate(frame, [delay, delay + duration], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ED_EASE.snapOut,
  });
  const p2 = interpolate(
    frame,
    [delay + Math.round(duration * 0.45), delay + Math.round(duration * 1.35)],
    [0, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ED_EASE.snapOut }
  );
  const len = Math.hypot(width, height);

  return (
    <svg
      width={width}
      height={height}
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        overflow: "visible",
        filter: "url(#rough-ink)",
      }}
    >
      <path
        d={`M ${width * 0.05} ${height * 0.16} Q ${width * 0.5} ${height * 0.46} ${width * 0.95} ${height * 0.84}`}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={len}
        strokeDashoffset={len * (1 - p1)}
      />
      {!singleSlash && (
        <path
          d={`M ${width * 0.93} ${height * 0.16} Q ${width * 0.5} ${height * 0.52} ${width * 0.07} ${height * 0.86}`}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={len}
          strokeDashoffset={len * (1 - p2)}
        />
      )}
    </svg>
  );
};

/**
 * 柔和电影级景深呼吸切镜（替代粗糙色块甩镜）
 */
export const WhipPanFlash: React.FC<{
  atFrame: number;
  duration?: number;
  tone?: "paper" | "dark" | "blue";
}> = ({ atFrame, duration = 8, tone = "paper" }) => {
  const frame = useCurrentFrame();
  const rel = frame - atFrame;
  if (rel < 0 || rel > duration) return null;
  const p = rel / duration;
  const op = interpolate(p, [0, 0.45, 1], [0, 0.42, 0]);
  const bg =
    tone === "paper"
      ? "rgba(238,237,232,0.88)"
      : tone === "blue"
      ? "rgba(24,54,240,0.28)"
      : "rgba(15,17,22,0.62)";
  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        zIndex: 82,
        backgroundColor: bg,
        opacity: op,
      }}
    />
  );
};
