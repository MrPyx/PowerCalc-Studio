import type { ComponentType } from 'react';
import type { SliderRange } from '../utils/sliderRanges';
import type { ComponentConfig, InductorParams } from './components';
import type { SimulationResult } from './engine';

export type FieldType = 'number' | 'select' | 'segmented' | 'phase-count' | 'toggle';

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
  /** Optional subtitle shown under a toggle switch label. */
  toggleDescription?: string;
  /** Optional short badge shown when a toggle switch is ON. */
  toggleActiveBadge?: string;
  /** Optional accent color for toggle switches. */
  toggleTone?: 'cyan' | 'emerald' | 'violet';
  /** Optional visibility condition based on another toggle parameter. */
  visibleWhen?: { key: string; truthy: boolean };
  /** Optional nested visual indentation under a parent toggle. */
  nested?: boolean;
}

export interface InputGroupSchema {
  id: string;
  title: string;
  description?: string;
}

export type ConductionMode = 'CCM' | 'BCM' | 'FCCM' | 'DCM';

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
  /** When true, the MOSFET gate is kept OFF and freewheeling current flows purely through its body diode (asynchronous DCM). */
  diodeOnly?: boolean;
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

export interface LineResistanceStress {
  id: 'input' | 'output' | string;
  side: 'high-side' | 'low-side';
  portRole: 'input' | 'output';
  label: string;
  resistance_mOhm: number;
  iDc_A: number;
  iRippleRms_A: number;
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
  lineResistances?: LineResistanceStress[];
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
    onOpenMagneticsDesigner?: (seed?: {
      presetId?: string;
      inductor?: InductorParams;
    }) => void;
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
  /** Optional hook to compute derived parameters (e.g. optimal frequency tracking) whenever params, components, or slider ranges change. */
  resolveDerivedParams?: (
    params: TParams,
    context: {
      components: ComponentConfig;
      ranges: Record<string, SliderRange>;
      changedKey?: string;
    },
  ) => Partial<TParams> | null;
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
