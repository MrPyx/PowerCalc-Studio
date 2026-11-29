import type {
  CapacitorStress,
  ConductionMode,
  InductorStress,
  SwitchPositionStress,
  TopologyStressResult,
  TopologyWaveforms,
  WaveformSeries,
} from '../../types/topology';

export type OperatingMode = 'buck' | 'boost';

export interface InterleavedHalfBridgeParams {
  [key: string]: number | string;
  mode: OperatingMode;
  phaseCount: number;
  vHigh_V: number;
  vLow_V: number;
  pOut_W: number;
  fsw_kHz: number;
  inductance_uH: number;
  deadTime_ns: number;
}

const SAMPLES_PER_CYCLE = 2400;
const WAVEFORM_STRIDE = 4;

function calcRms(arr: Float64Array): number {
  let sumSq = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    sumSq += v * v;
  }
  const val = Math.sqrt(sumSq / arr.length);
  return val < 1e-9 ? 0 : val;
}

function calcMean(arr: Float64Array): number {
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    sum += arr[i];
  }
  return sum / arr.length;
}

function calcAcRms(arr: Float64Array): { mean: number; acRms: number } {
  const mean = calcMean(arr);
  let sumSq = 0;
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i] - mean;
    sumSq += d * d;
  }
  const acRms = Math.sqrt(sumSq / arr.length);
  return { mean, acRms: acRms < 1e-9 ? 0 : acRms };
}

function calcMinMax(arr: Float64Array): { min: number; max: number; p2p: number } {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const rawP2P = max - min;
  return { min, max, p2p: rawP2P < 1e-9 ? 0 : rawP2P };
}

function makeInvalidResult(
  error: string,
  params: InterleavedHalfBridgeParams,
): TopologyStressResult {
  const mode: OperatingMode = params.mode === 'boost' ? 'boost' : 'buck';
  const N = Math.max(1, Math.round(Number(params.phaseCount) || 1));
  return {
    valid: false,
    validationError: error,
    warnings: [],
    operatingModeLabel: mode === 'buck' ? 'Buck 降压' : 'Boost 升压',
    conductionMode: 'CCM',
    conductionDetail: '',
    dutyCycleHS: 0,
    dutyCycleLS: 0,
    phaseCount: N,
    fsw_kHz: Number(params.fsw_kHz) || 0,
    pOut_W: Number(params.pOut_W) || 0,
    vIn_V: mode === 'buck' ? Number(params.vHigh_V) || 0 : Number(params.vLow_V) || 0,
    vOut_V: mode === 'buck' ? Number(params.vLow_V) || 0 : Number(params.vHigh_V) || 0,
    iInAvg_A: 0,
    iOutAvg_A: 0,
    switches: [],
    inductor: {
      phaseCount: N,
      inductance_uH: Number(params.inductance_uH) || 0,
      fsw_kHz: Number(params.fsw_kHz) || 0,
      iAvg_A: 0,
      iRms_A: 0,
      iPeak_A: 0,
      iValley_A: 0,
      deltaI_A: 0,
      totalDeltaI_A: 0,
      rippleCancelPct: 0,
      rippleCancelVsInPhasePct: 0,
    },
    capacitors: [],
  };
}

export function calculateInterleavedHalfBridgeStress(
  params: InterleavedHalfBridgeParams,
  options?: { includeWaveforms?: boolean; lossFeedback_W?: number },
): TopologyStressResult {
  const mode: OperatingMode = params.mode === 'boost' ? 'boost' : 'buck';
  const N = Math.max(1, Math.round(Number(params.phaseCount)));
  const vHigh_V = Number(params.vHigh_V);
  const vLow_V = Number(params.vLow_V);
  const pOut_W = Number(params.pOut_W);
  const fsw_kHz = Number(params.fsw_kHz);
  const inductance_uH = Number(params.inductance_uH);
  const deadTime_ns = Math.max(0, Number(params.deadTime_ns));

  if (
    !Number.isFinite(N) ||
    !Number.isFinite(vHigh_V) ||
    !Number.isFinite(vLow_V) ||
    !Number.isFinite(pOut_W) ||
    !Number.isFinite(fsw_kHz) ||
    !Number.isFinite(inductance_uH) ||
    !Number.isFinite(deadTime_ns)
  ) {
    return makeInvalidResult('存在无效数值输入，请检查所有参数。', params);
  }

  if (N < 1) {
    return makeInvalidResult('交错相数 N 必须大于等于 1。', params);
  }
  if (vHigh_V <= 0 || vLow_V <= 0) {
    return makeInvalidResult('高压侧电压 V_H 与低压侧电压 V_L 必须大于 0。', params);
  }
  if (vLow_V >= vHigh_V) {
    return makeInvalidResult('高压侧电压 V_H 必须严格大于低压侧电压 V_L。', params);
  }
  if (fsw_kHz <= 0) {
    return makeInvalidResult('开关频率 f_sw 必须大于 0。', params);
  }
  if (inductance_uH <= 0) {
    return makeInvalidResult('单相电感量 L 必须大于 0。', params);
  }
  if (pOut_W < 0) {
    return makeInvalidResult('输出功率 P_out 不能为负数。', params);
  }

  // Unit conversions (SI)
  const L_H = inductance_uH * 1e-6;
  const fsw_Hz = fsw_kHz * 1e3;
  const Tsw_s = 1 / fsw_Hz;
  const Tsw_us = Tsw_s * 1e6;

  // Synchronous half-bridge ideal duty cycles
  const dutyHS = vLow_V / vHigh_V;
  const dutyLS = 1 - dutyHS;

  // Port and phase currents (positive along active power flow)
  const vIn_V = mode === 'buck' ? vHigh_V : vLow_V;
  const vOut_V = mode === 'buck' ? vLow_V : vHigh_V;
  const lossFeedback_W = Math.max(0, Number(options?.lossFeedback_W) || 0);
  const pIn_W = pOut_W + lossFeedback_W;
  const iInAvg_A = pIn_W / vIn_V;
  const iOutAvg_A = pOut_W / vOut_V;

  // Boost 模式电感位于输入侧，须承载 P_out + 损耗；Buck 模式电感位于输出侧，电流由 P_out 精确决定
  const iLowAvgTotal = (mode === 'boost' ? pIn_W : pOut_W) / vLow_V;
  const iLAvg = iLowAvgTotal / N;

  // Single-phase peak-to-peak inductor current ripple
  const deltaIL = (vLow_V * (vHigh_V - vLow_V)) / (vHigh_V * L_H * fsw_Hz);
  const iLPk = iLAvg + deltaIL / 2;
  const iLVal = iLAvg - deltaIL / 2;

  // Conduction mode classification
  const eps = Math.max(1e-4, deltaIL * 1e-4);
  let conductionMode: ConductionMode;
  let conductionDetail: string;
  if (iLVal > eps) {
    conductionMode = 'CCM';
    conductionDetail = `连续导通模式 (CCM)：单相谷值电流 I_L,val = ${iLVal.toFixed(2)} A > 0，电感电流全程不反向。`;
  } else if (Math.abs(iLVal) <= eps) {
    conductionMode = 'BCM';
    conductionDetail = `临界导通模式 (BCM)：单相谷值电流 I_L,val ≈ 0 A，处于 CCM 与反向电流边界。`;
  } else {
    conductionMode = 'FCCM';
    conductionDetail = `强迫连续模式 (FCCM)：单相谷值电流 I_L,val = ${iLVal.toFixed(2)} A < 0，同步整流下电感出现反向电流（主开关管实现 ZVS 开通，非同步模式下将进入 DCM）。`;
  }

  // Warnings for extreme operating boundaries
  const warnings: string[] = [];
  if (dutyHS < 0.05 || dutyHS > 0.95) {
    warnings.push(
      `占空比处于极端区间 (D_HS = ${(dutyHS * 100).toFixed(1)}%)，请注意驱动最小导通/关断脉宽限制。`,
    );
  }
  if (2 * deadTime_ns * 1e-9 * fsw_Hz > 0.2) {
    warnings.push(
      `死区时间占开关周期比例已超过 20% (${(2 * deadTime_ns * 1e-9 * fsw_Hz * 100).toFixed(1)}%)，有效占空比与体二极管损耗可能显著上升。`,
    );
  }

  // High-resolution single-cycle phase-1 waveform synthesis
  const M = SAMPLES_PER_CYCLE;
  const iL0 = new Float64Array(M);
  const iHS0 = new Float64Array(M);
  const iLS0 = new Float64Array(M);

  const dUp = mode === 'buck' ? dutyHS : dutyLS;
  const dDown = 1 - dUp;

  for (let i = 0; i < M; i++) {
    const u = i / M;
    let iLValAtU: number;
    if (u < dUp) {
      iLValAtU = iLVal + deltaIL * (u / dUp);
      iL0[i] = iLValAtU;
      if (mode === 'buck') {
        iHS0[i] = iLValAtU;
        iLS0[i] = 0;
      } else {
        iLS0[i] = iLValAtU;
        iHS0[i] = 0;
      }
    } else {
      iLValAtU = iLPk - deltaIL * ((u - dUp) / dDown);
      iL0[i] = iLValAtU;
      if (mode === 'buck') {
        iHS0[i] = 0;
        iLS0[i] = iLValAtU;
      } else {
        iLS0[i] = 0;
        iHS0[i] = iLValAtU;
      }
    }
  }

  // Multi-phase circular-shift superposition (no hardcoded piecewise ripple equations)
  const iL_total = new Float64Array(M);
  const iH_total = new Float64Array(M);
  const shifts: number[] = [];

  for (let k = 0; k < N; k++) {
    const shift = Math.round((k * M) / N) % M;
    shifts.push(shift);
    for (let i = 0; i < M; i++) {
      const srcIdx = (i - shift + M) % M;
      iL_total[i] += iL0[srcIdx];
      iH_total[i] += iHS0[srcIdx];
    }
  }

  // Numerical integration / RMS from synthesized waveforms
  const iL_rms = calcRms(iL0);
  const iHS_rms = calcRms(iHS0);
  const iLS_rms = calcRms(iLS0);
  const iHS_avg = calcMean(iHS0);
  const iLS_avg = calcMean(iLS0);

  const phaseStats = calcMinMax(iL0);
  const totalStats = calcMinMax(iL_total);

  const phaseDeltaI = phaseStats.p2p;
  const totalDeltaI = totalStats.p2p;

  const rippleCancelPct =
    phaseDeltaI > 1e-9 ? Math.max(0, (1 - totalDeltaI / phaseDeltaI) * 100) : 0;
  const rippleCancelVsInPhasePct =
    phaseDeltaI > 1e-9 ? Math.max(0, (1 - totalDeltaI / (N * phaseDeltaI)) * 100) : 0;

  const { mean: meanHTotal, acRms: iHighCapRms } = calcAcRms(iH_total);
  const { mean: meanLTotal, acRms: iLowCapRms } = calcAcRms(iL_total);

  // Switching & dead-time stresses for CCM/BCM vs FCCM
  let hsIOn = 0;
  let hsIOff = 0;
  let hsIDtOn = 0;
  let hsIDtOff = 0;

  let lsIOn = 0;
  let lsIOff = 0;
  let lsIDtOn = 0;
  let lsIDtOff = 0;

  if (mode === 'buck') {
    if (iLVal >= 0) {
      // Buck CCM/BCM: HS hard-switches on & off; LS body diode conducts both dead times
      hsIOn = iLVal;
      hsIOff = iLPk;
      lsIDtOn = iLVal;
      lsIDtOff = iLPk;
    } else {
      // Buck FCCM: negative valley gives HS ZVS turn-on; LS body diode conducts after LS turn-off,
      // and HS body diode conducts after HS turn-off? Wait:
      // Let's trace current direction carefully:
      // When iLVal < 0 (toward HS node): at end of LS on-time, LS turns off while iL < 0,
      // charging SW node up to V_H and forward-biasing HS body diode (HS dead-time on-interval, |iLVal|) -> HS turns on at ZVS!
      // At peak iLPk > 0: HS turns off while iL > 0, discharging SW node and forward-biasing LS body diode (LS dead-time off-interval, iLPk).
      // Meanwhile LS turns on at ZVS after HS turn-off, and turns off at |iLVal|? Wait: LS carries iLVal < 0 at turn-off!
      hsIOn = 0;
      hsIOff = iLPk;
      hsIDtOn = Math.abs(iLVal);
      hsIDtOff = 0;

      lsIOn = 0;
      lsIOff = Math.abs(iLVal);
      lsIDtOn = 0;
      lsIDtOff = iLPk;
    }
  } else {
    // Boost mode: LS is active control switch, HS is synchronous rectifier
    if (iLVal >= 0) {
      // Boost CCM/BCM: LS hard-switches on & off; HS body diode conducts both dead times
      lsIOn = iLVal;
      lsIOff = iLPk;
      hsIDtOn = iLVal;
      hsIDtOff = iLPk;
    } else {
      // Boost FCCM: symmetric to Buck with HS/LS swapped
      lsIOn = 0;
      lsIOff = iLPk;
      lsIDtOn = Math.abs(iLVal);
      lsIDtOff = 0;

      hsIOn = 0;
      hsIOff = Math.abs(iLVal);
      hsIDtOn = 0;
      hsIDtOff = iLPk;
    }
  }

  const switches: SwitchPositionStress[] = [
    {
      id: 'hs',
      role: 'high-side',
      label: mode === 'buck' ? '上管 Q_HS (主控管)' : '上管 Q_HS (同步整流)',
      isActiveSwitch: mode === 'buck',
      phaseCount: N,
      vds_V: vHigh_V,
      iRms_A: iHS_rms,
      iAvg_A: iHS_avg,
      iOn_A: hsIOn,
      iOff_A: hsIOff,
      iDtOn_A: hsIDtOn,
      iDtOff_A: hsIDtOff,
      tDtOn_ns: deadTime_ns,
      tDtOff_ns: deadTime_ns,
      fsw_kHz,
      cossLossFactor: 1,
    },
    {
      id: 'ls',
      role: 'low-side',
      label: mode === 'boost' ? '下管 Q_LS (主控管)' : '下管 Q_LS (同步整流)',
      isActiveSwitch: mode === 'boost',
      phaseCount: N,
      vds_V: vHigh_V,
      iRms_A: iLS_rms,
      iAvg_A: iLS_avg,
      iOn_A: lsIOn,
      iOff_A: lsIOff,
      iDtOn_A: lsIDtOn,
      iDtOff_A: lsIDtOff,
      tDtOn_ns: deadTime_ns,
      tDtOff_ns: deadTime_ns,
      fsw_kHz,
      cossLossFactor: 1,
    },
  ];

  const inductor: InductorStress = {
    phaseCount: N,
    inductance_uH,
    fsw_kHz,
    iAvg_A: iLAvg,
    iRms_A: iL_rms,
    iPeak_A: iLPk,
    iValley_A: iLVal,
    deltaI_A: deltaIL,
    totalDeltaI_A: N === 1 ? deltaIL : totalDeltaI,
    rippleCancelPct,
    rippleCancelVsInPhasePct,
  };

  const capacitors: CapacitorStress[] = [
    {
      id: 'high-side',
      label: mode === 'buck' ? '高压侧输入电容 C_in (V_H)' : '高压侧输出电容 C_out (V_H)',
      portRole: mode === 'buck' ? 'input' : 'output',
      voltage_V: vHigh_V,
      iRms_A: iHighCapRms,
    },
    {
      id: 'low-side',
      label: mode === 'buck' ? '低压侧输出电容 C_out (V_L)' : '低压侧输入电容 C_in (V_L)',
      portRole: mode === 'buck' ? 'output' : 'input',
      voltage_V: vLow_V,
      iRms_A: iLowCapRms,
    },
  ];

  let waveforms: TopologyWaveforms | undefined;
  if (options?.includeWaveforms !== false) {
    const cycles = 2;
    const pointsPerCycle = M / WAVEFORM_STRIDE; // 600
    const totalPoints = cycles * pointsPerCycle + 1; // 1201 inclusive of 2*T_sw
    const time_us: number[] = new Array(totalPoints);
    const totalValues: number[] = new Array(totalPoints);
    const highCapValues: number[] = new Array(totalPoints);
    const lowCapValues: number[] = new Array(totalPoints);
    const phaseArrays: number[][] = Array.from({ length: N }, () => new Array(totalPoints));

    for (let p = 0; p < totalPoints; p++) {
      const sampleIdx = (p * WAVEFORM_STRIDE) % M;
      time_us[p] = Number(((p / pointsPerCycle) * Tsw_us).toFixed(4));
      totalValues[p] = Number(iL_total[sampleIdx].toFixed(4));
      highCapValues[p] = Number((iH_total[sampleIdx] - meanHTotal).toFixed(4));
      lowCapValues[p] = Number((iL_total[sampleIdx] - meanLTotal).toFixed(4));
      for (let k = 0; k < N; k++) {
        const srcIdx = (sampleIdx - shifts[k] + M) % M;
        phaseArrays[k][p] = Number(iL0[srcIdx].toFixed(4));
      }
    }

    const phaseCurrents: WaveformSeries[] = phaseArrays.map((values, idx) => ({
      id: `phase-${idx + 1}`,
      name: `I_L${idx + 1}`,
      values,
      phaseIndex: idx,
    }));

    waveforms = {
      time_us,
      cycles,
      period_us: Tsw_us,
      phaseCurrents,
      totalCurrent: {
        id: 'total',
        name: 'I_L,total',
        values: totalValues,
        isTotal: true,
      },
      highSideBusRipple: {
        id: 'cap-high',
        name: mode === 'buck' ? 'I_Cin (V_H)' : 'I_Cout (V_H)',
        values: highCapValues,
      },
      lowSideBusRipple: {
        id: 'cap-low',
        name: mode === 'buck' ? 'I_Cout (V_L)' : 'I_Cin (V_L)',
        values: lowCapValues,
      },
    };
  }

  return {
    valid: true,
    warnings,
    operatingModeLabel: mode === 'buck' ? 'Buck 降压 (V_H → V_L)' : 'Boost 升压 (V_L → V_H)',
    conductionMode,
    conductionDetail,
    dutyCycleHS: dutyHS,
    dutyCycleLS: dutyLS,
    phaseCount: N,
    fsw_kHz,
    pOut_W,
    vIn_V,
    vOut_V,
    iInAvg_A,
    iOutAvg_A,
    switches,
    inductor,
    capacitors,
    waveforms,
  };
}
