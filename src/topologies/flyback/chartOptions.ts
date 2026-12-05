import type * as echarts from 'echarts';
import type {
  FlybackConductionMode,
  FlybackResult,
  FlybackWaveforms,
} from './engine';

const LOSS_COLORS = [
  '#22d3ee', // 原边导通损耗
  '#0284c7', // 原边开关与容性损耗
  '#fbbf24', // RCD 钳位损耗
  '#34d399', // 副边整流损耗
  '#a78bfa', // 栅极驱动损耗
  '#f97316', // 变压器磁芯铁损
  '#ec4899', // 变压器绕组铜损
];

const SEC_WAVEFORM_COLORS = [
  '#34d399',
  '#a78bfa',
  '#fbbf24',
  '#fb7185',
  '#2dd4bf',
  '#f97316',
];


export function buildFlybackVoltageWaveformOption(
  waveforms: FlybackWaveforms | null,
  isDark: boolean,
  vdsRated_V: number,
  vgs_V: number,
  nSeries: number,
  vdsSinglePlateau_V: number,
): echarts.EChartsCoreOption {
  const textColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
  const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

  if (!waveforms) {
    return {
      title: {
        text: '暂无有效电压波形数据',
        left: 'center',
        top: 'middle',
        textStyle: { color: textColor, fontSize: 13 },
      },
    };
  }

  const vgsData = waveforms.time_us.map((t, idx) => [t, waveforms.vgs_V[idx]]);
  const vdsData = waveforms.time_us.map((t, idx) => [t, waveforms.vdsSingle_V[idx]]);
  const vdsMaxPlot = Math.max(
    ...waveforms.vdsSingle_V,
    vdsRated_V * 0.85,
    10,
  );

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
      textStyle: { color: textColor, fontSize: 11 },
    },
    grid: { left: 58, right: 64, top: 34, bottom: 28 },
    xAxis: {
      type: 'value',
      name: '时间 t (µs)',
      nameLocation: 'middle',
      nameGap: 18,
      min: 0,
      max: Number((waveforms.cycles * waveforms.period_us).toFixed(3)),
      nameTextStyle: { color: textColor, fontSize: 10 },
      axisLabel: {
        color: textColor,
        fontSize: 10,
        fontFamily: 'JetBrains Mono, monospace',
      },
      splitLine: { lineStyle: { color: gridColor } },
    },
    yAxis: [
      {
        type: 'value',
        name: '单管 V_ds (V)',
        position: 'left',
        min: 0,
        max: Math.ceil(vdsMaxPlot * 1.12),
        nameTextStyle: { color: '#38bdf8', fontSize: 11 },
        axisLabel: {
          color: '#38bdf8',
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
        },
        splitLine: { lineStyle: { color: gridColor } },
      },
      {
        type: 'value',
        name: '驱动 V_gs (V)',
        position: 'right',
        min: -2,
        max: Math.max(20, Math.ceil(vgs_V * 1.4)),
        nameTextStyle: { color: '#fbbf24', fontSize: 11 },
        axisLabel: {
          color: '#fbbf24',
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
        },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: `单管 V_ds (1/${nSeries} 分压)`,
        type: 'line',
        yAxisIndex: 0,
        showSymbol: false,
        lineStyle: { width: 2.2, color: '#38bdf8' },
        itemStyle: { color: '#38bdf8' },
        areaStyle: {
          color: isDark ? 'rgba(56, 189, 248, 0.08)' : 'rgba(2, 132, 199, 0.08)',
        },
        data: vdsData,
        markLine: {
          silent: true,
          symbol: ['none', 'none'],
          data: [
            {
              yAxis: Number((vdsRated_V * 0.8).toFixed(1)),
              lineStyle: { color: '#f43f5e', type: 'dashed', width: 1.4 },
              label: {
                formatter: `80% 降额线 (${(vdsRated_V * 0.8).toFixed(0)}V)`,
                color: '#f43f5e',
                fontSize: 10,
                fontFamily: 'JetBrains Mono, monospace',
                position: 'insideEndTop',
              },
            },
            {
              yAxis: Number(vdsSinglePlateau_V.toFixed(1)),
              lineStyle: { color: '#a78bfa', type: 'dotted', width: 1.2 },
              label: {
                formatter: `平台 (V_in+V_or)/N_s = ${vdsSinglePlateau_V.toFixed(0)}V`,
                color: '#a78bfa',
                fontSize: 10,
                fontFamily: 'JetBrains Mono, monospace',
                position: 'insideStartTop',
              },
            },
          ],
        },
      },
      {
        name: '驱动信号 V_gs',
        type: 'line',
        yAxisIndex: 1,
        showSymbol: false,
        step: 'end',
        lineStyle: { width: 1.8, color: '#fbbf24' },
        itemStyle: { color: '#fbbf24' },
        data: vgsData,
      },
    ],
  };
}

export function buildFlybackCurrentWaveformOption(
  waveforms: FlybackWaveforms | null,
  isDark: boolean,
  mode: FlybackConductionMode,
): echarts.EChartsCoreOption {
  const textColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
  const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

  if (!waveforms) {
    return {
      title: {
        text: '暂无有效电流波形数据',
        left: 'center',
        top: 'middle',
        textStyle: { color: textColor, fontSize: 13 },
      },
    };
  }

  const iPriData = waveforms.time_us.map((t, idx) => [t, waveforms.iPri_A[idx]]);

  const secSeries = waveforms.iSecByWinding.map((ws, wIdx) => {
    const color = SEC_WAVEFORM_COLORS[wIdx % SEC_WAVEFORM_COLORS.length];
    return {
      name: `${ws.name}${ws.isMainFeedback ? ' (主反馈)' : ''} I_sec`,
      type: 'line' as const,
      yAxisIndex: 1,
      showSymbol: false,
      lineStyle: {
        width: ws.isMainFeedback ? 2.2 : 1.7,
        color,
        type: ws.isMainFeedback ? ('solid' as const) : ('dashed' as const),
      },
      itemStyle: { color },
      areaStyle:
        waveforms.iSecByWinding.length === 1
          ? { color: isDark ? 'rgba(52, 211, 153, 0.12)' : 'rgba(16, 185, 129, 0.12)' }
          : undefined,
      data: waveforms.time_us.map((t, idx) => [t, ws.values[idx]]),
    };
  });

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
      textStyle: { color: textColor, fontSize: 10.5 },
    },
    grid: { left: 58, right: 64, top: 34, bottom: 28 },
    xAxis: {
      type: 'value',
      name: '时间 t (µs)',
      nameLocation: 'middle',
      nameGap: 18,
      min: 0,
      max: Number((waveforms.cycles * waveforms.period_us).toFixed(3)),
      nameTextStyle: { color: textColor, fontSize: 10 },
      axisLabel: {
        color: textColor,
        fontSize: 10,
        fontFamily: 'JetBrains Mono, monospace',
      },
      splitLine: { lineStyle: { color: gridColor } },
    },
    yAxis: [
      {
        type: 'value',
        name: '原边电流 I_pri (A)',
        position: 'left',
        min: 0,
        nameTextStyle: { color: '#22d3ee', fontSize: 11 },
        axisLabel: {
          color: '#22d3ee',
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
        },
        splitLine: { lineStyle: { color: gridColor } },
      },
      {
        type: 'value',
        name: '副边各路电流 I_sec (A)',
        position: 'right',
        min: 0,
        nameTextStyle: { color: '#34d399', fontSize: 11 },
        axisLabel: {
          color: '#34d399',
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
        },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: `原边电流 I_pri (${mode === 'DCM' ? '三角波' : '梯形波'})`,
        type: 'line',
        yAxisIndex: 0,
        showSymbol: false,
        lineStyle: { width: 2.2, color: '#22d3ee' },
        itemStyle: { color: '#22d3ee' },
        areaStyle: {
          color: isDark ? 'rgba(34, 211, 238, 0.14)' : 'rgba(6, 182, 212, 0.12)',
        },
        data: iPriData,
      },
      ...secSeries,
    ],
  };
}

export function buildFlybackLossOption(
  result: FlybackResult,
  isDark: boolean,
  lossChartType: 'pie' | 'bar',
): echarts.EChartsCoreOption {
  const textColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
  const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

  const L = result.nominal.losses;
  const items = [
    { name: '原边导通损耗', value: Number(L.priConductionTotal_W.toFixed(3)) },
    { name: '原边开关与容性损耗', value: Number(L.priSwitchingTotal_W.toFixed(3)) },
    { name: 'RCD 钳位吸收损耗', value: Number(L.rcdClamp_W.toFixed(3)) },
    {
      name:
        result.windings.length > 1
          ? '副边多路整流损耗'
          : result.mainFeedbackWinding.rectMode === 'sr'
            ? '副边同步整流导通'
            : '副边二极管导通',
      value: Number(L.secRectification_W.toFixed(3)),
    },
    { name: '栅极驱动损耗', value: Number(L.gateDriveTotal_W.toFixed(3)) },
    { name: '变压器磁芯铁损', value: Number(L.xfmrCore_W.toFixed(3)) },
    { name: '变压器绕组铜损', value: Number(L.xfmrCopper_W.toFixed(3)) },
  ];

  if (lossChartType === 'pie') {
    return {
      animation: false,
      color: LOSS_COLORS,
      tooltip: {
        trigger: 'item',
        backgroundColor: tooltipBg,
        borderColor: isDark ? '#334155' : '#cbd5e1',
        textStyle: {
          color: isDark ? '#e2e8f0' : '#0f172a',
          fontSize: 11,
          fontFamily: 'JetBrains Mono, monospace',
        },
        formatter: '{b}<br/><b>{c} W</b> ({d}%)',
      },
      legend: {
        bottom: 0,
        textStyle: { color: textColor, fontSize: 10.5 },
      },
      series: [
        {
          type: 'pie',
          radius: ['42%', '68%'],
          center: ['50%', '43%'],
          itemStyle: {
            borderRadius: 5,
            borderColor: isDark ? '#0e1726' : '#ffffff',
            borderWidth: 2,
          },
          label: {
            color: textColor,
            fontSize: 10.5,
            fontFamily: 'JetBrains Mono, monospace',
            formatter: '{d}%',
          },
          data: items,
        },
      ],
    };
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
        fontSize: 11,
        fontFamily: 'JetBrains Mono, monospace',
      },
    },
    grid: { left: 116, right: 38, top: 14, bottom: 24 },
    xAxis: {
      type: 'value',
      name: 'W',
      nameTextStyle: { color: textColor, fontSize: 10 },
      axisLabel: { color: textColor, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' },
      splitLine: { lineStyle: { color: gridColor } },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: items.map((x) => x.name),
      axisLabel: { color: textColor, fontSize: 10.5 },
      axisLine: { lineStyle: { color: gridColor } },
    },
    series: [
      {
        type: 'bar',
        barWidth: 18,
        data: items.map((x, idx) => ({
          value: x.value,
          itemStyle: { color: LOSS_COLORS[idx], borderRadius: [0, 4, 4, 0] },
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

export function buildFlybackCornerCompareOption(
  result: FlybackResult,
  vInMin_V: number,
  vInNom_V: number,
  vInMax_V: number,
  isDark: boolean,
): echarts.EChartsCoreOption {
  const textColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
  const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

  const pts = [result.corners.min, result.corners.nom, result.corners.max];
  const categories = [
    `低压 V_in_min\n(${vInMin_V}V · ${result.corners.min.mode})`,
    `额定 V_in_nom\n(${vInNom_V}V · ${result.corners.nom.mode})`,
    `高压 V_in_max\n(${vInMax_V}V · ${result.corners.max.mode})`,
  ];

  return {
    animation: false,
    color: LOSS_COLORS,
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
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
      textStyle: { color: textColor, fontSize: 10.5 },
    },
    grid: { left: 52, right: 56, top: 38, bottom: 40 },
    xAxis: {
      type: 'category',
      data: categories,
      axisLabel: { color: textColor, fontSize: 10.5 },
      axisLine: { lineStyle: { color: gridColor } },
    },
    yAxis: [
      {
        type: 'value',
        name: '损耗 (W)',
        position: 'left',
        nameTextStyle: { color: textColor, fontSize: 10.5 },
        axisLabel: { color: textColor, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' },
        splitLine: { lineStyle: { color: gridColor } },
      },
      {
        type: 'value',
        name: '效率 η (%)',
        position: 'right',
        min: (v: { min: number }) => Math.max(0, Math.floor(v.min - 3)),
        max: 100,
        nameTextStyle: { color: '#f43f5e', fontSize: 10.5 },
        axisLabel: {
          color: '#f43f5e',
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: '{value}%',
        },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: '原边导通',
        type: 'bar',
        stack: 'loss',
        barWidth: 42,
        data: pts.map((p) => Number(p.losses.priConductionTotal_W.toFixed(2))),
      },
      {
        name: '原边开关+Coss',
        type: 'bar',
        stack: 'loss',
        data: pts.map((p) => Number(p.losses.priSwitchingTotal_W.toFixed(2))),
      },
      {
        name: 'RCD 钳位',
        type: 'bar',
        stack: 'loss',
        data: pts.map((p) => Number(p.losses.rcdClamp_W.toFixed(2))),
      },
      {
        name: '副边整流',
        type: 'bar',
        stack: 'loss',
        data: pts.map((p) => Number(p.losses.secRectification_W.toFixed(2))),
      },
      {
        name: '栅极驱动',
        type: 'bar',
        stack: 'loss',
        data: pts.map((p) => Number(p.losses.gateDriveTotal_W.toFixed(2))),
      },
      {
        name: '变压器铁损',
        type: 'bar',
        stack: 'loss',
        data: pts.map((p) => Number(p.losses.xfmrCore_W.toFixed(2))),
      },
      {
        name: '变压器铜损',
        type: 'bar',
        stack: 'loss',
        data: pts.map((p) => Number(p.losses.xfmrCopper_W.toFixed(2))),
      },
      {
        name: '整机效率 η',
        type: 'line',
        yAxisIndex: 1,
        symbol: 'circle',
        symbolSize: 8,
        lineStyle: { width: 2.4, color: '#f43f5e' },
        itemStyle: { color: '#f43f5e' },
        data: pts.map((p) => Number(p.losses.efficiency_pct.toFixed(2))),
      },
    ],
  };
}
