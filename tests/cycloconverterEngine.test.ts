import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  calculateCycloconverterDab,
  DEFAULT_CYCLOCONVERTER_PARAMS,
  synthesizeHighFreqWaveforms,
} from '../src/topologies/cycloconverter-dab/engine.ts';

describe('Cycloconverter-DAB Physics Engine', () => {
  it('computes default 3kW / 400V DC / 220Vrms / 80kHz operating point with power conservation', () => {
    const res = calculateCycloconverterDab(DEFAULT_CYCLOCONVERTER_PARAMS);

    assert.equal(res.valid, true);
    assert.equal(res.isInductiveRegion, true);
    assert.equal(res.hasPowerLimitViolation, false);
    assert.equal(res.operatingMode, 'inverter');
    assert.equal(res.slices.length, 180);

    // Resonant frequency f_r = 1 / (2*pi*sqrt(45uH * 150nF)) ≈ 61.26 kHz
    const expectedFr = 1 / (2 * Math.PI * Math.sqrt(45e-6 * 150e-9)) / 1e3;
    assert.ok(Math.abs(res.fRes_kHz - expectedFr) < 1e-4);

    // Power conservation across half line cycle
    assert.ok(
      Math.abs(res.pAvgDelivered_W - DEFAULT_CYCLOCONVERTER_PARAMS.pRated_W) < 1.0,
      `Expected avg power ~3000W, got ${res.pAvgDelivered_W}`,
    );

    // Check lossless fundamental power match at theta = 90° (slice index 89/90)
    const lossless = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      tankEsr_mOhm: 0,
    });
    const midSlice = lossless.slices[90];
    // Fundamental + 3rd + 5th power should be very close to instantaneous grid power
    const relErr = Math.abs(midSlice.pHarmonic_W - midSlice.pInst_W) / midSlice.pInst_W;
    assert.ok(relErr < 0.05, `Expected harmonic power close to pInst, relErr=${relErr}`);

    // Primary DC bus 2f ripple current = I_dc,avg / sqrt(2)
    const expectedIdc = 3000 / 400;
    const expectedIcin2f = expectedIdc / Math.SQRT2;
    assert.ok(Math.abs(res.stress.iDcAvg_A - expectedIdc) < 1e-6);
    assert.ok(Math.abs(res.stress.iCin2fRms_A - expectedIcin2f) < 1e-6);

    // Efficiency and loss sum consistency
    const sumLoss =
      res.losses.priConduction_W +
      res.losses.priSwitching_W +
      res.losses.secConduction_W +
      res.losses.secDeadTime_W +
      res.losses.secSwitching_W +
      res.losses.tankEsr_W +
      res.losses.magCore_W;
    assert.ok(Math.abs(sumLoss - res.losses.totalLoss_W) < 1e-9);

    const expectedEff = (3000 / (3000 + res.losses.totalLoss_W)) * 100;
    assert.ok(Math.abs(res.losses.efficiency_pct - expectedEff) < 1e-9);
    assert.ok(res.losses.efficiency_pct > 90 && res.losses.efficiency_pct < 99.5);
  });

  it('models bidirectional rectifier mode (negative P_rated) symmetrically', () => {
    const inv = calculateCycloconverterDab({ ...DEFAULT_CYCLOCONVERTER_PARAMS, pRated_W: 3000 });
    const rec = calculateCycloconverterDab({ ...DEFAULT_CYCLOCONVERTER_PARAMS, pRated_W: -3000 });

    assert.equal(rec.valid, true);
    assert.equal(rec.operatingMode, 'rectifier');
    assert.ok(Math.abs(rec.pAvgDelivered_W - -3000) < 1.0);
    // Phase shift reverses sign
    assert.ok(inv.slices[90].phiDeg > 0);
    assert.ok(rec.slices[90].phiDeg < 0);
    assert.ok(Math.abs(inv.slices[90].phiDeg + rec.slices[90].phiDeg) < 1e-9);
  });

  it('triggers non-inductive region warning when f_s <= f_r', () => {
    const res = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      fSw_kHz: 55, // < 61.26 kHz
    });
    assert.equal(res.valid, true);
    assert.equal(res.isInductiveRegion, false);
    assert.ok(res.warnings.some((w) => w.includes('非感性区告警')));
  });

  it('detects power limit violation (|sin(phi)| > 1) and flags distortion intervals', () => {
    const res = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      pRated_W: 7000, // Exceeds ~5.39 kW max capability at default X_r
    });
    assert.equal(res.valid, true);
    assert.equal(res.hasPowerLimitViolation, true);
    assert.ok(res.distortionIntervals.length > 0);
    assert.ok(res.warnings.some((w) => w.includes('功率超限告警')));
  });

  it('accounts for 2x R_ds(on),s per bidirectional arm in secondary conduction loss', () => {
    const res = calculateCycloconverterDab(DEFAULT_CYCLOCONVERTER_PARAMS);
    const rdsSec_Ohm = DEFAULT_CYCLOCONVERTER_PARAMS.rdsOnSec_mOhm * 1e-3;
    // 2 arms in series * (2 * R_ds(on),s) * I_Lr,rms^2 = 4 * R_ds(on),s * I_Lr,rms^2
    const expectedSecCond = 4 * rdsSec_Ohm * res.stress.iLrRmsTotal_A ** 2;
    assert.ok(Math.abs(res.losses.secConduction_W - expectedSecCond) < 1e-9);
  });

  it('synthesizes 2 high-frequency switching cycles consistently for microscope view', () => {
    const wf = synthesizeHighFreqWaveforms(DEFAULT_CYCLOCONVERTER_PARAMS, 90, 100);
    assert.equal(wf.time_us.length, 201);
    assert.ok(Math.abs(wf.time_us[wf.time_us.length - 1] - 2 * wf.period_us) < 1e-2);
    assert.ok(wf.iLrPeak_A > 0);
    assert.ok(wf.vCrPeak_V > 0);
    // Near zero crossing (15 deg), v_g is much lower than n*V_dc, so secondary typically loses ZVS
    const wfLow = synthesizeHighFreqWaveforms(DEFAULT_CYCLOCONVERTER_PARAMS, 15, 100);
    assert.equal(wfLow.secZvs, false);
  });
});
