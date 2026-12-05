import type * as echarts from 'echarts';
import { getChartThemeTokens } from '../../components/Dashboard/echartsCore';
import type {
  NpcHfWaveforms,
  NpcLoadSweepPoint,
  NpcLosses,
  NpcResult,
  NpcVariant,
} from './engine';

const LOSS_COLORS = [
  '#22d3ee', // 外管 Q1/Q4 导通
  '#0284c7', // 外管 Q1/Q4 开关+Coss+Qrr
  '#34d399', // 内管/中点管 Q2/Q3 导通
  '#059669', // 内管/中点管 Q2/Q3 开关+死区
  '#fbbf24', // 钳位器件 D5/D6 或 Q5/Q6
  '#38bdf8', // 全部栅极驱动
  '#a78bfa', // 滤波电感铜损 (工频+高频)
  '#fb7185', // 滤波电感铁损
  '#f97316', // 母线 & 滤波电容 ESR
];

export interface NpcLossItem {
  name: string;
  value: number;
}

export function buildNpcLossItems(
  losses: NpcLosses,
  npcVariant: NpcVariant,
): NpcLossItem[] {
  const l = losses;
  const gateTotal =
    l.outer.gate_W + l.inner.gate_W + (l.clamp ? l.clamp.gate_W : 0);
  const items = [
    { name: '外管 Q1/Q4 导通', value: l.outer.cond_W },
    {
      name: '外管 Q1/Q4 开关+Coss+Qrr',
      value: l.outer.swOn_W + l.outer.swOff_W + l.outer.coss_W + l.outer.qrr_W + l.outer.deadTime_W,
    },
    {
      name: npcVariant === 'tnpc' ? '中点管 Q2/Q3 导通' : '内管 Q2/Q3 导通',
      value: l.inner.cond_W,
    },
    {
      name: npcVariant === 'tnpc' ? '中点管 Q2/Q3 开关+死区' : '内管 Q2/Q3 开关+死区',
      value: l.inner.swOn_W + l.inner.swOff_W + l.inner.coss_W + l.inner.qrr_W + l.inner.deadTime_W,
    },
    ...(l.clamp
      ? [
          {
            name: npcVariant === 'inpc' ? '钳位二极管 D5/D6' : '有源钳位管 Q5/Q6',
            value: l.clamp.dieLossTotal_W,
          },
        ]
      : []),
    { name: '栅极驱动总损耗', value: gateTotal },
    { name: '滤波电感 L_f 铜损', value: l.lfCopperDc_W + l.lfCopperAc_W },
    { name: '滤波电感 L_f 铁损', value: l.lfCore_W },
    { name: '母线 & 滤波电容 ESR', value: l.capacitorTotal_W },
  ];
  return items.filter((it) => it.value >= 0);
}

export function buildNpcLineWaveOption(
  result: NpcResult,
  lineTab: 'ac' | 'bus',
  thetaDeg: number,
  isDark: boolean,
): echarts.EChartsCoreOption {
  const { textColor, gridColor, tooltipBg } = getChartThemeTokens(isDark);
  if (!result.valid || result.lineSlices.length === 0) {
    return {
      title: {
        text: '暂无有效工频波形数据',
        left: 'center',
        top: 'middle',
        textStyle: { color: textColor, fontSize: 13 },
      },
    };
  }

  const markLine = {
    silent: true,
    symbol: ['none', 'none'],
    lineStyle: { color: '#f43f5e', width: 2, type: 'dashed' as const },
    label: {
      formatter: `显微镜 θ=${thetaDeg}°`,
      color: '#f43f5e',
      fontSize: 10,
      fontFamily: 'JetBrains Mono, monospace',
      position: 'insideEndTop' as const,
    },
    data: [{ xAxis: thetaDeg }],
  };

  if (lineTab === 'ac') {
    const vGridData = result.lineSlices.map((s) => [
      Number(s.theta_deg.toFixed(1)),
      Number(s.vGridA_V.toFixed(1)),
    ]);
    const vRefData = result.lineSlices.map((s) => [
      Number(s.theta_deg.toFixed(1)),
      Number(s.vRefA_V.toFixed(1)),
    ]);
    const iFundData = result.lineSlices.map((s) => [
      Number(s.theta_deg.toFixed(1)),
      Number(s.iLFundA_A.toFixed(2)),
    ]);
    const iUpperData = result.lineSlices.map((s) => [
      Number(s.theta_deg.toFixed(1)),
      Number(s.iLUpperA_A.toFixed(2)),
    ]);
    const iLowerData = result.lineSlices.map((s) => [
      Number(s.theta_deg.toFixed(1)),
      Number(s.iLLowerA_A.toFixed(2)),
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
        formatter: (items: echarts.TooltipComponentFormatterCallbackParams) => {
          const first = Array.isArray(items) ? items[0] : items;
          if (!first) return '';
          const sl = result.lineSlices[first.dataIndex];
          if (!sl) return '';
          return [
            `<b>工频相位 θ = ${sl.theta_deg.toFixed(1)}°</b> (${sl.time_ms.toFixed(2)} ms)`,
            `A相电网电压 v_gA: <b style="color:#38bdf8">${sl.vGridA_V.toFixed(1)} V</b>`,
            `桥臂调制参考 v_refA: <b style="color:#fbbf24">${sl.vRefA_V.toFixed(1)} V</b> (|m|=${(sl.dutyActive * 100).toFixed(1)}%)`,
            `电感基波电流 i_LA: <b style="color:#10b981">${sl.iLFundA_A.toFixed(2)} A</b>`,
            `高频峰峰值纹波 Δi_LA: <b>${sl.deltaILA_A.toFixed(2)} A</b>`,
            `母线纹波局部 RMS: I_Cdc+=${sl.iCdcPosRms_A.toFixed(1)} A · I_NP=${sl.iNpRms_A.toFixed(1)} A`,
          ].join('<br/>');
        },
      },
      legend: {
        top: 0,
        type: 'scroll',
        textStyle: { color: textColor, fontSize: 11 },
      },
      grid: { left: 58, right: 58, top: 38, bottom: 32 },
      xAxis: {
        type: 'value',
        name: '工频相位 θ (°)',
        nameLocation: 'middle',
        nameGap: 20,
        min: 0,
        max: 360,
        interval: 45,
        nameTextStyle: { color: textColor, fontSize: 10.5 },
        axisLabel: {
          color: textColor,
          fontSize: 10.5,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: '{value}°',
        },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      yAxis: [
        {
          type: 'value',
          name: '相电压 (V)',
          nameTextStyle: { color: '#38bdf8', fontSize: 10.5 },
          axisLabel: { color: '#38bdf8', fontSize: 10.5, fontFamily: 'JetBrains Mono, monospace' },
          splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
        },
        {
          type: 'value',
          name: '电感电流 (A)',
          nameTextStyle: { color: '#10b981', fontSize: 10.5 },
          axisLabel: { color: '#10b981', fontSize: 10.5, fontFamily: 'JetBrains Mono, monospace' },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: 'A相电网电压 v_gA (V)',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 2, color: '#38bdf8' },
          itemStyle: { color: '#38bdf8' },
          data: vGridData,
          markLine,
        },
        {
          name:
            result.effectiveModulation === 'svpwm'
              ? '桥臂平均电压 v_refA (SVPWM 鞍形波)'
              : '桥臂平均电压 v_refA (SPWM)',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 1.7, type: 'dashed', color: '#fbbf24' },
          itemStyle: { color: '#fbbf24' },
          data: vRefData,
        },
        {
          name: '电感基波电流 i_LA (A)',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 2.3, color: '#10b981' },
          itemStyle: { color: '#10b981' },
          data: iFundData,
        },
        {
          name: '纹波上包络 i_L+Δi/2',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1.1, type: 'dotted', color: 'rgba(16,185,129,0.55)' },
          data: iUpperData,
        },
        {
          name: '纹波下包络 i_L-Δi/2',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1.1, type: 'dotted', color: 'rgba(16,185,129,0.55)' },
          data: iLowerData,
        },
      ],
    };
  }

  // Bus Ripple Line-Cycle View
  const iCdcPosRmsData = result.lineSlices.map((s) => [
    Number(s.theta_deg.toFixed(1)),
    Number(s.iCdcPosRms_A.toFixed(2)),
  ]);
  const iCdcPosLfData = result.lineSlices.map((s) => [
    Number(s.theta_deg.toFixed(1)),
    Number(s.iCdcPosLf_A.toFixed(2)),
  ]);
  const iNpLfData = result.lineSlices.map((s) => [
    Number(s.theta_deg.toFixed(1)),
    Number(s.iNpLf_A.toFixed(2)),
  ]);
  const iNpRmsData = result.lineSlices.map((s) => [
    Number(s.theta_deg.toFixed(1)),
    Number(s.iNpRms_A.toFixed(2)),
  ]);
  const dvNpData = result.lineSlices.map((s) => [
    Number(s.theta_deg.toFixed(1)),
    Number(s.deltaVnp_V.toFixed(2)),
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
    },
    legend: {
      top: 0,
      type: 'scroll',
      textStyle: { color: textColor, fontSize: 11 },
    },
    grid: { left: 58, right: 58, top: 38, bottom: 32 },
    xAxis: {
      type: 'value',
      name: '工频相位 θ (°)',
      nameLocation: 'middle',
      nameGap: 20,
      min: 0,
      max: 360,
      interval: 45,
      nameTextStyle: { color: textColor, fontSize: 10.5 },
      axisLabel: {
        color: textColor,
        fontSize: 10.5,
        fontFamily: 'JetBrains Mono, monospace',
        formatter: '{value}°',
      },
      splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
    },
    yAxis: [
      {
        type: 'value',
        name: '母线/中点电流 (A)',
        nameTextStyle: { color: textColor, fontSize: 10.5 },
        axisLabel: { color: textColor, fontSize: 10.5, fontFamily: 'JetBrains Mono, monospace' },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      {
        type: 'value',
        name: '中点电压波动 Δv_NP (V)',
        nameTextStyle: { color: '#a78bfa', fontSize: 10.5 },
        axisLabel: { color: '#a78bfa', fontSize: 10.5, fontFamily: 'JetBrains Mono, monospace' },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: '上母线电容纹波包络 I_Cdc+,rms(θ)',
        type: 'line',
        yAxisIndex: 0,
        showSymbol: false,
        lineStyle: { width: 2.2, color: '#f97316' },
        itemStyle: { color: '#f97316' },
        areaStyle: { color: 'rgba(249, 115, 22, 0.10)' },
        data: iCdcPosRmsData,
        markLine,
      },
      {
        name: '上母线低频电流 i_Cdc+,LF(θ)',
        type: 'line',
        yAxisIndex: 0,
        showSymbol: false,
        lineStyle: { width: 1.8, color: '#38bdf8' },
        itemStyle: { color: '#38bdf8' },
        data: iCdcPosLfData,
      },
      {
        name: '中点低频电流 i_NP,LF(θ)',
        type: 'line',
        yAxisIndex: 0,
        showSymbol: false,
        lineStyle: { width: 2, color: '#10b981' },
        itemStyle: { color: '#10b981' },
        data: iNpLfData,
      },
      {
        name: '中点局部有效值 I_NP,rms(θ)',
        type: 'line',
        yAxisIndex: 0,
        showSymbol: false,
        lineStyle: { width: 1.5, type: 'dashed', color: '#fbbf24' },
        itemStyle: { color: '#fbbf24' },
        data: iNpRmsData,
      },
      {
        name: '中点电位低频波动 Δv_NP(θ)',
        type: 'line',
        yAxisIndex: 1,
        showSymbol: false,
        lineStyle: { width: 2, type: 'dashed', color: '#a78bfa' },
        itemStyle: { color: '#a78bfa' },
        data: dvNpData,
      },
    ],
  };
}

export function buildNpcHfOption(
  hfWaveforms: NpcHfWaveforms | null,
  hfTab: 'leg' | 'bus',
  phaseCount: number,
  isDark: boolean,
): echarts.EChartsCoreOption {
  const { textColor, gridColor, tooltipBg } = getChartThemeTokens(isDark);
  if (!hfWaveforms) {
    return {
      title: {
        text: '暂无高频显微镜波形',
        left: 'center',
        top: 'middle',
        textStyle: { color: textColor, fontSize: 13 },
      },
    };
  }

  const tUs = hfWaveforms.time_us.map((t) => Number(t.toFixed(2)));

  if (hfTab === 'leg') {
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
      grid: { left: 58, right: 58, top: 38, bottom: 32 },
      xAxis: {
        type: 'category',
        data: tUs,
        name: '时间 t (µs)',
        nameLocation: 'middle',
        nameGap: 20,
        nameTextStyle: { color: textColor, fontSize: 10.5 },
        axisLabel: {
          color: textColor,
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
          interval: Math.max(1, Math.floor(tUs.length / 8)),
        },
      },
      yAxis: [
        {
          type: 'value',
          name: '电压 (V)',
          nameTextStyle: { color: '#38bdf8', fontSize: 10.5 },
          axisLabel: { color: '#38bdf8', fontSize: 10.5, fontFamily: 'JetBrains Mono, monospace' },
          splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
        },
        {
          type: 'value',
          name: '电流 (A)',
          nameTextStyle: { color: '#10b981', fontSize: 10.5 },
          axisLabel: { color: '#10b981', fontSize: 10.5, fontFamily: 'JetBrains Mono, monospace' },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: '桥臂三电平电压 v_AO (V)',
          type: 'line',
          step: 'end',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 2, color: '#38bdf8' },
          itemStyle: { color: '#38bdf8' },
          data: hfWaveforms.vPoleA_V.map((v) => Number(v.toFixed(1))),
        },
        ...(phaseCount === 3
          ? [
              {
                name: '等效相电压 v_AN (V)',
                type: 'line' as const,
                step: 'end' as const,
                yAxisIndex: 0,
                showSymbol: false,
                lineStyle: { width: 1.4, type: 'dashed' as const, color: '#a78bfa' },
                itemStyle: { color: '#a78bfa' },
                data: hfWaveforms.vLoadA_V.map((v) => Number(v.toFixed(1))),
              },
            ]
          : []),
        {
          name: '电感电流 i_LA (A)',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 2.5, color: '#10b981' },
          itemStyle: { color: '#10b981' },
          data: hfWaveforms.iLA_A.map((v) => Number(v.toFixed(2))),
        },
        {
          name: '外管有效态电流 i_Q1/Q4 (A)',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1.6, color: '#f59e0b' },
          itemStyle: { color: '#f59e0b' },
          areaStyle: { color: 'rgba(245,158,11,0.12)' },
          data: hfWaveforms.iOuterA_A.map((v) => Number(v.toFixed(2))),
        },
        {
          name: '中点钳位零态电流 i_O (A)',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1.6, color: '#22d3ee' },
          itemStyle: { color: '#22d3ee' },
          areaStyle: { color: 'rgba(34,211,238,0.12)' },
          data: hfWaveforms.iClampA_A.map((v) => Number(v.toFixed(2))),
        },
      ],
    };
  }

  // HF Bus Ripple Currents View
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
    grid: { left: 58, right: 32, top: 38, bottom: 32 },
    xAxis: {
      type: 'category',
      data: tUs,
      name: '时间 t (µs)',
      nameLocation: 'middle',
      nameGap: 20,
      nameTextStyle: { color: textColor, fontSize: 10.5 },
      axisLabel: {
        color: textColor,
        fontSize: 10,
        fontFamily: 'JetBrains Mono, monospace',
        interval: Math.max(1, Math.floor(tUs.length / 8)),
      },
    },
    yAxis: {
      type: 'value',
      name: '母线纹波电流 (A)',
      nameTextStyle: { color: textColor, fontSize: 10.5 },
      axisLabel: { color: textColor, fontSize: 10.5, fontFamily: 'JetBrains Mono, monospace' },
      splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
    },
    series: [
      {
        name: '上母线电容纹波电流 i_Cdc+(t)',
        type: 'line',
        showSymbol: false,
        lineStyle: { width: 2.2, color: '#f97316' },
        itemStyle: { color: '#f97316' },
        areaStyle: { color: 'rgba(249,115,22,0.10)' },
        data: hfWaveforms.iCdcPos_A.map((v) => Number(v.toFixed(2))),
      },
      {
        name: '下母线电容纹波电流 i_Cdc-(t)',
        type: 'line',
        showSymbol: false,
        lineStyle: { width: 1.9, color: '#38bdf8' },
        itemStyle: { color: '#38bdf8' },
        data: hfWaveforms.iCdcNeg_A.map((v) => Number(v.toFixed(2))),
      },
      {
        name: '中点瞬时电流 i_NP(t)',
        type: 'line',
        showSymbol: false,
        lineStyle: { width: 2.1, color: '#10b981' },
        itemStyle: { color: '#10b981' },
        data: hfWaveforms.iNp_A.map((v) => Number(v.toFixed(2))),
      },
      {
        name: '上母线桥臂脉动电流 i_P(t)',
        type: 'line',
        showSymbol: false,
        lineStyle: { width: 1.4, type: 'dashed', color: '#a78bfa' },
        itemStyle: { color: '#a78bfa' },
        data: hfWaveforms.iDcBusP_A.map((v) => Number(v.toFixed(2))),
      },
    ],
  };
}

export function buildNpcLossChartOption(
  lossItems: NpcLossItem[],
  lossChartType: 'pie' | 'bar',
  isDark: boolean,
): echarts.EChartsCoreOption {
  const { textColor, gridColor, tooltipBg } = getChartThemeTokens(isDark);
  if (lossChartType === 'pie') {
    return {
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
        type: 'scroll',
        bottom: 0,
        textStyle: { color: textColor, fontSize: 10.5 },
      },
      series: [
        {
          type: 'pie',
          radius: ['42%', '68%'],
          center: ['50%', '43%'],
          itemStyle: {
            borderRadius: 4,
            borderColor: isDark ? '#0e1726' : '#ffffff',
            borderWidth: 2,
          },
          label: { show: false },
          data: lossItems.map((it) => ({
            name: it.name,
            value: Number(it.value.toFixed(2)),
          })),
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
        fontSize: 11,
        fontFamily: 'JetBrains Mono, monospace',
      },
    },
    grid: { left: 132, right: 42, top: 14, bottom: 24 },
    xAxis: {
      type: 'value',
      name: 'W',
      axisLabel: { color: textColor, fontSize: 10 },
      splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: lossItems.map((it) => it.name),
      axisLabel: { color: textColor, fontSize: 10.5 },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 18,
        data: lossItems.map((it, idx) => ({
          value: Number(it.value.toFixed(2)),
          itemStyle: {
            color: LOSS_COLORS[idx % LOSS_COLORS.length],
            borderRadius: [0, 4, 4, 0],
          },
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

export function buildNpcThermalBarOption(
  result: NpcResult,
  npcVariant: NpcVariant,
  tAmb_C: number,
  isDark: boolean,
): echarts.EChartsCoreOption {
  const { textColor, gridColor, tooltipBg } = getChartThemeTokens(isDark);
  const groups = [
    {
      name: '外管 Q1/Q4',
      tj: result.thermal.tjOuter_C,
      loss: result.losses.outer.dieLossTotal_W,
      color: '#22d3ee',
    },
    {
      name: npcVariant === 'tnpc' ? '中点管 Q2/Q3' : '内管 Q2/Q3',
      tj: result.thermal.tjInner_C,
      loss: result.losses.inner.dieLossTotal_W,
      color: '#34d399',
    },
    ...(result.losses.clamp
      ? [
          {
            name: npcVariant === 'inpc' ? '钳位 D5/D6' : '有源钳位 Q5/Q6',
            tj: result.thermal.tjClamp_C ?? tAmb_C,
            loss: result.losses.clamp.dieLossTotal_W,
            color: '#fbbf24',
          },
        ]
      : []),
    {
      name: '滤波电感 L_f',
      tj: result.thermal.tInductor_C,
      loss: result.losses.lfTotal_W,
      color: '#a78bfa',
    },
  ];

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
    legend: { top: 0, textStyle: { color: textColor, fontSize: 11 } },
    grid: { left: 48, right: 48, top: 36, bottom: 26 },
    xAxis: {
      type: 'category',
      data: groups.map((g) => g.name),
      axisLabel: { color: textColor, fontSize: 10.5 },
    },
    yAxis: [
      {
        type: 'value',
        name: '估算温度 (°C)',
        min: 0,
        max: (v: { max: number }) => Math.max(140, Math.ceil((v.max + 15) / 20) * 20),
        nameTextStyle: { color: textColor, fontSize: 10 },
        axisLabel: { color: textColor, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      {
        type: 'value',
        name: '热耗散 (W)',
        nameTextStyle: { color: '#f97316', fontSize: 10 },
        axisLabel: { color: '#f97316', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: '估算结温/温升 (°C)',
        type: 'bar',
        yAxisIndex: 0,
        barMaxWidth: 32,
        data: groups.map((g) => ({
          value: Number(g.tj.toFixed(1)),
          itemStyle: {
            color:
              g.tj >= 150
                ? '#f43f5e'
                : g.tj >= 125
                  ? '#f59e0b'
                  : g.color,
            borderRadius: [4, 4, 0, 0],
          },
        })),
        label: {
          show: true,
          position: 'top',
          color: textColor,
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: '{c}°C',
        },
        markLine: {
          silent: true,
          symbol: ['none', 'none'],
          lineStyle: { type: 'dashed', width: 1.2 },
          data: [
            {
              yAxis: 125,
              lineStyle: { color: '#f59e0b' },
              label: { formatter: '125°C 警戒', color: '#f59e0b', fontSize: 9.5 },
            },
          ],
        },
      },
      {
        name: '分组总热耗 (W)',
        type: 'line',
        yAxisIndex: 1,
        symbolSize: 7,
        lineStyle: { width: 2, color: '#f97316' },
        itemStyle: { color: '#f97316' },
        data: groups.map((g) => Number(g.loss.toFixed(1))),
      },
    ],
  };
}

export function buildNpcLoadSweepOption(
  loadSweep: NpcLoadSweepPoint[],
  valid: boolean,
  isDark: boolean,
): echarts.EChartsCoreOption {
  const { textColor, gridColor, tooltipBg } = getChartThemeTokens(isDark);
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

  const effs = loadSweep.map((p) => p.efficiency_pct);
  const minEff = Math.max(0, Math.floor(Math.min(...effs) - 1.5));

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
        const pt = loadSweep[first.dataIndex];
        if (!pt) return '';
        return [
          `<b>负载率 ${pt.loadPct.toFixed(0)}%</b> (${Math.abs(pt.pOut_W).toFixed(0)} W)`,
          `整机效率 η: <b style="color:#22d3ee">${pt.efficiency_pct.toFixed(2)}%</b>`,
          `系统总损耗: <b>${pt.totalLoss_W.toFixed(1)} W</b> (MOS ${pt.mosLoss_W.toFixed(1)}W · 电感 ${pt.inductorLoss_W.toFixed(1)}W)`,
          `最高结温 T_j: <b style="color:#f97316">${pt.maxTj_C.toFixed(1)}°C</b>`,
          `母线纹波电流 I_Cdc,rms: <b>${pt.iCdcRms_A.toFixed(1)} A</b>`,
        ].join('<br/>');
      },
    },
    legend: { top: 0, textStyle: { color: textColor, fontSize: 11 } },
    grid: { left: 54, right: 54, top: 36, bottom: 28 },
    xAxis: {
      type: 'category',
      data: loadSweep.map((p) => `${p.loadPct.toFixed(0)}%`),
      axisLabel: { color: textColor, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' },
    },
    yAxis: [
      {
        type: 'value',
        name: '效率 η (%)',
        min: minEff,
        max: 100,
        nameTextStyle: { color: '#22d3ee', fontSize: 10 },
        axisLabel: { color: '#22d3ee', fontSize: 10, formatter: '{value}%' },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      {
        type: 'value',
        name: '损耗 (W)',
        nameTextStyle: { color: '#f97316', fontSize: 10 },
        axisLabel: { color: '#f97316', fontSize: 10 },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: '整机效率 η (%)',
        type: 'line',
        yAxisIndex: 0,
        smooth: true,
        symbolSize: 6,
        lineStyle: { width: 2.5, color: '#22d3ee' },
        itemStyle: { color: '#22d3ee' },
        data: loadSweep.map((p) => Number(p.efficiency_pct.toFixed(2))),
      },
      {
        name: '系统总损耗 (W)',
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        symbolSize: 5,
        lineStyle: { width: 2, type: 'dashed', color: '#f97316' },
        itemStyle: { color: '#f97316' },
        data: loadSweep.map((p) => Number(p.totalLoss_W.toFixed(1))),
      },
    ],
  };
}
