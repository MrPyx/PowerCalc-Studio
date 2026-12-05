import type * as echarts from 'echarts';
import type {
  CycloconverterResult,
  HighFreqWaveformResult,
  LoadSweepPoint,
} from './engine';

const LOSS_COLORS = [
  '#22d3ee', // 原边 MOS 导通
  '#0284c7', // 原边 MOS 开关
  '#34d399', // 副边对顶 MOS 导通 (2x Rds)
  '#fbbf24', // 副边死区体二极管
  '#f97316', // 副边 MOS 开关
  '#38bdf8', // 栅极驱动损耗 (12 管)
  '#a78bfa', // 谐振腔/绕组 ESR
  '#fb7185', // 磁性元件铁损
];

export function buildLineCycleOption(
  result: CycloconverterResult,
  isDark: boolean,
  thetaDeg: number,
): echarts.EChartsCoreOption {
  const textColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
  const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

  if (!result.valid || result.slices.length === 0) {
    return {
      title: {
        text: '暂无有效工频波形数据',
        left: 'center',
        top: 'middle',
        textStyle: { color: textColor, fontSize: 13 },
      },
    };
  }

  const vGridData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number(s.vGrid_V.toFixed(2))]);
  const iGridData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number(s.iGridActual_A.toFixed(2))]);
  const iGridTargetData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number(s.iGrid_A.toFixed(2))]);
  const iLrPkData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number(s.iLrPeak_A.toFixed(2))]);
  const pOutData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number((s.pActual_W / 1000).toFixed(3))]);
  const phiData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number(s.phiDeg.toFixed(2))]);

  const hardMarkAreas = result.anyHardIntervals.map((iv) => [
    {
      xAxis: iv.startDeg,
      itemStyle: {
        color: isDark ? 'rgba(244, 63, 94, 0.16)' : 'rgba(244, 63, 94, 0.12)',
      },
    },
    { xAxis: iv.endDeg },
  ]);

  const distortionMarkAreas = result.distortionIntervals.map((iv) => [
    {
      xAxis: iv.startDeg,
      itemStyle: {
        color: isDark ? 'rgba(245, 158, 11, 0.24)' : 'rgba(245, 158, 11, 0.20)',
      },
    },
    { xAxis: iv.endDeg },
  ]);

  return {
    animation: false,
    tooltip: {
      trigger: 'axis',
      backgroundColor: tooltipBg,
      borderColor: isDark ? '#334155' : '#cbd5e1',
      textStyle: {
        color: isDark ? '#e2e8f0' : '#0f172a',
        fontSize: 11,
        fontFamily: 'JetBrains Mono, monospace',
      },
      formatter: (
        items: echarts.TooltipComponentFormatterCallbackParams,
      ) => {
        const first = Array.isArray(items) ? items[0] : items;
        if (!first) return '';
        const sl = result.slices[first.dataIndex];
        if (!sl) return '';
        const zvsStr =
          sl.priZvs && sl.secZvs
            ? '<span style="color:#34d399">原/副边全 ZVS</span>'
            : `<span style="color:#fb7185">硬开关 (${!sl.priZvs ? '原边' : ''}${!sl.priZvs && !sl.secZvs ? '+' : ''}${!sl.secZvs ? '副边' : ''})</span>`;
        const limStr = sl.powerLimited
          ? '<br/><span style="color:#fbbf24">⚠ 功率超限 (|sin φ| > 1)</span>'
          : '';
        const lines = [
          `<b>工频相位 θ = ${sl.thetaDeg.toFixed(1)}°</b> · ${zvsStr}${limStr}`,
          `v_g(θ): <b>${sl.vGrid_V.toFixed(1)} V</b>`,
          `i_g(θ): <b>${sl.iGrid_A.toFixed(2)} A</b>`,
          `p_o(θ): <b>${(sl.pActual_W / 1000).toFixed(2)} kW</b> (${sl.pActual_W.toFixed(0)} W)`,
          `i_Lr,pk(θ): <b>${sl.iLrPeak_A.toFixed(2)} A</b> (RMS ${sl.iLrRms_A.toFixed(2)} A)`,
          `外移相角 φ(θ): <b>${sl.phiDeg.toFixed(1)}°</b>`,
        ];
        if (result.isDynamicTracking) {
          lines.push(
            `动态控制 (块 #${sl.blockIndex + 1}): <b>f_s=${sl.fSw_kHz.toFixed(1)} kHz</b> · <b>α_p=${sl.alphaPri_deg.toFixed(0)}°</b> · <b>α_s=${sl.alphaSec_deg.toFixed(0)}°</b>`,
          );
          lines.push(
            `瞬时效率 η(θ): <b>${sl.instEfficiency_pct.toFixed(2)}%</b> (损耗 ${sl.instLoss_W.toFixed(1)} W)`,
          );
        }
        return lines.join('<br/>');
      },
    },
    legend: {
      top: 0,
      type: 'scroll',
      textStyle: { color: textColor, fontSize: 11 },
    },
    grid: {
      left: 140,
      right: 136,
      top: 48,
      bottom: 34,
    },
    xAxis: {
      type: 'value',
      name: '工频相位 θ (°)',
      nameLocation: 'middle',
      nameGap: 22,
      min: 0,
      max: 180,
      interval: 30,
      nameTextStyle: { color: textColor, fontSize: 11 },
      axisLabel: {
        color: textColor,
        fontSize: 11,
        fontFamily: 'JetBrains Mono, monospace',
        formatter: '{value}°',
      },
      splitLine: { lineStyle: { color: gridColor } },
    },
    yAxis: [
      {
        type: 'value',
        name: '电流 (A)',
        position: 'left',
        nameTextStyle: { color: textColor, fontSize: 11, align: 'left', padding: [0, 0, 0, 4] },
        axisLabel: { color: textColor, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
        splitLine: { lineStyle: { color: gridColor } },
      },
      {
        type: 'value',
        name: '电网电压 (V)',
        position: 'right',
        nameTextStyle: { color: '#38bdf8', fontSize: 11, align: 'right', padding: [0, 4, 0, 0] },
        axisLabel: { color: '#38bdf8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
        splitLine: { show: false },
      },
      {
        type: 'value',
        name: '外移相角 φ (°)',
        position: 'right',
        offset: 60,
        min: -95,
        max: 95,
        nameTextStyle: { color: '#a78bfa', fontSize: 11, align: 'left', padding: [0, 0, 0, 4] },
        axisLabel: {
          color: '#a78bfa',
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: '{value}°',
        },
        splitLine: { show: false },
      },
      {
        type: 'value',
        name: '输出功率 (kW)',
        position: 'left',
        offset: 56,
        nameTextStyle: { color: '#f97316', fontSize: 11, align: 'right', padding: [0, 4, 0, 0] },
        axisLine: { show: true, lineStyle: { color: '#f97316' } },
        axisLabel: {
          color: '#f97316',
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
        },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: '电网电压 v_g(θ)',
        type: 'line',
        yAxisIndex: 1,
        showSymbol: false,
        lineStyle: { width: 2, color: '#38bdf8' },
        itemStyle: { color: '#38bdf8' },
        data: vGridData,
        markArea: {
          silent: true,
          data: [...hardMarkAreas, ...distortionMarkAreas],
        },
        markLine: {
          silent: true,
          symbol: ['none', 'none'],
          lineStyle: {
            color: '#f43f5e',
            width: 2,
            type: 'dashed',
          },
          label: {
            formatter: `显微镜 θ=${thetaDeg.toFixed(0)}°`,
            color: '#f43f5e',
            fontSize: 10,
            fontFamily: 'JetBrains Mono, monospace',
            position: 'insideEndTop',
          },
          data: [{ xAxis: thetaDeg }],
        },
      },
      {
        name: result.hasPowerLimitViolation ? '实际并网电流 i_g(θ) [限幅平顶]' : '并网电流 i_g(θ)',
        type: 'line',
        yAxisIndex: 0,
        showSymbol: false,
        lineStyle: { width: 2.2, color: '#34d399' },
        itemStyle: { color: '#34d399' },
        data: iGridData,
      },
      ...(result.hasPowerLimitViolation
        ? [
            {
              name: '目标正弦电流 i_g,ref(θ)',
              type: 'line' as const,
              yAxisIndex: 0,
              showSymbol: false,
              lineStyle: { width: 1.4, type: 'dotted' as const, color: '#94a3b8' },
              itemStyle: { color: '#94a3b8' },
              data: iGridTargetData,
            },
          ]
        : []),
      {
        name: '谐振电流包络 i_Lr,pk(θ)',
        type: 'line',
        yAxisIndex: 0,
        showSymbol: false,
        lineStyle: { width: 2, color: '#fbbf24' },
        itemStyle: { color: '#fbbf24' },
        areaStyle: {
          color: isDark ? 'rgba(251, 191, 36, 0.10)' : 'rgba(245, 158, 11, 0.12)',
        },
        data: iLrPkData,
      },
      {
        name: '输出功率 p_o(θ)',
        type: 'line',
        yAxisIndex: 3,
        showSymbol: false,
        lineStyle: { width: 2, color: '#f97316' },
        itemStyle: { color: '#f97316' },
        data: pOutData,
      },
      {
        name: '外移相角 φ(θ)',
        type: 'line',
        yAxisIndex: 2,
        showSymbol: false,
        lineStyle: { width: 1.8, type: 'dashed', color: '#a78bfa' },
        itemStyle: { color: '#a78bfa' },
        data: phiData,
      },
    ],
  };
}

export function buildTrackingTrajectoryOption(
  result: CycloconverterResult,
  isDark: boolean,
): echarts.EChartsCoreOption {
  const textColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
  const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

  if (!result.valid || !result.isDynamicTracking || result.slices.length === 0) {
    return {};
  }

  const fSwData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number(s.fSw_kHz.toFixed(1))]);
  const alphaPriData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number(s.alphaPri_deg.toFixed(1))]);
  const alphaSecData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number(s.alphaSec_deg.toFixed(1))]);
  const instEffData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number(s.instEfficiency_pct.toFixed(2))]);

  return {
    animation: false,
    tooltip: {
      trigger: 'axis',
      backgroundColor: tooltipBg,
      borderColor: isDark ? '#334155' : '#cbd5e1',
      textStyle: {
        color: isDark ? '#e2e8f0' : '#0f172a',
        fontSize: 11,
        fontFamily: 'JetBrains Mono, monospace',
      },
      formatter: (items: echarts.TooltipComponentFormatterCallbackParams) => {
        const first = Array.isArray(items) ? items[0] : items;
        if (!first) return '';
        const sl = result.slices[first.dataIndex];
        if (!sl) return '';
        return [
          `<b>工频相位 θ = ${sl.thetaDeg.toFixed(1)}°</b> · 更新块 #${sl.blockIndex + 1}`,
          `开关频率 f_s(θ): <b>${sl.fSw_kHz.toFixed(1)} kHz</b>`,
          `原边内移相 α_p(θ): <b>${sl.alphaPri_deg.toFixed(0)}°</b>`,
          `副边内移相 α_s(θ): <b>${sl.alphaSec_deg.toFixed(0)}°</b>`,
          `瞬时效率 η(θ): <b>${sl.instEfficiency_pct.toFixed(2)}%</b> (瞬时损耗 ${sl.instLoss_W.toFixed(1)} W)`,
        ].join('<br/>');
      },
    },
    legend: {
      top: 0,
      type: 'scroll',
      textStyle: { color: textColor, fontSize: 11 },
    },
    grid: {
      left: 56,
      right: 124,
      top: 42,
      bottom: 34,
    },
    xAxis: {
      type: 'value',
      name: '工频相位 θ (°)',
      nameLocation: 'middle',
      nameGap: 22,
      min: 0,
      max: 180,
      interval: 30,
      axisLabel: { color: textColor, fontSize: 10, formatter: '{value}°' },
      nameTextStyle: { color: textColor, fontSize: 11 },
      splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
    },
    yAxis: [
      {
        type: 'value',
        name: 'f_s (kHz)',
        axisLabel: { color: '#22d3ee', fontSize: 10 },
        nameTextStyle: { color: '#22d3ee', fontSize: 10 },
        splitLine: { lineStyle: { color: gridColor } },
      },
      {
        type: 'value',
        name: 'α_p / α_s (°)',
        position: 'right',
        min: 0,
        max: 150,
        axisLabel: { color: '#f59e0b', fontSize: 10, formatter: '{value}°' },
        nameTextStyle: { color: '#f59e0b', fontSize: 10, align: 'right', padding: [0, 4, 0, 0] },
        splitLine: { show: false },
      },
      {
        type: 'value',
        name: 'η (%)',
        position: 'right',
        offset: 58,
        min: (v: { min: number }) => Math.max(0, Math.floor((v.min - 2) / 5) * 5),
        max: 100,
        axisLabel: { color: '#34d399', fontSize: 10, formatter: '{value}%' },
        nameTextStyle: { color: '#34d399', fontSize: 10, align: 'left', padding: [0, 0, 0, 4] },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: '开关频率 f_s(θ)',
        type: 'line',
        step: 'end',
        yAxisIndex: 0,
        showSymbol: false,
        lineStyle: { width: 2.2, color: '#22d3ee' },
        itemStyle: { color: '#22d3ee' },
        data: fSwData,
      },
      {
        name: '原边内移相 α_p(θ)',
        type: 'line',
        step: 'end',
        yAxisIndex: 1,
        showSymbol: false,
        lineStyle: { width: 2, color: '#f59e0b' },
        itemStyle: { color: '#f59e0b' },
        data: alphaPriData,
      },
      {
        name: '副边内移相 α_s(θ)',
        type: 'line',
        step: 'end',
        yAxisIndex: 1,
        showSymbol: false,
        lineStyle: { width: 2, color: '#a78bfa', type: 'dashed' },
        itemStyle: { color: '#a78bfa' },
        data: alphaSecData,
      },
      {
        name: '瞬时效率 η(θ)',
        type: 'line',
        yAxisIndex: 2,
        showSymbol: false,
        smooth: true,
        lineStyle: { width: 1.8, color: '#34d399' },
        itemStyle: { color: '#34d399' },
        data: instEffData,
      },
    ],
  };
}

export function buildHfWaveformOption(
  hfWaveforms: HighFreqWaveformResult | null,
  isDark: boolean,
): echarts.EChartsCoreOption {
  const textColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
  const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

  if (!hfWaveforms) {
    return {
      title: {
        text: '暂无高频波形数据',
        left: 'center',
        top: 'middle',
        textStyle: { color: textColor, fontSize: 13 },
      },
    };
  }

  const findNearestTimeLabel = (targetUs: number): string => {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < hfWaveforms.time_us.length; i++) {
      const d = Math.abs(hfWaveforms.time_us[i] - targetUs);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return hfWaveforms.time_us[bestIdx].toFixed(2);
  };
  const priMarkLabel = findNearestTimeLabel(hfWaveforms.tPriTurnOn_us);
  const secMarkLabel = findNearestTimeLabel(hfWaveforms.tSecTurnOn_us);

  return {
    animation: false,
    tooltip: {
      trigger: 'axis',
      backgroundColor: tooltipBg,
      borderColor: isDark ? '#334155' : '#cbd5e1',
      textStyle: {
        color: isDark ? '#e2e8f0' : '#0f172a',
        fontSize: 11,
        fontFamily: 'JetBrains Mono, monospace',
      },
    },
    legend: {
      top: 0,
      type: 'scroll',
      textStyle: { color: textColor, fontSize: 11 },
    },
    grid: {
      left: 58,
      right: 58,
      top: 38,
      bottom: 34,
    },
    xAxis: {
      type: 'category',
      data: hfWaveforms.time_us.map((t) => t.toFixed(2)),
      name: '时间 t (µs)',
      nameLocation: 'middle',
      nameGap: 22,
      nameTextStyle: { color: textColor, fontSize: 11 },
      axisLabel: {
        color: textColor,
        fontSize: 10,
        fontFamily: 'JetBrains Mono, monospace',
        interval: Math.floor(hfWaveforms.time_us.length / 8),
      },
      splitLine: { show: false },
    },
    yAxis: [
      {
        type: 'value',
        name: '电压 (V)',
        position: 'left',
        nameTextStyle: { color: textColor, fontSize: 11 },
        axisLabel: { color: textColor, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
        splitLine: { lineStyle: { color: gridColor } },
      },
      {
        type: 'value',
        name: '电流 (A)',
        position: 'right',
        nameTextStyle: { color: '#fbbf24', fontSize: 11 },
        axisLabel: { color: '#fbbf24', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: "原边折算方波 v_p'(t)",
        type: 'line',
        yAxisIndex: 0,
        step: 'end',
        showSymbol: false,
        lineStyle: { width: 1.8, color: '#38bdf8' },
        itemStyle: { color: '#38bdf8' },
        data: hfWaveforms.vpRef_V,
      },
      {
        name: '副边方波 v_s(t)',
        type: 'line',
        yAxisIndex: 0,
        step: 'end',
        showSymbol: false,
        lineStyle: { width: 1.8, color: '#34d399' },
        itemStyle: { color: '#34d399' },
        data: hfWaveforms.vs_V,
      },
      {
        name: '谐振电容电压 v_Cr(t)',
        type: 'line',
        yAxisIndex: 0,
        showSymbol: false,
        lineStyle: { width: 1.8, type: 'dashed', color: '#f472b6' },
        itemStyle: { color: '#f472b6' },
        data: hfWaveforms.vCr_V,
      },
      {
        name: '谐振电感电流 i_Lr(t)',
        type: 'line',
        yAxisIndex: 1,
        showSymbol: false,
        lineStyle: { width: 2.5, color: '#fbbf24' },
        itemStyle: { color: '#fbbf24' },
        data: hfWaveforms.iLr_A,
        markLine: {
          silent: true,
          symbol: ['none', 'none'],
          lineStyle: { width: 1.4, type: 'dotted' },
          data: [
            {
              xAxis: priMarkLabel,
              lineStyle: { color: '#38bdf8' },
              label: {
                formatter: '原边开通',
                color: '#38bdf8',
                fontSize: 9.5,
                position: 'insideStartTop',
              },
            },
            {
              xAxis: secMarkLabel,
              lineStyle: { color: '#34d399' },
              label: {
                formatter: '副边开通',
                color: '#34d399',
                fontSize: 9.5,
                position: 'insideEndTop',
              },
            },
          ],
        },
      },
      {
        name: '原边电流 i_p(t)',
        type: 'line',
        yAxisIndex: 1,
        showSymbol: false,
        lineStyle: { width: 2.2, color: '#a78bfa' },
        itemStyle: { color: '#a78bfa' },
        data: hfWaveforms.iPri_A,
      },
      {
        name: '励磁电流 i_Lm(t)',
        type: 'line',
        yAxisIndex: 1,
        showSymbol: false,
        lineStyle: { width: 1.8, type: 'dashed', color: '#fb7185' },
        itemStyle: { color: '#fb7185' },
        data: hfWaveforms.iLm_A,
      },
    ],
  };
}

export function buildLossBreakdownOption(
  result: CycloconverterResult,
  isDark: boolean,
  lossChartType: 'pie' | 'bar',
  nParallelPri: number | undefined,
  nParallelSec: number | undefined,
): echarts.EChartsCoreOption {
  const textColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
  const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

  if (!result.valid) {
    return {
      title: {
        text: '暂无损耗数据',
        left: 'center',
        top: 'middle',
        textStyle: { color: textColor, fontSize: 13 },
      },
    };
  }

  const { losses } = result;
  const totalFets =
    4 * Math.max(1, Math.round(nParallelPri ?? 1)) +
    8 * Math.max(1, Math.round(nParallelSec ?? 1));
  const items = [
    { name: '原边 MOS 导通', value: Number(losses.priConduction_W.toFixed(2)) },
    { name: '原边 MOS 开关', value: Number(losses.priSwitching_W.toFixed(2)) },
    { name: '副边对顶 MOS 导通', value: Number(losses.secConduction_W.toFixed(2)) },
    { name: '副边死区体二极管', value: Number(losses.secDeadTime_W.toFixed(2)) },
    { name: '副边 MOS 开关', value: Number(losses.secSwitching_W.toFixed(2)) },
    { name: `栅极驱动 (${totalFets} 管)`, value: Number(losses.gateDriveTotal_W.toFixed(2)) },
    { name: '谐振腔/绕组 ESR', value: Number(losses.tankEsr_W.toFixed(2)) },
    { name: '磁性元件铁损', value: Number(losses.magCore_W.toFixed(2)) },
  ];

  if (lossChartType === 'pie') {
    return {
      color: LOSS_COLORS,
      tooltip: {
        trigger: 'item',
        backgroundColor: tooltipBg,
        borderColor: isDark ? '#334155' : '#cbd5e1',
        textStyle: {
          color: isDark ? '#e2e8f0' : '#0f172a',
          fontSize: 12,
          fontFamily: 'JetBrains Mono, monospace',
        },
        formatter: (
          params: echarts.TooltipComponentFormatterCallbackParams,
        ) => {
          const item = Array.isArray(params) ? params[0] : params;
          if (!item) return '';
          const val = Number(item.value);
          const pct = item.percent ?? 0;
          return `${item.name}<br/><b>${val.toFixed(2)} W</b> (${pct.toFixed(1)}%)`;
        },
      },
      legend: {
        type: 'scroll',
        orient: 'vertical',
        right: 4,
        top: 'middle',
        textStyle: { color: textColor, fontSize: 11 },
        itemWidth: 10,
        itemHeight: 10,
      },
      series: [
        {
          name: '损耗拆解',
          type: 'pie',
          radius: ['46%', '74%'],
          center: ['36%', '52%'],
          itemStyle: {
            borderRadius: 4,
            borderColor: isDark ? '#0e1726' : '#ffffff',
            borderWidth: 2,
          },
          label: { show: false },
          emphasis: {
            label: {
              show: true,
              fontSize: 12,
              fontWeight: 'bold',
              color: isDark ? '#f8fafc' : '#0f172a',
              formatter: '{b}\n{d}%',
            },
          },
          data: items,
        },
      ],
    };
  }

  return {
    color: LOSS_COLORS,
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: tooltipBg,
      borderColor: isDark ? '#334155' : '#cbd5e1',
      textStyle: {
        color: isDark ? '#e2e8f0' : '#0f172a',
        fontSize: 12,
        fontFamily: 'JetBrains Mono, monospace',
      },
    },
    grid: { left: 118, right: 24, top: 14, bottom: 28 },
    xAxis: {
      type: 'value',
      name: 'W',
      axisLabel: { color: textColor, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
      splitLine: { lineStyle: { color: gridColor } },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: items.map((i) => i.name),
      axisLabel: { color: textColor, fontSize: 11 },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 20,
        data: items.map((item, idx) => ({
          value: item.value,
          itemStyle: { color: LOSS_COLORS[idx % LOSS_COLORS.length], borderRadius: [0, 4, 4, 0] },
        })),
        label: {
          show: true,
          position: 'right',
          color: textColor,
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: '{c} W',
        },
      },
    ],
  };
}

export function buildLoadSweepOption(
  valid: boolean,
  loadSweep: LoadSweepPoint[],
  isDark: boolean,
): echarts.EChartsCoreOption {
  const textColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
  const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

  if (!valid || loadSweep.length === 0) {
    return {
      title: {
        text: '暂无负载扫描数据（功率为 0 W）',
        left: 'center',
        top: 'middle',
        textStyle: { color: textColor, fontSize: 13 },
      },
    };
  }

  const effValues = loadSweep.map((p) => p.efficiency_pct);
  const minEff = Math.max(0, Math.floor(Math.min(...effValues) - 2));

  return {
    animation: false,
    tooltip: {
      trigger: 'axis',
      backgroundColor: tooltipBg,
      borderColor: isDark ? '#334155' : '#cbd5e1',
      textStyle: {
        color: isDark ? '#e2e8f0' : '#0f172a',
        fontSize: 11,
        fontFamily: 'JetBrains Mono, monospace',
      },
      formatter: (
        items: echarts.TooltipComponentFormatterCallbackParams,
      ) => {
        const first = Array.isArray(items) ? items[0] : items;
        if (!first) return '';
        const pt = loadSweep[first.dataIndex];
        if (!pt) return '';
        return [
          `<b>负载率 ${pt.loadPct.toFixed(0)}%</b> (${Math.abs(pt.pActual_W).toFixed(0)} W)`,
          `整机效率 η: <b style="color:#22d3ee">${pt.efficiency_pct.toFixed(2)}%</b>`,
          `系统总损耗: <b>${pt.totalLoss_W.toFixed(1)} W</b>`,
          `最高结温 T_j: <b style="color:#f97316">${pt.maxTj_C.toFixed(1)}°C</b> (原边 ${pt.tjPri_C.toFixed(1)}°C / 副边 ${pt.tjSec_C.toFixed(1)}°C)`,
          `双边全 ZVS: <b style="color:#34d399">${pt.fullZvsCoverage_pct.toFixed(1)}%</b>`,
          `原边 ZVS: ${pt.priZvsCoverage_pct.toFixed(1)}% · 副边 ZVS: ${pt.secZvsCoverage_pct.toFixed(1)}%`,
        ].join('<br/>');
      },
    },
    legend: {
      top: 0,
      type: 'scroll',
      textStyle: { color: textColor, fontSize: 11 },
    },
    grid: { left: 56, right: 56, top: 36, bottom: 32 },
    xAxis: {
      type: 'category',
      data: loadSweep.map((p) => `${p.loadPct.toFixed(0)}%`),
      name: '负载率 (% 额定功率)',
      nameLocation: 'middle',
      nameGap: 20,
      nameTextStyle: { color: textColor, fontSize: 11 },
      axisLabel: { color: textColor, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' },
    },
    yAxis: [
      {
        type: 'value',
        name: '效率 η (%)',
        min: minEff,
        max: 100,
        nameTextStyle: { color: '#22d3ee', fontSize: 11 },
        axisLabel: {
          color: '#22d3ee',
          fontSize: 11,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: '{value}%',
        },
        splitLine: { lineStyle: { color: gridColor } },
      },
      {
        type: 'value',
        name: 'ZVS 覆盖率 (%)',
        min: 0,
        max: 100,
        nameTextStyle: { color: '#34d399', fontSize: 11 },
        axisLabel: {
          color: '#34d399',
          fontSize: 11,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: '{value}%',
        },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: '整机效率 η (%)',
        type: 'line',
        yAxisIndex: 0,
        smooth: true,
        symbolSize: 5,
        lineStyle: { width: 2.5, color: '#22d3ee' },
        itemStyle: { color: '#22d3ee' },
        markPoint: {
          symbolSize: 38,
          label: { fontSize: 9.5, fontFamily: 'JetBrains Mono, monospace' },
          data: [{ type: 'max', name: '峰值效率' }],
        },
        data: loadSweep.map((p) => p.efficiency_pct),
      },
      {
        name: '原边 ZVS 覆盖率',
        type: 'line',
        yAxisIndex: 1,
        showSymbol: false,
        lineStyle: { width: 1.6, type: 'dashed', color: '#38bdf8' },
        itemStyle: { color: '#38bdf8' },
        data: loadSweep.map((p) => p.priZvsCoverage_pct),
      },
      {
        name: '副边 ZVS 覆盖率',
        type: 'line',
        yAxisIndex: 1,
        showSymbol: false,
        lineStyle: { width: 1.6, type: 'dashed', color: '#fbbf24' },
        itemStyle: { color: '#fbbf24' },
        data: loadSweep.map((p) => p.secZvsCoverage_pct),
      },
      {
        name: '双边全 ZVS 覆盖率',
        type: 'line',
        yAxisIndex: 1,
        showSymbol: false,
        lineStyle: { width: 2, color: '#34d399' },
        itemStyle: { color: '#34d399' },
        areaStyle: {
          color: isDark ? 'rgba(52, 211, 153, 0.08)' : 'rgba(16, 185, 129, 0.10)',
        },
        data: loadSweep.map((p) => p.fullZvsCoverage_pct),
      },
    ],
  };
}

export function buildThermalChartOption(
  result: CycloconverterResult,
  isDark: boolean,
): echarts.EChartsCoreOption {
  const textColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
  const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

  if (!result.valid) {
    return {
      title: {
        text: '暂无有效热仿真数据',
        left: 'center',
        top: 'middle',
        textStyle: { color: textColor, fontSize: 13 },
      },
    };
  }

  const { thermal } = result;
  const getTempBarColor = (temp: number): string => {
    if (temp > 150) return '#ef4444';
    if (temp > 125) return '#f97316';
    if (temp > 105) return '#f59e0b';
    return '#10b981';
  };

  const rows = [
    {
      name: '原边全桥 Q1~Q4',
      temp: thermal.tjPri_C,
      detail: `单管芯片功耗 ${thermal.priDieLossPerFet_W.toFixed(2)} W · R_ds(T_j) ${thermal.rdsOnPriHot_mOhm.toFixed(2)} mΩ (×${thermal.priTempFactor.toFixed(2)})`,
    },
    {
      name: '副边对顶 8 管',
      temp: thermal.tjSec_C,
      detail: `单管芯片功耗 ${thermal.secDieLossPerFet_W.toFixed(2)} W · R_ds(T_j) ${thermal.rdsOnSecHot_mOhm.toFixed(2)} mΩ (×${thermal.secTempFactor.toFixed(2)})`,
    },
  ];

  const maxDataTemp = Math.max(...rows.map((r) => r.temp), 160);
  const yAxisMax = Math.ceil(Math.max(170, maxDataTemp + 15) / 10) * 10;

  const markLines: NonNullable<echarts.MarkLineComponentOption['data']> = [
    {
      yAxis: 125,
      name: '125°C 警戒线',
      lineStyle: { color: '#f59e0b', type: 'dashed', width: 1.5 },
      label: {
        formatter: '125°C 降额线',
        position: 'insideEndTop',
        color: '#f59e0b',
        fontSize: 10,
        fontFamily: 'JetBrains Mono, monospace',
      },
    },
    {
      yAxis: 150,
      name: '150°C 安全红线',
      lineStyle: { color: '#ef4444', type: 'solid', width: 1.8 },
      label: {
        formatter: '150°C 安全红线',
        position: 'insideEndTop',
        color: '#ef4444',
        fontSize: 10,
        fontWeight: 'bold',
        fontFamily: 'JetBrains Mono, monospace',
      },
    },
  ];

  if (maxDataTemp > 145) {
    markLines.push({
      yAxis: 175,
      name: '175°C 极限',
      lineStyle: { color: '#dc2626', type: 'dotted', width: 1.5 },
      label: {
        formatter: '175°C 失控阈值',
        position: 'insideEndTop',
        color: '#dc2626',
        fontSize: 10,
        fontFamily: 'JetBrains Mono, monospace',
      },
    });
  }

  return {
    animation: false,
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: tooltipBg,
      borderColor: isDark ? '#334155' : '#cbd5e1',
      textStyle: {
        color: isDark ? '#e2e8f0' : '#0f172a',
        fontSize: 12,
        fontFamily: 'JetBrains Mono, monospace',
      },
      formatter: (
        tipParams: echarts.TooltipComponentFormatterCallbackParams,
      ) => {
        const first = Array.isArray(tipParams) ? tipParams[0] : tipParams;
        if (!first) return '';
        const row = rows[first.dataIndex];
        if (!row) return '';
        return `<b>${row.name}</b>: ${row.temp.toFixed(1)} °C<br/><span style="color:#94a3b8">${row.detail}</span>`;
      },
    },
    grid: { left: 48, right: 24, top: 28, bottom: 28 },
    xAxis: {
      type: 'category',
      data: rows.map((r) => r.name),
      axisLabel: { color: textColor, fontSize: 11, fontWeight: 600 },
      axisLine: { lineStyle: { color: gridColor } },
    },
    yAxis: {
      type: 'value',
      name: '结温 (°C)',
      max: yAxisMax,
      nameTextStyle: { color: textColor, fontSize: 11 },
      axisLabel: {
        color: textColor,
        fontSize: 11,
        fontFamily: 'JetBrains Mono, monospace',
      },
      splitLine: { lineStyle: { color: gridColor } },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 52,
        data: rows.map((r) => ({
          value: Number(r.temp.toFixed(1)),
          itemStyle: {
            color: getTempBarColor(r.temp),
            borderRadius: [6, 6, 0, 0],
          },
        })),
        label: {
          show: true,
          position: 'top',
          color: isDark ? '#f1f5f9' : '#0f172a',
          fontSize: 12,
          fontWeight: 'bold',
          fontFamily: 'JetBrains Mono, monospace',
          formatter: '{c} °C',
        },
        markLine: {
          silent: true,
          symbol: 'none',
          data: markLines,
        },
      },
    ],
  };
}
