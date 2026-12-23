// Extracted from harness二期. Use local frame coordinates.
import React from "react";
import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ED_COLORS, ED_EASE, ED_FONTS, ED_SPRING, posterBoil } from "./editorialTokens";

/**
 * 极简实物热敏纸「买肉小票」（无任何虚假英文 HUD 编号 / Token 标签，纯中文故事印刷感）
 */
export interface ReceiptRow {
  idx: string;
  label: string;
  value: string;
  alert?: boolean;
  ok?: boolean;
}

const SERRATED_TOP =
  "polygon(0% 100%, 0% 3.2%, 3% 0%, 6% 3.2%, 9% 0%, 12% 3.2%, 15% 0%, 18% 3.2%, 21% 0%, 24% 3.2%, 27% 0%, 30% 3.2%, 33% 0%, 36% 3.2%, 39% 0%, 42% 3.2%, 45% 0%, 48% 3.2%, 51% 0%, 54% 3.2%, 57% 0%, 60% 3.2%, 63% 0%, 66% 3.2%, 69% 0%, 72% 3.2%, 75% 0%, 78% 3.2%, 81% 0%, 84% 3.2%, 87% 0%, 90% 3.2%, 93% 0%, 96% 3.2%, 100% 0%, 100% 100%)";

export const ThermalMeatReceipt: React.FC<{
  width?: number;
  title?: string;
  rows: ReceiptRow[];
  activeRowIdx?: number; // -1 = all equal
  revealedCount?: number;
  stampText?: string;
  stampDelay?: number;
  boilSeed?: number;
  style?: React.CSSProperties;
}> = ({
  width = 520,
  title = "费用明细",
  rows,
  activeRowIdx = -1,
  revealedCount = rows.length,
  stampText,
  stampDelay = 0,
  boilSeed = 31,
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const b = posterBoil(frame, boilSeed, 0.55, 0.12);
  const stampPop = stampText
    ? spring({ frame: Math.max(0, frame - stampDelay), fps, config: ED_SPRING.stampDrop })
    : 0;

  return (
    <div
      style={{
        position: "relative",
        width,
        transform: `translate(${b.x}px, ${b.y}px) rotate(${b.rot}deg)`,
        filter: "drop-shadow(0 28px 46px rgba(10, 12, 18, 0.28))",
        ...style,
      }}
    >
      <div
        style={{
          backgroundColor: "#FAF8F2",
          clipPath: SERRATED_TOP,
          padding: "46px 38px 34px",
          color: ED_COLORS.inkBlack,
          position: "relative",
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
            opacity: 0.2,
            mixBlendMode: "multiply",
            pointerEvents: "none",
          }}
        />

        {/* 极简抬头（无多余英文编码） */}
        <div
          style={{
            position: "relative",
            zIndex: 2,
            borderBottom: "2px dashed rgba(17,18,22,0.26)",
            paddingBottom: 16,
            marginBottom: 22,
            textAlign: "center",
          }}
        >
          <div
            style={{
              fontFamily: ED_FONTS.serif,
              fontSize: 38,
              fontWeight: 900,
              letterSpacing: "0.14em",
              color: ED_COLORS.inkBlack,
            }}
          >
            {title}
          </div>
        </div>

        {/* 三行核心内容（支持光学虚实逐行聚焦） */}
        <div style={{ position: "relative", zIndex: 2, display: "flex", flexDirection: "column", gap: 16 }}>
          {rows.map((row, idx) => {
            const visible = idx < revealedCount;
            const isFocus = activeRowIdx === -1 || activeRowIdx === idx;
            const op = visible ? (isFocus ? 1 : 0.26) : 0;
            const blur = visible && !isFocus && activeRowIdx !== -1 ? 2.4 : 0;

            return (
              <div
                key={row.idx}
                style={{
                  opacity: op,
                  filter: blur > 0.1 ? `blur(${blur}px)` : "none",
                  backgroundColor: row.alert
                    ? "rgba(201, 36, 30, 0.11)"
                    : isFocus && activeRowIdx === idx
                    ? "rgba(244, 232, 33, 0.34)"
                    : "transparent",
                  borderLeft: `4px solid ${
                    row.alert
                      ? ED_COLORS.editorialRed
                      : row.ok
                      ? ED_COLORS.forestGreen
                      : isFocus && activeRowIdx === idx
                      ? ED_COLORS.kleinBlue
                      : "rgba(17,18,22,0.16)"
                  }`,
                  padding: "11px 18px",
                }}
              >
                <div
                  style={{
                    fontFamily: ED_FONTS.sans,
                    fontSize: 29,
                    fontWeight: 700,
                    color: row.alert ? ED_COLORS.editorialRed : ED_COLORS.inkMuted,
                    letterSpacing: "0.06em",
                  }}
                >
                  {row.idx} · {row.label}
                </div>
                <div
                  style={{
                    marginTop: 5,
                    fontFamily: ED_FONTS.serif,
                    fontSize: row.alert ? 55 : 42,
                    fontWeight: 900,
                    color: row.alert ? ED_COLORS.editorialRed : ED_COLORS.inkBlack,
                    letterSpacing: "0.02em",
                  }}
                >
                  {row.value}
                </div>
              </div>
            );
          })}
        </div>

        {/* 底部极简印刷条形码 */}
        <div
          style={{
            position: "relative",
            zIndex: 2,
            marginTop: 24,
            paddingTop: 16,
            borderTop: "2px dashed rgba(17,18,22,0.22)",
            display: "flex",
            justifyContent: "center",
            gap: 3,
            height: 42,
            alignItems: "stretch",
          }}
        >
          {[3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 4, 1, 2, 3, 1, 2, 4, 1, 3, 1, 2, 3, 1, 2].map((w, i) => (
            <div key={i} style={{ width: w * 2.2, backgroundColor: "rgba(17,18,22,0.72)" }} />
          ))}
        </div>

        {/* 手刻朱红印章 */}
        {stampText && frame >= stampDelay && (
          <div
            style={{
              position: "absolute",
              right: 26,
              top: 120,
              transform: `rotate(-13deg) scale(${interpolate(stampPop, [0, 1], [1.85, 1.0])})`,
              opacity: stampPop,
              border: `5px solid ${ED_COLORS.editorialRed}`,
              padding: "8px 22px",
              color: ED_COLORS.editorialRed,
              fontFamily: ED_FONTS.serif,
              fontSize: 44,
              fontWeight: 900,
              letterSpacing: "0.1em",
              backgroundColor: "rgba(250, 248, 242, 0.9)",
              filter: "url(#rough-ink)",
              zIndex: 20,
            }}
          >
            {stampText}
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * 极简 Apple/Vox 3D 纯净 JSON 卡片（零英文噪音注释、零花哨底栏、支持暗调与清透亮色模式）
 */
export interface JsonLine {
  key?: string;
  val: string;
  valColor?: string;
  highlight?: "none" | "focus" | "error" | "ok" | "muted";
}

export const RealJsonTerminal: React.FC<{
  width?: number;
  title?: string;
  theme?: "dark" | "light";
  lines: JsonLine[];
  style?: React.CSSProperties;
}> = ({ width = 760, title = "tool_result.json", theme = "dark", lines, style }) => {
  const isLight = theme === "light";

  return (
    <div
      style={{
        width,
        backgroundColor: isLight ? "rgba(255, 255, 255, 0.94)" : "rgba(22, 26, 36, 0.92)",
        borderRadius: 16,
        border: isLight
          ? "1px solid rgba(17, 18, 22, 0.1)"
          : "1px solid rgba(255, 255, 255, 0.14)",
        boxShadow: isLight
          ? "0 30px 72px rgba(17, 18, 22, 0.14), inset 0 1px 0 rgba(255,255,255,0.9)"
          : "0 36px 96px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(255,255,255,0.12)",
        overflow: "hidden",
        ...style,
      }}
    >
      {/* 极简纯净顶栏（仅三圆点 + 文件名） */}
      <div
        style={{
          height: 46,
          backgroundColor: isLight ? "rgba(244, 244, 242, 0.9)" : "rgba(15, 18, 26, 0.95)",
          borderBottom: isLight
            ? "1px solid rgba(17, 18, 22, 0.08)"
            : "1px solid rgba(255, 255, 255, 0.09)",
          padding: "0 20px",
          display: "flex",
          alignItems: "center",
          gap: 9,
        }}
      >
        <div style={{ width: 11, height: 11, borderRadius: "50%", backgroundColor: "#FF5F56" }} />
        <div style={{ width: 11, height: 11, borderRadius: "50%", backgroundColor: "#FFBD2E" }} />
        <div style={{ width: 11, height: 11, borderRadius: "50%", backgroundColor: "#27C93F" }} />
        <span
          style={{
            marginLeft: 14,
            fontFamily: ED_FONTS.mono,
            fontSize: 15,
            fontWeight: 600,
            color: isLight ? "#64748B" : "#94A3B8",
          }}
        >
          {title}
        </span>
      </div>

      {/* 极简正文（大字号、零多余注释、光学虚实焦点） */}
      <div style={{ padding: "26px 30px", display: "flex", flexDirection: "column", gap: 12 }}>
        {lines.map((ln, idx) => {
          const isMuted = ln.highlight === "muted";
          const bg =
            ln.highlight === "error"
              ? isLight
                ? "rgba(201, 36, 30, 0.09)"
                : "rgba(240, 68, 77, 0.16)"
              : ln.highlight === "ok"
              ? isLight
                ? "rgba(22, 132, 76, 0.09)"
                : "rgba(36, 201, 123, 0.14)"
              : ln.highlight === "focus"
              ? isLight
                ? "rgba(24, 54, 240, 0.08)"
                : "rgba(122, 168, 255, 0.14)"
              : "transparent";

          const bar =
            ln.highlight === "error"
              ? ED_COLORS.editorialRed
              : ln.highlight === "ok"
              ? isLight
                ? ED_COLORS.forestGreen
                : ED_COLORS.ideOk
              : ln.highlight === "focus"
              ? isLight
                ? ED_COLORS.kleinBlue
                : ED_COLORS.ideFn
              : "transparent";

          return (
            <div
              key={idx}
              style={{
                display: "flex",
                alignItems: "baseline",
                padding: "8px 16px",
                borderRadius: 6,
                backgroundColor: bg,
                borderLeft: `3.5px solid ${bar}`,
                opacity: isMuted ? 0.25 : 1,
                filter: isMuted ? "blur(1.8px)" : "none",
                fontFamily: ED_FONTS.mono,
                fontSize: 27,
                lineHeight: 1.45,
                whiteSpace: "pre",
              }}
            >
              {ln.key ? (
                <>
                  <span style={{ color: isLight ? "#1836F0" : ED_COLORS.ideFn, fontWeight: 700 }}>
                    {ln.key}
                  </span>
                  <span style={{ color: isLight ? "#94A3B8" : "#64748B" }}>: </span>
                </>
              ) : null}
              <span
                style={{
                  color:
                    ln.valColor ??
                    (isLight ? ED_COLORS.inkBlack : ED_COLORS.ideStr),
                  fontWeight: ln.highlight === "error" || ln.highlight === "ok" || ln.highlight === "focus" ? 800 : 500,
                }}
              >
                {ln.val}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const smoothProgress = (
  frame: number,
  startFrame: number,
  endFrame: number,
  easing = ED_EASE.snapOut
): number =>
  interpolate(frame, [startFrame, Math.max(startFrame + 1, endFrame)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing,
  });
