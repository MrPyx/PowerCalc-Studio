import {
  parseSecondaryWindings,
  type FlybackParams,
  type FlybackResult,
} from './engine';

interface FlybackSchematicSvgProps {
  isDark?: boolean;
  params?: FlybackParams;
  result?: FlybackResult;
}

const WINDING_COLORS_DARK = ['#34d399', '#38bdf8', '#a78bfa', '#fbbf24', '#fb7185', '#2dd4bf'];
const WINDING_COLORS_LIGHT = ['#059669', '#0284c7', '#7c3aed', '#d97706', '#e11d48', '#0d9488'];

/**
 * Dynamic vector SVG schematic for Multi-Winding Flyback Converter
 * with Primary N_s x N_p Switch Array, RCD Clamp Network, Coupled Multi-Winding Transformer,
 * Per-Winding Diode / SR Rectifier, Main Feedback Indicator, and Live Stress Annotations.
 */
export function FlybackSchematicSvg({
  isDark = true,
  params,
  result,
}: FlybackSchematicSvgProps) {
  const nS = Math.max(1, Math.min(4, Math.round(params?.nSeries ?? 2)));
  const nP = Math.max(1, Math.min(4, Math.round(params?.nParallel ?? 1)));
  const windings = result?.windings ?? parseSecondaryWindings(params ?? {});
  const wCount = Math.max(1, windings.length);

  const wire = isDark ? '#cbd5e1' : '#334155';
  const accent = isDark ? '#38bdf8' : '#0284c7';
  const secAccent = isDark ? '#34d399' : '#059669';
  const clampAccent = isDark ? '#fbbf24' : '#d97706';
  const arrayAccent = isDark ? '#22d3ee' : '#0891b2';
  const violetAccent = isDark ? '#a78bfa' : '#7c3aed';
  const textMain = isDark ? '#e2e8f0' : '#0f172a';
  const textMuted = isDark ? '#94a3b8' : '#475569';
  const surface = isDark ? '#0f172a' : '#ffffff';
  const boxFill = isDark ? 'rgba(15, 23, 42, 0.55)' : 'rgba(248, 250, 252, 0.85)';
  const boxStroke = isDark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(100, 116, 139, 0.3)';
  const palette = isDark ? WINDING_COLORS_DARK : WINDING_COLORS_LIGHT;

  // Dynamic height scales cleanly for 1~6 secondary windings
  const laneH = wCount === 1 ? 272 : wCount === 2 ? 148 : 114;
  const secTopY = 52;
  const totalH = Math.max(365, secTopY + wCount * laneH + 22);
  const boxH = totalH - 24;

  // Highlight voltage stress color based on derating
  const vdsRatio = result?.valid ? result.vdsDeratingRatio_pct : 0;
  const vdsStressColor =
    vdsRatio > 100
      ? isDark
        ? '#fb7185'
        : '#e11d48'
      : vdsRatio > 80
        ? isDark
          ? '#fbbf24'
          : '#d97706'
        : secAccent;

  // Primary switch array geometry
  const arrLeft = 374;
  const arrRight = nS > 1 ? 574 : 606;
  const arrTop = 196;
  const arrBottom = 326;
  const arrWidth = arrRight - arrLeft;
  const arrHeight = arrBottom - arrTop;

  const colSpacing = nP === 1 ? 0 : arrWidth / (nP + 0.4);
  const colStartX =
    nP === 1 ? (arrLeft + arrRight) / 2 : arrLeft + (arrWidth - colSpacing * (nP - 1)) / 2;
  const rowSpacing = arrHeight / nS;
  const mosScale = nS >= 4 || nP >= 4 ? 0.72 : nS === 3 || nP === 3 ? 0.84 : 1.0;

  const renderCompactMosfet = (
    cx: number,
    cy: number,
    label: string,
    color: string,
    scale = 1,
    showLabel = true,
  ) => {
    const halfH = 11 * scale;
    const halfW = 7 * scale;
    return (
      <g key={label}>
        <rect
          x={cx - halfW}
          y={cy - halfH}
          width={halfW * 2}
          height={halfH * 2}
          rx={2.5 * scale}
          fill={surface}
          stroke={color}
          strokeWidth={1.5}
        />
        <line
          x1={cx - halfW - 4 * scale}
          y1={cy - 6 * scale}
          x2={cx - halfW - 4 * scale}
          y2={cy + 6 * scale}
          stroke={color}
          strokeWidth={1.3}
        />
        <line
          x1={cx - halfW - 8 * scale}
          y1={cy + 4 * scale}
          x2={cx - halfW - 4 * scale}
          y2={cy + 4 * scale}
          stroke={color}
          strokeWidth={1.3}
        />
        <path
          d={`M ${cx - 2.5 * scale} ${cy + 3.5 * scale} L ${cx + 2.5 * scale} ${cy + 3.5 * scale} L ${cx} ${cy - 3 * scale} Z`}
          fill={color}
        />
        {showLabel ? (
          <text
            x={cx + halfW + 4}
            y={cy + 3}
            textAnchor="start"
            fill={textMuted}
            fontSize={scale < 0.85 ? '8' : '9'}
            fontWeight="600"
            fontFamily="JetBrains Mono, monospace"
          >
            {label}
          </text>
        ) : null}
      </g>
    );
  };

  const vInLabel = params ? `${params.vInNom_V.toFixed(0)} V` : 'V_in';
  const vClampLabel = params ? `${params.vClamp_V.toFixed(0)} V` : 'V_clamp';
  const pClampLabel = result?.valid ? `${result.nominal.losses.rcdClamp_W.toFixed(1)} W` : '--';
  const vOrLabel = result?.valid ? `${result.vOr_V.toFixed(1)} V` : '--';
  const lmLabel = params ? `${params.lm_uH.toFixed(0)} µH` : 'L_m';
  const lLkLabel = result?.valid ? `${result.lLk_uH.toFixed(1)} µH` : 'L_lk';
  const vdsMaxLabel = result?.valid ? `${result.vdsSingleMax_V.toFixed(0)} V` : '--';
  const iRmsSingleLabel = result?.valid ? `${result.nominal.iRmsSingle_A.toFixed(2)} A` : '--';
  const iPkPriLabel = result?.valid ? `${result.nominal.iPkPri_A.toFixed(2)} A` : '--';

  const coreBottomY = Math.max(188, secTopY + wCount * laneH - 22);

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 1180 ${totalH}`}
        className="mx-auto h-auto w-full min-w-[820px] max-w-[1180px] select-none"
        role="img"
        aria-label="多绕组反激变换器 Flyback 多管串并联阵列动态原理图"
      >
        {/* === Stage Background Boxes === */}
        <rect
          x="12"
          y="12"
          width="176"
          height="340"
          rx="10"
          fill={boxFill}
          stroke={boxStroke}
          strokeDasharray="4 3"
        />
        <text x="24" y="32" fill={accent} fontSize="11" fontWeight="700">
          1. 输入母线 &amp; C_in
        </text>

        <rect
          x="200"
          y="12"
          width="138"
          height="198"
          rx="10"
          fill={boxFill}
          stroke={boxStroke}
          strokeDasharray="4 3"
        />
        <text x="212" y="32" fill={clampAccent} fontSize="11" fontWeight="700">
          2. RCD 钳位吸收
        </text>

        <rect
          x="350"
          y="162"
          width="284"
          height="190"
          rx="10"
          fill={boxFill}
          stroke={isDark ? 'rgba(34, 211, 238, 0.38)' : 'rgba(8, 145, 178, 0.38)'}
          strokeWidth="1.2"
        />
        <text x="362" y="180" fill={arrayAccent} fontSize="11" fontWeight="700">
          3. 原边开关阵列 ({nS} 串 × {nP} 并 = {nS * nP} 管)
        </text>

        <rect
          x="646"
          y="12"
          width="174"
          height={boxH}
          rx="10"
          fill={boxFill}
          stroke={boxStroke}
          strokeDasharray="4 3"
        />
        <text x="658" y="32" fill={violetAccent} fontSize="11" fontWeight="700">
          4. 多绕组反激变 ({wCount} 路)
        </text>

        <rect
          x="832"
          y="12"
          width="336"
          height={boxH}
          rx="10"
          fill={boxFill}
          stroke={boxStroke}
          strokeDasharray="4 3"
        />
        <text x="844" y="32" fill={secAccent} fontSize="11" fontWeight="700">
          5. 副边多路整流与输出 ({wCount} 绕组 · 总 {result?.valid ? result.pOut_W.toFixed(0) : '--'}W)
        </text>

        {/* === 1. Primary DC Input & C_in === */}
        <line x1="56" y1="64" x2="704" y2="64" stroke={wire} strokeWidth="2" />
        <line x1="56" y1="336" x2="500" y2="336" stroke={wire} strokeWidth="2" />
        {/* Primary input current direction arrow */}
        <line x1="418" y1="53" x2="452" y2="53" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
        <polygon points="458,53 449,49 449,57" fill={accent} />

        <line x1="56" y1="64" x2="56" y2="168" stroke={wire} strokeWidth="1.8" />
        <circle cx="56" cy="196" r="26" fill={surface} stroke={accent} strokeWidth="2" />
        <text x="56" y="191" textAnchor="middle" fill={accent} fontSize="12" fontWeight="700">
          +
        </text>
        <text x="56" y="210" textAnchor="middle" fill={textMuted} fontSize="12" fontWeight="700">
          -
        </text>
        <line x1="56" y1="222" x2="56" y2="336" stroke={wire} strokeWidth="1.8" />
        <text x="56" y="246" textAnchor="middle" fill={textMain} fontSize="11" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          V_in
        </text>
        <text x="56" y="262" textAnchor="middle" fill={accent} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          {vInLabel}
        </text>

        <line x1="138" y1="64" x2="138" y2="188" stroke={wire} strokeWidth="1.6" />
        <line x1="122" y1="188" x2="154" y2="188" stroke={accent} strokeWidth="2.4" />
        <line x1="122" y1="198" x2="154" y2="198" stroke={accent} strokeWidth="2.4" />
        <line x1="138" y1="198" x2="138" y2="336" stroke={wire} strokeWidth="1.6" />
        <circle cx="138" cy="64" r="3" fill={wire} />
        <circle cx="138" cy="336" r="3" fill={wire} />
        <text x="138" y="218" textAnchor="middle" fill={textMain} fontSize="10.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          C_in
        </text>

        {/* === 2. RCD Clamp Network === */}
        <circle cx="268" cy="64" r="3" fill={clampAccent} />
        <line x1="268" y1="64" x2="268" y2="78" stroke={wire} strokeWidth="1.6" />
        <line x1="240" y1="78" x2="296" y2="78" stroke={wire} strokeWidth="1.6" />
        <line x1="240" y1="78" x2="240" y2="90" stroke={wire} strokeWidth="1.5" />
        <rect x="232" y="90" width="16" height="32" rx="2" fill={surface} stroke={clampAccent} strokeWidth="1.6" />
        <text x="226" y="110" textAnchor="end" fill={clampAccent} fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          R_cl
        </text>
        <line x1="240" y1="122" x2="240" y2="134" stroke={wire} strokeWidth="1.5" />

        <line x1="296" y1="78" x2="296" y2="101" stroke={wire} strokeWidth="1.5" />
        <line x1="286" y1="101" x2="306" y2="101" stroke={clampAccent} strokeWidth="2.2" />
        <line x1="286" y1="109" x2="306" y2="109" stroke={clampAccent} strokeWidth="2.2" />
        <line x1="296" y1="109" x2="296" y2="134" stroke={wire} strokeWidth="1.5" />
        <text x="310" y="110" textAnchor="start" fill={clampAccent} fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          C_cl
        </text>

        <line x1="240" y1="134" x2="296" y2="134" stroke={wire} strokeWidth="1.6" />
        <line x1="268" y1="134" x2="268" y2="150" stroke={wire} strokeWidth="1.6" />
        <line x1="258" y1="150" x2="278" y2="150" stroke={clampAccent} strokeWidth="2" />
        <polygon points="258,166 278,166 268,150" fill={clampAccent} />
        <text x="284" y="163" textAnchor="start" fill={clampAccent} fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          D_cl
        </text>
        <line x1="268" y1="166" x2="268" y2="196" stroke={wire} strokeWidth="1.6" />

        <rect
          x="204"
          y="222"
          width="130"
          height="58"
          rx="6"
          fill={isDark ? 'rgba(251, 191, 36, 0.08)' : 'rgba(254, 243, 199, 0.7)'}
          stroke={isDark ? 'rgba(251, 191, 36, 0.35)' : 'rgba(217, 119, 6, 0.35)'}
        />
        <text x="214" y="239" fill={clampAccent} fontSize="9.5" fontWeight="700">
          RCD 钳位状态
        </text>
        <text x="214" y="255" fill={textMain} fontSize="10" fontFamily="JetBrains Mono, monospace">
          V_cl = {vClampLabel}
        </text>
        <text x="214" y="270" fill={textMuted} fontSize="9.5" fontFamily="JetBrains Mono, monospace">
          P_cl = {pClampLabel}
        </text>

        {/* Leakage Inductance L_lk */}
        <rect x="546" y="52" width="72" height="24" fill={isDark ? '#080d16' : '#f8fafc'} />
        <path
          d="M 548 64 C 548 52, 563 52, 563 64 C 563 52, 578 52, 578 64 C 578 52, 593 52, 593 64 C 593 52, 608 52, 608 64"
          fill="none"
          stroke={clampAccent}
          strokeWidth="2.1"
        />
        <line x1="608" y1="64" x2="704" y2="64" stroke={wire} strokeWidth="2" />
        <text x="578" y="46" textAnchor="middle" fill={clampAccent} fontSize="10" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          L_lk ({lLkLabel})
        </text>

        {/* Primary Winding */}
        <line x1="704" y1="64" x2="704" y2="82" stroke={wire} strokeWidth="2" />
        <path
          d="M 704 82 C 718 82, 718 106, 704 106 C 718 106, 718 130, 704 130 C 718 130, 718 154, 704 154 C 718 154, 718 178, 704 178"
          fill="none"
          stroke={accent}
          strokeWidth="2.2"
        />
        <circle cx="694" cy="88" r="3.5" fill={accent} />

        <polyline points="704,178 704,196 268,196" fill="none" stroke={wire} strokeWidth="1.8" />
        <polygon points="652,192 642,196 652,200" fill={accent} />
        <text x="676" y="214" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          I_pk {iPkPriLabel}
        </text>

        {/* === 3. Dynamic Primary Switch Array === */}
        <circle cx={colStartX + ((nP - 1) * colSpacing) / 2} cy="196" r="3" fill={arrayAccent} />
        {nP > 1 ? (
          <line
            x1={colStartX}
            y1="196"
            x2={colStartX + (nP - 1) * colSpacing}
            y2="196"
            stroke={arrayAccent}
            strokeWidth="2"
          />
        ) : null}

        {Array.from({ length: nP }).map((_, pIdx) => {
          const cx = colStartX + pIdx * colSpacing;
          return (
            <g key={`col-${pIdx}`}>
              <line x1={cx} y1="196" x2={cx} y2="336" stroke={wire} strokeWidth="1.6" />
              {Array.from({ length: nS }).map((__, sIdx) => {
                const cy = arrTop + rowSpacing * (sIdx + 0.5);
                const label = nS === 1 && nP === 1 ? 'Q1' : `Q${sIdx + 1}${nP > 1 ? `_${pIdx + 1}` : ''}`;
                return renderCompactMosfet(cx, cy, label, arrayAccent, mosScale, nP <= 3);
              })}
            </g>
          );
        })}

        {nS > 1 ? (
          <g>
            <line
              x1={colStartX + (nP - 1) * colSpacing}
              y1="196"
              x2="602"
              y2="196"
              stroke={textMuted}
              strokeWidth="1.1"
              strokeDasharray="3 2"
            />
            <line
              x1={colStartX + (nP - 1) * colSpacing}
              y1="336"
              x2="602"
              y2="336"
              stroke={textMuted}
              strokeWidth="1.1"
              strokeDasharray="3 2"
            />
            {Array.from({ length: nS }).map((_, sIdx) => {
              const yTop = arrTop + rowSpacing * sIdx;
              const yMid = arrTop + rowSpacing * (sIdx + 0.5);
              const yBot = arrTop + rowSpacing * (sIdx + 1);
              return (
                <g key={`rbal-${sIdx}`}>
                  <line x1="602" y1={yTop} x2="602" y2={yMid - 8} stroke={textMuted} strokeWidth="1.1" />
                  <rect x="597" y={yMid - 8} width="10" height="16" rx="1.5" fill={surface} stroke={textMuted} strokeWidth="1.2" />
                  <line x1="602" y1={yMid + 8} x2="602" y2={yBot} stroke={textMuted} strokeWidth="1.1" />
                  {sIdx < nS - 1 ? (
                    <line
                      x1={colStartX}
                      y1={yBot}
                      x2="602"
                      y2={yBot}
                      stroke={textMuted}
                      strokeWidth="1"
                      strokeDasharray="2.5 2"
                    />
                  ) : null}
                </g>
              );
            })}
            <text x="602" y="190" textAnchor="middle" fill={textMuted} fontSize="8.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
              R_bal
            </text>
          </g>
        ) : null}

        <line
          x1={colStartX}
          y1="336"
          x2={Math.max(500, colStartX + (nP - 1) * colSpacing)}
          y2="336"
          stroke={wire}
          strokeWidth="2"
        />

        {/* Single-Switch Stress Badge */}
        <rect
          x="350"
          y="82"
          width="184"
          height="66"
          rx="7"
          fill={isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.92)'}
          stroke={vdsStressColor}
          strokeWidth="1.3"
        />
        <text x="360" y="99" fill={arrayAccent} fontSize="9.5" fontWeight="700">
          单管电应力 ({nS}S{nP}P)
        </text>
        <text x="360" y="117" fill={vdsStressColor} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          V_ds,max = {vdsMaxLabel}
        </text>
        <text x="360" y="134" fill={textMain} fontSize="10" fontFamily="JetBrains Mono, monospace">
          I_rms,1 = {iRmsSingleLabel}
        </text>

        {/* === 4. Flyback Transformer Core & Magnetics Info === */}
        <line x1="726" y1="74" x2="726" y2={coreBottomY} stroke={textMuted} strokeWidth="2.4" />
        <line
          x1="734"
          y1="74"
          x2="734"
          y2={coreBottomY}
          stroke={textMuted}
          strokeWidth="2.4"
          strokeDasharray="16 6"
        />

        {/* Magnetics summary box below primary winding */}
        <rect
          x="648"
          y="232"
          width="72"
          height="114"
          rx="6"
          fill={isDark ? 'rgba(167, 139, 250, 0.08)' : 'rgba(245, 243, 255, 0.85)'}
          stroke={isDark ? 'rgba(167, 139, 250, 0.3)' : 'rgba(124, 58, 237, 0.28)'}
        />
        <text x="684" y="246" textAnchor="middle" fill={violetAccent} fontSize="8" fontWeight="700">
          {result?.valid ? result.nominal.transformer.coreLabel : '励磁参数'}
        </text>
        <text x="684" y="261" textAnchor="middle" fill={accent} fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          {lmLabel}
        </text>
        <text x="684" y="276" textAnchor="middle" fill={textMain} fontSize="8" fontFamily="JetBrains Mono, monospace">
          N_p={result?.valid ? `${result.nominal.transformer.primaryTurns}Ts` : '--'}
        </text>
        <text x="684" y="291" textAnchor="middle" fill={violetAccent} fontSize="8" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          V_or {vOrLabel}
        </text>
        <text x="684" y="306" textAnchor="middle" fill={textMuted} fontSize="8" fontFamily="JetBrains Mono, monospace">
          {result?.valid ? `B_pk ${result.transformerWorstBpk_mT.toFixed(0)}mT` : '--'}
        </text>
        <text x="684" y="321" textAnchor="middle" fill={textMuted} fontSize="8" fontFamily="JetBrains Mono, monospace">
          {result?.valid ? `l_g ${result.nominal.transformer.airGap_mm.toFixed(2)}mm` : '--'}
        </text>
        <text x="684" y="337" textAnchor="middle" fill={accent} fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          {result?.valid ? result.nominal.mode : '--'}
        </text>

        {/* === 5. Dynamic Secondary Multi-Winding Lanes === */}
        {windings.map((w, idx) => {
          const color = palette[idx % palette.length];
          const laneTop = secTopY + idx * laneH;
          const topRailY = laneTop + 18;
          const botRailY = laneTop + laneH - 20;
          const midY = (topRailY + botRailY) / 2;
          const coilTopY = midY - 28;
          const coilBotY = midY + 28;
          const isSR = w.rectMode === 'sr';
          const ws = result?.nominal.windingStresses.find((s) => s.id === w.id);
          const pW = Math.max(0, w.vOut_V * w.iOut_A);

          return (
            <g key={w.id}>
              {/* Subtle lane separator for multi-winding */}
              {wCount > 1 && idx > 0 ? (
                <line
                  x1="842"
                  y1={laneTop - 2}
                  x2="1158"
                  y2={laneTop - 2}
                  stroke={boxStroke}
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
              ) : null}

              {/* Secondary coil on right of core (x=758) */}
              <path
                d={`M 758 ${coilTopY} C 745 ${coilTopY}, 745 ${coilTopY + 14}, 758 ${coilTopY + 14} C 745 ${coilTopY + 14}, 745 ${coilTopY + 28}, 758 ${coilTopY + 28} C 745 ${coilTopY + 28}, 745 ${coilTopY + 42}, 758 ${coilTopY + 42} C 745 ${coilTopY + 42}, 745 ${coilBotY}, 758 ${coilBotY}`}
                fill="none"
                stroke={color}
                strokeWidth="2.1"
              />
              {/* Flyback opposite-side polarity dot (BOTTOM of secondary coil) */}
              <circle cx="768" cy={coilBotY - 5} r="3.2" fill={color} />

              {/* Turns ratio n_i label next to coil */}
              <text
                x="788"
                y={midY + 3}
                textAnchor="middle"
                fill={color}
                fontSize="9"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {w.turnsRatio_n.toFixed(1)}:1
              </text>

              {/* Top & Bottom rails from coil to output */}
              <polyline
                points={`758,${coilTopY} 758,${topRailY} 878,${topRailY}`}
                fill="none"
                stroke={wire}
                strokeWidth="1.8"
              />
              <polyline
                points={`758,${coilBotY} 758,${botRailY} 1110,${botRailY}`}
                fill="none"
                stroke={wire}
                strokeWidth="1.8"
              />
              {/* Secondary output current direction arrow */}
              {w.iOut_A > 0 ? (
                <g>
                  <line
                    x1="964"
                    y1={topRailY - 10}
                    x2="994"
                    y2={topRailY - 10}
                    stroke={color}
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                  <polygon
                    points={`1000,${topRailY - 10} 991,${topRailY - 14} 991,${topRailY - 6}`}
                    fill={color}
                  />
                </g>
              ) : null}

              {/* Rectifier (Diode or SR) on top rail */}
              {isSR ? (
                <g>
                  <rect
                    x="878"
                    y={topRailY - 10}
                    width="36"
                    height="20"
                    rx="3.5"
                    fill={surface}
                    stroke={color}
                    strokeWidth="1.6"
                  />
                  <polygon
                    points={`890,${topRailY - 5} 890,${topRailY + 5} 902,${topRailY}`}
                    fill={color}
                  />
                  <line
                    x1="903"
                    y1={topRailY - 5}
                    x2="903"
                    y2={topRailY + 5}
                    stroke={color}
                    strokeWidth="1.4"
                  />
                  <line
                    x1="888"
                    y1={topRailY + 14}
                    x2="904"
                    y2={topRailY + 14}
                    stroke={color}
                    strokeWidth="1.3"
                  />
                  <line x1="914" y1={topRailY} x2="1110" y2={topRailY} stroke={wire} strokeWidth="1.8" />
                </g>
              ) : (
                <g>
                  <polygon
                    points={`884,${topRailY - 9} 884,${topRailY + 9} 904,${topRailY}`}
                    fill={color}
                  />
                  <line
                    x1="904"
                    y1={topRailY - 9}
                    x2="904"
                    y2={topRailY + 9}
                    stroke={color}
                    strokeWidth="2.1"
                  />
                  <line x1="904" y1={topRailY} x2="1110" y2={topRailY} stroke={wire} strokeWidth="1.8" />
                </g>
              )}

              {/* Winding Custom Name + FB Badge + Stress Info */}
              <text
                x="846"
                y={midY - 4}
                fill={textMain}
                fontSize="10"
                fontWeight="700"
              >
                {w.name.length > 12 ? `${w.name.slice(0, 12)}…` : w.name}
              </text>
              {w.isMainFeedback ? (
                <g>
                  <rect
                    x="846"
                    y={midY + 3}
                    width="54"
                    height="15"
                    rx="3"
                    fill={isDark ? 'rgba(251, 191, 36, 0.2)' : 'rgba(254, 243, 199, 0.95)'}
                    stroke={clampAccent}
                    strokeWidth="1"
                  />
                  <text
                    x="873"
                    y={midY + 13.5}
                    textAnchor="middle"
                    fill={clampAccent}
                    fontSize="8.5"
                    fontWeight="700"
                  >
                    ★ 主反馈
                  </text>
                </g>
              ) : null}
              <text
                x={w.isMainFeedback ? 906 : 846}
                y={midY + 13}
                fill={textMuted}
                fontSize="8.8"
                fontFamily="JetBrains Mono, monospace"
              >
                {isSR ? 'SR' : 'Diode'} · I_rms {ws ? `${ws.iRmsSec_A.toFixed(1)}A` : '--'}
              </text>

              {/* C_out capacitor */}
              <circle cx="1032" cy={topRailY} r="2.6" fill={wire} />
              <circle cx="1032" cy={botRailY} r="2.6" fill={wire} />
              <line x1="1032" y1={topRailY} x2="1032" y2={midY - 4} stroke={wire} strokeWidth="1.5" />
              <line x1="1020" y1={midY - 4} x2="1044" y2={midY - 4} stroke={color} strokeWidth="2.1" />
              <line x1="1020" y1={midY + 4} x2="1044" y2={midY + 4} stroke={color} strokeWidth="2.1" />
              <line x1="1032" y1={midY + 4} x2="1032" y2={botRailY} stroke={wire} strokeWidth="1.5" />

              {/* Load Box */}
              <line x1="1110" y1={topRailY} x2="1110" y2={midY - 22} stroke={wire} strokeWidth="1.6" />
              <rect
                x="1076"
                y={midY - 22}
                width="68"
                height="44"
                rx="5"
                fill={surface}
                stroke={color}
                strokeWidth="1.6"
              />
              <text
                x="1110"
                y={midY - 6}
                textAnchor="middle"
                fill={color}
                fontSize="9.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {w.vOut_V.toFixed(1)}V
              </text>
              <text
                x="1110"
                y={midY + 6}
                textAnchor="middle"
                fill={textMain}
                fontSize="8.8"
                fontWeight="600"
                fontFamily="JetBrains Mono, monospace"
              >
                {w.iOut_A.toFixed(1)}A · {pW.toFixed(0)}W
              </text>
              <text
                x="1110"
                y={midY + 17}
                textAnchor="middle"
                fill={textMuted}
                fontSize="7.8"
                fontFamily="JetBrains Mono, monospace"
              >
                V_rev {ws ? `${ws.vSecReverseMax_V.toFixed(0)}V` : '--'}
              </text>
              <line x1="1110" y1={midY + 22} x2="1110" y2={botRailY} stroke={wire} strokeWidth="1.6" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
