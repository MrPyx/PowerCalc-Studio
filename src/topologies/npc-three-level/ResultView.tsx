import { useMemo, useState } from 'react';
import type * as echarts from 'echarts';
import {
  Activity,
  AlertTriangle,
  Cpu,
  Flame,
  Gauge,
  GitCompareArrows,
  Microscope,
  Sliders,
  TrendingUp,
  Waves,
  Zap,
} from 'lucide-react';
import { CollapsibleSection } from '../../components/Dashboard/CollapsibleSection';
import { EChartBox } from '../../components/Dashboard/EChartBox';
import {
  calculateNpc,
  compareNpcVariants,
  NPC_VARIANT_LABELS,
  sweepNpcLoadPower,
  synthesizeNpcHfWaveforms,
  type NpcParams,
  type NpcVariant,
} from './engine';
import { NpcDetailedLossBreakdown } from './NpcDetailedLossBreakdown';
import { NpcSchematicSvg, type NpcSwitchingState } from './SchematicSvg';

interface NpcResultViewProps {
  params: NpcParams;
  isDark: boolean;
  onChangeParams?: (patch: Partial<NpcParams>) => void;
}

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

const STATE_OPTIONS: { id: NpcSwitchingState; label: string }[] = [
  { id: 'P', label: '正电平 P (+Vdc/2)' },
  { id: 'O', label: '零电平 O (0V)' },
  { id: 'N', label: '负电平 N (-Vdc/2)' },
];

const QUICK_THETAS = [
  { label: '15° 过零', value: 15 },
  { label: '30°', value: 30 },
  { label: '60°', value: 60 },
  { label: '90° 正峰', value: 90 },
  { label: '135°', value: 135 },
  { label: '210°', value: 210 },
  { label: '270° 负峰', value: 270 },
];

export function buildVariantSwitchPatch(
  prev: NpcParams,
  nextVariant: NpcVariant,
): Partial<NpcParams> {
  const patch: Partial<NpcParams> = { npcVariant: nextVariant };
  // Smart outer MOSFET voltage class adaptation when user hasn't customized away from default presets
  if (
    nextVariant === 'tnpc' &&
    prev.npcVariant !== 'tnpc' &&
    prev.outerMosfetPresetId === 'imza65r027m1h' &&
    prev.vDc_V > 520
  ) {
    Object.assign(patch, {
      outerMosfetPresetId: 'c3m0032120d',
      vdsMaxOuter_V: 1200,
      rdsOnOuter_mOhm: 32,
      alphaOuter_pctPerC: 0.4,
      trOuter_ns: 18,
      tfOuter_ns: 12,
      cossOuter_pF: 150,
      qgOuter_nC: 85,
      vgsOuter_V: 15,
      vsdOuter_V: 4.2,
      qrrOuter_nC: 185,
      rthOuter_CPerW: 8,
    });
  } else if (
    nextVariant !== 'tnpc' &&
    prev.npcVariant === 'tnpc' &&
    prev.outerMosfetPresetId === 'c3m0032120d' &&
    prev.vDc_V <= 1050
  ) {
    Object.assign(patch, {
      outerMosfetPresetId: 'imza65r027m1h',
      vdsMaxOuter_V: 650,
      rdsOnOuter_mOhm: 27,
      alphaOuter_pctPerC: 0.35,
      trOuter_ns: 14,
      tfOuter_ns: 10,
      cossOuter_pF: 185,
      qgOuter_nC: 55,
      vgsOuter_V: 18,
      vsdOuter_V: 3.8,
      qrrOuter_nC: 130,
      rthOuter_CPerW: 10,
    });
  }
  return patch;
}

export function NpcResultView({
  params,
  isDark,
  onChangeParams,
}: NpcResultViewProps) {
  const [svgState, setSvgState] = useState<NpcSwitchingState>('P');
  const [thetaDeg, setThetaDeg] = useState<number>(90);
  const [lineTab, setLineTab] = useState<'ac' | 'bus'>('ac');
  const [hfTab, setHfTab] = useState<'leg' | 'bus'>('leg');
  const [lossChartType, setLossChartType] = useState<'pie' | 'bar'>('pie');

  const result = useMemo(() => calculateNpc(params), [params]);

  const hfWaveforms = useMemo(
    () =>
      result.valid
        ? synthesizeNpcHfWaveforms(params, thetaDeg, 2, 160)
        : null,
    [params, thetaDeg, result.valid],
  );

  const loadSweep = useMemo(
    () => (result.valid ? sweepNpcLoadPower(params, 10) : []),
    [params, result.valid],
  );

  const variantComparison = useMemo(
    () => (result.valid ? compareNpcVariants(params) : []),
    [params, result.valid],
  );

  const handleSelectVariant = (v: NpcVariant) => {
    if (!onChangeParams || v === params.npcVariant) return;
    onChangeParams(buildVariantSwitchPatch(params, v));
  };

  const handleLineChartClick = (event: echarts.ECElementEvent) => {
    if (Array.isArray(event.value) && typeof event.value[0] === 'number') {
      setThetaDeg(Math.min(359, Math.max(1, Math.round(event.value[0]))));
    } else if (typeof event.dataIndex === 'number') {
      const sl = result.lineSlices[event.dataIndex];
      if (sl) setThetaDeg(Math.min(359, Math.max(1, Math.round(sl.theta_deg))));
    }
  };

  const textColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark
    ? 'rgba(51, 65, 85, 0.45)'
    : 'rgba(203, 213, 225, 0.7)';
  const tooltipBg = isDark
    ? 'rgba(15, 23, 42, 0.96)'
    : 'rgba(255, 255, 255, 0.96)';

  // 1. Line-cycle waveform option (0° ~ 360°)
  const lineWaveOption = useMemo<echarts.EChartsCoreOption>(() => {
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
  }, [result, lineTab, thetaDeg, isDark, textColor, gridColor, tooltipBg]);

  // 2. High-Frequency Microscope Chart Option (2 switching cycles)
  const hfOption = useMemo<echarts.EChartsCoreOption>(() => {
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
          ...(result.phaseCount === 3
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
  }, [hfWaveforms, hfTab, result.phaseCount, isDark, textColor, gridColor, tooltipBg]);

  // 3. Loss Breakdown Chart Option
  const lossItems = useMemo(() => {
    const l = result.losses;
    const gateTotal =
      l.outer.gate_W + l.inner.gate_W + (l.clamp ? l.clamp.gate_W : 0);
    const items = [
      { name: '外管 Q1/Q4 导通', value: l.outer.cond_W },
      {
        name: '外管 Q1/Q4 开关+Coss+Qrr',
        value: l.outer.swOn_W + l.outer.swOff_W + l.outer.coss_W + l.outer.qrr_W + l.outer.deadTime_W,
      },
      {
        name: params.npcVariant === 'tnpc' ? '中点管 Q2/Q3 导通' : '内管 Q2/Q3 导通',
        value: l.inner.cond_W,
      },
      {
        name: params.npcVariant === 'tnpc' ? '中点管 Q2/Q3 开关+死区' : '内管 Q2/Q3 开关+死区',
        value: l.inner.swOn_W + l.inner.swOff_W + l.inner.coss_W + l.inner.qrr_W + l.inner.deadTime_W,
      },
      ...(l.clamp
        ? [
            {
              name: params.npcVariant === 'inpc' ? '钳位二极管 D5/D6' : '有源钳位管 Q5/Q6',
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
  }, [result.losses, params.npcVariant]);

  const lossChartOption = useMemo<echarts.EChartsCoreOption>(() => {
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
  }, [lossItems, lossChartType, isDark, textColor, gridColor, tooltipBg]);

  // 4. Device Group Thermal Comparison Chart
  const thermalBarOption = useMemo<echarts.EChartsCoreOption>(() => {
    const groups = [
      {
        name: '外管 Q1/Q4',
        tj: result.thermal.tjOuter_C,
        loss: result.losses.outer.dieLossTotal_W,
        color: '#22d3ee',
      },
      {
        name: params.npcVariant === 'tnpc' ? '中点管 Q2/Q3' : '内管 Q2/Q3',
        tj: result.thermal.tjInner_C,
        loss: result.losses.inner.dieLossTotal_W,
        color: '#34d399',
      },
      ...(result.losses.clamp
        ? [
            {
              name: params.npcVariant === 'inpc' ? '钳位 D5/D6' : '有源钳位 Q5/Q6',
              tj: result.thermal.tjClamp_C ?? params.tAmb_C,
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
  }, [result, params.npcVariant, params.tAmb_C, isDark, textColor, gridColor, tooltipBg]);

  // 5. Load Efficiency Sweep Chart (10% ~ 100%)
  const loadSweepOption = useMemo<echarts.EChartsCoreOption>(() => {
    if (!result.valid || loadSweep.length === 0) {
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
  }, [loadSweep, result.valid, isDark, textColor, gridColor, tooltipBg]);

  const variantInfo = NPC_VARIANT_LABELS[params.npcVariant];

  return (
    <div className="space-y-4">
      {/* Validation / Engineering Warnings */}
      {result.warnings.length > 0 ? (
        <div className="space-y-1.5">
          {result.warnings.map((w, idx) => (
            <div
              key={idx}
              className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                w.severity === 'error'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
              }`}
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="leading-relaxed">{w.message}</span>
            </div>
          ))}
        </div>
      ) : null}

      {/* Dynamic SVG Schematic with Topology Switcher & P/O/N State Selector */}
      <CollapsibleSection
        title={
          <>
            <Cpu className="h-4 w-4 text-cyan-500" />
            <span>动态电路原理图 · {variantInfo.full}</span>
            <span
              className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold ${
                result.direction === 'rectifier'
                  ? 'border-violet-500/40 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                  : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {result.direction === 'rectifier' ? '双向整流 AC→DC' : '双向逆变 DC→AC'}
            </span>
          </>
        }
        subtitle={`${variantInfo.subtitle} · ${result.phaseCount === 3 ? '三相三线 3Φ' : '单相半桥 1Φ'} (${result.effectiveModulation.toUpperCase()})`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/* Quick TNPC / INPC / ANPC switcher */}
            <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
              {(['tnpc', 'inpc', 'anpc'] as NpcVariant[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => handleSelectVariant(v)}
                  className={`rounded-md px-2 py-0.5 font-mono text-[10.5px] font-bold transition ${
                    params.npcVariant === v
                      ? 'bg-cyan-500 text-white shadow-sm dark:bg-cyan-500/25 dark:text-cyan-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {v.toUpperCase()}
                </button>
              ))}
            </div>

            {/* P / O / N level selector */}
            <div className="flex flex-wrap items-center gap-1">
              {STATE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSvgState(opt.id)}
                  className={`rounded-md border px-2 py-0.5 text-[10.5px] font-semibold transition ${
                    svgState === opt.id
                      ? opt.id === 'O'
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        }
      >
        <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2 dark:border-slate-800/80 dark:bg-[#080d16]/70">
          <NpcSchematicSvg
            isDark={isDark}
            params={params}
            result={result}
            state={svgState}
          />
        </div>
      </CollapsibleSection>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {/* 1. Efficiency */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>
              {result.direction === 'rectifier' ? '整机整流效率 η' : '整机逆变效率 η'}
            </span>
            <Gauge className="h-4 w-4 text-cyan-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-cyan-300">
            {result.valid ? `${result.efficiency_pct.toFixed(2)}%` : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `P_in ${(result.pIn_W / 1000).toFixed(2)}kW · |P| ${(result.pOutAbs_W / 1000).toFixed(2)}kW`
              : '--'}
          </div>
        </div>

        {/* 2. Total Loss */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>系统总损耗</span>
            <Zap className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
            {result.valid ? `${result.losses.totalLoss_W.toFixed(1)} W` : '--'}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10.5px] leading-snug tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid ? (
              <>
                <span className="whitespace-nowrap">
                  半导体 {result.losses.semiconductorTotal_W.toFixed(1)}W
                </span>
                <span className="whitespace-nowrap">
                  电感 {result.losses.lfTotal_W.toFixed(1)}W
                </span>
                <span className="whitespace-nowrap">
                  电容 {result.losses.capacitorTotal_W.toFixed(1)}W
                </span>
              </>
            ) : (
              '--'
            )}
          </div>
        </div>

        {/* 3. Max Junction Temperature */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>最高器件结温 T_j</span>
            <Flame className="h-4 w-4 text-orange-500" />
          </div>
          <div
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight ${
              !result.valid
                ? 'text-slate-400'
                : result.thermal.overTempRunaway175
                  ? 'text-rose-500 dark:text-rose-400'
                  : result.thermal.overTempCritical150
                    ? 'text-orange-500 dark:text-orange-400'
                    : result.thermal.overTempWarning125
                      ? 'text-amber-500 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {result.valid ? `${result.thermal.maxSemiconductorTj_C.toFixed(1)} °C` : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-[10.5px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `外 ${result.thermal.tjOuter_C.toFixed(0)}° · 内 ${result.thermal.tjInner_C.toFixed(0)}°${result.thermal.tjClamp_C !== null ? ` · 钳 ${result.thermal.tjClamp_C.toFixed(0)}°` : ''} (Δ${result.thermal.tjSpread_C.toFixed(0)}°)`
              : '--'}
          </div>
        </div>

        {/* 4. Inductor Ripple & Magnetics */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>最大电感纹波 ΔI_L</span>
            <Activity className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
            {result.valid ? `${result.magnetics.deltaILMax_A.toFixed(2)} A` : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-[10.5px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `I_ph ${result.iPhaseRms_A.toFixed(1)}A · B_pk ${result.magnetics.bpk_mT.toFixed(0)}mT (${(result.magnetics.saturationRatio * 100).toFixed(0)}%)`
              : '--'}
          </div>
        </div>

        {/* 5. DC-Link Bus & Neutral Ripple Current */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>母线电容纹波 I_Cdc</span>
            <Waves className="h-4 w-4 text-orange-400" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-orange-300">
            {result.valid ? `${result.busRipple.iCdcPosRms_A.toFixed(2)} A` : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-[10.5px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `I_NP ${result.busRipple.iNpRms_A.toFixed(1)}A · ΔV_NP ${result.busRipple.deltaVnpPp_V.toFixed(1)}Vpp`
              : '--'}
          </div>
        </div>

        {/* 6. Modulation & Voltage Stress */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>调制度 M / 换流压</span>
            <Sliders className="h-4 w-4 text-violet-400" />
          </div>
          <div
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight ${
              result.modulationIndex > result.modulationLimit
                ? 'text-rose-500 dark:text-rose-400'
                : 'text-slate-900 dark:text-violet-300'
            }`}
          >
            {result.valid ? result.modulationIndex.toFixed(3) : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-[10.5px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `上限 ${result.modulationLimit.toFixed(2)} · V_sw ${(params.vDc_V / 2).toFixed(0)}V`
              : '--'}
          </div>
        </div>
      </div>

      {/* Dual-Timescale Linked Waveforms (Line-Cycle + High-Frequency Microscope) */}
      <CollapsibleSection
        title={
          <>
            <Waves className="h-4 w-4 text-cyan-500" />
            <span>双时间尺度联动波形 · 工频全周期 (0°~360°) 与高频显微镜</span>
          </>
        }
        subtitle="主视图支持切换交流电压/电感电流与母线/中点纹波电流；点击主图任意相位或拖动滑块，下方高频显微镜实时展开 2 个 PD-PWM 开关周期的精确波形"
        actions={
          <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
            {(
              [
                { id: 'ac', label: '交流电压与电感电流' },
                { id: 'bus', label: '母线与中点纹波电流' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLineTab(tab.id)}
                className={`rounded-md px-2.5 py-0.5 text-[11px] font-semibold transition ${
                  lineTab === tab.id
                    ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        }
      >
        <div className="space-y-4">
          {/* Main Line-Cycle Chart */}
          <EChartBox
            option={lineWaveOption}
            className="h-[300px] w-full"
            onClick={handleLineChartClick}
          />

          {/* High-Frequency Microscope Panel (matching Cycloconverter-DAB UX) */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Microscope className="h-4 w-4 text-cyan-500" />
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  高频显微镜 (2 × T_s = {hfWaveforms ? (2 * hfWaveforms.period_us).toFixed(1) : '--'} µs)
                </span>
                <span className="rounded bg-cyan-500/15 px-2 py-0.5 font-mono text-xs font-bold text-cyan-700 dark:text-cyan-300">
                  θ = {thetaDeg}°
                </span>

                {/* Microscope sub-view switcher */}
                <div className="flex rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-950">
                  {(
                    [
                      { id: 'leg', label: '桥臂电压与电流' },
                      { id: 'bus', label: '母线高频纹波电流' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setHfTab(tab.id)}
                      className={`rounded px-2 py-0.5 text-[10.5px] font-semibold transition ${
                        hfTab === tab.id
                          ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick-jump phase buttons */}
              <div className="flex flex-wrap items-center gap-1">
                {QUICK_THETAS.map((qt) => (
                  <button
                    key={qt.value}
                    type="button"
                    onClick={() => setThetaDeg(qt.value)}
                    className={`rounded-md border px-2 py-0.5 font-mono text-[10.5px] font-semibold transition ${
                      thetaDeg === qt.value
                        ? 'border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:border-slate-600'
                    }`}
                  >
                    {qt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Phase Angle Slider 1° ~ 359° */}
            <div className="mt-3 flex items-center gap-3">
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">1°</span>
              <input
                type="range"
                min={1}
                max={359}
                step={1}
                value={thetaDeg}
                aria-label="工频相位角滑块"
                onChange={(e) => setThetaDeg(Number(e.target.value))}
                className="h-2 flex-1 cursor-pointer appearance-none rounded-lg bg-slate-200 accent-cyan-500 dark:bg-slate-800"
              />
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">359°</span>
            </div>

            {/* Instantaneous Microscope Telemetry Strip */}
            {hfWaveforms ? (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                  v_gA = {hfWaveforms.vGridA_V.toFixed(1)} V
                </span>
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                  d = {(hfWaveforms.dutyActive * 100).toFixed(1)}%
                </span>
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                  i_LA,avg = {hfWaveforms.iLAvgA_A.toFixed(2)} A · Δi_L = {hfWaveforms.deltaILA_A.toFixed(2)} A
                </span>
                <span className="rounded border border-orange-500/30 bg-orange-500/10 px-2 py-0.5 text-orange-700 dark:text-orange-300">
                  局部 I_Cdc+ = {hfWaveforms.iCdcPosRmsLocal_A.toFixed(2)} A · I_NP = {hfWaveforms.iNpRmsLocal_A.toFixed(2)} A
                </span>
                <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-sans font-semibold text-cyan-700 dark:text-cyan-300">
                  {hfWaveforms.commutationDesc}
                </span>
              </div>
            ) : null}

            {/* HF Microscope Chart */}
            <div className="mt-3">
              <EChartBox option={hfOption} className="h-[275px] w-full" />
            </div>
          </div>
        </div>
      </CollapsibleSection>

      {/* Loss Distribution & Thermal Balance Comparison */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <CollapsibleSection
          title="MOS 管与电感损耗分布"
          subtitle={`整机总损耗 ${result.losses.totalLoss_W.toFixed(2)} W · 半导体 ${result.losses.semiconductorTotal_W.toFixed(1)} W · 滤波电感 ${result.losses.lfTotal_W.toFixed(1)} W`}
          actions={
            <div className="flex rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
              {(['pie', 'bar'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setLossChartType(t)}
                  className={`rounded px-2 py-0.5 text-[10.5px] font-semibold ${
                    lossChartType === t
                      ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {t === 'pie' ? '饼图' : '柱图'}
                </button>
              ))}
            </div>
          }
        >
          <EChartBox option={lossChartOption} className="h-72 w-full" />
        </CollapsibleSection>

        <CollapsibleSection
          title="各器件分组结温与热均衡对比"
          subtitle={`环境温度 T_amb = ${params.tAmb_C}°C · 器件间温差 ΔT_j = ${result.thermal.tjSpread_C.toFixed(1)}°C`}
        >
          <EChartBox option={thermalBarOption} className="h-72 w-full" />
        </CollapsibleSection>
      </div>

      {/* Load Efficiency Sweep & TNPC / INPC / ANPC 3-Topology Comparison */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <CollapsibleSection
          title={
            <>
              <TrendingUp className="h-4 w-4 text-cyan-500" />
              <span>负载效率曲线扫描 (10% ~ 100%)</span>
            </>
          }
          subtitle={`当前方向：${result.direction === 'rectifier' ? '双向整流 AC→DC' : '双向逆变 DC→AC'} · 满载 ${Math.abs(params.pOut_W).toFixed(0)} W`}
        >
          <EChartBox option={loadSweepOption} className="h-64 w-full" />
        </CollapsibleSection>

        <CollapsibleSection
          title={
            <>
              <GitCompareArrows className="h-4 w-4 text-emerald-500" />
              <span>TNPC / INPC / ANPC 同工况横向对比</span>
            </>
          }
          subtitle="基于当前母线/电网/功率/电感参数自动对比三种三电平拓扑的效率与热均衡特性，点击可一键切换"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-2 font-semibold">拓扑</th>
                  <th className="py-2 px-2 text-right font-semibold">效率 η</th>
                  <th className="py-2 px-2 text-right font-semibold">总损耗</th>
                  <th className="py-2 px-2 text-right font-semibold">半导体</th>
                  <th className="py-2 px-2 text-right font-semibold">最高 T_j</th>
                  <th className="py-2 pl-2 text-right font-semibold">温差 ΔT_j</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-[11.5px] dark:divide-slate-800/70">
                {variantComparison.map((item) => {
                  const isCurrent = item.variant === params.npcVariant;
                  return (
                    <tr
                      key={item.variant}
                      onClick={() => handleSelectVariant(item.variant)}
                      className={`cursor-pointer transition ${
                        isCurrent
                          ? 'bg-cyan-500/10 dark:bg-cyan-500/15'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-2.5 pr-2 font-sans">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                              isCurrent
                                ? 'bg-cyan-500 text-white dark:bg-cyan-500/30 dark:text-cyan-200'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {item.label}
                          </span>
                          {isCurrent ? (
                            <span className="text-[10px] font-semibold text-cyan-600 dark:text-cyan-400">
                              当前
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-400">
                          {item.note}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-bold tabular-nums text-cyan-700 dark:text-cyan-300">
                        {item.efficiency_pct.toFixed(2)}%
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums">
                        {item.totalLoss_W.toFixed(1)} W
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-slate-500 dark:text-slate-400">
                        {item.semiconductorLoss_W.toFixed(1)} W
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-semibold tabular-nums ${
                          item.maxTj_C >= 150
                            ? 'text-rose-500'
                            : item.maxTj_C >= 125
                              ? 'text-amber-500'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {item.maxTj_C.toFixed(1)}°C
                      </td>
                      <td className="py-2.5 pl-2 text-right tabular-nums text-slate-500 dark:text-slate-400">
                        {item.tjSpread_C.toFixed(1)}°C
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-3 rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-[10.5px] leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
            <b>选型参考：</b>TNPC 有效态仅单管导通，中低频效率最高（需外管耐压 V_dc）；INPC 全器件仅需 V_dc/2，适合高压母线但钳位二极管有 V_F 压降且内管偏热；ANPC 用有源开关替代钳位二极管并双路并联续流，兼具全 V_dc/2 耐压与最佳热均衡性。
          </div>
        </CollapsibleSection>
      </div>

      {/* Expandable Detailed Loss Breakdown with Formula Derivations */}
      <NpcDetailedLossBreakdown params={params} result={result} />
    </div>
  );
}
