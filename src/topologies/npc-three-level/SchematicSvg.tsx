import type { NpcParams, NpcResult } from './engine';

export type NpcSwitchingState = 'P' | 'O' | 'N';

interface NpcSchematicSvgProps {
  isDark?: boolean;
  params?: NpcParams;
  result?: NpcResult;
  state?: NpcSwitchingState;
}

export function NpcSchematicSvg({
  isDark = true,
  params,
  result,
  state = 'P',
}: NpcSchematicSvgProps) {
  const wire = isDark ? '#cbd5e1' : '#334155';
  const wireDim = isDark ? 'rgba(148,163,184,0.38)' : 'rgba(100,116,139,0.42)';
  const accent = isDark ? '#38bdf8' : '#0284c7';
  const secAccent = isDark ? '#34d399' : '#059669';
  const resAccent = isDark ? '#fbbf24' : '#d97706';
  const filterAccent = isDark ? '#a78bfa' : '#7c3aed';
  const textMain = isDark ? '#e2e8f0' : '#0f172a';
  const textMuted = isDark ? '#94a3b8' : '#475569';
  const boxFill = isDark ? 'rgba(15, 23, 42, 0.55)' : 'rgba(248, 250, 252, 0.85)';
  const boxStroke = isDark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(100, 116, 139, 0.3)';
  const badgeFill = isDark ? 'rgba(15, 23, 42, 0.78)' : 'rgba(241, 245, 249, 0.92)';
  const badgeStroke = isDark ? 'rgba(148, 163, 184, 0.28)' : 'rgba(100, 116, 139, 0.3)';
  const surfFill = isDark ? '#0f172a' : '#ffffff';

  const variant = params?.npcVariant ?? 'tnpc';
  const phaseCount = params?.phaseMode === 'single-phase' ? 1 : 3;
  const isRectifier = result
    ? result.direction === 'rectifier'
    : (params?.pOut_W ?? 0) < -1e-3;

  const activeCol = isRectifier ? filterAccent : '#f59e0b';
  const zeroCol = '#10b981';
  const isP = state === 'P';
  const isO = state === 'O';
  const isN = state === 'N';
  const stateCol = isO ? zeroCol : activeCol;

  // Determine conducting switches for each topology & level state
  // For O-state display: assume positive-half current direction (outward in inverter, inward in rectifier)
  const q1On = isP;
  const q4On = isN;
  const q2On =
    variant === 'tnpc' ? isO : isP || isO;
  const q3On =
    variant === 'tnpc' ? isO : isN || isO;
  const d5On = variant === 'inpc' && isO && !isRectifier;
  const d6On = variant === 'inpc' && isO && isRectifier;
  const q5On = variant === 'anpc' && isO;
  const q6On = variant === 'anpc' && isO;

  const vDcText = params ? `${params.vDc_V} V` : '800 V';
  const vHalfText = params ? `±${(params.vDc_V / 2).toFixed(0)} V` : '±400 V';
  const vGridText = params
    ? `${params.vGridRms_V}V${phaseCount === 3 ? ' (3Φ线)' : ' (1Φ相)'} / ${params.fGrid_Hz}Hz`
    : '380V (3Φ线) / 50Hz';
  const lfText = params ? `${params.lf_uH} µH` : '600 µH';
  const cfText = params ? `${params.cf_uF} µF` : '6.8 µF';
  const cDcText = params ? `${params.cDcHalf_uF} µF` : '1000 µF';
  const dirTag = isRectifier ? '← 整流 AC→DC' : '逆变 DC→AC →';

  const variantTitle =
    variant === 'tnpc'
      ? 'T型三电平桥臂 (TNPC · Q1~Q4)'
      : variant === 'inpc'
        ? 'I型二极管钳位桥臂 (INPC · Q1~Q4 + D5/D6)'
        : '有源中点钳位桥臂 (ANPC · Q1~Q6)';

  const stateDesc = isP
    ? variant === 'tnpc'
      ? '正电平 P (+Vdc/2) · Q1 单管导通'
      : '正电平 P (+Vdc/2) · Q1+Q2 串联导通'
    : isN
      ? variant === 'tnpc'
        ? '负电平 N (-Vdc/2) · Q4 单管导通'
        : '负电平 N (-Vdc/2) · Q3+Q4 串联导通'
      : variant === 'tnpc'
        ? '零电平 O (0V) · Q2+Q3 双向钳位续流'
        : variant === 'inpc'
          ? isRectifier
            ? '零电平 O (0V) · Q3+D6 钳位储能'
            : '零电平 O (0V) · D5+Q2 钳位续流'
          : '零电平 O (0V) · (Q5+Q2 ∥ Q6+Q3) 双路并联续流';

  const haloFor = (col: string) =>
    col === zeroCol
      ? 'rgba(16, 185, 129, 0.16)'
      : isRectifier
        ? 'rgba(167, 139, 250, 0.18)'
        : 'rgba(245, 158, 11, 0.16)';

  // Vertical MOSFET symbol
  const renderVMosfet = (
    x: number,
    y: number,
    label: string,
    vTag: string,
    baseColor: string,
    isOn: boolean,
    onColor: string,
    labelSide: 'left' | 'right' = 'right',
  ) => {
    const strokeCol = isOn ? onColor : baseColor;
    return (
      <g key={label}>
        {isOn ? (
          <rect
            x={x - 16}
            y={y - 15}
            width="28"
            height="30"
            rx="5"
            fill={haloFor(onColor)}
            stroke={onColor}
            strokeWidth="1.2"
          />
        ) : null}
        <line x1={x} y1={y - 17} x2={x} y2={y - 8} stroke={isOn ? onColor : wire} strokeWidth="1.7" />
        <line x1={x} y1={y + 8} x2={x} y2={y + 17} stroke={isOn ? onColor : wire} strokeWidth="1.7" />
        <rect
          x={x - 6.5}
          y={y - 8.5}
          width="13"
          height="17"
          rx="2.5"
          fill={surfFill}
          stroke={strokeCol}
          strokeWidth={isOn ? '2' : '1.5'}
        />
        <line x1={x - 10} y1={y - 5} x2={x - 10} y2={y + 5} stroke={strokeCol} strokeWidth="1.4" />
        <line x1={x - 14} y1={y + 3} x2={x - 10} y2={y + 3} stroke={strokeCol} strokeWidth="1.4" />
        <path d={`M ${x - 2.3} ${y + 3} L ${x + 2.3} ${y + 3} L ${x} ${y - 2.5} Z`} fill={strokeCol} />
        <text
          x={labelSide === 'right' ? x + 12 : x - 18}
          y={y + 1}
          textAnchor={labelSide === 'right' ? 'start' : 'end'}
          fill={isOn ? onColor : textMain}
          fontSize="10"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          {label}
        </text>
        <text
          x={labelSide === 'right' ? x + 12 : x - 18}
          y={y + 11}
          textAnchor={labelSide === 'right' ? 'start' : 'end'}
          fill={textMuted}
          fontSize="8.5"
          fontFamily="JetBrains Mono, monospace"
        >
          {vTag}
        </text>
      </g>
    );
  };

  // Horizontal MOSFET symbol (for TNPC back-to-back neutral switches Q2 & Q3)
  const renderHMosfet = (
    x: number,
    y: number,
    label: string,
    baseColor: string,
    isOn: boolean,
    onColor: string,
    mirrored = false,
  ) => {
    const strokeCol = isOn ? onColor : baseColor;
    return (
      <g key={label}>
        {isOn ? (
          <rect
            x={x - 16}
            y={y - 16}
            width="32"
            height="28"
            rx="5"
            fill={haloFor(onColor)}
            stroke={onColor}
            strokeWidth="1.2"
          />
        ) : null}
        <line x1={x - 18} y1={y} x2={x - 9} y2={y} stroke={isOn ? onColor : wire} strokeWidth="1.7" />
        <line x1={x + 9} y1={y} x2={x + 18} y2={y} stroke={isOn ? onColor : wire} strokeWidth="1.7" />
        <rect
          x={x - 9}
          y={y - 6.5}
          width="18"
          height="13"
          rx="2.5"
          fill={surfFill}
          stroke={strokeCol}
          strokeWidth={isOn ? '2' : '1.5'}
        />
        {/* Gate bar above */}
        <line x1={x - 5} y1={y - 10} x2={x + 5} y2={y - 10} stroke={strokeCol} strokeWidth="1.4" />
        <line
          x1={mirrored ? x - 3 : x + 3}
          y1={y - 14}
          x2={mirrored ? x - 3 : x + 3}
          y2={y - 10}
          stroke={strokeCol}
          strokeWidth="1.4"
        />
        {/* Body diode pointing inward/outward */}
        {mirrored ? (
          <path d={`M ${x - 2.5} ${y - 2.5} L ${x - 2.5} ${y + 2.5} L ${x + 3} ${y} Z`} fill={strokeCol} />
        ) : (
          <path d={`M ${x + 2.5} ${y - 2.5} L ${x + 2.5} ${y + 2.5} L ${x - 3} ${y} Z`} fill={strokeCol} />
        )}
        <text
          x={x}
          y={y + 22}
          textAnchor="middle"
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

  // Vertical diode pointing UP (used for INPC clamping diodes D5 & D6)
  const renderUpDiode = (
    x: number,
    y: number,
    label: string,
    isOn: boolean,
    onColor: string,
  ) => {
    const strokeCol = isOn ? onColor : secAccent;
    return (
      <g key={label}>
        {isOn ? (
          <rect
            x={x - 14}
            y={y - 14}
            width="28"
            height="28"
            rx="5"
            fill={haloFor(onColor)}
            stroke={onColor}
            strokeWidth="1.2"
          />
        ) : null}
        <line x1={x} y1={y - 16} x2={x} y2={y - 6} stroke={isOn ? onColor : wire} strokeWidth="1.7" />
        <line x1={x} y1={y + 6} x2={x} y2={y + 16} stroke={isOn ? onColor : wire} strokeWidth="1.7" />
        {/* Cathode bar at top */}
        <line x1={x - 7} y1={y - 6} x2={x + 7} y2={y - 6} stroke={strokeCol} strokeWidth="2" />
        {/* Triangle pointing up */}
        <polygon
          points={`${x},${y - 6} ${x - 7},${y + 6} ${x + 7},${y + 6}`}
          fill={isOn ? onColor : surfFill}
          stroke={strokeCol}
          strokeWidth="1.6"
        />
        <text
          x={x - 14}
          y={y + 3}
          textAnchor="end"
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
          strokeWidth="2"
          strokeLinecap="round"
        />
        <polygon
          points={`${cx + 12 * d},${cy} ${cx + 4 * d},${cy - 4} ${cx + 4 * d},${cy + 4}`}
          fill={col}
        />
      </g>
    );
  };

  // Current direction in AC output branch:
  // State P (pos half) -> right in inverter, left in rectifier
  // State N (neg half) -> left in inverter, right in rectifier
  // State O (pos half freewheeling) -> right in inverter, left in rectifier
  const acFlowRight = (isP || isO) !== isRectifier;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        id="svg-npc-three-level"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 1120 308"
        className="mx-auto h-auto w-full min-w-[780px] max-w-[1120px] select-none"
        role="img"
        aria-label={`非隔离三电平逆变器 ${variant.toUpperCase()} 原理图`}
      >
        {/* === 4 Stage Boxes === */}
        <rect x="12" y="14" width="214" height="280" rx="10" fill={boxFill} stroke={boxStroke} strokeDasharray="4 3" />
        <text x="24" y="34" fill={accent} fontSize="11" fontWeight="700">
          1. 分裂直流母线 (Vdc / Cdc±)
        </text>

        <rect
          x="238"
          y="14"
          width="386"
          height="280"
          rx="10"
          fill={isO ? (isDark ? 'rgba(16,185,129,0.06)' : 'rgba(16,185,129,0.05)') : boxFill}
          stroke={isO ? 'rgba(16,185,129,0.45)' : boxStroke}
          strokeDasharray="4 3"
        />
        <text x="250" y="34" fill={accent} fontSize="11" fontWeight="700">
          2. {variantTitle}
        </text>

        <rect x="636" y="14" width="234" height="280" rx="10" fill={boxFill} stroke={boxStroke} strokeDasharray="4 3" />
        <text x="648" y="34" fill={filterAccent} fontSize="11" fontWeight="700">
          3. 交流滤波级 (Lf / Cf ×{phaseCount})
        </text>

        <rect x="882" y="14" width="226" height="280" rx="10" fill={boxFill} stroke={boxStroke} strokeDasharray="4 3" />
        <text x="894" y="34" fill={secAccent} fontSize="11" fontWeight="700">
          4. 交流电网 &amp; 工况态
        </text>

        {/* === Stage 1: Split DC Bus (Vdc + Cdc+ / Cdc- + Neutral Point O) === */}
        {/* DC+ Rail */}
        <line x1="58" y1="56" x2="500" y2="56" stroke={isP ? activeCol : wire} strokeWidth={isP ? '2.2' : '1.7'} />
        {/* DC- Rail */}
        <line x1="58" y1="260" x2="500" y2="260" stroke={isN ? activeCol : wire} strokeWidth={isN ? '2.2' : '1.7'} />

        {/* Vdc Source */}
        <line x1="58" y1="56" x2="58" y2="132" stroke={wire} strokeWidth="1.7" />
        <line x1="58" y1="184" x2="58" y2="260" stroke={wire} strokeWidth="1.7" />
        <circle cx="58" cy="158" r="24" fill={surfFill} stroke={accent} strokeWidth="1.8" />
        <text x="58" y="154" textAnchor="middle" fill={accent} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          Vdc
        </text>
        <text x="58" y="168" textAnchor="middle" fill={textMain} fontSize="9.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          {vDcText}
        </text>
        <text x="72" y="72" fill={accent} fontSize="10" fontWeight="700">+</text>
        <text x="72" y="254" fill={textMuted} fontSize="11" fontWeight="700">−</text>

        {/* Split Capacitors Cdc+ & Cdc- */}
        <line x1="146" y1="56" x2="146" y2="96" stroke={wire} strokeWidth="1.7" />
        <line x1="133" y1="96" x2="159" y2="96" stroke={resAccent} strokeWidth="2.4" />
        <line x1="133" y1="106" x2="159" y2="106" stroke={resAccent} strokeWidth="2.4" />
        <line x1="146" y1="106" x2="146" y2="158" stroke={wire} strokeWidth="1.7" />
        <text x="166" y="99" fill={resAccent} fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          Cdc+
        </text>
        <text x="166" y="111" fill={textMuted} fontSize="8.5" fontFamily="JetBrains Mono, monospace">
          {cDcText}
        </text>

        <line x1="146" y1="158" x2="146" y2="206" stroke={wire} strokeWidth="1.7" />
        <line x1="133" y1="206" x2="159" y2="206" stroke={resAccent} strokeWidth="2.4" />
        <line x1="133" y1="216" x2="159" y2="216" stroke={resAccent} strokeWidth="2.4" />
        <line x1="146" y1="216" x2="146" y2="260" stroke={wire} strokeWidth="1.7" />
        <text x="166" y="209" fill={resAccent} fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          Cdc−
        </text>
        <text x="166" y="221" fill={textMuted} fontSize="8.5" fontFamily="JetBrains Mono, monospace">
          {cDcText}
        </text>

        {/* Neutral Point O Node & Rail */}
        <circle cx="146" cy="158" r="4" fill={secAccent} />
        <text x="135" y="162" textAnchor="end" fill={secAccent} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          O (0V)
        </text>
        <line
          x1="146"
          y1="158"
          x2={variant === 'tnpc' ? 314 : 368}
          y2="158"
          stroke={isO ? zeroCol : wire}
          strokeWidth={isO ? '2.2' : '1.6'}
          strokeDasharray={isO ? undefined : '4 2'}
        />

        {/* Bus Ripple Telemetry Badge */}
        <rect x="24" y="268" width="190" height="20" rx="5" fill={badgeFill} stroke={badgeStroke} />
        <text x="119" y="281" textAnchor="middle" fill={resAccent} fontSize="9" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          {result?.valid
            ? `I_Cdc ${result.busRipple.iCdcPosRms_A.toFixed(1)}A · I_NP ${result.busRipple.iNpRms_A.toFixed(1)}A`
            : `分裂母线 ${vHalfText}`}
        </text>

        {/* === Stage 2: Three-Level NPC Bridge Leg (TNPC / INPC / ANPC) === */}
        {variant === 'tnpc' ? (
          <g>
            {/* Outer vertical leg Q1 & Q4 at x=500 */}
            <line x1="500" y1="56" x2="500" y2="85" stroke={q1On ? activeCol : wire} strokeWidth="1.8" />
            <line x1="500" y1="119" x2="500" y2="158" stroke={q1On ? activeCol : wire} strokeWidth="1.8" />
            <line x1="500" y1="158" x2="500" y2="197" stroke={q4On ? activeCol : wire} strokeWidth="1.8" />
            <line x1="500" y1="231" x2="500" y2="260" stroke={q4On ? activeCol : wire} strokeWidth="1.8" />

            {renderVMosfet(500, 102, 'Q1', 'V_dc', accent, q1On, activeCol, 'right')}
            {renderVMosfet(500, 214, 'Q4', 'V_dc', accent, q4On, activeCol, 'right')}

            {/* Horizontal Neutral Bidirectional T-Branch: Q2 & Q3 back-to-back */}
            <line x1="350" y1="158" x2="394" y2="158" stroke={isO ? zeroCol : wire} strokeWidth={isO ? '2.2' : '1.7'} />
            <line x1="430" y1="158" x2="500" y2="158" stroke={isO ? zeroCol : wire} strokeWidth={isO ? '2.2' : '1.7'} />

            {renderHMosfet(332, 158, 'Q2', secAccent, q2On, zeroCol, false)}
            {renderHMosfet(412, 158, 'Q3', secAccent, q3On, zeroCol, true)}

            <text x="372" y="128" textAnchor="middle" fill={secAccent} fontSize="9.5" fontWeight="600">
              双向中点钳位 (V_dc/2)
            </text>
            <text x="372" y="198" textAnchor="middle" fill={textMuted} fontSize="8.5" fontFamily="JetBrains Mono, monospace">
              共源极背靠背 T型支路
            </text>
          </g>
        ) : variant === 'inpc' ? (
          <g>
            {/* 4-Switch Series Leg at x=500 */}
            <line x1="500" y1="56" x2="500" y2="66" stroke={q1On ? activeCol : wire} strokeWidth="1.8" />
            <line x1="500" y1="100" x2="500" y2="114" stroke={q1On || d5On ? stateCol : wire} strokeWidth="1.8" />
            <line x1="500" y1="148" x2="500" y2="168" stroke={isP || isO || isN ? stateCol : wire} strokeWidth="1.8" />
            <line x1="500" y1="202" x2="500" y2="216" stroke={q4On || d6On ? stateCol : wire} strokeWidth="1.8" />
            <line x1="500" y1="250" x2="500" y2="260" stroke={q4On ? activeCol : wire} strokeWidth="1.8" />

            {renderVMosfet(500, 83, 'Q1', 'V_dc/2', accent, q1On, activeCol, 'right')}
            {renderVMosfet(500, 131, 'Q2', 'V_dc/2', accent, q2On, isO ? zeroCol : activeCol, 'right')}
            {renderVMosfet(500, 185, 'Q3', 'V_dc/2', accent, q3On, isO ? zeroCol : activeCol, 'right')}
            {renderVMosfet(500, 233, 'Q4', 'V_dc/2', accent, q4On, activeCol, 'right')}

            {/* Clamping Diodes D5 & D6 at x=368 */}
            <line x1="368" y1="107" x2="500" y2="107" stroke={d5On ? zeroCol : wire} strokeWidth={d5On ? '2.2' : '1.6'} />
            <line x1="368" y1="209" x2="500" y2="209" stroke={d6On ? zeroCol : wire} strokeWidth={d6On ? '2.2' : '1.6'} />
            <line x1="368" y1="107" x2="368" y2="117" stroke={d5On ? zeroCol : wire} strokeWidth="1.6" />
            <line x1="368" y1="149" x2="368" y2="167" stroke={isO ? zeroCol : wire} strokeWidth="1.6" />
            <line x1="368" y1="199" x2="368" y2="209" stroke={d6On ? zeroCol : wire} strokeWidth="1.6" />

            <circle cx="500" cy="107" r="3" fill={d5On ? zeroCol : wire} />
            <circle cx="500" cy="209" r="3" fill={d6On ? zeroCol : wire} />
            <circle cx="368" cy="158" r="3.5" fill={secAccent} />

            {renderUpDiode(368, 133, 'D5', d5On, zeroCol)}
            {renderUpDiode(368, 183, 'D6', d6On, zeroCol)}

            <text x="310" y="96" textAnchor="middle" fill={secAccent} fontSize="9" fontWeight="600">
              钳位二极管
            </text>
            <text x="310" y="108" textAnchor="middle" fill={textMuted} fontSize="8.5" fontFamily="JetBrains Mono, monospace">
              V_dc/2
            </text>
          </g>
        ) : (
          <g>
            {/* ANPC: 4-Switch Series Leg at x=500 + Active Clamping MOSFETs Q5/Q6 at x=368 */}
            <line x1="500" y1="56" x2="500" y2="66" stroke={q1On ? activeCol : wire} strokeWidth="1.8" />
            <line x1="500" y1="100" x2="500" y2="114" stroke={q1On || q5On ? stateCol : wire} strokeWidth="1.8" />
            <line x1="500" y1="148" x2="500" y2="168" stroke={stateCol} strokeWidth="1.8" />
            <line x1="500" y1="202" x2="500" y2="216" stroke={q4On || q6On ? stateCol : wire} strokeWidth="1.8" />
            <line x1="500" y1="250" x2="500" y2="260" stroke={q4On ? activeCol : wire} strokeWidth="1.8" />

            {renderVMosfet(500, 83, 'Q1', 'V_dc/2', accent, q1On, activeCol, 'right')}
            {renderVMosfet(500, 131, 'Q2', 'V_dc/2', accent, q2On, isO ? zeroCol : activeCol, 'right')}
            {renderVMosfet(500, 185, 'Q3', 'V_dc/2', accent, q3On, isO ? zeroCol : activeCol, 'right')}
            {renderVMosfet(500, 233, 'Q4', 'V_dc/2', accent, q4On, activeCol, 'right')}

            {/* Active Clamping MOSFETs Q5 & Q6 at x=368 */}
            <line x1="368" y1="107" x2="500" y2="107" stroke={q5On ? zeroCol : wire} strokeWidth={q5On ? '2.2' : '1.6'} />
            <line x1="368" y1="209" x2="500" y2="209" stroke={q6On ? zeroCol : wire} strokeWidth={q6On ? '2.2' : '1.6'} />
            <line x1="368" y1="107" x2="368" y2="114" stroke={q5On ? zeroCol : wire} strokeWidth="1.6" />
            <line x1="368" y1="148" x2="368" y2="168" stroke={isO ? zeroCol : wire} strokeWidth="1.6" />
            <line x1="368" y1="202" x2="368" y2="209" stroke={q6On ? zeroCol : wire} strokeWidth="1.6" />

            <circle cx="500" cy="107" r="3" fill={q5On ? zeroCol : wire} />
            <circle cx="500" cy="209" r="3" fill={q6On ? zeroCol : wire} />
            <circle cx="368" cy="158" r="3.5" fill={secAccent} />

            {renderVMosfet(368, 131, 'Q5', 'V_dc/2', secAccent, q5On, zeroCol, 'left')}
            {renderVMosfet(368, 185, 'Q6', 'V_dc/2', secAccent, q6On, zeroCol, 'left')}

            <text x="302" y="96" textAnchor="middle" fill={secAccent} fontSize="9" fontWeight="600">
              有源钳位 MOS
            </text>
            <text x="302" y="108" textAnchor="middle" fill={textMuted} fontSize="8.5" fontFamily="JetBrains Mono, monospace">
              双路并联续流
            </text>
          </g>
        )}

        {/* Phase A Output Node */}
        <circle cx="500" cy="158" r="4" fill={stateCol} />
        <text x="582" y="148" textAnchor="middle" fill={stateCol} fontSize="10" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          A ({isP ? '+Vdc/2' : isN ? '-Vdc/2' : '0V'})
        </text>
        <line x1="500" y1="158" x2="670" y2="158" stroke={stateCol} strokeWidth="2.2" />
        {renderHArrow(592, 174, acFlowRight, stateCol)}

        {/* Stage 2 Footer Info */}
        <rect x="252" y="268" width="358" height="20" rx="5" fill={badgeFill} stroke={badgeStroke} />
        <text x="431" y="281" textAnchor="middle" fill={stateCol} fontSize="9.5" fontWeight="700">
          {stateDesc}
        </text>

        {/* === Stage 3: AC Filter (Lf & Cf) === */}
        {/* Inductor Lf (4 crisp arcs from x=670 to x=758) */}
        <path
          d="M 670 158 C 670 140, 692 140, 692 158 C 692 140, 714 140, 714 158 C 714 140, 736 140, 736 158 C 736 140, 758 140, 758 158"
          fill="none"
          stroke={filterAccent}
          strokeWidth="2.4"
        />
        <text x="714" y="132" textAnchor="middle" fill={filterAccent} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          L_f = {lfText}
        </text>
        <text x="714" y="177" textAnchor="middle" fill={textMuted} fontSize="8.8" fontFamily="JetBrains Mono, monospace">
          {result?.valid ? `ΔI_max ${result.magnetics.deltaILMax_A.toFixed(1)} A` : '三电平半压纹波'}
        </text>

        {/* Connection to Cf and Grid */}
        <line x1="758" y1="158" x2="946" y2="158" stroke={wire} strokeWidth="1.9" />
        {renderHArrow(848, 144, acFlowRight, stateCol)}

        {/* Filter Capacitor Cf to Neutral Reference */}
        <circle cx="808" cy="158" r="3" fill={wire} />
        <line x1="808" y1="158" x2="808" y2="196" stroke={wire} strokeWidth="1.6" />
        <line x1="796" y1="196" x2="820" y2="196" stroke={filterAccent} strokeWidth="2.2" />
        <line x1="796" y1="205" x2="820" y2="205" stroke={filterAccent} strokeWidth="2.2" />
        <line x1="808" y1="205" x2="808" y2="238" stroke={wireDim} strokeWidth="1.5" strokeDasharray="3 2" />
        <line x1="798" y1="238" x2="818" y2="238" stroke={wireDim} strokeWidth="1.6" />
        <text x="808" y="252" textAnchor="middle" fill={textMuted} fontSize="8.5" fontFamily="JetBrains Mono, monospace">
          N / O
        </text>
        <text x="826" y="205" fill={filterAccent} fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          C_f
        </text>
        <text x="826" y="217" fill={textMuted} fontSize="8.5" fontFamily="JetBrains Mono, monospace">
          {cfText}
        </text>

        {/* Stage 3 Footer */}
        <rect x="648" y="268" width="210" height="20" rx="5" fill={badgeFill} stroke={badgeStroke} />
        <text x="753" y="281" textAnchor="middle" fill={filterAccent} fontSize="9" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          {phaseCount === 3 ? '3 相独立 L_f (PD-PWM 同步)' : '1 相半桥 L_f (中点直连 N)'}
        </text>

        {/* === Stage 4: AC Grid & Telemetry === */}
        <circle cx="972" cy="158" r="26" fill={surfFill} stroke={secAccent} strokeWidth="2" />
        {/* Sine Wave Symbol inside Grid circle */}
        <path
          d="M 956 158 Q 964 144, 972 158 T 988 158"
          fill="none"
          stroke={secAccent}
          strokeWidth="2"
        />
        <text x="972" y="199" textAnchor="middle" fill={textMain} fontSize="10" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          {vGridText}
        </text>

        {/* Direction Badge */}
        <rect
          x="906"
          y="54"
          width="178"
          height="24"
          rx="6"
          fill={isRectifier ? 'rgba(167,139,250,0.16)' : 'rgba(16,185,129,0.16)'}
          stroke={isRectifier ? 'rgba(167,139,250,0.5)' : 'rgba(16,185,129,0.5)'}
        />
        <text
          x="995"
          y="70"
          textAnchor="middle"
          fill={isRectifier ? filterAccent : secAccent}
          fontSize="10.5"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          {dirTag}
        </text>

        {/* Live Telemetry Cards inside Stage 4 */}
        <rect x="898" y="216" width="194" height="22" rx="5" fill={badgeFill} stroke={badgeStroke} />
        <text x="995" y="231" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          {result?.valid
            ? `M=${result.modulationIndex.toFixed(3)} · ${result.effectiveModulation.toUpperCase()} · I=${result.iPhaseRms_A.toFixed(1)}A`
            : '待计算'}
        </text>

        <rect x="898" y="244" width="194" height="22" rx="5" fill={badgeFill} stroke={badgeStroke} />
        <text x="995" y="259" textAnchor="middle" fill={secAccent} fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          {result?.valid
            ? `η = ${result.efficiency_pct.toFixed(2)}% · P_loss = ${result.losses.totalLoss_W.toFixed(1)} W`
            : '待计算'}
        </text>

        <rect x="898" y="270" width="194" height="18" rx="4" fill={badgeFill} stroke={badgeStroke} />
        <text x="995" y="282" textAnchor="middle" fill={textMuted} fontSize="8.5" fontFamily="JetBrains Mono, monospace">
          {variant === 'tnpc'
            ? '外管阻断 V_dc · 中点阻断 V_dc/2'
            : '全器件仅承压 V_dc/2'}
        </text>
      </svg>
    </div>
  );
}
