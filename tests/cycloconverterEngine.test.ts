import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  analyzePhaseOptimization,
  calculateCycloconverterDab,
  DEFAULT_CYCLOCONVERTER_PARAMS,
  optimizeCycloconverterEfficiency,
  sweepLoadPower,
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

    // Efficiency and loss sum consistency (including gate drive losses)
    const sumLoss =
      res.losses.priConduction_W +
      res.losses.priSwitching_W +
      res.losses.priGate_W +
      res.losses.secConduction_W +
      res.losses.secDeadTime_W +
      res.losses.secSwitching_W +
      res.losses.secGate_W +
      res.losses.tankEsr_W +
      res.losses.magCore_W;
    assert.ok(Math.abs(sumLoss - res.losses.totalLoss_W) < 1e-9);
    assert.ok(res.losses.gateDriveTotal_W > 0);
    assert.equal(res.stress.gridCurrentThd_pct, 0);

    const expectedEff = (Math.abs(res.pAvgDelivered_W) / (Math.abs(res.pAvgDelivered_W) + res.losses.totalLoss_W)) * 100;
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

  it('detects power limit violation (|sin(phi)| > 1), clamps actual power, and computes grid THD > 0', () => {
    const res = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      pRated_W: 7000, // Exceeds ~5.39 kW max capability at default X_r
    });
    assert.equal(res.valid, true);
    assert.equal(res.hasPowerLimitViolation, true);
    assert.ok(res.distortionIntervals.length > 0);
    assert.ok(res.warnings.some((w) => w.includes('功率超限告警')));
    // Actual delivered power must be strictly less than the unattainable 7000W target
    assert.ok(res.pAvgDelivered_W < 7000 && res.pAvgDelivered_W > 5000);
    // Flat-topping introduces real grid current THD > 0
    assert.ok(res.stress.gridCurrentThd_pct > 1.0);
  });

  it('warns when selected MOSFET V_ds,max is insufficient for V_dc or V_g,pk', () => {
    const res = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      vdsMaxPri_V: 100, // 400V bus > 100V FET!
      vdsMaxSec_V: 100, // 311V grid peak > 100V FET!
    });
    assert.equal(res.valid, true);
    assert.ok(res.warnings.some((w) => w.includes('原边耐压超限告警')));
    assert.ok(res.warnings.some((w) => w.includes('副边耐压超限告警')));
  });

  it('sweeps efficiency and ZVS coverage from 10% to 100% load', () => {
    const sweep = sweepLoadPower(DEFAULT_CYCLOCONVERTER_PARAMS, 10);
    assert.equal(sweep.length, 10);
    assert.equal(sweep[0].loadPct, 10);
    assert.equal(sweep[sweep.length - 1].loadPct, 100);
    // Full-load efficiency should be higher than 10% light-load efficiency (core + gate losses dominate at light load)
    assert.ok(sweep[sweep.length - 1].efficiency_pct > sweep[0].efficiency_pct);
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

  it('optimizes (f_s, alpha_p, alpha_s) for higher efficiency while staying inductive and unclipped', () => {
    const base = calculateCycloconverterDab(DEFAULT_CYCLOCONVERTER_PARAMS);
    const opt = optimizeCycloconverterEfficiency(DEFAULT_CYCLOCONVERTER_PARAMS);

    assert.equal(opt.valid, true);
    assert.equal(opt.isInductiveRegion, true);
    assert.equal(opt.hasPowerLimitViolation, false);
    assert.ok(
      opt.efficiency_pct >= base.losses.efficiency_pct - 1e-6,
      `Expected optimized efficiency (${opt.efficiency_pct}%) >= base (${base.losses.efficiency_pct}%)`,
    );

    // Exact consistency with full calculateCycloconverterDab
    const verify = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      fSw_kHz: opt.fSw_kHz,
      alphaPri_deg: opt.alphaPri_deg,
      alphaSec_deg: opt.alphaSec_deg,
    });
    assert.ok(Math.abs(verify.losses.efficiency_pct - opt.efficiency_pct) < 1e-9);
  });

  it('significantly improves light-load high-bus efficiency and respects custom search bounds', () => {
    const lightParams = {
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      vDc_V: 550,
      pRated_W: 600,
      fSw_kHz: 80,
      alphaPri_deg: 0,
      alphaSec_deg: 0,
    };
    const base = calculateCycloconverterDab(lightParams);
    const opt = optimizeCycloconverterEfficiency(lightParams, {
      fSwMin_kHz: 70,
      fSwMax_kHz: 180,
      alphaPriMin_deg: 0,
      alphaPriMax_deg: 120,
      alphaSecMin_deg: 0,
      alphaSecMax_deg: 90,
    });

    assert.equal(opt.valid, true);
    assert.equal(opt.isInductiveRegion, true);
    assert.equal(opt.hasPowerLimitViolation, false);
    assert.ok(opt.fSw_kHz >= 70 && opt.fSw_kHz <= 180);
    assert.ok(opt.alphaPri_deg >= 0 && opt.alphaPri_deg <= 120);
    assert.ok(opt.alphaSec_deg >= 0 && opt.alphaSec_deg <= 90);
    assert.ok(
      opt.efficiency_pct > base.losses.efficiency_pct,
      `Expected light-load efficiency (${opt.efficiency_pct.toFixed(2)}%) > base (${base.losses.efficiency_pct.toFixed(2)}%)`,
    );
  });

  it('supports rectifier mode and idle mode in efficiency tracking optimizer', () => {
    const recBase = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      pRated_W: -2000,
    });
    const recOpt = optimizeCycloconverterEfficiency({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      pRated_W: -2000,
    });
    assert.equal(recOpt.valid, true);
    assert.equal(recOpt.isInductiveRegion, true);
    assert.equal(recOpt.hasPowerLimitViolation, false);
    assert.ok(recOpt.efficiency_pct >= recBase.losses.efficiency_pct - 1e-6);

    const idleBase = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      pRated_W: 0,
    });
    const idleOpt = optimizeCycloconverterEfficiency({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      pRated_W: 0,
    });
    assert.equal(idleOpt.valid, true);
    assert.equal(idleOpt.isInductiveRegion, true);
    assert.ok(idleOpt.totalLoss_W <= idleBase.losses.totalLoss_W + 1e-6);
  });

  it('tracks per-phase optimal (f_s, alpha_p, alpha_s) every n switching cycles within slider bounds', () => {
    const bounds = {
      fSwMin_kHz: 70,
      fSwMax_kHz: 180,
      alphaPriMin_deg: 0,
      alphaPriMax_deg: 130,
      alphaSecMin_deg: 0,
      alphaSecMax_deg: 100,
    };

    const fixedBase = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      autoTrackEfficiency: 0,
    });
    const fixedOpt = optimizeCycloconverterEfficiency(DEFAULT_CYCLOCONVERTER_PARAMS, bounds);

    const dynFast = calculateCycloconverterDab(
      {
        ...DEFAULT_CYCLOCONVERTER_PARAMS,
        autoTrackEfficiency: 1,
        trackUpdateCycles: 10,
      },
      bounds,
    );

    assert.equal(dynFast.valid, true);
    assert.equal(dynFast.isDynamicTracking, true);
    assert.equal(dynFast.isInductiveRegion, true);
    assert.equal(dynFast.hasPowerLimitViolation, false);
    assert.equal(dynFast.trackUpdateCycles, 10);
    assert.ok(dynFast.trackUpdateCount > 20, `Expected >20 updates for n=10, got ${dynFast.trackUpdateCount}`);

    // All slices must stay within slider bounds
    for (const s of dynFast.slices) {
      assert.ok(s.fSw_kHz >= bounds.fSwMin_kHz && s.fSw_kHz <= bounds.fSwMax_kHz);
      assert.ok(s.alphaPri_deg >= bounds.alphaPriMin_deg && s.alphaPri_deg <= bounds.alphaPriMax_deg);
      assert.ok(s.alphaSec_deg >= bounds.alphaSecMin_deg && s.alphaSec_deg <= bounds.alphaSecMax_deg);
    }

    // Control parameters should vary across the grid cycle (e.g. near zero-crossing vs 90° peak)
    const varies =
      dynFast.fSwMaxTracked_kHz > dynFast.fSwMinTracked_kHz ||
      dynFast.alphaPriMaxTracked_deg > dynFast.alphaPriMinTracked_deg ||
      dynFast.alphaSecMaxTracked_deg > dynFast.alphaSecMinTracked_deg;
    assert.equal(varies, true, 'Expected dynamic tracking to vary f_s or inner phase-shift across grid phase');

    // Weighted overall efficiency should beat both default fixed and best single-fixed operating point
    assert.ok(
      dynFast.losses.efficiency_pct > fixedBase.losses.efficiency_pct,
      `Expected dynamic (${dynFast.losses.efficiency_pct.toFixed(2)}%) > default fixed (${fixedBase.losses.efficiency_pct.toFixed(2)}%)`,
    );
    assert.ok(
      dynFast.losses.efficiency_pct >= fixedOpt.efficiency_pct - 0.05,
      `Expected dynamic (${dynFast.losses.efficiency_pct.toFixed(2)}%) >= single-point fixed opt (${fixedOpt.efficiency_pct.toFixed(2)}%)`,
    );

    // Weighted average loss consistency across slices
    const avgSliceLoss =
      dynFast.slices.reduce((acc, s) => acc + s.instLoss_W, 0) / dynFast.slices.length;
    assert.ok(Math.abs(avgSliceLoss - dynFast.losses.totalLoss_W) < 1e-6);

    // Larger n produces fewer control updates across the half line cycle
    const dynSlow = calculateCycloconverterDab(
      {
        ...DEFAULT_CYCLOCONVERTER_PARAMS,
        autoTrackEfficiency: 1,
        trackUpdateCycles: 120,
      },
      bounds,
    );
    assert.ok(dynSlow.trackUpdateCount < dynFast.trackUpdateCount);

    // High-frequency microscope waveform matches the dynamically tracked slice at theta = 90°
    const wf90 = synthesizeHighFreqWaveforms(
      {
        ...DEFAULT_CYCLOCONVERTER_PARAMS,
        autoTrackEfficiency: 1,
        trackUpdateCycles: 10,
      },
      90,
      100,
      bounds,
    );
    const slice90 = dynFast.slices[89];
    assert.ok(Math.abs(wf90.fSw_kHz - slice90.fSw_kHz) <= 5);
    assert.ok(wf90.fSw_kHz >= bounds.fSwMin_kHz && wf90.fSw_kHz <= bounds.fSwMax_kHz);
  });

  it('analyzes phase-point control optimization, SPS comparison, and 1D sensitivity sweeps', () => {
    const analysis = analyzePhaseOptimization(
      { ...DEFAULT_CYCLOCONVERTER_PARAMS, autoTrackEfficiency: 1 },
      25,
    );
    assert.ok(analysis !== null);
    assert.equal(analysis.valid, true);
    assert.equal(analysis.thetaDeg, 25);
    assert.ok(analysis.fSwSweep.length >= 25);
    assert.ok(analysis.alphaPriSweep.length >= 25);
    assert.ok(analysis.alphaSecSweep.length >= 25);
    assert.ok(analysis.insights.length >= 2);
    assert.ok(
      analysis.optimal.totalLoss_W <= analysis.baselineSps.totalLoss_W + 1e-6,
      `Expected optimal loss (${analysis.optimal.totalLoss_W}) <= SPS baseline (${analysis.baselineSps.totalLoss_W})`,
    );
  });
});
