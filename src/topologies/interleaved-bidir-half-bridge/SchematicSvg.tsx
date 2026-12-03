import type { ComponentConfig } from '../../types/components';
import type { SimulationResult } from '../../types/engine';
import type { InterleavedHalfBridgeParams } from './physics';

interface InterleavedHalfBridgeSchematicSvgProps {
  isDark?: boolean;
  params?: InterleavedHalfBridgeParams;
  simulation?: SimulationResult;
  components?: ComponentConfig;
}

const PHASE_COLORS_DARK = ['#38bdf8', '#34d399', '#fbbf24', '#a78bfa', '#fb7185', '#2dd4bf', '#f97316', '#818cf8'];
const PHASE_COLORS_LIGHT = ['#0284c7', '#059669', '#d97706', '#7c3aed', '#e11d48', '#0d9488', '#ea580c', '#4f46e5'];

function fmtNum(val: number | undefined, digits = 1): string {
  if (val === undefined || !Number.isFinite(val)) return '--';
  return val.toFixed(digits);
}

function fmtPhaseAngle(phaseIdx: number, totalPhases: number): string {
  const deg = (phaseIdx * 360) / Math.max(1, totalPhases);
  return Number.isInteger(deg) ? `${deg}°` : `${deg.toFixed(1)}°`;
}

/**
 * Dynamic vector SVG schematic for Multi-Phase Interleaved Synchronous Half-Bridge (Buck-Boost)
 * Adapts in real time to:
 * - Operating mode & energy flow direction (Buck V_H -> V_L vs Boost V_L -> V_H)
 * - Interleaved phase count N (1..8) & phase shift angles (360° / N)
 * - Active switch vs synchronous rectifier roles, parallel MOSFET count, thermal & Vds stress
 * - Per-phase inductor current, total ripple cancellation, conduction mode (CCM/BCM/FCCM)
 * - High-side & low-side bus voltages, currents, and capacitor RMS stress
 */
export function InterleavedHalfBridgeSchematicSvg({
  isDark = true,
  params,
  simulation,
  components,
}: InterleavedHalfBridgeSchematicSvgProps) {
  const mode = params?.mode === 'boost' ? 'boost' : 'buck';
  const isBuck = mode === 'buck';
  const N = Math.max(1, Math.min(8, Math.round(Number(params?.phaseCount ?? simulation?.stress.phaseCount ?? 2))));
  const vHigh = Number(params?.vHigh_V ?? 48);
  const vLow = Number(params?.vLow_V ?? 24);
  const fsw = Number(params?.fsw_kHz ?? 100);
  const inductance = Number(params?.inductance_uH ?? 10);
  const deadTime = Number(params?.deadTime_ns ?? 50);
  const rLineIn = Math.max(0, Number(params?.rLineIn_mOhm ?? 0));
  const rLineOut = Math.max(0, Number(params?.rLineOut_mOhm ?? 0));

  const valid = Boolean(simulation?.stress.valid);
  const stress = simulation?.stress;
  const hsStress = stress?.switches.find((s) => s.id === 'hs');
  const lsStress = stress?.switches.find((s) => s.id === 'ls');
  const hsLoss = simulation?.switches.find((s) => s.id === 'hs');
  const lsLoss = simulation?.switches.find((s) => s.id === 'ls');
  const cHighStress = stress?.capacitors.find((c) => c.id === 'high-side');
  const cLowStress = stress?.capacitors.find((c) => c.id === 'low-side');
  const rHighStress = stress?.lineResistances?.find((r) => r.side === 'high-side');
  const rLowStress = stress?.lineResistances?.find((r) => r.side === 'low-side');
  const rHighVal = isBuck ? rLineIn : rLineOut;
  const rLowVal = isBuck ? rLineOut : rLineIn;
  const rHighLoss = simulation?.lineResistances?.highSide_W;
  const rLowLoss = simulation?.lineResistances?.lowSide_W;

  const nParHs = Math.max(1, Math.round(components?.hsMosfet.nParallel ?? hsLoss?.nParallel ?? 1));
  const nParLs = Math.max(1, Math.round(components?.lsMosfet.nParallel ?? lsLoss?.nParallel ?? 1));

  // Palette matching PowerCalc Studio dark/light themes
  const wire = isDark ? '#cbd5e1' : '#334155';
  const hsAccent = isDark ? '#38bdf8' : '#0284c7';
  const lsAccent = isDark ? '#34d399' : '#059669';
  const modeAccent = isBuck ? hsAccent : isDark ? '#fbbf24' : '#d97706';
  const activeSwColor = isDark ? '#22d3ee' : '#0891b2';
  const srSwColor = isDark ? '#a78bfa' : '#7c3aed';
  const warnColor = isDark ? '#fbbf24' : '#d97706';
  const dangerColor = isDark ? '#fb7185' : '#e11d48';
  const textMain = isDark ? '#e2e8f0' : '#0f172a';
  const textMuted = isDark ? '#94a3b8' : '#475569';
  const surface = isDark ? '#0f172a' : '#ffffff';
  const boxFill = isDark ? 'rgba(15, 23, 42, 0.55)' : 'rgba(248, 250, 252, 0.85)';
  const boxStroke = isDark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(100, 116, 139, 0.3)';
  const phasePalette = isDark ? PHASE_COLORS_DARK : PHASE_COLORS_LIGHT;

  const tempColor = (tj: number | undefined) => {
    if (tj === undefined || !Number.isFinite(tj)) return textMuted;
    if (tj >= 150) return dangerColor;
    if (tj >= 125) return warnColor;
    return lsAccent;
  };

  const hsOverVds = Boolean(hsLoss?.vdsOverRated);
  const lsOverVds = Boolean(lsLoss?.vdsOverRated);
  const hsRoleColor = hsOverVds ? dangerColor : isBuck ? activeSwColor : srSwColor;
  const lsRoleColor = lsOverVds ? dangerColor : isBuck ? srSwColor : activeSwColor;

  // Build visible phase rows: 1..4 show all phases; 5..8 show Ph1, Ph2, ellipsis, PhN
  type PhaseRow =
    | { kind: 'phase'; phaseIndex: number }
    | { kind: 'ellipsis'; omittedCount: number };

  const rows: PhaseRow[] =
    N <= 4
      ? Array.from({ length: N }, (_, idx) => ({ kind: 'phase', phaseIndex: idx }))
      : [
          { kind: 'phase', phaseIndex: 0 },
          { kind: 'phase', phaseIndex: 1 },
          { kind: 'ellipsis', omittedCount: N - 3 },
          { kind: 'phase', phaseIndex: N - 1 },
        ];

  const laneH = N === 1 ? 156 : N === 2 ? 112 : N === 3 ? 98 : 88;
  const ellipsisH = 34;
  const lanesTopY = 58;

  // Compute y-bounds for each row
  const rowMetrics: Array<{ row: PhaseRow; topY: number; height: number; midY: number }> = [];
  let cursorY = lanesTopY;
  for (const row of rows) {
    const h = row.kind === 'ellipsis' ? ellipsisH : laneH;
    rowMetrics.push({ row, topY: cursorY, height: h, midY: cursorY + h / 2 });
    cursorY += h;
  }

  const lanesBottomY = cursorY;
  const gndRailY = lanesBottomY + 18;
  const stageBoxBottomY = gndRailY + 20;
  const footerY = stageBoxBottomY + 12;
  const footerH = 44;
  const totalH = footerY + footerH + 12;

  const firstPhase = rowMetrics[0];
  const lastPhase = rowMetrics[rowMetrics.length - 1];
  const topBusY = firstPhase.topY + 14;
  const portMidY = (topBusY + gndRailY) / 2;

  // Derived electrical readouts
  const iHighAvg = valid && stress ? (isBuck ? stress.iInAvg_A : stress.iOutAvg_A) : undefined;
  const iLowAvg = valid && stress ? (isBuck ? stress.iOutAvg_A : stress.iInAvg_A) : undefined;
  const pHigh = valid && simulation ? (isBuck ? simulation.pIn_W : stress?.pOut_W) : undefined;
  const pLow = valid && simulation ? (isBuck ? stress?.pOut_W : simulation.pIn_W) : undefined;
  const dHsPct = valid && stress ? stress.dutyCycleHS * 100 : undefined;
  const phaseShiftDeg = N === 1 ? '0' : Number.isInteger(360 / N) ? `${360 / N}` : (360 / N).toFixed(1);

  const renderMosfet = (
    cx: number,
    cy: number,
    color: string,
    label: string,
    roleTag: string,
    nParallel: number,
    scale: number,
  ) => {
    const halfH = 12 * scale;
    const halfW = 7.5 * scale;
    return (
      <g>
        {/* Body rectangle */}
        <rect
          x={cx - halfW}
          y={cy - halfH}
          width={halfW * 2}
          height={halfH * 2}
          rx={2.5 * scale}
          fill={surface}
          stroke={color}
          strokeWidth={1.6}
        />
        {/* Gate bar & lead */}
        <line
          x1={cx - halfW - 4 * scale}
          y1={cy - 7 * scale}
          x2={cx - halfW - 4 * scale}
          y2={cy + 7 * scale}
          stroke={color}
          strokeWidth={1.4}
        />
        <line
          x1={cx - halfW - 9 * scale}
          y1={cy + 4 * scale}
          x2={cx - halfW - 4 * scale}
          y2={cy + 4 * scale}
          stroke={color}
          strokeWidth={1.4}
        />
        {/* Body diode triangle pointing up (S -> D) */}
        <path
          d={`M ${cx - 2.6 * scale} ${cy + 3.5 * scale} L ${cx + 2.6 * scale} ${cy + 3.5 * scale} L ${cx} ${cy - 3.2 * scale} Z`}
          fill={color}
        />
        {/* Label */}
        <text
          x={cx + halfW + 6}
          y={cy - 1}
          textAnchor="start"
          fill={textMain}
          fontSize={scale < 0.85 ? '9' : '10'}
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          {label}
          {nParallel > 1 ? ` ×${nParallel}` : ''}
        </text>
        <text
          x={cx + halfW + 6}
          y={cy + 10}
          textAnchor="start"
          fill={color}
          fontSize={scale < 0.85 ? '8' : '8.5'}
          fontWeight="600"
          fontFamily="JetBrains Mono, monospace"
        >
          {roleTag}
        </text>
      </g>
    );
  };

  const renderGroundSymbol = (cx: number, y: number) => (
    <g>
      <line x1={cx - 8} y1={y} x2={cx + 8} y2={y} stroke={wire} strokeWidth="1.6" />
      <line x1={cx - 5} y1={y + 3.5} x2={cx + 5} y2={y + 3.5} stroke={wire} strokeWidth="1.4" />
      <line x1={cx - 2} y1={y + 7} x2={cx + 2} y2={y + 7} stroke={wire} strokeWidth="1.2" />
    </g>
  );

  const renderFlowArrow = (cx: number, cy: number, pointsRight: boolean, color: string) => {
    const dir = pointsRight ? 1 : -1;
    return (
      <g>
        <line
          x1={cx - 12 * dir}
          y1={cy}
          x2={cx + 8 * dir}
          y2={cy}
          stroke={color}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <polygon
          points={`${cx + 12 * dir},${cy} ${cx + 3 * dir},${cy - 4.5} ${cx + 3 * dir},${cy + 4.5}`}
          fill={color}
        />
      </g>
    );
  };

  const renderLineResistor = (
    cx: number,
    cy: number,
    name: string,
    r_mOhm: number,
    iRms_A: number | undefined,
    loss_W: number | undefined,
    accent: string,
  ) => {
    const active = r_mOhm > 0;
    const strokeCol = active ? warnColor : textMuted;
    const halfW = 16;
    const halfH = 5.5;
    return (
      <g>
        <rect
          x={cx - halfW}
          y={cy - halfH}
          width={halfW * 2}
          height={halfH * 2}
          rx="2"
          fill={surface}
          stroke={strokeCol}
          strokeWidth={active ? '1.8' : '1.3'}
          strokeDasharray={active ? undefined : '2.5 2'}
        />
        <text
          x={cx}
          y={cy - 10}
          textAnchor="middle"
          fill={active ? warnColor : textMuted}
          fontSize="8.6"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          {name} {fmtNum(r_mOhm, r_mOhm < 10 ? 2 : 1)}mΩ
        </text>
        <text
          x={cx}
          y={cy + 17}
          textAnchor="middle"
          fill={active ? accent : textMuted}
          fontSize="8.2"
          fontWeight="600"
          fontFamily="JetBrains Mono, monospace"
        >
          {valid && iRms_A !== undefined ? `I_rms ${fmtNum(iRms_A, 1)}A` : '--'}
        </text>
        <text
          x={cx}
          y={cy + 28}
          textAnchor="middle"
          fill={active ? warnColor : textMuted}
          fontSize="8"
          fontFamily="JetBrains Mono, monospace"
        >
          {valid && loss_W !== undefined ? `${fmtNum(loss_W, 2)}W` : '--'}
        </text>
      </g>
    );
  };

  const mosScale = N >= 4 ? 0.78 : N === 3 ? 0.86 : 0.96;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 1180 ${totalH}`}
        className="mx-auto h-auto w-full min-w-[820px] max-w-[1180px] select-none"
        role="img"
        aria-label={`交错并联同步半桥 ${isBuck ? 'Buck 降压' : 'Boost 升压'} ${N} 相动态电路原理图`}
      >
        {/* === Stage Background Boxes === */}
        {/* 1. High-Side Bus */}
        <rect
          x="12"
          y="12"
          width="218"
          height={stageBoxBottomY - 12}
          rx="10"
          fill={boxFill}
          stroke={boxStroke}
          strokeDasharray="4 3"
        />
        <text x="24" y="32" fill={hsAccent} fontSize="11" fontWeight="700">
          1. 高压侧母线 V_H ({isBuck ? '输入 IN' : '输出 OUT'})
        </text>

        {/* 2. Interleaved Half-Bridge Array */}
        <rect
          x="242"
          y="12"
          width="336"
          height={stageBoxBottomY - 12}
          rx="10"
          fill={boxFill}
          stroke={isDark ? 'rgba(34, 211, 238, 0.36)' : 'rgba(8, 145, 178, 0.36)'}
          strokeWidth="1.2"
        />
        <text x="254" y="32" fill={activeSwColor} fontSize="11" fontWeight="700">
          2. {N} 相交错同步半桥 ({N * 2} 桥臂 · Δφ={phaseShiftDeg}°)
        </text>
        <text
          x="566"
          y="32"
          textAnchor="end"
          fill={textMuted}
          fontSize="9.5"
          fontFamily="JetBrains Mono, monospace"
        >
          f_sw {fmtNum(fsw, 0)}kHz · D_HS {valid ? `${fmtNum(dHsPct, 1)}%` : '--'}
        </text>

        {/* 3. Interleaved Inductors */}
        <rect
          x="590"
          y="12"
          width="326"
          height={stageBoxBottomY - 12}
          rx="10"
          fill={boxFill}
          stroke={boxStroke}
          strokeDasharray="4 3"
        />
        <text x="602" y="32" fill={warnColor} fontSize="11" fontWeight="700">
          3. 交错储能电感 ({N} × {fmtNum(inductance, 1)} µH)
        </text>
        <text
          x="904"
          y="32"
          textAnchor="end"
          fill={textMuted}
          fontSize="9.5"
          fontFamily="JetBrains Mono, monospace"
        >
          等效 f_rip {fmtNum(N * fsw, 0)}kHz
        </text>

        {/* 4. Low-Side Bus */}
        <rect
          x="928"
          y="12"
          width="240"
          height={stageBoxBottomY - 12}
          rx="10"
          fill={boxFill}
          stroke={boxStroke}
          strokeDasharray="4 3"
        />
        <text x="940" y="32" fill={lsAccent} fontSize="11" fontWeight="700">
          4. 低压侧母线 V_L ({isBuck ? '输出 OUT' : '输入 IN'})
        </text>

        {/* === Top Energy Flow Direction Banner (between Stage 1->2 and Stage 3->4) === */}
        <rect
          x="254"
          y="40"
          width="312"
          height="16"
          rx="4"
          fill={isDark ? 'rgba(15, 23, 42, 0.7)' : 'rgba(241, 245, 249, 0.9)'}
        />
        <text
          x="410"
          y="51"
          textAnchor="middle"
          fill={modeAccent}
          fontSize="9.5"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          {isBuck
            ? `能量流向: V_H (${fmtNum(vHigh, 1)}V) ━━▶ V_L (${fmtNum(vLow, 1)}V) · Buck 降压`
            : `能量流向: V_H (${fmtNum(vHigh, 1)}V) ◀━━ V_L (${fmtNum(vLow, 1)}V) · Boost 升压`}
        </text>

        {/* === 1. High-Side Bus & C_H === */}
        {/* Main +V_H rail from Stage 1 into Stage 2 vertical rail (split around high-side line resistor) */}
        <line x1="68" y1={topBusY} x2="178" y2={topBusY} stroke={wire} strokeWidth="2.2" />
        <line x1="210" y1={topBusY} x2="278" y2={topBusY} stroke={wire} strokeWidth="2.2" />
        {/* Main GND rail across Stage 1, 2, 3, 4 */}
        <line x1="68" y1={gndRailY} x2="1104" y2={gndRailY} stroke={wire} strokeWidth="2.2" />

        {/* High-Side Line Resistor (between C_H and Half-Bridge Stage) */}
        {renderLineResistor(
          194,
          topBusY,
          isBuck ? 'R_in' : 'R_out',
          rHighVal,
          rHighStress?.iRms_A,
          rHighLoss,
          hsAccent,
        )}

        {/* Power flow arrow on +V_H rail */}
        {renderFlowArrow(248, topBusY - 11, isBuck, modeAccent)}

        {/* High-Side Port: DC Source (Buck) or Load Box (Boost) */}
        <line x1="68" y1={topBusY} x2="68" y2={portMidY - 28} stroke={wire} strokeWidth="1.8" />
        <line x1="68" y1={portMidY + 28} x2="68" y2={gndRailY} stroke={wire} strokeWidth="1.8" />
        {isBuck ? (
          <g>
            <circle cx="68" cy={portMidY} r="28" fill={surface} stroke={hsAccent} strokeWidth="2" />
            <text x="68" y={portMidY - 8} textAnchor="middle" fill={hsAccent} fontSize="12" fontWeight="700">
              +
            </text>
            <text x="68" y={portMidY + 5} textAnchor="middle" fill={textMain} fontSize="10" fontWeight="700" fontFamily="JetBrains Mono, monospace">
              {fmtNum(vHigh, 1)}V
            </text>
            <text x="68" y={portMidY + 19} textAnchor="middle" fill={textMuted} fontSize="12" fontWeight="700">
              -
            </text>
          </g>
        ) : (
          <g>
            <rect
              x="32"
              y={portMidY - 28}
              width="72"
              height="56"
              rx="6"
              fill={surface}
              stroke={hsAccent}
              strokeWidth="2"
            />
            <text x="68" y={portMidY - 10} textAnchor="middle" fill={hsAccent} fontSize="10" fontWeight="700">
              高压负载
            </text>
            <text x="68" y={portMidY + 5} textAnchor="middle" fill={textMain} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
              {fmtNum(vHigh, 1)}V
            </text>
            <text x="68" y={portMidY + 19} textAnchor="middle" fill={textMuted} fontSize="9" fontFamily="JetBrains Mono, monospace">
              {valid ? `${fmtNum(pHigh, 0)}W` : '--'}
            </text>
          </g>
        )}
        <text
          x="68"
          y={portMidY + 44}
          textAnchor="middle"
          fill={hsAccent}
          fontSize="9.5"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          I_H {valid ? `${fmtNum(iHighAvg, 1)}A` : '--'}
        </text>
        <text
          x="68"
          y={portMidY + 57}
          textAnchor="middle"
          fill={textMuted}
          fontSize="8.8"
          fontFamily="JetBrains Mono, monospace"
        >
          {isBuck ? 'P_in' : 'P_out'} {valid ? `${fmtNum(pHigh, 0)}W` : '--'}
        </text>

        {/* High-Side Capacitor C_H */}
        <circle cx="140" cy={topBusY} r="3" fill={wire} />
        <circle cx="140" cy={gndRailY} r="3" fill={wire} />
        <line x1="140" y1={topBusY} x2="140" y2={portMidY - 5} stroke={wire} strokeWidth="1.6" />
        <line x1="126" y1={portMidY - 5} x2="154" y2={portMidY - 5} stroke={hsAccent} strokeWidth="2.5" />
        <line x1="126" y1={portMidY + 5} x2="154" y2={portMidY + 5} stroke={hsAccent} strokeWidth="2.5" />
        <line x1="140" y1={portMidY + 5} x2="140" y2={gndRailY} stroke={wire} strokeWidth="1.6" />
        <text
          x="140"
          y={portMidY + 23}
          textAnchor="middle"
          fill={textMain}
          fontSize="10"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          C_H
        </text>
        <text
          x="140"
          y={portMidY + 36}
          textAnchor="middle"
          fill={hsAccent}
          fontSize="9"
          fontWeight="600"
          fontFamily="JetBrains Mono, monospace"
        >
          {valid && cHighStress ? `${fmtNum(cHighStress.iRms_A, 1)}A` : '--'}
        </text>
        <text
          x="140"
          y={portMidY + 48}
          textAnchor="middle"
          fill={textMuted}
          fontSize="8.2"
          fontFamily="JetBrains Mono, monospace"
        >
          ESR {valid && simulation ? `${fmtNum(simulation.capacitors.highSide_W, 1)}W` : '--'}
        </text>

        {/* === 2 & 3. Dynamic Interleaved Phase Lanes === */}
        {/* Vertical +V_H distribution bus inside Stage 2 */}
        <line
          x1="278"
          y1={topBusY}
          x2="278"
          y2={lastPhase.topY + 14}
          stroke={wire}
          strokeWidth="2.2"
        />
        {/* Vertical +V_L summing bus at right edge of Stage 3 */}
        <line
          x1="886"
          y1={firstPhase.midY}
          x2="886"
          y2={lastPhase.midY}
          stroke={lsAccent}
          strokeWidth="2.4"
        />

        {rowMetrics.map(({ row, topY, height, midY }, rowIdx) => {
          if (row.kind === 'ellipsis') {
            return (
              <g key="ellipsis-row">
                <rect
                  x="292"
                  y={topY + 4}
                  width="580"
                  height={height - 8}
                  rx="6"
                  fill={isDark ? 'rgba(51, 65, 85, 0.25)' : 'rgba(226, 232, 240, 0.65)'}
                  stroke={boxStroke}
                  strokeDasharray="3 3"
                />
                <text
                  x="582"
                  y={midY + 4}
                  textAnchor="middle"
                  fill={textMuted}
                  fontSize="10"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  ··· 其余 {row.omittedCount} 相交错结构相同（共 {N} 相并联 · 相移 {phaseShiftDeg}°） ···
                </text>
              </g>
            );
          }

          const pIdx = row.phaseIndex;
          const phaseNum = pIdx + 1;
          const pColor = phasePalette[pIdx % phasePalette.length];
          const laneTopRailY = topY + 14;
          const laneBotY = topY + height - 12;
          const hsCy = laneTopRailY + (midY - laneTopRailY) * 0.52;
          const lsCy = midY + (laneBotY - midY) * 0.48;
          const legX = 398;
          const isLastRow = rowIdx === rowMetrics.length - 1;
          const phaseAngle = fmtPhaseAngle(pIdx, N);

          // Inductor coil geometry (4 loops from x=642 to x=746)
          const coilX0 = 642;
          const coilLoopW = 26;
          const coilXEnd = coilX0 + coilLoopW * 4; // 746
          const coilPath = `M ${coilX0} ${midY} C ${coilX0} ${midY - 14}, ${coilX0 + coilLoopW} ${midY - 14}, ${coilX0 + coilLoopW} ${midY} C ${coilX0 + coilLoopW} ${midY - 14}, ${coilX0 + coilLoopW * 2} ${midY - 14}, ${coilX0 + coilLoopW * 2} ${midY} C ${coilX0 + coilLoopW * 2} ${midY - 14}, ${coilX0 + coilLoopW * 3} ${midY - 14}, ${coilX0 + coilLoopW * 3} ${midY} C ${coilX0 + coilLoopW * 3} ${midY - 14}, ${coilXEnd} ${midY - 14}, ${coilXEnd} ${midY}`;

          return (
            <g key={`phase-${phaseNum}`}>
              {/* Subtle alternating lane divider */}
              {rowIdx > 0 ? (
                <line
                  x1="286"
                  y1={topY}
                  x2="878"
                  y2={topY}
                  stroke={boxStroke}
                  strokeWidth="0.9"
                  strokeDasharray="3 3"
                />
              ) : null}

              {/* Phase label pill */}
              <rect
                x="290"
                y={midY - 15}
                width="68"
                height="30"
                rx="6"
                fill={isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.92)'}
                stroke={pColor}
                strokeWidth="1.2"
              />
              <text
                x="324"
                y={midY - 2}
                textAnchor="middle"
                fill={pColor}
                fontSize="10"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                Ph{phaseNum}
              </text>
              <text
                x="324"
                y={midY + 10}
                textAnchor="middle"
                fill={textMuted}
                fontSize="8.8"
                fontFamily="JetBrains Mono, monospace"
              >
                φ={phaseAngle}
              </text>

              {/* Tap from +V_H vertical bus to top of Q_Hk */}
              <circle cx="278" cy={laneTopRailY} r="3" fill={wire} />
              <polyline
                points={`278,${laneTopRailY} ${legX},${laneTopRailY} ${legX},${hsCy - 12 * mosScale}`}
                fill="none"
                stroke={wire}
                strokeWidth="1.7"
              />

              {/* Wire between Q_Hk and Q_Lk through SW_k */}
              <line
                x1={legX}
                y1={hsCy + 12 * mosScale}
                x2={legX}
                y2={lsCy - 12 * mosScale}
                stroke={wire}
                strokeWidth="1.7"
              />

              {/* Bottom of Q_Lk to GND (last lane connects directly to main GND bus; upper lanes use PGND symbol) */}
              {isLastRow ? (
                <g>
                  <line
                    x1={legX}
                    y1={lsCy + 12 * mosScale}
                    x2={legX}
                    y2={gndRailY}
                    stroke={wire}
                    strokeWidth="1.7"
                  />
                  <circle cx={legX} cy={gndRailY} r="3" fill={wire} />
                </g>
              ) : (
                <g>
                  <line
                    x1={legX}
                    y1={lsCy + 12 * mosScale}
                    x2={legX}
                    y2={laneBotY}
                    stroke={wire}
                    strokeWidth="1.7"
                  />
                  {renderGroundSymbol(legX, laneBotY)}
                </g>
              )}

              {/* High-side & Low-side MOSFETs */}
              {renderMosfet(
                legX,
                hsCy,
                hsRoleColor,
                `Q_H${phaseNum}`,
                isBuck ? 'Active' : 'SR',
                nParHs,
                mosScale,
              )}
              {renderMosfet(
                legX,
                lsCy,
                lsRoleColor,
                `Q_L${phaseNum}`,
                isBuck ? 'SR' : 'Active',
                nParLs,
                mosScale,
              )}

              {/* Switch node SW_k -> Inductor L_k */}
              <circle cx={legX} cy={midY} r="3.4" fill={pColor} />
              <line x1={legX} y1={midY} x2={coilX0} y2={midY} stroke={pColor} strokeWidth="2" />
              <text
                x="536"
                y={midY - 6}
                textAnchor="middle"
                fill={pColor}
                fontSize="9"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                SW{phaseNum}
              </text>

              {/* Inductor Coil L_k */}
              <path d={coilPath} fill="none" stroke={pColor} strokeWidth="2.3" strokeLinecap="round" />
              <text
                x={(coilX0 + coilXEnd) / 2}
                y={midY - 17}
                textAnchor="middle"
                fill={textMain}
                fontSize="9.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                L{phaseNum} ({fmtNum(inductance, 1)}µH)
              </text>
              {valid && stress ? (
                <text
                  x={(coilX0 + coilXEnd) / 2}
                  y={midY + 15}
                  textAnchor="middle"
                  fill={textMuted}
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  I_avg {fmtNum(stress.inductor.iAvg_A, 1)}A · ΔI {fmtNum(stress.inductor.deltaI_A, 1)}A
                </text>
              ) : null}

              {/* Wire from Inductor L_k to Low-Side Summing Bus */}
              <line x1={coilXEnd} y1={midY} x2="886" y2={midY} stroke={pColor} strokeWidth="2" />
              {/* Phase current flow arrow */}
              {renderFlowArrow(816, midY - 10, isBuck, pColor)}
              <text
                x="816"
                y={midY + 14}
                textAnchor="middle"
                fill={pColor}
                fontSize="8.5"
                fontWeight="600"
                fontFamily="JetBrains Mono, monospace"
              >
                {valid && stress ? `I_pk ${fmtNum(stress.inductor.iPeak_A, 1)}A` : `I_L${phaseNum}`}
              </text>
              <circle cx="886" cy={midY} r="3.4" fill={lsAccent} />
            </g>
          );
        })}

        {/* === 4. Low-Side Bus & C_L === */}
        {/* Horizontal summing output bus from x=886 into Stage 4 (split around low-side line resistor) */}
        <line x1="886" y1={topBusY} x2="950" y2={topBusY} stroke={wire} strokeWidth="2.2" />
        <line x1="982" y1={topBusY} x2="1104" y2={topBusY} stroke={wire} strokeWidth="2.2" />
        {/* Connect vertical summing bus up to topBusY */}
        <line x1="886" y1={topBusY} x2="886" y2={firstPhase.midY} stroke={lsAccent} strokeWidth="2.4" />
        <circle cx="886" cy={topBusY} r="3.4" fill={lsAccent} />

        {/* Power flow arrow entering/leaving Stage 4 */}
        {renderFlowArrow(916, topBusY - 11, isBuck, modeAccent)}

        {/* Low-Side Line Resistor (between Half-Bridge/Inductors and C_L) */}
        {renderLineResistor(
          966,
          topBusY,
          isBuck ? 'R_out' : 'R_in',
          rLowVal,
          rLowStress?.iRms_A,
          rLowLoss,
          lsAccent,
        )}

        {/* Low-Side Capacitor C_L */}
        <circle cx="1022" cy={topBusY} r="3" fill={wire} />
        <circle cx="1022" cy={gndRailY} r="3" fill={wire} />
        <line x1="1022" y1={topBusY} x2="1022" y2={portMidY - 5} stroke={wire} strokeWidth="1.6" />
        <line x1="1008" y1={portMidY - 5} x2="1036" y2={portMidY - 5} stroke={lsAccent} strokeWidth="2.5" />
        <line x1="1008" y1={portMidY + 5} x2="1036" y2={portMidY + 5} stroke={lsAccent} strokeWidth="2.5" />
        <line x1="1022" y1={portMidY + 5} x2="1022" y2={gndRailY} stroke={wire} strokeWidth="1.6" />
        <text
          x="1022"
          y={portMidY + 23}
          textAnchor="middle"
          fill={textMain}
          fontSize="10"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          C_L
        </text>
        <text
          x="1022"
          y={portMidY + 36}
          textAnchor="middle"
          fill={lsAccent}
          fontSize="9"
          fontWeight="600"
          fontFamily="JetBrains Mono, monospace"
        >
          {valid && cLowStress ? `${fmtNum(cLowStress.iRms_A, 1)}A` : '--'}
        </text>
        <text
          x="1022"
          y={portMidY + 48}
          textAnchor="middle"
          fill={textMuted}
          fontSize="8.2"
          fontFamily="JetBrains Mono, monospace"
        >
          ESR {valid && simulation ? `${fmtNum(simulation.capacitors.lowSide_W, 1)}W` : '--'}
        </text>

        {/* Low-Side Port: Load Box (Buck) or DC Source (Boost) */}
        <line x1="1104" y1={topBusY} x2="1104" y2={portMidY - 28} stroke={wire} strokeWidth="1.8" />
        <line x1="1104" y1={portMidY + 28} x2="1104" y2={gndRailY} stroke={wire} strokeWidth="1.8" />
        {isBuck ? (
          <g>
            <rect
              x="1068"
              y={portMidY - 28}
              width="72"
              height="56"
              rx="6"
              fill={surface}
              stroke={lsAccent}
              strokeWidth="2"
            />
            <text x="1104" y={portMidY - 10} textAnchor="middle" fill={lsAccent} fontSize="10" fontWeight="700">
              低压负载
            </text>
            <text x="1104" y={portMidY + 5} textAnchor="middle" fill={textMain} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
              {fmtNum(vLow, 1)}V
            </text>
            <text x="1104" y={portMidY + 19} textAnchor="middle" fill={textMuted} fontSize="9" fontFamily="JetBrains Mono, monospace">
              {valid ? `${fmtNum(pLow, 0)}W` : '--'}
            </text>
          </g>
        ) : (
          <g>
            <circle cx="1104" cy={portMidY} r="28" fill={surface} stroke={lsAccent} strokeWidth="2" />
            <text x="1104" y={portMidY - 8} textAnchor="middle" fill={lsAccent} fontSize="12" fontWeight="700">
              +
            </text>
            <text x="1104" y={portMidY + 5} textAnchor="middle" fill={textMain} fontSize="10" fontWeight="700" fontFamily="JetBrains Mono, monospace">
              {fmtNum(vLow, 1)}V
            </text>
            <text x="1104" y={portMidY + 19} textAnchor="middle" fill={textMuted} fontSize="12" fontWeight="700">
              -
            </text>
          </g>
        )}
        <text
          x="1104"
          y={portMidY + 44}
          textAnchor="middle"
          fill={lsAccent}
          fontSize="9.5"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          I_L {valid ? `${fmtNum(iLowAvg, 1)}A` : '--'}
        </text>
        <text
          x="1104"
          y={portMidY + 57}
          textAnchor="middle"
          fill={textMuted}
          fontSize="8.8"
          fontFamily="JetBrains Mono, monospace"
        >
          {isBuck ? 'P_out' : 'P_in'} {valid ? `${fmtNum(pLow, 0)}W` : '--'}
        </text>

        {/* === Bottom Live Operating Condition Telemetry Strip === */}
        <rect
          x="12"
          y={footerY}
          width="1156"
          height={footerH}
          rx="8"
          fill={isDark ? 'rgba(15, 23, 42, 0.72)' : 'rgba(241, 245, 249, 0.92)'}
          stroke={boxStroke}
        />

        {/* Strip Col 1: Efficiency & Conduction Mode */}
        <text x="26" y={footerY + 17} fill={textMuted} fontSize="8.8" fontWeight="600">
          整机工况 &amp; 导通模式
        </text>
        <text
          x="26"
          y={footerY + 34}
          fill={modeAccent}
          fontSize="10.5"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          {valid && simulation && stress
            ? `η ${fmtNum(simulation.efficiency_pct, 2)}% · P_loss ${fmtNum(simulation.totalLoss_W, 1)}W · ${stress.conductionMode}`
            : '参数无效 · 请检查工况'}
        </text>

        {/* Strip Col 2: HS MOSFET Stress */}
        <line x1="334" y1={footerY + 8} x2="334" y2={footerY + footerH - 8} stroke={boxStroke} />
        <text x="348" y={footerY + 17} fill={textMuted} fontSize="8.8" fontWeight="600">
          上管 HS ({isBuck ? '主开关' : '同步管'}{nParHs > 1 ? ` · ${nParHs}并` : ''})
        </text>
        <text
          x="348"
          y={footerY + 34}
          fill={hsOverVds ? dangerColor : tempColor(hsLoss?.tj_C)}
          fontSize="10"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          {valid && hsStress && hsLoss
            ? `V_ds ${fmtNum(hsStress.vds_V, 0)}V · I_rms ${fmtNum(hsStress.iRms_A, 1)}A · T_j ${fmtNum(hsLoss.tj_C, 1)}°C`
            : '--'}
        </text>

        {/* Strip Col 3: LS MOSFET Stress */}
        <line x1="636" y1={footerY + 8} x2="636" y2={footerY + footerH - 8} stroke={boxStroke} />
        <text x="650" y={footerY + 17} fill={textMuted} fontSize="8.8" fontWeight="600">
          下管 LS ({isBuck ? '同步管' : '主开关'}{nParLs > 1 ? ` · ${nParLs}并` : ''}) · t_dt {fmtNum(deadTime, 0)}ns
        </text>
        <text
          x="650"
          y={footerY + 34}
          fill={lsOverVds ? dangerColor : tempColor(lsLoss?.tj_C)}
          fontSize="10"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          {valid && lsStress && lsLoss
            ? `V_ds ${fmtNum(lsStress.vds_V, 0)}V · I_rms ${fmtNum(lsStress.iRms_A, 1)}A · T_j ${fmtNum(lsLoss.tj_C, 1)}°C`
            : '--'}
        </text>

        {/* Strip Col 4: Ripple Cancellation & Inductor Thermal */}
        <line x1="916" y1={footerY + 8} x2="916" y2={footerY + footerH - 8} stroke={boxStroke} />
        <text x="930" y={footerY + 17} fill={textMuted} fontSize="8.8" fontWeight="600">
          多相纹波抵消 &amp; 电感温升
        </text>
        <text
          x="930"
          y={footerY + 34}
          fill={lsAccent}
          fontSize="10"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          {valid && stress && simulation
            ? `ΔI_tot ${fmtNum(stress.inductor.totalDeltaI_A, 2)}A (抵消 ${fmtNum(stress.inductor.rippleCancelPct, 0)}%) · ${fmtNum(simulation.inductor.temp_C, 0)}°C`
            : '--'}
        </text>
      </svg>
    </div>
  );
}
