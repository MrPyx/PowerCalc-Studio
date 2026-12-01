import type { SrdabParams, SrdabResult } from './engine';

export type SrdabSubMode = 'interval-1' | 'interval-2' | 'interval-3' | 'interval-4';

interface SrdabSchematicSvgProps {
  isDark?: boolean;
  params?: SrdabParams;
  result?: SrdabResult;
  subMode?: SrdabSubMode;
}

export function SrdabSchematicSvg({
  isDark = true,
  params,
  result,
  subMode = 'interval-2',
}: SrdabSchematicSvgProps) {
  // Unified palette matching Interleaved Half-Bridge / Cycloconverter-DAB / Flyback
  const wire = isDark ? '#cbd5e1' : '#334155';
  const accent = isDark ? '#38bdf8' : '#0284c7';
  const secAccent = isDark ? '#34d399' : '#059669';
  const resAccent = isDark ? '#fbbf24' : '#d97706';
  const revAccent = isDark ? '#a78bfa' : '#7c3aed';
  const textMain = isDark ? '#e2e8f0' : '#0f172a';
  const textMuted = isDark ? '#94a3b8' : '#475569';
  const boxFill = isDark ? 'rgba(15, 23, 42, 0.55)' : 'rgba(248, 250, 252, 0.85)';
  const boxStroke = isDark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(100, 116, 139, 0.3)';
  const resBadgeFill = isDark ? 'rgba(251, 191, 36, 0.08)' : 'rgba(217, 119, 6, 0.08)';
  const resBadgeStroke = isDark ? 'rgba(251, 191, 36, 0.35)' : 'rgba(217, 119, 6, 0.35)';
  const badgeFill = isDark ? 'rgba(15, 23, 42, 0.72)' : 'rgba(241, 245, 249, 0.9)';
  const badgeStroke = isDark ? 'rgba(148, 163, 184, 0.28)' : 'rgba(100, 116, 139, 0.3)';
  const surfFill = isDark ? '#0f172a' : '#ffffff';

  const isReverse = result ? result.direction === 'reverse' : (params?.pOut_W ?? 0) < 0;
  const flowColor = isReverse ? revAccent : '#f59e0b';

  // Sub-interval active bridge states (for positive phase shift)
  const priPos = subMode === 'interval-1' || subMode === 'interval-2'; // Q1, Q4 ON
  const secPos = subMode === 'interval-2' || subMode === 'interval-3'; // Q5, Q8 ON

  const v1Text = params ? `${params.v1_V} V` : '400 V';
  const v2Text = params ? `${params.v2_V} V` : '48 V';
  const nText = params ? `T_r (${params.turnsRatio_n}:1)` : 'T_r (n:1)';
  const lrText = params ? `${params.lr_uH} µH` : '2.2 µH';
  const crText = params ? `${params.cr_uF} µF` : '1.8 µF';
  const frText = result?.valid ? `${result.fr_kHz.toFixed(1)} kHz` : '-- kHz';
  const dirLabel = isReverse
    ? `← 反向回馈 ${result ? `${Math.abs(result.pActual_W).toFixed(0)} W` : ''}`
    : `正向传输 ${result ? `${Math.abs(result.pActual_W).toFixed(0)} W` : ''} →`;

  const modeShort =
    subMode === 'interval-1'
      ? '区间 I: Q1/Q4 (+V1) · Q6/Q7 (−V2)'
      : subMode === 'interval-2'
        ? '区间 II: Q1/Q4 (+V1) · Q5/Q8 (+V2)'
        : subMode === 'interval-3'
          ? '区间 III: Q2/Q3 (−V1) · Q5/Q8 (+V2)'
          : '区间 IV: Q2/Q3 (−V1) · Q6/Q7 (−V2)';

  // Compact MOSFET symbol matching Cycloconverter-DAB style
  const renderMosfet = (
    x: number,
    y: number,
    label: string,
    baseColor: string,
    isOn: boolean,
    onColor: string,
    labelSide: 'left' | 'right' = 'left',
  ) => {
    const strokeCol = isOn ? onColor : baseColor;
    const haloFill =
      onColor === secAccent
        ? 'rgba(16, 185, 129, 0.16)'
        : isReverse
          ? 'rgba(167, 139, 250, 0.18)'
          : 'rgba(245, 158, 11, 0.16)';
    return (
      <g key={label}>
        {isOn ? (
          <rect
            x={x - 17}
            y={y - 16}
            width="30"
            height="32"
            rx="5"
            fill={haloFill}
            stroke={onColor}
            strokeWidth="1.2"
          />
        ) : null}
        <line x1={x} y1={y - 18} x2={x} y2={y - 8} stroke={wire} strokeWidth="1.6" />
        <line x1={x} y1={y + 8} x2={x} y2={y + 18} stroke={wire} strokeWidth="1.6" />
        <rect
          x={x - 7}
          y={y - 9}
          width="14"
          height="18"
          rx="2.5"
          fill={surfFill}
          stroke={strokeCol}
          strokeWidth={isOn ? '2' : '1.6'}
        />
        <line x1={x - 11} y1={y - 5} x2={x - 11} y2={y + 5} stroke={strokeCol} strokeWidth="1.4" />
        <line x1={x - 15} y1={y + 3} x2={x - 11} y2={y + 3} stroke={strokeCol} strokeWidth="1.4" />
        <path d={`M ${x - 2.5} ${y + 3} L ${x + 2.5} ${y + 3} L ${x} ${y - 2.5} Z`} fill={strokeCol} />
        <text
          x={labelSide === 'left' ? x - 19 : x + 13}
          y={y + 3.5}
          textAnchor={labelSide === 'left' ? 'end' : 'start'}
          fill={isOn ? onColor : textMain}
          fontSize="10"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          {label}
        </text>
      </g>
    );
  };

  const renderHArrow = (cx: number, cy: number, right: boolean, col: string) => {
    const d = right ? 1 : -1;
    return (
      <g>
        <line
          x1={cx - 12 * d}
          y1={cy}
          x2={cx + 8 * d}
          y2={cy}
          stroke={col}
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <polygon
          points={`${cx + 12 * d},${cy} ${cx + 4 * d},${cy - 4} ${cx + 4 * d},${cy + 4}`}
          fill={col}
        />
      </g>
    );
  };

  return (
    <div className="w-full overflow-x-auto">
      <svg
        id="svg-srdab"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 1120 280"
        className="mx-auto h-auto w-full min-w-[780px] max-w-[1120px] select-none"
        role="img"
        aria-label="SRDAB 副边串联谐振型双有源桥拓扑原理图"
      >
        {/* === Stage Background Boxes (Unified 5-Stage Layout) === */}
        <rect x="12" y="14" width="268" height="252" rx="10" fill={boxFill} stroke={boxStroke} strokeDasharray="4 3" />
        <text x="24" y="34" fill={accent} fontSize="11" fontWeight="700">
          1. 原边 DC 全桥 (V1 / Q1~Q4)
        </text>

        <rect x="292" y="14" width="128" height="252" rx="10" fill={boxFill} stroke={boxStroke} strokeDasharray="4 3" />
        <text x="304" y="34" fill={textMuted} fontSize="11" fontWeight="700">
          2. 高频隔离变 (n:1)
        </text>

        <rect x="432" y="14" width="194" height="252" rx="10" fill={boxFill} stroke={boxStroke} strokeDasharray="4 3" />
        <text x="444" y="34" fill={resAccent} fontSize="11" fontWeight="700">
          3. 副边串联谐振腔 (Lr → Cr)
        </text>

        <rect x="638" y="14" width="222" height="252" rx="10" fill={boxFill} stroke={boxStroke} strokeDasharray="4 3" />
        <text x="650" y="34" fill={secAccent} fontSize="11" fontWeight="700">
          4. 副边 DC 全桥 (Q5~Q8)
        </text>

        <rect x="872" y="14" width="236" height="252" rx="10" fill={boxFill} stroke={boxStroke} strokeDasharray="4 3" />
        <text x="884" y="34" fill={secAccent} fontSize="11" fontWeight="700">
          5. 副边直流端口 (C2 / V2)
        </text>

        {/* === 1. Primary DC Port (V1, C1) & Full Bridge (Q1~Q4) === */}
        <line x1="48" y1="68" x2="236" y2="68" stroke={wire} strokeWidth="1.8" />
        <line x1="48" y1="226" x2="236" y2="226" stroke={wire} strokeWidth="1.8" />

        {/* V1 Source */}
        <line x1="48" y1="68" x2="48" y2="124" stroke={wire} strokeWidth="1.8" />
        <circle cx="48" cy="147" r="22" fill={surfFill} stroke={accent} strokeWidth="1.8" />
        <text x="48" y="143" textAnchor="middle" fill={accent} fontSize="11" fontWeight="700">+</text>
        <text x="48" y="160" textAnchor="middle" fill={textMuted} fontSize="11" fontWeight="700">−</text>
        <text x="48" y="184" textAnchor="middle" fill={textMain} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          V1
        </text>
        <text x="48" y="197" textAnchor="middle" fill={textMuted} fontSize="9.5" fontFamily="JetBrains Mono, monospace">
          {v1Text}
        </text>
        <line x1="48" y1="169" x2="48" y2="226" stroke={wire} strokeWidth="1.8" />

        {/* C1 Capacitor */}
        <line x1="104" y1="68" x2="104" y2="138" stroke={wire} strokeWidth="1.6" />
        <line x1="92" y1="138" x2="116" y2="138" stroke={accent} strokeWidth="2.2" />
        <line x1="92" y1="146" x2="116" y2="146" stroke={accent} strokeWidth="2.2" />
        <line x1="104" y1="146" x2="104" y2="226" stroke={wire} strokeWidth="1.6" />
        <circle cx="104" cy="68" r="2.8" fill={accent} />
        <circle cx="104" cy="226" r="2.8" fill={accent} />
        <text x="104" y="244" textAnchor="middle" fill={textMain} fontSize="10" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          C1
        </text>

        {/* Primary Bridge Legs */}
        <line x1="166" y1="68" x2="166" y2="90" stroke={wire} strokeWidth="1.6" />
        {renderMosfet(166, 108, 'Q1', accent, priPos, flowColor, 'left')}
        <line x1="166" y1="126" x2="166" y2="168" stroke={wire} strokeWidth="1.6" />
        {renderMosfet(166, 186, 'Q2', accent, !priPos, flowColor, 'left')}
        <line x1="166" y1="204" x2="166" y2="226" stroke={wire} strokeWidth="1.6" />
        <circle cx="166" cy="68" r="2.8" fill={accent} />
        <circle cx="166" cy="226" r="2.8" fill={accent} />

        <line x1="236" y1="68" x2="236" y2="90" stroke={wire} strokeWidth="1.6" />
        {renderMosfet(236, 108, 'Q3', accent, !priPos, flowColor, 'right')}
        <line x1="236" y1="126" x2="236" y2="168" stroke={wire} strokeWidth="1.6" />
        {renderMosfet(236, 186, 'Q4', accent, priPos, flowColor, 'right')}
        <line x1="236" y1="204" x2="236" y2="226" stroke={wire} strokeWidth="1.6" />

        {/* Bridge Midpoints A & B to Transformer Primary */}
        <circle cx="166" cy="142" r="3" fill={accent} />
        <text x="155" y="146" textAnchor="end" fill={accent} fontSize="10" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          A
        </text>
        <circle cx="236" cy="158" r="3" fill={accent} />
        <text x="225" y="162" textAnchor="end" fill={accent} fontSize="10" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          B
        </text>
        <path
          d="M 166 142 L 229 142 A 7 7 0 0 1 243 142 L 276 142 L 276 112 L 332 112"
          fill="none"
          stroke={wire}
          strokeWidth="1.8"
        />
        <polyline points="236,158 276,158 276,184 332,184" fill="none" stroke={wire} strokeWidth="1.8" />

        {/* === 2. High-Frequency Isolation Transformer Tr (n:1) === */}
        <path
          d="M 332 112 C 344 112, 344 130, 332 130 C 344 130, 344 148, 332 148 C 344 148, 344 166, 332 166 C 344 166, 344 184, 332 184"
          fill="none"
          stroke={accent}
          strokeWidth="2"
        />
        <circle cx="326" cy="118" r="2.6" fill={resAccent} />
        {/* Core bars */}
        <line x1="353" y1="106" x2="353" y2="190" stroke={textMuted} strokeWidth="2.2" />
        <line x1="360" y1="106" x2="360" y2="190" stroke={textMuted} strokeWidth="2.2" />
        {/* Secondary winding */}
        <path
          d="M 381 112 C 369 112, 369 130, 381 130 C 369 130, 369 148, 381 148 C 369 148, 369 166, 381 166 C 369 166, 369 184, 381 184"
          fill="none"
          stroke={secAccent}
          strokeWidth="2"
        />
        <circle cx="387" cy="118" r="2.6" fill={resAccent} />
        <text x="356" y="212" textAnchor="middle" fill={textMain} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          {nText}
        </text>
        <text x="356" y="226" textAnchor="middle" fill={textMuted} fontSize="9.5" fontFamily="JetBrains Mono, monospace">
          {result?.valid ? `φ = ${result.phi_deg.toFixed(1)}°` : 'SPS 移相'}
        </text>

        {/* === 3. Secondary Series Resonant Tank (Lr left -> Cr right) === */}
        <line x1="381" y1="112" x2="452" y2="112" stroke={wire} strokeWidth="1.8" />
        {/* Lr inductor (left, near transformer) */}
        <path
          d="M 452 112 C 452 98, 467 98, 467 112 C 467 98, 482 98, 482 112 C 482 98, 497 98, 497 112 C 497 98, 512 98, 512 112"
          fill="none"
          stroke={resAccent}
          strokeWidth="2.2"
        />
        <text x="482" y="92" textAnchor="middle" fill={resAccent} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          Lr
        </text>
        <text x="482" y="130" textAnchor="middle" fill={textMuted} fontSize="9" fontFamily="JetBrains Mono, monospace">
          {lrText}
        </text>

        <line x1="512" y1="112" x2="552" y2="112" stroke={wire} strokeWidth="1.8" />

        {/* Cr capacitor (right, near secondary bridge) */}
        <line x1="552" y1="98" x2="552" y2="126" stroke={resAccent} strokeWidth="2.4" />
        <line x1="560" y1="98" x2="560" y2="126" stroke={resAccent} strokeWidth="2.4" />
        <text x="556" y="92" textAnchor="middle" fill={resAccent} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          Cr
        </text>
        <text x="556" y="138" textAnchor="middle" fill={textMuted} fontSize="9" fontFamily="JetBrains Mono, monospace">
          {crText}
        </text>

        {/* Tank output to secondary bridge left midpoint C */}
        <polyline points="560,112 652,112 652,142 708,142" fill="none" stroke={wire} strokeWidth="1.8" />
        {/* Return path from transformer secondary bottom to secondary bridge right midpoint D */}
        <path
          d="M 381 184 L 652 184 L 652 158 L 701 158 A 7 7 0 0 1 715 158 L 788 158"
          fill="none"
          stroke={wire}
          strokeWidth="1.8"
        />

        {/* Directional Power / Current Arrows */}
        {renderHArrow(526, 154, !isReverse, flowColor)}
        <text x="526" y="170" textAnchor="middle" fill={flowColor} fontSize="9.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          {dirLabel}
        </text>

        {/* Live Resonant Frequency Badge (matches Cycloconverter-DAB) */}
        <rect
          x="456"
          y="200"
          width="146"
          height="48"
          rx="6"
          fill={resBadgeFill}
          stroke={resBadgeStroke}
          strokeWidth="1"
        />
        <text x="529" y="217" textAnchor="middle" fill={textMuted} fontSize="9.5" fontWeight="600">
          串联谐振频率 f_r
        </text>
        <text
          x="529"
          y="237"
          textAnchor="middle"
          fill={resAccent}
          fontSize="13"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          {frText}
        </text>

        {/* === 4. Secondary DC Full Bridge (Q5~Q8) === */}
        <line x1="708" y1="68" x2="972" y2="68" stroke={wire} strokeWidth="1.8" />
        <line x1="708" y1="226" x2="972" y2="226" stroke={wire} strokeWidth="1.8" />

        {/* Left leg x=708 */}
        <line x1="708" y1="68" x2="708" y2="90" stroke={wire} strokeWidth="1.6" />
        {renderMosfet(708, 108, 'Q5', secAccent, secPos, secAccent, 'left')}
        <line x1="708" y1="126" x2="708" y2="168" stroke={wire} strokeWidth="1.6" />
        {renderMosfet(708, 186, 'Q6', secAccent, !secPos, secAccent, 'left')}
        <line x1="708" y1="204" x2="708" y2="226" stroke={wire} strokeWidth="1.6" />
        <circle cx="708" cy="142" r="3" fill={secAccent} />
        <text x="696" y="146" textAnchor="end" fill={secAccent} fontSize="10" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          C
        </text>

        {/* Right leg x=788 */}
        <line x1="788" y1="68" x2="788" y2="90" stroke={wire} strokeWidth="1.6" />
        {renderMosfet(788, 108, 'Q7', secAccent, !secPos, secAccent, 'right')}
        <line x1="788" y1="126" x2="788" y2="168" stroke={wire} strokeWidth="1.6" />
        {renderMosfet(788, 186, 'Q8', secAccent, secPos, secAccent, 'right')}
        <line x1="788" y1="204" x2="788" y2="226" stroke={wire} strokeWidth="1.6" />
        <circle cx="788" cy="68" r="2.8" fill={secAccent} />
        <circle cx="788" cy="226" r="2.8" fill={secAccent} />
        <circle cx="788" cy="158" r="3" fill={secAccent} />
        <text x="800" y="162" textAnchor="start" fill={secAccent} fontSize="10" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          D
        </text>

        {/* === 5. Secondary DC Port (C2, V2) & Interval Status === */}
        {/* C2 */}
        <line x1="908" y1="68" x2="908" y2="138" stroke={wire} strokeWidth="1.6" />
        <line x1="896" y1="138" x2="920" y2="138" stroke={secAccent} strokeWidth="2.2" />
        <line x1="896" y1="146" x2="920" y2="146" stroke={secAccent} strokeWidth="2.2" />
        <line x1="908" y1="146" x2="908" y2="226" stroke={wire} strokeWidth="1.6" />
        <circle cx="908" cy="68" r="2.8" fill={secAccent} />
        <circle cx="908" cy="226" r="2.8" fill={secAccent} />
        <text x="916" y="126" fill={textMain} fontSize="10" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          C2
        </text>

        {/* V2 */}
        <line x1="972" y1="68" x2="972" y2="124" stroke={wire} strokeWidth="1.8" />
        <circle cx="972" cy="147" r="22" fill={surfFill} stroke={secAccent} strokeWidth="1.8" />
        <text x="972" y="143" textAnchor="middle" fill={secAccent} fontSize="11" fontWeight="700">+</text>
        <text x="972" y="160" textAnchor="middle" fill={textMuted} fontSize="11" fontWeight="700">−</text>
        <line x1="972" y1="169" x2="972" y2="226" stroke={wire} strokeWidth="1.8" />
        <text x="1004" y="144" fill={textMain} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          V2
        </text>
        <text x="1004" y="158" fill={textMuted} fontSize="9.5" fontFamily="JetBrains Mono, monospace">
          {v2Text}
        </text>

        {/* Compact Sub-Interval Status Pill inside Stage 5 */}
        <rect x="884" y="232" width="212" height="24" rx="6" fill={badgeFill} stroke={badgeStroke} strokeWidth="1" />
        <text x="990" y="247.5" textAnchor="middle" fill={textMain} fontSize="9" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          {modeShort}
        </text>
      </svg>
    </div>
  );
}
