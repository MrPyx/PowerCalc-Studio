import { useId, useState } from 'react';
import type {
  InductorDesignInput,
  InductorDesignResult,
} from '../../engine/magneticsDesigner';

interface WindingWindowSvgProps {
  input: InductorDesignInput;
  result: InductorDesignResult;
}

const MAX_INDIVIDUAL_TURNS_PER_LAYER = 80;
const MAX_INDIVIDUAL_LAYERS = 24;

function conductorPalette(material: InductorDesignInput['winding']['material']) {
  if (material === 'aluminum') {
    return {
      label: '铝线',
      fill: '#94a3b8',
      fillAlt: '#cbd5e1',
      stroke: '#475569',
      enamel: '#64748b',
    };
  }
  if (material === 'cca') {
    return {
      label: '铜包铝',
      fill: '#cbd5e1',
      fillAlt: '#e2e8f0',
      stroke: '#c2410c',
      enamel: '#ea580c',
    };
  }
  return {
    label: '铜线',
    fill: '#f59e0b',
    fillAlt: '#d97706',
    stroke: '#92400e',
    enamel: '#b45309',
  };
}

export function WindingWindowSvg({ input, result }: WindingWindowSvgProps) {
  const uid = useId().replace(/:/g, '');
  const [hoveredLayer, setHoveredLayer] = useState<number | null>(null);

  const { winding, bobbin } = input;
  const palette = conductorPalette(winding.material);
  const parallelLayout = winding.parallelLayout ?? 'width';
  const flatOrientation = winding.flatOrientation ?? 'flatwise';
  const flatIns_mm = Math.max(0, winding.flatInsulation_mm ?? 0.1);

  const coreWinW = Math.max(0.5, result.coreWindowWidth_mm);
  const coreWinH = Math.max(0.5, result.coreWindowHeight_mm);
  const usableW = Math.max(0, result.usableWindowWidth_mm);
  const usableH = Math.max(0, result.usableWindowHeight_mm);
  const marginSide = Math.max(0, bobbin.marginSide_mm);
  const bobbinWall = Math.max(0, bobbin.bobbinWall_mm);
  const tape = Math.max(0, bobbin.interLayerTape_mm);
  const clearance = Math.max(0, bobbin.outerClearance_mm);

  // Total physical span including any overflow (clamped so severe overflow stays legible)
  const clampedUsedW = Math.min(result.usedWidth_mm, coreWinW * 1.45);
  const clampedUsedH = Math.min(result.usedHeight_mm, coreWinH * 1.45);
  const maxSpanW_mm = Math.max(coreWinW, marginSide + clampedUsedW + marginSide * 0.4);
  const maxSpanH_mm = Math.max(coreWinH, bobbinWall + clampedUsedH + clearance * 0.3);

  // SVG layout box
  const svgW = 540;
  const svgH = 266;
  const coreYokeW = 18;
  const topCoreH = 16;
  const centerLegH = 28;
  const padLeft = 24 + coreYokeW;
  const padRight = 104 + coreYokeW;
  const padTop = 34 + topCoreH;
  const padBottom = 22 + centerLegH;

  const availPxW = svgW - padLeft - padRight;
  const availPxH = svgH - padTop - padBottom;

  // Keep true 1:1 mm aspect ratio whenever reasonable; gently damp extreme ratios
  const rawScaleX = availPxW / maxSpanW_mm;
  const rawScaleY = availPxH / maxSpanH_mm;
  const ratio = rawScaleX / Math.max(1e-6, rawScaleY);
  let scaleX: number;
  let scaleY: number;
  if (ratio > 2.4) {
    scaleY = rawScaleY;
    scaleX = Math.min(rawScaleX, scaleY * 2.4);
  } else if (ratio < 1 / 2.4) {
    scaleX = rawScaleX;
    scaleY = Math.min(rawScaleY, scaleX * 2.4);
  } else {
    const uniform = Math.min(rawScaleX, rawScaleY);
    scaleX = uniform;
    scaleY = uniform;
  }

  const coreWinPxW = coreWinW * scaleX;
  const coreWinPxH = coreWinH * scaleY;
  const spanPxW = maxSpanW_mm * scaleX;
  const spanPxH = maxSpanH_mm * scaleY;

  // Center the drawing horizontally and anchor bottom of core window above center leg
  const winX = padLeft + Math.max(0, (availPxW - spanPxW) / 2);
  const winBottomY = svgH - padBottom - Math.max(0, (availPxH - spanPxH) / 2);
  const winTopY = winBottomY - coreWinPxH;

  // Usable window box in SVG pixels
  const usableX = winX + marginSide * scaleX;
  const usablePxW = usableW * scaleX;
  const usableBottomY = winBottomY - bobbinWall * scaleY;
  const usablePxH = usableH * scaleY;
  const usableTopY = usableBottomY - usablePxH;

  const usableStroke =
    !result.fits
      ? '#f43f5e'
      : result.fitStatus === 'tight'
        ? '#f59e0b'
        : '#06b6d4';

  const statusInfo = (() => {
    if (!result.widthFits && !result.heightFits) {
      return {
        label: '宽高均超限',
        badgeCls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
      };
    }
    if (!result.widthFits) {
      return {
        label: `幅宽超限 (单层上限 ${result.maxTurnsPerLayer} 匝)`,
        badgeCls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
      };
    }
    if (!result.heightFits) {
      return {
        label: `高度超限 (上限 ${result.maxLayersFit} 层)`,
        badgeCls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
      };
    }
    if (result.fitStatus === 'tight') {
      return {
        label: '偏紧可绕',
        badgeCls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
      };
    }
    return {
      label: '绕制状态正常',
      badgeCls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    };
  })();

  const drawIndividual =
    result.turnsPerFullLayer <= MAX_INDIVIDUAL_TURNS_PER_LAYER &&
    result.layers <= MAX_INDIVIDUAL_LAYERS &&
    result.parallel <= 8;

  const coreLegText =
    result.effectiveCenterLegShape === 'round'
      ? `中柱 Ø${result.effectiveCenterLegA_mm.toFixed(1)} mm`
      : `中柱 ${result.effectiveCenterLegA_mm.toFixed(1)}×${result.effectiveCenterLegB_mm.toFixed(1)} mm`;

  const hasAirGap = !result.needsMoreTurnsForL && result.requiredGap_mm > 0.005;
  const activeLayerDetail =
    hoveredLayer !== null
      ? result.layerDetails.find((l) => l.layerIndex === hoveredLayer) ?? null
      : null;

  const strandW_mm = result.singleStrandOuterWidth_mm;
  const strandH_mm = result.singleStrandOuterHeight_mm;
  const pitchW_mm = result.turnPitchWidth_mm;
  const layerH_mm = result.layerThickness_mm;

  const wireTag =
    winding.type === 'flat'
      ? `扁线 ${winding.flatWidth_mm}×${winding.flatThickness_mm}mm · ${
          flatOrientation === 'edgewise' ? '立绕' : '平绕'
        }`
      : `利兹线 Ø${strandW_mm.toFixed(2)}mm`;

  const parallelTag =
    result.parallel > 1
      ? `×${result.parallel}并(${parallelLayout === 'width' ? '并排' : '叠绕'})`
      : null;

  const hatchCoreId = `core-hatch-${uid}`;
  const hatchClearId = `clear-hatch-${uid}`;
  const hatchOverId = `over-hatch-${uid}`;

  // Visual max clamping for overflowing turns so SVG never explodes
  const maxDrawX_mm = coreWinW * 1.45;
  const maxDrawY_mm = coreWinH * 1.45;

  return (
    <div className="rounded-lg border border-slate-200/90 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/60">
      {/* Header Strip */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            绕组窗口剖面示意图
          </span>
          <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {wireTag}
            {parallelTag ? ` ${parallelTag}` : ''}
          </span>
          <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
            {result.turns}T / {result.layers}L
          </span>
        </div>
        <span
          className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${statusInfo.badgeCls}`}
        >
          {statusInfo.label}
        </span>
      </div>

      {/* Main Proportional SVG Diagram */}
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="w-full select-none overflow-visible"
        role="img"
        aria-label="绕组窗口剖面绕线示意图"
        onMouseLeave={() => setHoveredLayer(null)}
      >
        <defs>
          <pattern
            id={hatchCoreId}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="6" height="6" className="fill-slate-600/85 dark:fill-slate-700/90" />
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="6"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="1.5"
            />
          </pattern>
          <pattern
            id={hatchClearId}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(-45)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="6"
              stroke="rgba(148,163,184,0.32)"
              strokeWidth="1.2"
            />
          </pattern>
          <pattern
            id={hatchOverId}
            width="5"
            height="5"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="5" height="5" fill="rgba(244,63,94,0.22)" />
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="5"
              stroke="rgba(244,63,94,0.55)"
              strokeWidth="1.2"
            />
          </pattern>
        </defs>

        {/* Window Interior Background */}
        <rect
          x={winX}
          y={winTopY}
          width={coreWinPxW}
          height={coreWinPxH}
          className="fill-white dark:fill-[#0b1322]"
        />

        {/* Core Frame: Top Outer Leg, Left & Right Yokes, Bottom Center Leg */}
        {/* Top Outer Leg */}
        <rect
          x={winX - coreYokeW}
          y={winTopY - topCoreH}
          width={coreWinPxW + 2 * coreYokeW}
          height={topCoreH}
          rx={2}
          fill={`url(#${hatchCoreId})`}
          className="stroke-slate-700 dark:stroke-slate-500"
          strokeWidth={1}
        />
        {/* Left Yoke */}
        <rect
          x={winX - coreYokeW}
          y={winTopY}
          width={coreYokeW}
          height={coreWinPxH}
          fill={`url(#${hatchCoreId})`}
          className="stroke-slate-700 dark:stroke-slate-500"
          strokeWidth={1}
        />
        {/* Right Yoke */}
        <rect
          x={winX + coreWinPxW}
          y={winTopY}
          width={coreYokeW}
          height={coreWinPxH}
          fill={`url(#${hatchCoreId})`}
          className="stroke-slate-700 dark:stroke-slate-500"
          strokeWidth={1}
        />

        {/* Bottom Center Leg (split with subtle air-gap indicator when gapped) */}
        {hasAirGap ? (
          <>
            {(() => {
              const gapVisualW = Math.max(6, Math.min(20, result.requiredGap_mm * 5));
              const totalLegW = coreWinPxW + 2 * coreYokeW;
              const leftSegW = (totalLegW - gapVisualW) / 2;
              const gapX = winX - coreYokeW + leftSegW;
              return (
                <>
                  <rect
                    x={winX - coreYokeW}
                    y={winBottomY}
                    width={leftSegW}
                    height={centerLegH}
                    rx={2}
                    fill={`url(#${hatchCoreId})`}
                    className="stroke-slate-700 dark:stroke-slate-500"
                    strokeWidth={1}
                  />
                  <rect
                    x={gapX + gapVisualW}
                    y={winBottomY}
                    width={leftSegW}
                    height={centerLegH}
                    rx={2}
                    fill={`url(#${hatchCoreId})`}
                    className="stroke-slate-700 dark:stroke-slate-500"
                    strokeWidth={1}
                  />
                  <rect
                    x={gapX}
                    y={winBottomY + 1}
                    width={gapVisualW}
                    height={centerLegH - 2}
                    fill="rgba(139,92,246,0.18)"
                    stroke="#8b5cf6"
                    strokeWidth={1}
                    strokeDasharray="2 2"
                  />
                </>
              );
            })()}
          </>
        ) : (
          <rect
            x={winX - coreYokeW}
            y={winBottomY}
            width={coreWinPxW + 2 * coreYokeW}
            height={centerLegH}
            rx={2}
            fill={`url(#${hatchCoreId})`}
            className="stroke-slate-700 dark:stroke-slate-500"
            strokeWidth={1}
          />
        )}

        {/* Center Leg & Air Gap Labels */}
        <text
          x={winX + coreWinPxW / 2}
          y={winBottomY + centerLegH + 14}
          textAnchor="middle"
          fontSize={9.5}
          fontFamily="monospace"
          className="fill-slate-600 dark:fill-slate-300"
        >
          {coreLegText}
          {hasAirGap ? ` · 气隙 l_g ≈ ${result.requiredGap_mm.toFixed(2)} mm` : ''}
        </text>
        <text
          x={winX + coreWinPxW / 2}
          y={winTopY - topCoreH / 2 + 3}
          textAnchor="middle"
          fontSize={8.5}
          fontWeight={600}
          fill="#e2e8f0"
        >
          磁芯外柱 / 窗口顶面
        </text>

        {/* Outer Clearance Zone at Top of Window */}
        {clearance > 0 ? (
          <rect
            x={winX}
            y={winTopY}
            width={coreWinPxW}
            height={Math.min(coreWinPxH, clearance * scaleY)}
            fill={`url(#${hatchClearId})`}
          />
        ) : null}

        {/* Bobbin U-Frame (Barrel + Side Flanges / Margin) */}
        {bobbinWall > 0 ? (
          <rect
            x={winX}
            y={winBottomY - Math.min(coreWinPxH, bobbinWall * scaleY)}
            width={coreWinPxW}
            height={Math.min(coreWinPxH, bobbinWall * scaleY)}
            fill="rgba(148,163,184,0.34)"
            stroke="rgba(100,116,139,0.65)"
            strokeWidth={0.8}
          />
        ) : null}
        {marginSide > 0 ? (
          <>
            <rect
              x={winX}
              y={winTopY}
              width={Math.min(coreWinPxW / 2, marginSide * scaleX)}
              height={coreWinPxH}
              fill="rgba(148,163,184,0.28)"
              stroke="rgba(100,116,139,0.55)"
              strokeWidth={0.7}
            />
            <rect
              x={winX + coreWinPxW - Math.min(coreWinPxW / 2, marginSide * scaleX)}
              y={winTopY}
              width={Math.min(coreWinPxW / 2, marginSide * scaleX)}
              height={coreWinPxH}
              fill="rgba(148,163,184,0.28)"
              stroke="rgba(100,116,139,0.55)"
              strokeWidth={0.7}
            />
          </>
        ) : null}

        {/* Usable Winding Area Dashed Boundary */}
        {usablePxW > 0 && usablePxH > 0 ? (
          <rect
            x={usableX}
            y={usableTopY}
            width={usablePxW}
            height={usablePxH}
            fill="none"
            stroke={usableStroke}
            strokeWidth={1.25}
            strokeDasharray="4 2.5"
          />
        ) : null}

        {/* Layers & Conductors */}
        {result.layerDetails.map((layer, k) => {
          const yBottom_mm = k * (layerH_mm + tape);
          const yTop_mm = yBottom_mm + layerH_mm;
          const isLayerHovered = hoveredLayer === layer.layerIndex;
          const layerHeightOver = yTop_mm > usableH + 1e-4;
          const layerWidth_mm = layer.turns * pitchW_mm;

          // Inter-layer insulation tape strip below layer k (for k >= 1)
          const tapeTopY = usableBottomY - yBottom_mm * scaleY;
          const tapePxH = Math.max(1.4, tape * scaleY);
          const tapeDrawW = Math.min(
            Math.max(usablePxW, Math.min(layerWidth_mm, maxDrawX_mm) * scaleX),
            maxDrawX_mm * scaleX,
          );

          // Clamp rendering if layer extends far beyond window
          const layerVisible = yBottom_mm < maxDrawY_mm;
          const layerRectY = usableBottomY - Math.min(yTop_mm, maxDrawY_mm) * scaleY;
          const layerRectH = Math.max(
            1.5,
            (Math.min(yTop_mm, maxDrawY_mm) - yBottom_mm) * scaleY,
          );

          return (
            <g
              key={layer.layerIndex}
              onMouseEnter={() => setHoveredLayer(layer.layerIndex)}
              className="cursor-pointer"
            >
              {/* Inter-layer Tape */}
              {k > 0 && tape > 0 && yBottom_mm <= maxDrawY_mm ? (
                <rect
                  x={usableX}
                  y={tapeTopY}
                  width={Math.max(0, tapeDrawW)}
                  height={tapePxH}
                  fill="rgba(245,158,11,0.55)"
                />
              ) : null}

              {/* Subtle layer hover highlight */}
              {isLayerHovered && layerVisible ? (
                <rect
                  x={usableX - 2}
                  y={layerRectY - 1}
                  width={Math.min(layerWidth_mm, maxDrawX_mm) * scaleX + 4}
                  height={layerRectH + 2}
                  rx={2}
                  fill="rgba(6,182,212,0.12)"
                  stroke="#06b6d4"
                  strokeWidth={1}
                />
              ) : null}

              {/* Conductors */}
              {layerVisible ? (
                drawIndividual ? (
                  Array.from({ length: layer.turns }, (_, tIdx) => {
                    const xLeft_mm = tIdx * pitchW_mm;
                    if (xLeft_mm >= maxDrawX_mm) return null;
                    const turnWidthOver = xLeft_mm + pitchW_mm > usableW + 1e-4;
                    const isOver = turnWidthOver || layerHeightOver;

                    return (
                      <g key={tIdx}>
                        {Array.from({ length: result.parallel }, (_, sIdx) => {
                          const sx_mm =
                            xLeft_mm +
                            (parallelLayout === 'width' ? sIdx * strandW_mm : 0);
                          const sy_mm =
                            yBottom_mm +
                            (parallelLayout === 'height' ? sIdx * strandH_mm : 0);
                          if (sx_mm >= maxDrawX_mm || sy_mm >= maxDrawY_mm) return null;

                          const drawW_mm = Math.min(strandW_mm, maxDrawX_mm - sx_mm);
                          const drawH_mm = Math.min(strandH_mm, maxDrawY_mm - sy_mm);
                          const rxPx = usableX + sx_mm * scaleX;
                          const ryPx = usableBottomY - (sy_mm + drawH_mm) * scaleY;
                          const rwPx = Math.max(1.2, drawW_mm * scaleX);
                          const rhPx = Math.max(1.2, drawH_mm * scaleY);

                          const baseFill = isOver
                            ? '#fb7185'
                            : k % 2 === 0
                              ? palette.fill
                              : palette.fillAlt;
                          const baseStroke = isOver ? '#be123c' : palette.stroke;
                          const enamelColor = isOver ? '#f43f5e' : palette.enamel;

                          if (winding.type === 'flat') {
                            const insPxX = Math.min(rwPx * 0.2, (flatIns_mm / 2) * scaleX);
                            const insPxY = Math.min(rhPx * 0.2, (flatIns_mm / 2) * scaleY);
                            const corner = Math.min(2.2, rwPx * 0.2, rhPx * 0.2);
                            return (
                              <g key={sIdx}>
                                {/* Enamel / insulation jacket */}
                                <rect
                                  x={rxPx + 0.3}
                                  y={ryPx + 0.3}
                                  width={Math.max(0.8, rwPx - 0.6)}
                                  height={Math.max(0.8, rhPx - 0.6)}
                                  rx={corner}
                                  fill={enamelColor}
                                  opacity={isOver ? 0.92 : 0.88}
                                />
                                {/* Bare conductor cross-section */}
                                {rwPx - 2 * insPxX > 1.5 && rhPx - 2 * insPxY > 1.5 ? (
                                  <rect
                                    x={rxPx + insPxX + 0.4}
                                    y={ryPx + insPxY + 0.4}
                                    width={Math.max(0.6, rwPx - 2 * insPxX - 0.8)}
                                    height={Math.max(0.6, rhPx - 2 * insPxY - 0.8)}
                                    rx={Math.max(0.5, corner * 0.6)}
                                    fill={baseFill}
                                    stroke={baseStroke}
                                    strokeWidth={0.45}
                                  />
                                ) : null}
                              </g>
                            );
                          }

                          // Litz / round wire cross-section
                          const cx = rxPx + rwPx / 2;
                          const cy = ryPx + rhPx / 2;
                          const rPx = Math.max(1.1, Math.min(rwPx, rhPx) / 2 - 0.35);
                          const showStrands = rPx >= 5.2;
                          const strandR = rPx * 0.22;
                          const ringR = rPx * 0.48;

                          return (
                            <g key={sIdx}>
                              <circle
                                cx={cx}
                                cy={cy}
                                r={rPx}
                                fill={isOver ? 'rgba(244,63,94,0.28)' : 'rgba(245,158,11,0.18)'}
                                stroke={enamelColor}
                                strokeWidth={Math.min(1.4, Math.max(0.6, rPx * 0.16))}
                              />
                              {showStrands ? (
                                <>
                                  <circle cx={cx} cy={cy} r={strandR} fill={baseFill} />
                                  {[0, 1, 2, 3, 4, 5].map((angIdx) => {
                                    const ang = (angIdx * Math.PI) / 3;
                                    return (
                                      <circle
                                        key={angIdx}
                                        cx={cx + ringR * Math.cos(ang)}
                                        cy={cy + ringR * Math.sin(ang)}
                                        r={strandR}
                                        fill={baseFill}
                                      />
                                    );
                                  })}
                                </>
                              ) : (
                                <circle
                                  cx={cx}
                                  cy={cy}
                                  r={Math.max(0.7, rPx * 0.72)}
                                  fill={baseFill}
                                />
                              )}
                            </g>
                          );
                        })}
                      </g>
                    );
                  })
                ) : (
                  /* High-turn-count grouped block rendering */
                  (() => {
                    const fitW_mm = Math.min(layerWidth_mm, usableW);
                    const overW_mm = Math.max(
                      0,
                      Math.min(layerWidth_mm, maxDrawX_mm) - usableW,
                    );
                    return (
                      <g>
                        {fitW_mm > 0 ? (
                          <rect
                            x={usableX}
                            y={layerRectY}
                            width={fitW_mm * scaleX}
                            height={layerRectH}
                            rx={1.5}
                            fill={
                              layerHeightOver
                                ? `url(#${hatchOverId})`
                                : k % 2 === 0
                                  ? palette.fill
                                  : palette.fillAlt
                            }
                            stroke={layerHeightOver ? '#e11d48' : palette.stroke}
                            strokeWidth={0.8}
                            opacity={0.9}
                          />
                        ) : null}
                        {overW_mm > 0 ? (
                          <rect
                            x={usableX + usablePxW}
                            y={layerRectY}
                            width={overW_mm * scaleX}
                            height={layerRectH}
                            rx={1.5}
                            fill={`url(#${hatchOverId})`}
                            stroke="#e11d48"
                            strokeWidth={0.9}
                          />
                        ) : null}
                      </g>
                    );
                  })()
                )
              ) : null}

              {/* Layer label on right side (shown if spaced enough or hovered) */}
              {layerVisible &&
              (result.layers <= 8 ||
                k === 0 ||
                k === result.layers - 1 ||
                isLayerHovered) ? (
                <text
                  x={winX + coreWinPxW + coreYokeW + 6}
                  y={layerRectY + layerRectH / 2 + 3}
                  fontSize={8.5}
                  fontFamily="monospace"
                  fontWeight={isLayerHovered ? 700 : 500}
                  fill={
                    layerHeightOver || layerWidth_mm > usableW + 1e-4
                      ? '#e11d48'
                      : isLayerHovered
                        ? '#06b6d4'
                        : undefined
                  }
                  className={
                    layerHeightOver || layerWidth_mm > usableW + 1e-4 || isLayerHovered
                      ? ''
                      : 'fill-slate-500 dark:fill-slate-400'
                  }
                >
                  L{layer.layerIndex}({layer.turns}T)
                </text>
              ) : null}
            </g>
          );
        })}

        {/* Top Horizontal Dimension Line: Usable Width & Raw Window Width */}
        {(() => {
          const dimY = winTopY - topCoreH - 12;
          return (
            <g>
              {/* Raw core window tick lines */}
              <line
                x1={winX}
                y1={dimY - 4}
                x2={winX}
                y2={winTopY - topCoreH - 2}
                className="stroke-slate-400 dark:stroke-slate-500"
                strokeWidth={0.9}
              />
              <line
                x1={winX + coreWinPxW}
                y1={dimY - 4}
                x2={winX + coreWinPxW}
                y2={winTopY - topCoreH - 2}
                className="stroke-slate-400 dark:stroke-slate-500"
                strokeWidth={0.9}
              />
              <line
                x1={winX}
                y1={dimY}
                x2={winX + coreWinPxW}
                y2={dimY}
                className="stroke-slate-400 dark:stroke-slate-500"
                strokeWidth={1}
              />
              <text
                x={winX + coreWinPxW / 2}
                y={dimY - 5}
                textAnchor="middle"
                fontSize={9}
                fontFamily="monospace"
                className="fill-slate-600 dark:fill-slate-300"
              >
                窗宽 {coreWinW.toFixed(1)}mm（可用 {usableW.toFixed(1)}mm）
              </text>
            </g>
          );
        })()}

        {/* Right Vertical Dimension Line: Window Height & Usable Height */}
        {(() => {
          const dimX = winX + coreWinPxW + coreYokeW + 52;
          return (
            <g>
              <line
                x1={dimX - 4}
                y1={winTopY}
                x2={dimX + 4}
                y2={winTopY}
                className="stroke-slate-400 dark:stroke-slate-500"
                strokeWidth={0.9}
              />
              <line
                x1={dimX - 4}
                y1={winBottomY}
                x2={dimX + 4}
                y2={winBottomY}
                className="stroke-slate-400 dark:stroke-slate-500"
                strokeWidth={0.9}
              />
              <line
                x1={dimX}
                y1={winTopY}
                x2={dimX}
                y2={winBottomY}
                className="stroke-slate-400 dark:stroke-slate-500"
                strokeWidth={1}
              />
              {/* Usable height highlight segment */}
              {usablePxH > 0 ? (
                <line
                  x1={dimX}
                  y1={usableTopY}
                  x2={dimX}
                  y2={usableBottomY}
                  stroke={usableStroke}
                  strokeWidth={2.2}
                />
              ) : null}
              <text
                x={dimX + 6}
                y={(winTopY + winBottomY) / 2 - 4}
                fontSize={8.5}
                fontFamily="monospace"
                className="fill-slate-600 dark:fill-slate-300"
              >
                高 {coreWinH.toFixed(1)}
              </text>
              <text
                x={dimX + 6}
                y={(winTopY + winBottomY) / 2 + 8}
                fontSize={8.5}
                fontFamily="monospace"
                fill={usableStroke}
              >
                用 {usableH.toFixed(1)}
              </text>
            </g>
          );
        })()}
      </svg>

      {/* Interactive Layer Inspection / Legend Footer */}
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2 text-[10px] dark:border-slate-800">
        {activeLayerDetail ? (
          <div className="font-mono font-semibold text-cyan-700 dark:text-cyan-300">
            第 {activeLayerDetail.layerIndex} 层 · {activeLayerDetail.turns} 匝 · 径向偏置{' '}
            {activeLayerDetail.radialOffset_mm.toFixed(2)} mm · MLT{' '}
            {activeLayerDetail.mlt_mm.toFixed(1)} mm · 线长{' '}
            {activeLayerDetail.length_m.toFixed(4)} m
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-slate-600" />
              磁芯
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-slate-400/60" />
              骨架/边距
            </span>
            {tape > 0 && result.layers > 1 ? (
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-amber-500/70" />
                层间胶带
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1">
              <span
                className="h-2 w-2 rounded-sm"
                style={{ backgroundColor: palette.fill }}
              />
              {palette.label}
            </span>
            {!result.fits ? (
              <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
                <span className="h-2 w-2 rounded-sm bg-rose-500" />
                超限绕组
              </span>
            ) : null}
          </div>
        )}
        <span className="font-mono text-slate-400 dark:text-slate-500">
          悬停层查看明细 · Ku {(result.copperFillFactor_Ku * 100).toFixed(1)}%
        </span>
      </div>
    </div>
  );
}
