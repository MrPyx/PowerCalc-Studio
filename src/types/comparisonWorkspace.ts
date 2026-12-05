import type { InductorDesignInput } from '../engine/magneticsDesigner';
import type { ComponentConfig } from './components';

export type MetricBetterDirection = 'higher' | 'lower' | 'none';

export interface ComparisonMetricRow {
  key: string;
  group: string;
  label: string;
  unit?: string;
  value: number | string | null;
  precision?: number;
  better?: MetricBetterDirection;
}

export interface ComparisonLossSlice {
  key: string;
  label: string;
  value_W: number;
  color: string;
}

export interface TopologyComparisonSnapshot {
  id: string;
  kind: 'topology';
  topologyId: string;
  topologyName: string;
  name: string;
  note: string;
  createdAt: string;
  valid: boolean;
  params: Record<string, number | string>;
  components?: ComponentConfig;
  metrics: ComparisonMetricRow[];
  lossSlices: ComparisonLossSlice[];
  chartKpis: {
    efficiency_pct: number;
    totalLoss_W: number;
    maxTj_C: number;
    pOut_W: number;
  };
}

export interface MagneticsComparisonSnapshot {
  id: string;
  kind: 'magnetics';
  name: string;
  note: string;
  createdAt: string;
  fits: boolean;
  fitStatus: 'ok' | 'tight' | 'overflow';
  designInput: InductorDesignInput;
  sourceLabel?: string;
  sourceSubtitle?: string;
  metrics: ComparisonMetricRow[];
  lossSlices: ComparisonLossSlice[];
  chartKpis: {
    totalLoss_W: number;
    tempRise_C: number;
    hotSpot_C: number;
    ku_pct: number;
    bpk_mT: number;
    ocpSatRatio_pct: number;
  };
}

export type ComparisonSnapshot =
  | TopologyComparisonSnapshot
  | MagneticsComparisonSnapshot;

export type WorkspaceExportScope = 'selected' | 'all';
