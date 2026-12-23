// Extracted from harness二期. Use local frame coordinates.
import React from "react";
import { interpolate } from "remotion";
import { ED_COLORS, ED_FONTS } from "./editorialTokens";

/**
 * Apple / Linear 发布会级 3D 摄像机舞台容器
 */
export const Apple3DStage: React.FC<{
  perspective?: number;
  rotateX?: number;
  rotateY?: number;
  rotateZ?: number;
  translateX?: number;
  translateY?: number;
  translateZ?: number;
  scale?: number;
  blurPx?: number;
  opacity?: number;
  children: React.ReactNode;
}> = ({
  perspective = 1400,
  rotateX = 0,
  rotateY = 0,
  rotateZ = 0,
  translateX = 0,
  translateY = 0,
  translateZ = 0,
  scale = 1,
  blurPx = 0,
  opacity = 1,
  children,
}) => {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        perspective,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          transformStyle: "preserve-3d",
          transform: `translate3d(${translateX}px, ${translateY}px, ${translateZ}px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) rotateZ(${rotateZ}deg) scale(${scale})`,
          filter: blurPx > 0.15 ? `blur(${blurPx.toFixed(2)}px)` : "none",
          opacity,
        }}
      >
        {children}
      </div>
    </div>
  );
};

export interface CodeLineSpec {
  no: number;
  tokens: Array<{ text: string; color?: string }>;
  kind?: "normal" | "del" | "add" | "error" | "focus";
}

/**
 * 100% 真实无乱码暗黑 VS Code / Claude Code 级 IDE + CLI 终端
 * 彻底告别 AI 乱码背景图，支持真实文件树扫描、代码行红删绿增实时原地改写、底部 CLI 流式日志
 */
export const RealIDEWindow: React.FC<{
  width?: number;
  height?: number;
  activeFile?: string;
  scannedIdx?: number;
  files?: string[];
  codeLines: CodeLineSpec[];
  codeScrollY?: number;
  terminalLines?: Array<{ text: string; color?: string; bold?: boolean }>;
  statusText?: string;
  statusTone?: "idle" | "running" | "error" | "ok";
  dimNonFocus?: boolean;
  desaturate?: number;
}> = ({
  width = 1480,
  height = 820,
  activeFile = "src/game_engine.ts",
  scannedIdx = 2,
  files = [
    "package.json",
    "src/physics.ts",
    "src/game_engine.ts",
    "src/renderer.ts",
    "src/input.ts",
    "tests/loop.spec.ts",
  ],
  codeLines,
  codeScrollY = 0,
  terminalLines = [],
  statusText = "HARNESS AGENT · READY",
  statusTone = "idle",
  dimNonFocus = false,
  desaturate = 0,
}) => {
  const statusColor =
    statusTone === "error"
      ? ED_COLORS.ideErr
      : statusTone === "ok"
      ? ED_COLORS.ideOk
      : statusTone === "running"
      ? ED_COLORS.ideFn
      : ED_COLORS.filmMuted;

  return (
    <div
      style={{
        width,
        height,
        backgroundColor: ED_COLORS.ideBg,
        borderRadius: 14,
        border: `1px solid ${ED_COLORS.ideBorder}`,
        boxShadow:
          "0 44px 120px rgba(0,0,0,0.82), 0 0 0 1px rgba(255,255,255,0.05), inset 0 1px 0 rgba(255,255,255,0.12)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        filter: desaturate > 0 ? `grayscale(${desaturate}) brightness(${1 - desaturate * 0.25})` : "none",
      }}
    >
      {/* 顶部 macOS 窗口标题栏 */}
      <div
        style={{
          height: 44,
          backgroundColor: "#0A0C11",
          borderBottom: `1px solid ${ED_COLORS.ideBorder}`,
          padding: "0 20px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <div style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#FF5F56" }} />
          <div style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#FFBD2E" }} />
          <div style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#27C93F" }} />
          <span
            style={{
              marginLeft: 18,
              fontFamily: ED_FONTS.mono,
              fontSize: 15,
              color: "#94A3B8",
              letterSpacing: "0.02em",
            }}
          >
            workspace / mini-shooter — {activeFile}
          </span>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            fontFamily: ED_FONTS.mono,
            fontSize: 13,
            fontWeight: 700,
            color: statusColor,
            letterSpacing: "0.08em",
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              backgroundColor: statusColor,
              boxShadow: `0 0 10px ${statusColor}`,
            }}
          />
          {statusText}
        </div>
      </div>

      {/* 主工作区：左侧文件树 + 右侧真代码区 */}
      <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
        {/* 左侧真实文件树 */}
        <div
          style={{
            width: 280,
            backgroundColor: ED_COLORS.ideSidebar,
            borderRight: `1px solid ${ED_COLORS.ideBorder}`,
            padding: "18px 14px",
            display: "flex",
            flexDirection: "column",
            gap: 6,
            flexShrink: 0,
          }}
        >
          <div
            style={{
              fontFamily: ED_FONTS.mono,
              fontSize: 12,
              fontWeight: 700,
              color: "#5A6374",
              letterSpacing: "0.14em",
              padding: "0 10px 10px",
            }}
          >
            EXPLORER
          </div>
          {files.map((f, idx) => {
            const isSel = idx === scannedIdx;
            return (
              <div
                key={f}
                style={{
                  padding: "9px 12px",
                  borderRadius: 6,
                  backgroundColor: isSel ? "rgba(130, 170, 255, 0.14)" : "transparent",
                  borderLeft: isSel ? `3px solid ${ED_COLORS.ideFn}` : "3px solid transparent",
                  fontFamily: ED_FONTS.mono,
                  fontSize: 16,
                  fontWeight: isSel ? 700 : 500,
                  color: isSel ? "#FFFFFF" : "#7B8499",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <span>{f}</span>
                {isSel && (
                  <span style={{ fontSize: 12, color: ED_COLORS.ideFn }}>●</span>
                )}
              </div>
            );
          })}
        </div>

        {/* 右侧代码编辑 + 底部终端 */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
          {/* 真实语法高亮代码区 */}
          <div
            style={{
              flex: 1,
              padding: "22px 26px",
              overflow: "hidden",
              position: "relative",
            }}
          >
            <div
              style={{
                transform: `translateY(${codeScrollY}px)`,
                display: "flex",
                flexDirection: "column",
                gap: 7,
              }}
            >
              {codeLines.map((line) => {
                const isHighlight =
                  line.kind === "del" ||
                  line.kind === "add" ||
                  line.kind === "error" ||
                  line.kind === "focus";
                const bg =
                  line.kind === "del" || line.kind === "error"
                    ? ED_COLORS.ideErrBg
                    : line.kind === "add"
                    ? ED_COLORS.ideOkBg
                    : line.kind === "focus"
                    ? "rgba(130, 170, 255, 0.11)"
                    : "transparent";
                const leftBar =
                  line.kind === "del" || line.kind === "error"
                    ? ED_COLORS.ideErr
                    : line.kind === "add"
                    ? ED_COLORS.ideOk
                    : line.kind === "focus"
                    ? ED_COLORS.ideFn
                    : "transparent";

                return (
                  <div
                    key={line.no}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      backgroundColor: bg,
                      borderLeft: `3px solid ${leftBar}`,
                      padding: "4px 12px",
                      borderRadius: 3,
                      opacity: dimNonFocus && !isHighlight ? 0.34 : 1,
                      fontFamily: ED_FONTS.mono,
                      fontSize: 21,
                      lineHeight: 1.45,
                      whiteSpace: "pre",
                    }}
                  >
                    <span
                      style={{
                        width: 46,
                        color: "#4B5568",
                        textAlign: "right",
                        marginRight: 20,
                        userSelect: "none",
                        fontSize: 16,
                      }}
                    >
                      {String(line.no).padStart(3, "0")}
                    </span>
                    <span
                      style={{
                        width: 20,
                        color:
                          line.kind === "del"
                            ? ED_COLORS.ideErr
                            : line.kind === "add"
                            ? ED_COLORS.ideOk
                            : "transparent",
                        fontWeight: 800,
                      }}
                    >
                      {line.kind === "del" ? "-" : line.kind === "add" ? "+" : " "}
                    </span>
                    <span
                      style={{
                        textDecoration: line.kind === "del" ? "line-through" : "none",
                      }}
                    >
                      {line.tokens.map((tk, j) => (
                        <span key={j} style={{ color: tk.color ?? ED_COLORS.ideText }}>
                          {tk.text}
                        </span>
                      ))}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 底部真实 CLI 终端输出面板 */}
          {terminalLines.length > 0 && (
            <div
              style={{
                height: 235,
                backgroundColor: "#07090D",
                borderTop: `1px solid ${ED_COLORS.ideBorder}`,
                padding: "16px 26px",
                display: "flex",
                flexDirection: "column",
                gap: 8,
                overflow: "hidden",
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  fontFamily: ED_FONTS.mono,
                  fontSize: 12,
                  fontWeight: 700,
                  color: "#5A6374",
                  letterSpacing: "0.14em",
                  marginBottom: 4,
                }}
              >
                TERMINAL · SANDBOX SHELL
              </div>
              {terminalLines.map((tl, idx) => (
                <div
                  key={idx}
                  style={{
                    fontFamily: ED_FONTS.mono,
                    fontSize: 19,
                    fontWeight: tl.bold ? 800 : 500,
                    color: tl.color ?? "#CBD5E1",
                    whiteSpace: "pre",
                  }}
                >
                  {tl.text}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/**
 * 100% 确定性逐帧运行的真实复古像素射击小游戏画面
 * mode="crash"：运行 0.35s 后画面 RGB 撕裂花屏冻结黑屏
 * mode="playable"：Harness 修通交付后的丝滑彩色可玩成片！
 */
export const RealPixelMiniGame: React.FC<{
  frame: number;
  width?: number;
  height?: number;
  mode: "crash" | "playable";
  crashAtFrame?: number;
}> = ({ frame, width = 760, height = 460, mode, crashAtFrame = 12 }) => {
  const isCrashed = mode === "crash" && frame >= crashAtFrame;
  const f = isCrashed ? crashAtFrame : frame;
  const shipX = width * 0.5 + Math.sin(f * 0.14) * (width * 0.24);
  const shipY = height - 68;
  const score = mode === "playable" ? 1240 + f * 35 : 80 + f * 10;

  // 确定性星空与陨石敌人
  const stars = Array.from({ length: 24 }, (_, i) => ({
    x: ((i * 197 + 41) % (width - 20)) + 10,
    y: ((i * 89 + f * (2 + (i % 3) * 1.6)) % (height - 20)) + 10,
    s: i % 3 === 0 ? 3 : 2,
  }));

  const enemies = Array.from({ length: 5 }, (_, i) => {
    const ex = width * (0.16 + i * 0.17) + Math.cos(f * 0.08 + i * 1.3) * 26;
    const ey = 78 + ((f * 2.4 + i * 44) % 165);
    return { x: ex, y: ey, hit: mode === "playable" && (f + i * 7) % 22 < 4 };
  });

  const lasers = [0, 1, 2].map((i) => ({
    x: shipX + (i === 1 ? -14 : i === 2 ? 14 : 0),
    y: shipY - 26 - ((f * 16 + i * 95) % 290),
  }));

  return (
    <div
      style={{
        width,
        height,
        position: "relative",
        backgroundColor: "#080B14",
        borderRadius: 10,
        border: `1.5px solid ${isCrashed ? ED_COLORS.ideErr : "rgba(46,229,139,0.55)"}`,
        boxShadow: isCrashed
          ? "0 24px 80px rgba(255,77,87,0.35)"
          : "0 30px 90px rgba(0,0,0,0.72), 0 0 40px rgba(46,229,139,0.16)",
        overflow: "hidden",
      }}
    >
      <svg width={width} height={height} style={{ display: "block" }}>
        {/* 深空背景与网格地平线 */}
        <rect width={width} height={height} fill="#080B14" />
        {stars.map((st, idx) => (
          <rect key={idx} x={st.x} y={st.y} width={st.s} height={st.s} fill="rgba(255,255,255,0.65)" />
        ))}

        {/* 玩家激光束 */}
        {lasers.map((l, idx) => (
          <rect key={idx} x={l.x - 2} y={l.y} width={4} height={22} rx={2} fill="#2EE58B" />
        ))}

        {/* 像素敌人 */}
        {enemies.map((en, idx) => (
          <g key={idx} transform={`translate(${en.x - 18}, ${en.y - 14})`}>
            <rect width="36" height="10" fill={en.hit ? "#F3EA24" : "#FF5A6E"} />
            <rect x="6" y="10" width="24" height="10" fill={en.hit ? "#FFFFFF" : "#FF3355"} />
            <rect x="8" y="4" width="6" height="4" fill="#080B14" />
            <rect x="22" y="4" width="6" height="4" fill="#080B14" />
          </g>
        ))}

        {/* 玩家像素战机 */}
        <g transform={`translate(${shipX - 24}, ${shipY - 16})`}>
          <rect x="20" y="0" width="8" height="10" fill="#82AAFF" />
          <rect x="10" y="10" width="28" height="12" fill="#E2E8F0" />
          <rect x="0" y="20" width="48" height="10" fill="#1B38F5" />
          <rect x="18" y="30" width="12" height="6" fill="#F3EA24" />
        </g>

        {/* HUD 顶部计分 */}
        <text x={24} y={36} fill="#94A3B8" fontFamily={ED_FONTS.mono} fontSize="16" fontWeight="700">
          SCORE {String(score).padStart(6, "0")}
        </text>
        <text
          x={width - 24}
          y={36}
          textAnchor="end"
          fill={isCrashed ? ED_COLORS.ideErr : ED_COLORS.ideOk}
          fontFamily={ED_FONTS.mono}
          fontSize="16"
          fontWeight="800"
        >
          {isCrashed ? "FATAL EXCEPTION" : "60 FPS · RUNNING"}
        </text>
      </svg>

      {/* Crash 模式下瞬间 RGB 花屏撕裂条 */}
      {isCrashed && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "repeating-linear-gradient(0deg, rgba(255,40,60,0.22) 0px, rgba(255,40,60,0.22) 4px, rgba(10,12,18,0.82) 4px, rgba(10,12,18,0.82) 12px)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 12,
          }}
        >
          <div
            style={{
              backgroundColor: ED_COLORS.ideErr,
              color: "#FFFFFF",
              fontFamily: ED_FONTS.mono,
              fontSize: 28,
              fontWeight: 900,
              padding: "10px 28px",
              letterSpacing: "0.1em",
              boxShadow: "-4px 0 0 #00FFFF, 4px 0 0 #FF0040",
            }}
          >
            APP CRASHED · SIGSEGV
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * Apple / Linear 级暗色高通透毛玻璃安全授权窗（带真实环境红光反射边缘 + 虚拟光标锁定拒绝）
 */
export const AppleGlassAuthModal: React.FC<{
  localFrame: number;
  width?: number;
}> = ({ localFrame, width = 660 }) => {
  const cursorP = interpolate(localFrame, [16, 42], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const cursorX = interpolate(cursorP, [0, 1], [520, 248]);
  const cursorY = interpolate(cursorP, [0, 1], [295, 242]);
  const isLocked = localFrame >= 40;

  return (
    <div
      style={{
        width,
        borderRadius: 16,
        backgroundColor: "rgba(14, 16, 22, 0.78)",
        backdropFilter: "blur(24px)",
        WebkitBackdropFilter: "blur(24px)",
        border: "1px solid rgba(255, 84, 84, 0.42)",
        boxShadow:
          "0 36px 96px rgba(0,0,0,0.78), inset 0 1px 0 rgba(255,255,255,0.16), 0 0 42px rgba(214,34,34,0.22)",
        overflow: "hidden",
        position: "relative",
      }}
    >
      {/* 顶部微红警戒状态条 */}
      <div
        style={{
          padding: "14px 26px",
          background: "linear-gradient(90deg, rgba(214,34,34,0.38) 0%, rgba(214,34,34,0.08) 100%)",
          borderBottom: "1px solid rgba(255, 92, 92, 0.24)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontFamily: ED_FONTS.mono,
          fontSize: 15,
          fontWeight: 800,
          color: "#FF8589",
          letterSpacing: "0.1em",
        }}
      >
        <span>● HARNESS GUARDRAIL · REQUIRE APPROVAL</span>
        <span>HOLD</span>
      </div>

      <div style={{ padding: "28px 30px" }}>
        <div
          style={{
            fontFamily: ED_FONTS.serif,
            fontSize: 34,
            fontWeight: 900,
            color: "#FFFFFF",
            letterSpacing: "0.02em",
          }}
        >
          AI 请求删除本地重要文件夹
        </div>
        <div
          style={{
            marginTop: 12,
            fontFamily: ED_FONTS.sans,
            fontSize: 21,
            color: "#A3AAB8",
            lineHeight: 1.55,
          }}
        >
          高危系统调用已被物理挂起，是否允许执行该操作？
        </div>

        <div style={{ marginTop: 26, display: "flex", gap: 16 }}>
          <div
            style={{
              flex: 1,
              padding: "15px 0",
              borderRadius: 10,
              textAlign: "center",
              backgroundColor: isLocked ? ED_COLORS.editorialRed : "rgba(255,255,255,0.12)",
              border: `1.5px solid ${isLocked ? "#FF6B70" : "rgba(255,255,255,0.22)"}`,
              color: "#FFFFFF",
              fontFamily: ED_FONTS.sans,
              fontSize: 23,
              fontWeight: 900,
              boxShadow: isLocked ? "0 0 28px rgba(214,34,34,0.55)" : "none",
            }}
          >
            拒绝并拦截
          </div>
          <div
            style={{
              flex: 1,
              padding: "15px 0",
              borderRadius: 10,
              textAlign: "center",
              backgroundColor: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(255,255,255,0.14)",
              color: "#7C8494",
              fontFamily: ED_FONTS.sans,
              fontSize: 23,
              fontWeight: 700,
            }}
          >
            允许执行
          </div>
        </div>
      </div>

      {/* 精致虚拟鼠标指针滑向并锁定「拒绝并拦截」 */}
      <svg
        width="30"
        height="34"
        viewBox="0 0 24 28"
        style={{
          position: "absolute",
          left: cursorX,
          top: cursorY,
          filter: "drop-shadow(0 6px 12px rgba(0,0,0,0.65))",
          pointerEvents: "none",
        }}
      >
        <path
          d="M2 2L2 23L7.8 17.6L12.5 26L15.8 24.2L11.2 15.8L19 15.8L2 2Z"
          fill="#FFFFFF"
          stroke="#0D0E12"
          strokeWidth="1.6"
        />
      </svg>
    </div>
  );
};
