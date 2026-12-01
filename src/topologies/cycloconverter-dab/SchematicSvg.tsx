import type { CycloconverterDabParams, CycloconverterResult } from './engine';

interface SchematicSvgProps {
  isDark?: boolean;
  params?: Partial<CycloconverterDabParams>;
  result?: CycloconverterResult;
}

/**
 * Built-in vector schematic for Resonant Cycloconverter-DAB (Single-Stage Isolated Bidirectional DC-AC).
 * Replaceable placeholder for user's refined local SVG.
 */
export function SchematicSvg({ isDark = true, params, result }: SchematicSvgProps) {
  const wire = isDark ? '#cbd5e1' : '#334155';
  const accent = isDark ? '#38bdf8' : '#0284c7';
  const lmAccent = isDark ? '#fb7185' : '#e11d48';
  const secAccent = isDark ? '#34d399' : '#059669';
  const resAccent = isDark ? '#fbbf24' : '#d97706';
  const filterAccent = isDark ? '#a78bfa' : '#7c3aed';
  const textMain = isDark ? '#e2e8f0' : '#0f172a';
  const textMuted = isDark ? '#94a3b8' : '#475569';
  const boxFill = isDark ? 'rgba(15, 23, 42, 0.55)' : 'rgba(248, 250, 252, 0.85)';
  const boxStroke = isDark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(100, 116, 139, 0.3)';
  const resBadgeFill = isDark ? 'rgba(251, 191, 36, 0.08)' : 'rgba(217, 119, 6, 0.08)';
  const resBadgeStroke = isDark ? 'rgba(251, 191, 36, 0.35)' : 'rgba(217, 119, 6, 0.35)';

  // Live resonant frequency f_r = 1 / (2 * pi * sqrt(L_r * C_r)) [kHz]
  const liveFRes_kHz = (() => {
    if (result?.valid && Number.isFinite(result.fRes_kHz) && result.fRes_kHz > 0) {
      return result.fRes_kHz;
    }
    const lr_uH = params?.lr_uH;
    const cr_nF = params?.cr_nF;
    if (
      typeof lr_uH === 'number' &&
      typeof cr_nF === 'number' &&
      Number.isFinite(lr_uH) &&
      Number.isFinite(cr_nF) &&
      lr_uH > 0 &&
      cr_nF > 0
    ) {
      return 1 / (2 * Math.PI * Math.sqrt(lr_uH * 1e-6 * cr_nF * 1e-9)) / 1e3;
    }
    return null;
  })();

  const fResText = liveFRes_kHz !== null ? `${liveFRes_kHz.toFixed(2)} kHz` : '-- kHz';
  const pSigned = params?.pRated_W ?? 0;
  const isRectifier = result?.valid ? result.operatingMode === 'rectifier' : pSigned < 0;
  const flowColor = isRectifier ? '#a78bfa' : '#f59e0b';

  // Helper to draw a compact MOSFET symbol centered at (x, y) vertical
  const renderMosfet = (x: number, y: number, label: string, color: string, labelSide: 'left' | 'right' = 'left') => (
    <g key={label}>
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
        fill={isDark ? '#0f172a' : '#ffffff'}
        stroke={color}
        strokeWidth="1.6"
      />
      {/* Gate line */}
      <line x1={x - 11} y1={y - 5} x2={x - 11} y2={y + 5} stroke={color} strokeWidth="1.4" />
      <line x1={x - 15} y1={y + 3} x2={x - 11} y2={y + 3} stroke={color} strokeWidth="1.4" />
      {/* Body diode arrow */}
      <path d={`M ${x - 2} ${y + 3} L ${x + 2} ${y + 3} L ${x} ${y - 2} Z`} fill={color} />
      <text
        x={labelSide === 'left' ? x - 18 : x + 11}
        y={y + 3}
        textAnchor={labelSide === 'left' ? 'end' : 'start'}
        fill={textMain}
        fontSize="10"
        fontWeight="600"
        fontFamily="JetBrains Mono, monospace"
      >
        {label}
      </text>
    </g>
  );

  // Helper to draw a back-to-back common-source bidirectional MOSFET pair (S_a / S_b)
  const renderBiDirSwitch = (
    x: number,
    y: number,
    label: string,
    color: string,
    labelSide: 'left' | 'right' = 'right',
  ) => (
    <g key={label}>
      <line x1={x} y1={y - 24} x2={x} y2={y - 14} stroke={wire} strokeWidth="1.6" />
      <line x1={x} y1={y + 14} x2={x} y2={y + 24} stroke={wire} strokeWidth="1.6" />
      {/* Outer capsule */}
      <rect
        x={x - 9}
        y={y - 15}
        width="18"
        height="30"
        rx="3.5"
        fill={isDark ? '#0f172a' : '#ffffff'}
        stroke={color}
        strokeWidth="1.6"
      />
      {/* Upper diode (pointing down to common source) */}
      <path d={`M ${x - 3} ${y - 10} L ${x + 3} ${y - 10} L ${x} ${y - 4} Z`} fill={color} />
      <line x1={x - 4} y1={y - 3} x2={x + 4} y2={y - 3} stroke={color} strokeWidth="1.2" />
      {/* Common source midpoint */}
      <line x1={x - 7} y1={y} x2={x + 7} y2={y} stroke={wire} strokeWidth="1" strokeDasharray="2 1.5" />
      {/* Lower diode (pointing up to common source) */}
      <path d={`M ${x - 3} ${y + 10} L ${x + 3} ${y + 10} L ${x} ${y + 4} Z`} fill={color} />
      <line x1={x - 4} y1={y + 3} x2={x + 4} y2={y + 3} stroke={color} strokeWidth="1.2" />
      <text
        x={labelSide === 'left' ? x - 13 : x + 13}
        y={y + 3}
        textAnchor={labelSide === 'left' ? 'end' : 'start'}
        fill={textMain}
        fontSize="9.5"
        fontWeight="600"
        fontFamily="JetBrains Mono, monospace"
      >
        {label}
      </text>
    </g>
  );

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox="0 0 1120 280"
        className="mx-auto h-auto w-full min-w-[780px] max-w-[1120px] select-none"
        role="img"
        aria-label="谐振型周波变换器 Cycloconverter-DAB 原理图"
      >
        {/* Stage Background Boxes */}
        <rect x="12" y="14" width="268" height="252" rx="10" fill={boxFill} stroke={boxStroke} strokeDasharray="4 3" />
        <text x="24" y="34" fill={accent} fontSize="11" fontWeight="700">1. 原边 DC 全桥 (Q1~Q4)</text>

        <rect x="292" y="14" width="128" height="252" rx="10" fill={boxFill} stroke={boxStroke} strokeDasharray="4 3" />
        <text x="304" y="34" fill={textMuted} fontSize="11" fontWeight="700">2. 高频变 (L_m, 1:n)</text>

        <rect x="432" y="14" width="154" height="252" rx="10" fill={boxFill} stroke={boxStroke} strokeDasharray="4 3" />
        <text x="444" y="34" fill={resAccent} fontSize="11" fontWeight="700">3. 副边串联谐振腔</text>

        <rect x="598" y="14" width="218" height="252" rx="10" fill={boxFill} stroke={boxStroke} strokeDasharray="4 3" />
        <text x="610" y="34" fill={secAccent} fontSize="11" fontWeight="700">4. 副边对顶双向全桥 (8管)</text>

        <rect x="828" y="14" width="280" height="252" rx="10" fill={boxFill} stroke={boxStroke} strokeDasharray="4 3" />
        <text x="840" y="34" fill={filterAccent} fontSize="11" fontWeight="700">5. 滤波级 (C_bus/EMI) &amp; 交流电网</text>

        {/* === 1. Primary DC Source + C_in + Q1~Q4 === */}
        {/* DC Rails */}
        <line x1="48" y1="68" x2="236" y2="68" stroke={wire} strokeWidth="1.8" />
        <line x1="48" y1="226" x2="236" y2="226" stroke={wire} strokeWidth="1.8" />

        {/* V_dc Source */}
        <line x1="48" y1="68" x2="48" y2="124" stroke={wire} strokeWidth="1.8" />
        <circle cx="48" cy="147" r="22" fill={isDark ? '#0f172a' : '#ffffff'} stroke={accent} strokeWidth="1.8" />
        <text x="48" y="143" textAnchor="middle" fill={accent} fontSize="11" fontWeight="700">+</text>
        <text x="48" y="160" textAnchor="middle" fill={textMuted} fontSize="11" fontWeight="700">-</text>
        <text x="48" y="184" textAnchor="middle" fill={textMain} fontSize="11" fontWeight="700" fontFamily="JetBrains Mono, monospace">V_dc</text>
        <line x1="48" y1="169" x2="48" y2="226" stroke={wire} strokeWidth="1.8" />

        {/* C_in Bus Capacitor */}
        <line x1="104" y1="68" x2="104" y2="138" stroke={wire} strokeWidth="1.6" />
        <line x1="92" y1="138" x2="116" y2="138" stroke={accent} strokeWidth="2.2" />
        <line x1="92" y1="146" x2="116" y2="146" stroke={accent} strokeWidth="2.2" />
        <line x1="104" y1="146" x2="104" y2="226" stroke={wire} strokeWidth="1.6" />
        <text x="104" y="244" textAnchor="middle" fill={textMain} fontSize="10.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">C_in</text>

        {/* Primary Bridge Legs */}
        <line x1="166" y1="68" x2="166" y2="90" stroke={wire} strokeWidth="1.6" />
        {renderMosfet(166, 108, 'Q1', accent, 'left')}
        <line x1="166" y1="126" x2="166" y2="168" stroke={wire} strokeWidth="1.6" />
        {renderMosfet(166, 186, 'Q2', accent, 'left')}
        <line x1="166" y1="204" x2="166" y2="226" stroke={wire} strokeWidth="1.6" />

        <line x1="236" y1="68" x2="236" y2="90" stroke={wire} strokeWidth="1.6" />
        {renderMosfet(236, 108, 'Q3', accent, 'right')}
        <line x1="236" y1="126" x2="236" y2="168" stroke={wire} strokeWidth="1.6" />
        {renderMosfet(236, 186, 'Q4', accent, 'right')}
        <line x1="236" y1="204" x2="236" y2="226" stroke={wire} strokeWidth="1.6" />

        {/* Bridge Midpoints to Transformer Primary */}
        <circle cx="166" cy="142" r="3" fill={accent} />
        <circle cx="236" cy="158" r="3" fill={accent} />
        <polyline points="166,142 276,142 276,112 346,112" fill="none" stroke={wire} strokeWidth="1.8" />
        <polyline points="236,158 276,158 276,184 346,184" fill="none" stroke={wire} strokeWidth="1.8" />

        {/* === 2. High-Frequency Isolation Transformer 1:n with Primary Magnetizing Inductance L_m === */}
        {/* Primary Magnetizing Inductance L_m in parallel with primary winding */}
        <circle cx="314" cy="112" r="2.6" fill={lmAccent} />
        <circle cx="314" cy="184" r="2.6" fill={lmAccent} />
        <line x1="314" y1="112" x2="314" y2="124" stroke={wire} strokeWidth="1.6" />
        <path
          d="M 314 124 C 304 124, 304 136, 314 136 C 304 136, 304 148, 314 148 C 304 148, 304 160, 314 160 C 304 160, 304 172, 314 172"
          fill="none"
          stroke={lmAccent}
          strokeWidth="2"
        />
        <line x1="314" y1="172" x2="314" y2="184" stroke={wire} strokeWidth="1.6" />
        <text x="314" y="102" textAnchor="middle" fill={lmAccent} fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">L_m</text>
        {typeof params?.lm_uH === 'number' && Number.isFinite(params.lm_uH) && params.lm_uH > 0 ? (
          <text x="314" y="200" textAnchor="middle" fill={textMuted} fontSize="9" fontWeight="600" fontFamily="JetBrains Mono, monospace">
            {params.lm_uH.toFixed(0)}µH
          </text>
        ) : null}

        {/* Primary winding */}
        <path
          d="M 346 112 C 358 112, 358 130, 346 130 C 358 130, 358 148, 346 148 C 358 148, 358 166, 346 166 C 358 166, 358 184, 346 184"
          fill="none"
          stroke={accent}
          strokeWidth="2"
        />
        <circle cx="340" cy="118" r="2.5" fill={accent} />
        {/* Core bars */}
        <line x1="367" y1="106" x2="367" y2="190" stroke={textMuted} strokeWidth="2.2" />
        <line x1="374" y1="106" x2="374" y2="190" stroke={textMuted} strokeWidth="2.2" />
        {/* Secondary winding */}
        <path
          d="M 395 112 C 383 112, 383 130, 395 130 C 383 130, 383 148, 395 148 C 383 148, 383 166, 395 166 C 383 166, 383 184, 395 184"
          fill="none"
          stroke={secAccent}
          strokeWidth="2"
        />
        <circle cx="401" cy="118" r="2.5" fill={secAccent} />
        <text x="370" y="218" textAnchor="middle" fill={textMain} fontSize="11" fontWeight="700" fontFamily="JetBrains Mono, monospace">T_hf (1 : n)</text>

        {/* === 3. Secondary Series Resonant Tank (L_r + C_r) === */}
        <line x1="395" y1="112" x2="446" y2="112" stroke={wire} strokeWidth="1.8" />
        {/* L_r inductor */}
        <path
          d="M 446 112 C 446 98, 461 98, 461 112 C 461 98, 476 98, 476 112 C 476 98, 491 98, 491 112 C 491 98, 506 98, 506 112"
          fill="none"
          stroke={resAccent}
          strokeWidth="2.2"
        />
        <text x="476" y="92" textAnchor="middle" fill={resAccent} fontSize="11" fontWeight="700" fontFamily="JetBrains Mono, monospace">L_r</text>
        <line x1="506" y1="112" x2="532" y2="112" stroke={wire} strokeWidth="1.8" />
        {/* C_r capacitor */}
        <line x1="532" y1="98" x2="532" y2="126" stroke={resAccent} strokeWidth="2.4" />
        <line x1="540" y1="98" x2="540" y2="126" stroke={resAccent} strokeWidth="2.4" />
        <text x="536" y="92" textAnchor="middle" fill={resAccent} fontSize="11" fontWeight="700" fontFamily="JetBrains Mono, monospace">C_r</text>
        {/* Tank output to secondary bridge left midpoint */}
        <polyline points="540,112 612,112 612,140 660,140" fill="none" stroke={wire} strokeWidth="1.8" />
        {/* Return path from secondary bottom winding to secondary bridge right midpoint */}
        <polyline points="395,184 618,184 618,158 752,158" fill="none" stroke={wire} strokeWidth="1.8" />

        {/* Current direction arrow i_Lr */}
        {isRectifier ? (
          <>
            <line x1="462" y1="132" x2="508" y2="132" stroke={flowColor} strokeWidth="1.8" />
            <polygon points="462,127.5 453,132 462,136.5" fill={flowColor} />
          </>
        ) : (
          <>
            <line x1="454" y1="132" x2="500" y2="132" stroke={flowColor} strokeWidth="1.8" />
            <polygon points="500,127.5 509,132 500,136.5" fill={flowColor} />
          </>
        )}
        <text x="480" y="148" textAnchor="middle" fill={flowColor} fontSize="10" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          {isRectifier ? '← i_Lr (整流)' : 'i_Lr (逆变) →'}
        </text>

        {/* Live Resonant Frequency Badge */}
        <rect
          x="444"
          y="200"
          width="130"
          height="48"
          rx="6"
          fill={resBadgeFill}
          stroke={resBadgeStroke}
          strokeWidth="1"
        />
        <text
          x="509"
          y="217"
          textAnchor="middle"
          fill={textMuted}
          fontSize="9.5"
          fontWeight="600"
        >
          谐振频率 f_r
        </text>
        <text
          x="509"
          y="237"
          textAnchor="middle"
          fill={resAccent}
          fontSize="13"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          {fResText}
        </text>

        {/* === 4. Secondary Back-to-Back Bidirectional Full Bridge (S11a/b ~ S14a/b) === */}
        <line x1="660" y1="68" x2="862" y2="68" stroke={wire} strokeWidth="1.8" />
        <line x1="660" y1="226" x2="862" y2="226" stroke={wire} strokeWidth="1.8" />

        {/* Left leg */}
        <line x1="660" y1="68" x2="660" y2="82" stroke={wire} strokeWidth="1.6" />
        {renderBiDirSwitch(660, 106, 'S11a/b', secAccent, 'left')}
        <line x1="660" y1="130" x2="660" y2="164" stroke={wire} strokeWidth="1.6" />
        {renderBiDirSwitch(660, 188, 'S12a/b', secAccent, 'left')}
        <line x1="660" y1="212" x2="660" y2="226" stroke={wire} strokeWidth="1.6" />
        <circle cx="660" cy="140" r="3" fill={secAccent} />

        {/* Right leg */}
        <line x1="752" y1="68" x2="752" y2="82" stroke={wire} strokeWidth="1.6" />
        {renderBiDirSwitch(752, 106, 'S13a/b', secAccent, 'right')}
        <line x1="752" y1="130" x2="752" y2="164" stroke={wire} strokeWidth="1.6" />
        {renderBiDirSwitch(752, 188, 'S14a/b', secAccent, 'right')}
        <line x1="752" y1="212" x2="752" y2="226" stroke={wire} strokeWidth="1.6" />
        <circle cx="752" cy="158" r="3" fill={secAccent} />

        {/* === 5. Output Filter (C_bus -> L_CM1 -> C_X1 -> L_CM2 -> C_X2 -> v_g) === */}
        {/* C_bus */}
        <line x1="854" y1="68" x2="854" y2="138" stroke={wire} strokeWidth="1.6" />
        <line x1="844" y1="138" x2="864" y2="138" stroke={filterAccent} strokeWidth="2.2" />
        <line x1="844" y1="146" x2="864" y2="146" stroke={filterAccent} strokeWidth="2.2" />
        <line x1="854" y1="146" x2="854" y2="226" stroke={wire} strokeWidth="1.6" />
        <text x="854" y="244" textAnchor="middle" fill={textMain} fontSize="10" fontWeight="600" fontFamily="JetBrains Mono, monospace">C_bus</text>

        {/* L_CM1 */}
        <line x1="854" y1="68" x2="880" y2="68" stroke={wire} strokeWidth="1.8" />
        <line x1="854" y1="226" x2="880" y2="226" stroke={wire} strokeWidth="1.8" />
        <path d="M 880 68 C 880 56, 892 56, 892 68 C 892 56, 904 56, 904 68 C 904 56, 916 56, 916 68" fill="none" stroke={filterAccent} strokeWidth="2" />
        <line x1="882" y1="77" x2="914" y2="77" stroke={textMuted} strokeWidth="1.4" />
        <line x1="882" y1="217" x2="914" y2="217" stroke={textMuted} strokeWidth="1.4" />
        <path d="M 880 226 C 880 238, 892 238, 892 226 C 892 238, 904 238, 904 226 C 904 238, 916 238, 916 226" fill="none" stroke={filterAccent} strokeWidth="2" />
        <text x="898" y="51" textAnchor="middle" fill={filterAccent} fontSize="9.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">L_CM1</text>

        {/* C_X1 */}
        <line x1="916" y1="68" x2="958" y2="68" stroke={wire} strokeWidth="1.8" />
        <line x1="916" y1="226" x2="958" y2="226" stroke={wire} strokeWidth="1.8" />
        <line x1="934" y1="68" x2="934" y2="138" stroke={wire} strokeWidth="1.5" />
        <line x1="925" y1="138" x2="943" y2="138" stroke={filterAccent} strokeWidth="2" />
        <line x1="925" y1="146" x2="943" y2="146" stroke={filterAccent} strokeWidth="2" />
        <line x1="934" y1="146" x2="934" y2="226" stroke={wire} strokeWidth="1.5" />
        <text x="934" y="244" textAnchor="middle" fill={textMain} fontSize="10" fontWeight="600" fontFamily="JetBrains Mono, monospace">C_X1</text>

        {/* L_CM2 */}
        <path d="M 958 68 C 958 56, 970 56, 970 68 C 970 56, 982 56, 982 68 C 982 56, 994 56, 994 68" fill="none" stroke={filterAccent} strokeWidth="2" />
        <line x1="960" y1="77" x2="992" y2="77" stroke={textMuted} strokeWidth="1.4" />
        <line x1="960" y1="217" x2="992" y2="217" stroke={textMuted} strokeWidth="1.4" />
        <path d="M 958 226 C 958 238, 970 238, 970 226 C 970 238, 982 238, 982 226 C 982 238, 994 238, 994 226" fill="none" stroke={filterAccent} strokeWidth="2" />
        <text x="976" y="51" textAnchor="middle" fill={filterAccent} fontSize="9.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">L_CM2</text>

        {/* C_X2 */}
        <line x1="994" y1="68" x2="1068" y2="68" stroke={wire} strokeWidth="1.8" />
        <line x1="994" y1="226" x2="1068" y2="226" stroke={wire} strokeWidth="1.8" />
        <line x1="1014" y1="68" x2="1014" y2="138" stroke={wire} strokeWidth="1.5" />
        <line x1="1005" y1="138" x2="1023" y2="138" stroke={filterAccent} strokeWidth="2" />
        <line x1="1005" y1="146" x2="1023" y2="146" stroke={filterAccent} strokeWidth="2" />
        <line x1="1014" y1="146" x2="1014" y2="226" stroke={wire} strokeWidth="1.5" />
        <text x="1014" y="244" textAnchor="middle" fill={textMain} fontSize="10" fontWeight="600" fontFamily="JetBrains Mono, monospace">C_X2</text>

        {/* AC Grid Source v_g */}
        <line x1="1068" y1="68" x2="1068" y2="124" stroke={wire} strokeWidth="1.8" />
        <circle cx="1068" cy="147" r="22" fill={isDark ? '#0f172a' : '#ffffff'} stroke={secAccent} strokeWidth="1.8" />
        <path d="M 1056 147 Q 1062 135, 1068 147 T 1080 147" fill="none" stroke={secAccent} strokeWidth="2" />
        <text x="1068" y="184" textAnchor="middle" fill={textMain} fontSize="11" fontWeight="700" fontFamily="JetBrains Mono, monospace">v_g(t)</text>
        <line x1="1068" y1="169" x2="1068" y2="226" stroke={wire} strokeWidth="1.8" />
      </svg>
    </div>
  );
}
