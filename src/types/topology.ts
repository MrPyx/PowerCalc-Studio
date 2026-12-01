import type { ComponentType } from 'react';
import type { SliderRange } from '../utils/sliderRanges';
import type { ComponentConfig } from './components';
import type { SimulationResult } from './engine';

export type FieldType = 'number' | 'select' | 'segmented' | 'phase-count';

export interface FieldOption {
  label: string;
  value: string | number;
  hint?: string;
}

export interface InputFieldSchema {
  key: string;
  label: string;
  shortLabel?: string;
  unit?: string;
  type: FieldType;
  group: string;
  min?: number;
  max?: number;
  step?: number;
  precision?: number;
  options?: FieldOption[];
  tooltip?: string;
}

export interface InputGroupSchema {
  id: string;
  title: string;
  description?: string;
}

export type ConductionMode = 'CCM' | 'BCM' | 'FCCM';

export interface SwitchPositionStress {
  id: 'hs' | 'ls' | string;
  role: 'high-side' | 'low-side' | string;
  label: string;
  isActiveSwitch: boolean;
  phaseCount: number;
  vds_V: number;
  iRms_A: number;
  iAvg_A: number;
  iOn_A: number;
  iOff_A: number;
  iDtOn_A: number;
  iDtOff_A: number;
  tDtOn_ns: number;
  tDtOff_ns: number;
  fsw_kHz: number;
  cossLossFactor: number;
}

export interface InductorStress {
  phaseCount: number;
  inductance_uH: number;
  fsw_kHz: number;
  iAvg_A: number;
  iRms_A: number;
  iPeak_A: number;
  iValley_A: number;
  deltaI_A: number;
  totalDeltaI_A: number;
  rippleCancelPct: number;
  rippleCancelVsInPhasePct: number;
}

export interface CapacitorStress {
  id: 'high-side' | 'low-side' | string;
  label: string;
  portRole: 'input' | 'output';
  voltage_V: number;
  iRms_A: number;
}

export interface WaveformSeries {
  id: string;
  name: string;
  values: number[];
  isTotal?: boolean;
  phaseIndex?: number;
}

export interface TopologyWaveforms {
  time_us: number[];
  cycles: number;
  period_us: number;
  phaseCurrents: WaveformSeries[];
  totalCurrent: WaveformSeries;
  highSideBusRipple: WaveformSeries;
  lowSideBusRipple: WaveformSeries;
}

export interface TopologyStressResult {
  valid: boolean;
  validationError?: string;
  warnings: string[];
  operatingModeLabel: string;
  conductionMode: ConductionMode;
  conductionDetail: string;
  dutyCycleHS: number;
  dutyCycleLS: number;
  phaseCount: number;
  fsw_kHz: number;
  pOut_W: number;
  vIn_V: number;
  vOut_V: number;
  iInAvg_A: number;
  iOutAvg_A: number;
  switches: SwitchPositionStress[];
  inductor: InductorStress;
  capacitors: CapacitorStress[];
  waveforms?: TopologyWaveforms;
}

export interface TopologyPlugin<
  TParams extends Record<string, number | string> = Record<string, number | string>,
> {
  id: string;
  name: string;
  shortName: string;
  topologyType?: 'DC-DC' | 'DC-AC' | 'AC-DC';
  description: string;
  groups: InputGroupSchema[];
  inputSchema: InputFieldSchema[];
  defaultParams: TParams;
  loadPowerParamKey: keyof TParams & string;
  /** Whether to show the shared DC-DC MOSFET/Inductor DeviceConfigPanel in the sidebar. Defaults to true. */
  usesSharedDevicePanel?: boolean;
  /** Optional vector schematic component rendered in topology detail view. */
  SchematicComponent?: ComponentType<{
    isDark?: boolean;
    params?: TParams;
    simulation?: SimulationResult;
    components?: ComponentConfig;
  }>;
  /** Optional topology-specific sidebar device configuration panel (e.g. MOSFET preset selector). */
  SidebarDevicePanel?: ComponentType<{
    params: TParams;
    onChangeParams: (patch: Partial<TParams>) => void;
  }>;
  /** Optional footer rendered at the bottom of a sidebar parameter group. */
  SidebarGroupFooter?: ComponentType<{
    groupId: string;
    params: TParams;
    ranges: Record<string, SliderRange>;
    onChangeParams: (patch: Partial<TParams>) => void;
  }>;
  /** Optional hook to apply side-effect updates when a user manually edits a single parameter. */
  onManualParamChange?: (
    prev: TParams,
    key: string,
    value: number | string,
  ) => Partial<TParams>;
  /** Optional dedicated dashboard view for topologies with an independent physics engine. */
  ResultView?: ComponentType<{
    params: TParams;
    isDark: boolean;
    ranges?: Record<string, SliderRange>;
    onChangeParams?: (patch: Partial<TParams>) => void;
  }>;
  calculateStress: (
    params: TParams,
    options?: { includeWaveforms?: boolean; lossFeedback_W?: number },
  ) => TopologyStressResult;
}
