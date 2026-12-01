import type { HericParams, HericResult } from './engine';

export type HericOperatingMode =
  | 'pos-active'
  | 'pos-bypass'
  | 'neg-active'
  | 'neg-bypass';

interface HericSchematicSvgProps {
  isDark?: boolean;
  params?: HericParams;
  result?: HericResult;
  mode?: HericOperatingMode;
}

export function HericSchematicSvg({
  isDark = true,
  params,
  result,
  mode = 'pos-active',
}: HericSchematicSvgProps) {
  // Unified palette matching Interleaved Half-Bridge / Cycloconverter-DAB / Flyback
  const wire = isDark ? '#cbd5e1' : '#334155';
  const accent = isDark ? '#38bdf8' : '#0284c7';
  const secAccent = isDark ? '#34d399' : '#059669';
  const resAccent = isDark ? '#fbbf24' : '#d97706';
  const filterAccent = isDark ? '#a78bfa' : '#7c3aed';
  const textMain = isDark ? '#e2e8f0' : '#0f172a';
  const textMuted = isDark ? '#94a3b8' : '#475569';
  const boxFill = isDark ? 'rgba(15, 23, 42, 0.55)' : 'rgba(248, 250, 252, 0.85)';
  const boxStroke = isDark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(100, 116, 139, 0.3)';
  const badgeFill = isDark ? 'rgba(15, 23, 42, 0.72)' : 'rgba(241, 245, 249, 0.9)';
  const badgeStroke = isDark ? 'rgba(148, 163, 184, 0.28)' : 'rgba(100, 116, 139, 0.3)';
  const surfFill = isDark ? '#0f172a' : '#ffffff';

  const isRectifier = result
    ? result.direction === 'rectifier'
    : (params?.pOut_W ?? 0) < -1e-3;
  const activeColor = isRectifier ? filterAccent : '#f59e0b';
  const bypassColor = '#10b981';

  const isPosActive = mode === 'pos-active';
  const isPosBypass = mode === 'pos-bypass';
  const isNegActive = mode === 'neg-active';
  const isNegBypass = mode === 'neg-bypass';
  const isBypass = isPosBypass || isNegBypass;

  const q1On = isPosActive;
  const q4On = isPosActive;
  const q2On = isNegActive;
  const q3On = isNegActive;
  const q5On = isBypass;
  const q6On = isBypass;

  const vDcText = params ? `${params.vDc_V} V` : '400 V';
  const vGridText = params ? `${params.vGridRms_V}V / ${params.fGrid_Hz}Hz` : '220V / 50Hz';
  const lfText = params ? `${params.lfSingle_uH} µH` : '500 µH';
  const cfText = params ? `${params.cf_uF} µF` : '4.7 µF';
  const dirTag = isRectifier ? '← 整流 AC→DC' : '逆变 DC→AC →';
  const vCmText = result?.valid ? `V_CM ≈ ${result.vCm_V.toFixed(0)} V` : 'V_CM ≈ Vdc/2';

  const modeShort = isRectifier
    ? isPosActive
      ? '正半周整流 · Q1/Q4 导通'
      : isPosBypass
        ? '正半周旁路储能 · Q5/Q6 导通'
        : isNegActive
          ? '负半周整流 · Q2/Q3 导通'
          : '负半周旁路储能 · Q6/Q5 导通'
    : isPosActive
      ? '正半周有效态 · Q1/Q4 导通'
      : isPosBypass
        ? '正半周交流旁路 · Q5/Q6 续流'
        : isNegActive
          ? '负半周有效态 · Q2/Q3 导通'
          : '负半周交流旁路 · Q6/Q5 续流';

  // Compact MOSFET symbol matching Cycloconverter-DAB style
  const renderMosfet = (
    x: number,
    y: number,
    label: string,
    baseColor: string,
    isOn: boolean,
    onColor: string,
    labelSide: 'left' | 'right' = 'left',
    inverted = false,
  ) => {
    const strokeCol = isOn ? onColor : baseColor;
    const haloFill =
      onColor === bypassColor
        ? 'rgba(16, 185, 129, 0.16)'
        : isRectifier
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
        {/* Drain & Source leads */}
        <line x1={x} y1={y - 18} x2={x} y2={y - 8} stroke={wire} strokeWidth="1.6" />
        <line x1={x} y1={y + 8} x2={x} y2={y + 18} stroke={wire} strokeWidth="1.6" />
        {/* Channel box */}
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
        {/* Gate line */}
        <line x1={x - 11} y1={y - 5} x2={x - 11} y2={y + 5} stroke={strokeCol} strokeWidth="1.4" />
        <line
          x1={x - 15}
          y1={inverted ? y - 3 : y + 3}
          x2={x - 11}
          y2={inverted ? y - 3 : y + 3}
          stroke={strokeCol}
          strokeWidth="1.4"
        />
        {/* Body diode arrow (up for standard, down for inverted common-source Q6) */}
        {inverted ? (
          <path d={`M ${x - 2.5} ${y - 3} L ${x + 2.5} ${y - 3} L ${x} ${y + 2.5} Z`} fill={strokeCol} />
        ) : (
          <path d={`M ${x - 2.5} ${y + 3} L ${x + 2.5} ${y + 3} L ${x} ${y - 2.5} Z`} fill={strokeCol} />
        )}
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

  // Directional current arrows
  const topRailRight = (isPosActive || isPosBypass) !== isRectifier;
  const arrowCol = isBypass ? bypassColor : activeColor;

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

  const renderVArrow = (cx: number, cy: number, down: boolean, col: string) => {
    const d = down ? 1 : -1;
    return (
      <g>
        <line
          x1={cx}
          y1={cy - 10 * d}
          x2={cx}
          y2={cy + 7 * d}
          stroke={col}
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <polygon
          points={`${cx},${cy + 11 * d} ${cx - 4},${cy + 3 * d} ${cx + 4},${cy + 3 * d}`}
          fill={col}
        />
      </g>
    );
  };

  return (
    <div className="w-full overflow-x-auto">
      <svg
        id="svg-heric"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 1120 280"
        className="mx-auto h-auto w-full min-w-[780px] max-w-[1120px] select-none"
        role="img"
        aria-label="HERIC 单相无变压器逆变拓扑原理图"
      >
        {/* === Stage Background Boxes (Unified 5-Stage Layout) === */}
        <rect x="12" y="14" width="166" height="252" rx="10" fill={boxFill} stroke={boxStroke} strokeDasharray="4 3" />
        <text x="24" y="34" fill={accent} fontSize="11" fontWeight="700">
          1. 直流母线 (Vdc / Cdc)
        </text>

        <rect x="190" y="14" width="230" height="252" rx="10" fill={boxFill} stroke={boxStroke} strokeDasharray="4 3" />
        <text x="202" y="34" fill={accent} fontSize="11" fontWeight="700">
          2. 主全桥 H-Bridge (Q1~Q4)
        </text>

        <rect
          x="432"
          y="14"
          width="196"
          height="252"
          rx="10"
          fill={isBypass ? (isDark ? 'rgba(16,185,129,0.08)' : 'rgba(16,185,129,0.06)') : boxFill}
          stroke={isBypass ? 'rgba(16,185,129,0.5)' : boxStroke}
          strokeDasharray="4 3"
        />
        <text x="444" y="34" fill={secAccent} fontSize="11" fontWeight="700">
          3. 交流旁路 (AC Bypass)
        </text>

        <rect x="640" y="14" width="248" height="252" rx="10" fill={boxFill} stroke={boxStroke} strokeDasharray="4 3" />
        <text x="652" y="34" fill={filterAccent} fontSize="11" fontWeight="700">
          4. 对称滤波级 (Lf1 / Lf2 / Cf)
        </text>

        <rect x="900" y="14" width="208" height="252" rx="10" fill={boxFill} stroke={boxStroke} strokeDasharray="4 3" />
        <text x="912" y="34" fill={secAccent} fontSize="11" fontWeight="700">
          5. 交流电网 &amp; 工况态
        </text>

        {/* === 1. DC Bus (Vdc + Cdc) === */}
        <line x1="56" y1="68" x2="366" y2="68" stroke={wire} strokeWidth="1.8" />
        <line x1="56" y1="226" x2="366" y2="226" stroke={wire} strokeWidth="1.8" />
        <text x="164" y="60" textAnchor="middle" fill={textMuted} fontSize="9.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          DC+
        </text>
        <text x="164" y="242" textAnchor="middle" fill={textMuted} fontSize="9.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          DC−
        </text>

        {/* Vdc Source */}
        <line x1="56" y1="68" x2="56" y2="124" stroke={wire} strokeWidth="1.8" />
        <circle cx="56" cy="147" r="22" fill={surfFill} stroke={accent} strokeWidth="1.8" />
        <text x="56" y="143" textAnchor="middle" fill={accent} fontSize="11" fontWeight="700">+</text>
        <text x="56" y="160" textAnchor="middle" fill={textMuted} fontSize="11" fontWeight="700">−</text>
        <text x="56" y="184" textAnchor="middle" fill={textMain} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          Vdc
        </text>
        <text x="56" y="197" textAnchor="middle" fill={textMuted} fontSize="9.5" fontFamily="JetBrains Mono, monospace">
          {vDcText}
        </text>
        <line x1="56" y1="169" x2="56" y2="226" stroke={wire} strokeWidth="1.8" />

        {/* Cdc Capacitor */}
        <line x1="130" y1="68" x2="130" y2="138" stroke={wire} strokeWidth="1.6" />
        <line x1="118" y1="138" x2="142" y2="138" stroke={accent} strokeWidth="2.2" />
        <line x1="118" y1="146" x2="142" y2="146" stroke={accent} strokeWidth="2.2" />
        <line x1="130" y1="146" x2="130" y2="226" stroke={wire} strokeWidth="1.6" />
        <circle cx="130" cy="68" r="2.8" fill={accent} />
        <circle cx="130" cy="226" r="2.8" fill={accent} />
        <text x="130" y="244" textAnchor="middle" fill={textMain} fontSize="10" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          Cdc
        </text>

        {/* DC bus power flow arrow (active states only) */}
        {!isBypass ? renderHArrow(205, 56, !isRectifier, arrowCol) : null}

        {/* === 2. Full Bridge (Q1~Q4) === */}
        {/* Left leg x=264 */}
        <line x1="264" y1="68" x2="264" y2="86" stroke={wire} strokeWidth="1.6" />
        {renderMosfet(264, 104, 'Q1', accent, q1On, activeColor, 'left')}
        <line x1="264" y1="122" x2="264" y2="172" stroke={wire} strokeWidth="1.6" />
        {renderMosfet(264, 190, 'Q2', accent, q2On, activeColor, 'left')}
        <line x1="264" y1="208" x2="264" y2="226" stroke={wire} strokeWidth="1.6" />
        <circle cx="264" cy="68" r="2.8" fill={accent} />
        <circle cx="264" cy="226" r="2.8" fill={accent} />

        {/* Right leg x=366 */}
        <line x1="366" y1="68" x2="366" y2="86" stroke={wire} strokeWidth="1.6" />
        {renderMosfet(366, 104, 'Q3', accent, q3On, activeColor, 'right')}
        <line x1="366" y1="122" x2="366" y2="172" stroke={wire} strokeWidth="1.6" />
        {renderMosfet(366, 190, 'Q4', accent, q4On, activeColor, 'right')}
        <line x1="366" y1="208" x2="366" y2="226" stroke={wire} strokeWidth="1.6" />

        {/* Bridge Midpoints A & B routed cleanly to AC Bypass & Filter rails (y=88 / y=206) */}
        <circle cx="264" cy="136" r="3" fill={secAccent} />
        <text x="249" y="140" textAnchor="end" fill={secAccent} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          A
        </text>
        {/* A hops cleanly over right leg x=366, then steps to top AC rail y=88 */}
        <path
          d="M 264 136 L 359 136 A 7 7 0 0 1 373 136 L 424 136 L 424 88 L 664 88"
          fill="none"
          stroke={wire}
          strokeWidth="1.8"
        />

        <circle cx="366" cy="160" r="3" fill={secAccent} />
        <text x="353" y="164" textAnchor="end" fill={secAccent} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          B
        </text>
        {/* B steps cleanly to bottom AC rail y=206 */}
        <polyline
          points="366,160 424,160 424,206 664,206"
          fill="none"
          stroke={wire}
          strokeWidth="1.8"
        />

        {/* === 3. AC Bypass Branch (Common-Source Q5 / Q6) === */}
        <line x1="518" y1="88" x2="518" y2="98" stroke={wire} strokeWidth="1.6" />
        <circle cx="518" cy="88" r="3" fill={secAccent} />
        {renderMosfet(518, 116, 'Q5', secAccent, q5On, bypassColor, 'left', false)}
        {/* Common-Source midpoint */}
        <line x1="518" y1="134" x2="518" y2="160" stroke={wire} strokeWidth="1.6" />
        <circle cx="518" cy="147" r="3" fill={resAccent} />
        <text x="530" y="150" fill={resAccent} fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          Common S
        </text>
        {renderMosfet(518, 178, 'Q6', secAccent, q6On, bypassColor, 'left', true)}
        <line x1="518" y1="196" x2="518" y2="206" stroke={wire} strokeWidth="1.6" />
        <circle cx="518" cy="206" r="3" fill={secAccent} />

        {/* Bypass freewheeling arrow */}
        {isBypass ? renderVArrow(464, 147, !topRailRight, bypassColor) : null}

        {/* Zero-vector decoupling hint inside Stage 3 bottom */}
        <text x="530" y="246" textAnchor="middle" fill={isBypass ? bypassColor : textMuted} fontSize="9.5" fontWeight="600">
          {isBypass ? '交直流已解耦 · 续流中' : '共源极双向旁路'}
        </text>

        {/* === 4. Symmetrical Output Filter (Lf1, Lf2, Cf) === */}
        {/* Lf1 top inductor */}
        <path
          d="M 664 88 C 664 74, 680 74, 680 88 C 680 74, 696 74, 696 88 C 696 74, 712 74, 712 88 C 712 74, 728 74, 728 88"
          fill="none"
          stroke={filterAccent}
          strokeWidth="2.1"
        />
        <text x="696" y="68" textAnchor="middle" fill={filterAccent} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          Lf1
        </text>
        <text x="696" y="106" textAnchor="middle" fill={textMuted} fontSize="9.5" fontFamily="JetBrains Mono, monospace">
          {lfText}
        </text>
        <line x1="728" y1="88" x2="964" y2="88" stroke={wire} strokeWidth="1.8" />

        {/* Lf2 bottom inductor */}
        <path
          d="M 664 206 C 664 192, 680 192, 680 206 C 680 192, 696 192, 696 206 C 696 192, 712 192, 712 206 C 712 192, 728 192, 728 206"
          fill="none"
          stroke={filterAccent}
          strokeWidth="2.1"
        />
        <text x="696" y="226" textAnchor="middle" fill={filterAccent} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          Lf2
        </text>
        <text x="696" y="240" textAnchor="middle" fill={textMuted} fontSize="9.5" fontFamily="JetBrains Mono, monospace">
          {lfText}
        </text>
        <line x1="728" y1="206" x2="964" y2="206" stroke={wire} strokeWidth="1.8" />

        {/* Filter Capacitor Cf */}
        <line x1="816" y1="88" x2="816" y2="142" stroke={wire} strokeWidth="1.6" />
        <line x1="804" y1="142" x2="828" y2="142" stroke={filterAccent} strokeWidth="2.2" />
        <line x1="804" y1="150" x2="828" y2="150" stroke={filterAccent} strokeWidth="2.2" />
        <line x1="816" y1="150" x2="816" y2="206" stroke={wire} strokeWidth="1.6" />
        <circle cx="816" cy="88" r="2.8" fill={filterAccent} />
        <circle cx="816" cy="206" r="2.8" fill={filterAccent} />
        <text x="836" y="144" fill={textMain} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          Cf
        </text>
        <text x="836" y="157" fill={textMuted} fontSize="9.5" fontFamily="JetBrains Mono, monospace">
          {cfText}
        </text>

        {/* AC output current arrows */}
        {renderHArrow(772, 76, topRailRight, arrowCol)}
        {renderHArrow(772, 218, !topRailRight, arrowCol)}

        {/* === 5. AC Grid Source & Live Telemetry === */}
        <line x1="964" y1="88" x2="964" y2="124" stroke={wire} strokeWidth="1.8" />
        <circle cx="964" cy="147" r="22" fill={surfFill} stroke={secAccent} strokeWidth="1.8" />
        <path d="M 952 147 Q 958 135, 964 147 T 976 147" fill="none" stroke={secAccent} strokeWidth="2" />
        <line x1="964" y1="169" x2="964" y2="206" stroke={wire} strokeWidth="1.8" />
        <text x="996" y="144" fill={textMain} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          Vgrid
        </text>
        <text x="996" y="158" fill={textMuted} fontSize="9.5" fontFamily="JetBrains Mono, monospace">
          {vGridText}
        </text>

        {/* Live Mode & Common-Mode Badge inside Stage 5 */}
        <rect x="912" y="44" width="184" height="24" rx="6" fill={badgeFill} stroke={badgeStroke} strokeWidth="1" />
        <circle cx="923" cy="56" r="3.5" fill={arrowCol} />
        <text x="932" y="59.5" fill={textMain} fontSize="9.5" fontWeight="600">
          {modeShort}
        </text>

        <rect x="912" y="216" width="184" height="40" rx="6" fill={badgeFill} stroke={badgeStroke} strokeWidth="1" />
        <text
          x="1004"
          y="232"
          textAnchor="middle"
          fill={isRectifier ? filterAccent : secAccent}
          fontSize="10"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          {dirTag}
        </text>
        <text
          x="1004"
          y="247"
          textAnchor="middle"
          fill={textMuted}
          fontSize="9.5"
          fontFamily="JetBrains Mono, monospace"
        >
          {vCmText} · {result?.valid ? `η ${result.efficiency_pct.toFixed(2)}%` : '单极性 SPWM'}
        </text>
      </svg>
    </div>
  );
}
