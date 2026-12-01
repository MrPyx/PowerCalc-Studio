import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateHeric,
  DEFAULT_HERIC_PARAMS,
  HERIC_SCENARIOS,
  synthesizeHericSwitchingWaveforms,
} from '../src/topologies/heric/engine.ts';

describe('HERIC Single-Phase Transformerless Inverter Engine', () => {
  it('computes benchmark 400V -> 220V/50Hz 3kW 20kHz operating point accurately', () => {
    const res = calculateHeric({
      ...DEFAULT_HERIC_PARAMS,
      vDc_V: 400,
      vGridRms_V: 220,
      fGrid_Hz: 50,
      pOut_W: 3000,
      powerFactor: 1.0,
      fSw_kHz: 20,
      lfSingle_uH: 500,
    });

    assert.equal(res.valid, true);
    // Modulation index M = sqrt(2)*220/400 = 0.7778
    assert.ok(Math.abs(res.modulationIndex - (Math.SQRT2 * 220) / 400) < 1e-4);
    // I_grid,rms = 3000 / 220 = 13.636 A
    assert.ok(Math.abs(res.iGridRms_A - 3000 / 220) < 1e-3);
    // Max ripple occurs at d=0.5: DeltaI_max = Vdc * 0.25 / (L_total * f_sw) = 400 * 0.25 / (1e-3 * 20e3) = 5.0 A
    assert.ok(Math.abs(res.magnetics.deltaILMax_A - 5.0) < 0.05);
    // Common-mode voltage held constant at Vdc/2 = 200 V
    assert.equal(res.vCm_V, 200);
    // High efficiency typical for SiC HERIC at 20kHz (> 96%, < 99.8%)
    assert.ok(res.efficiency_pct > 96 && res.efficiency_pct < 99.8, `eta=${res.efficiency_pct}`);
    // Power conservation: P_in = P_out + P_loss
    assert.ok(Math.abs(res.pIn_W - (res.pOut_W + res.losses.totalLoss_W)) < 1e-6);
    // Losses positive and reasonable
    assert.ok(res.losses.mainTotal_W > 0);
    assert.ok(res.losses.bypassTotal_W > 0);
    assert.ok(res.losses.lfTotal_W > 0);
    assert.ok(res.thermal.tjMain_C > DEFAULT_HERIC_PARAMS.tAmb_C);
    assert.ok(res.thermal.tjBypass_C > DEFAULT_HERIC_PARAMS.tAmb_C);
  });

  it('triggers over-modulation error when V_dc < sqrt(2)*V_grid,rms', () => {
    const res = calculateHeric({
      ...DEFAULT_HERIC_PARAMS,
      vDc_V: 280,
      vGridRms_V: 220,
    });
    assert.equal(res.valid, true);
    assert.ok(res.modulationIndex > 1);
    assert.ok(res.warnings.some((w) => w.severity === 'error' && w.message.includes('调制度')));
  });

  it('synthesizes consistent switching-cycle waveforms at peak phase (90 deg)', () => {
    const wf = synthesizeHericSwitchingWaveforms(DEFAULT_HERIC_PARAMS, 90, 2, 100);
    assert.equal(wf.time_us.length, wf.iL_A.length);
    assert.equal(wf.iMain_A.length, wf.iBypass_A.length);
    // At every sample, i_L = i_Main + i_Bypass
    for (let i = 0; i < wf.iL_A.length; i++) {
      assert.ok(Math.abs(wf.iL_A[i] - (wf.iMain_A[i] + wf.iBypass_A[i])) < 1e-6);
    }
  });

  it('supports bidirectional rectifier charging mode (negative P_out)', () => {
    const inv = calculateHeric({ ...DEFAULT_HERIC_PARAMS, pOut_W: 3000 });
    const rect = calculateHeric({ ...DEFAULT_HERIC_PARAMS, pOut_W: -3000 });

    assert.equal(inv.direction, 'inverter');
    assert.equal(rect.valid, true);
    assert.equal(rect.direction, 'rectifier');
    // Negative DC average current means charging DC bus
    assert.ok(rect.iDcAvg_A < 0);
    assert.ok(Math.abs(rect.iGridRms_A - inv.iGridRms_A) < 1e-6);
    // Peak fundamental current in positive half-cycle (90 deg) is opposite sign in rectifier mode
    const invPeak = inv.lineSlices.find((s) => Math.abs(s.theta_deg - 90) < 1)!;
    const rectPeak = rect.lineSlices.find((s) => Math.abs(s.theta_deg - 90) < 1)!;
    assert.ok(invPeak.iLFund_A > 0 && rectPeak.iLFund_A < 0);
    assert.ok(Math.abs(invPeak.iLFund_A + rectPeak.iLFund_A) < 1e-4);
    assert.ok(rect.efficiency_pct > 96 && rect.efficiency_pct < 99.8);
  });

  it('validates all built-in HERIC scenario presets', () => {
    for (const sc of HERIC_SCENARIOS) {
      const merged = { ...DEFAULT_HERIC_PARAMS, ...sc.patch };
      const res = calculateHeric(merged);
      assert.equal(res.valid, true, `scenario ${sc.id} should be valid`);
      assert.ok(Number.isFinite(res.efficiency_pct) && res.efficiency_pct > 90);
    }
  });
});
