import type {
  CycloconverterDabParams,
  EfficiencyOptimizationBounds,
} from '../engine';

export type OptimizationObjective = 'min_loss' | 'min_current' | 'zvs_priority';

export type OptimizationStrategyId =
  | 'legacy_default'
  | 'fixed_freq_kkt'
  | 'pfm_tps_decoupled'
  | 'adaptive_grid_coord'
  | 'coupled_pso';

export interface OptimizationBounds extends EfficiencyOptimizationBounds {
  phiMax_deg?: number; // Outer phase-shift upper bound [deg], default 90
}

export interface ResolvedOptimizationBounds {
  fLo: number;
  fHi: number;
  aPriLo: number;
  aPriHi: number;
  aSecLo: number;
  aSecHi: number;
  phiMax_deg: number;
}

export interface StrategyConfig {
  // Shared engineering guardrail
  zeroCrossingThresholdPct?: number; // Default 4% of V_g,pk
  smoothnessWeight?: number; // Normalized penalty gamma * ||u_k - u_{k-1}||^2

  // Strategy 2 (PFM + TPS Decoupled)
  gainThresholdLow?: number; // Default 0.68
  gainThresholdHigh?: number; // Default 0.96
  maxFreqSlope_kHzPerDeg?: number; // Default 2.5 kHz/deg

  // Strategy 3 (Adaptive Grid + Coordinate Descent)
  gridDensity?: 'standard' | 'fine'; // Default 'standard'

  // Strategy 4 (Coupled PSO)
  psoPreset?: 'fast' | 'fine'; // Default 'fast'
  psoParticles?: number; // Default 20 (fast) / 36 (fine)
  psoIterations?: number; // Default 24 (fast) / 40 (fine)
  zvsPenalty_W?: number; // Default 35 W
}

export interface ControlPoint {
  fs: number; // Switching frequency f_s [kHz]
  D1: number; // Primary inner phase-shift angle alpha_p [deg]
  D2: number; // Secondary inner phase-shift angle alpha_s [deg]
}

export interface TrajectoryPoint {
  theta: number; // Line-cycle phase angle theta [deg] in (0, 180)
  v_ac: number; // Instantaneous grid voltage v_g(theta) [V]
  p_ref: number; // Target instantaneous power 2 * P_avg * sin^2(theta) [W]
  p_actual: number; // Actual delivered instantaneous power [W]
  D1: number; // Primary inner phase-shift alpha_p [deg]
  D2: number; // Secondary inner phase-shift alpha_s [deg]
  phi: number; // Outer phase-shift phi [deg]
  fs: number; // Switching frequency f_s [kHz]
  I_rms: number; // HF resonant inductor RMS current I_Lr,rms [A]
  I_peak: number; // HF resonant inductor peak current I_Lr,pk [A]
  loss_total: number; // Instantaneous total loss [W]
  loss_cond: number; // Instantaneous conduction + tank ESR loss [W]
  loss_sw: number; // Instantaneous switching + dead-time + gate loss [W]
  loss_core: number; // Instantaneous magnetics core loss [W]
  zvs_pri: boolean; // Primary full ZVS achieved
  zvs_sec: boolean; // Secondary full ZVS achieved
  powerLimited: boolean; // |sin(phi)| exceeded limit
  isZeroCrossingClamped: boolean; // Zero-crossing protection active
}

export interface OptimizationSummary {
  avgEfficiency: number; // Line-cycle power-weighted average efficiency [%]
  totalLoss_W: number; // Line-cycle average total loss [W]
  maxIrms: number; // Max HF RMS current across line cycle [A]
  rmsILrTotal: number; // Line-cycle total RMS resonant current [A]
  maxIpeak: number; // Max HF peak current across line cycle [A]
  zvsCoveragePri: number; // Primary ZVS coverage [%]
  zvsCoverageSec: number; // Secondary ZVS coverage [%]
  zvsCoverageFull: number; // Both-side ZVS coverage [%]
  maxPhiDeg: number; // Max |phi| across line cycle [deg]
  powerTrackingErrorPct: number; // Relative RMS power tracking error [%]
  solveTimeMs: number; // Computation elapsed time [ms]
  hasPowerLimitViolation: boolean;
  fSwMin_kHz: number;
  fSwMax_kHz: number;
  D1Max_deg: number;
  D2Max_deg: number;
}

export interface OptimizationRunResult {
  valid: boolean;
  cancelled?: boolean;
  error?: string;
  strategyId: OptimizationStrategyId;
  strategyName: string;
  objective: OptimizationObjective;
  trajectory: TrajectoryPoint[];
  summary: OptimizationSummary;
}

export interface OptimizationProgress {
  done: number;
  total: number;
  strategyId: OptimizationStrategyId;
}

export interface OptimizationInput {
  params: CycloconverterDabParams;
  bounds?: OptimizationBounds;
  objective: OptimizationObjective;
  samplePoints?: number; // N half-line-cycle slices, default 180
  strategyConfig?: StrategyConfig;
  isCancelled?: () => boolean;
  onProgress?: (progress: OptimizationProgress) => void;
}

export interface OptimizationStrategy {
  id: OptimizationStrategyId;
  name: string;
  shortName: string;
  badge: string;
  description: string;
  isHeavy: boolean;
  supportsObjective: boolean;
  defaultConfig: StrategyConfig;
  solve: (input: OptimizationInput) => OptimizationRunResult;
}
