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
import {
  OPTIMIZATION_STRATEGIES,
  runOptimizationStrategy,
  trajectoryToControlSchedule,
  type OptimizationRunResult,
  type OptimizationStrategyId,
} from '../src/topologies/cycloconverter-dab/optimization/index.ts';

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

  it('accounts for 2x R_ds(on),s(T_j) per bidirectional arm in secondary conduction loss', () => {
    const res = calculateCycloconverterDab(DEFAULT_CYCLOCONVERTER_PARAMS);
    const rdsSecHot_Ohm = res.thermal.rdsOnSecHot_mOhm * 1e-3;
    // 2 arms in series * (2 * R_ds(on),s(T_j)) * I_Lr,rms^2 = 4 * R_ds(on),s(T_j) * I_Lr,rms^2
    const expectedSecCond = 4 * rdsSecHot_Ohm * res.stress.iLrRmsTotal_A ** 2;
    assert.ok(Math.abs(res.losses.secConduction_W - expectedSecCond) < 1e-9);
    // With positive alpha and T_j > 25°C, hot R_ds(on) exceeds 25°C datasheet value
    assert.ok(res.thermal.tjSec_C > 25);
    assert.ok(res.thermal.rdsOnSecHot_mOhm > DEFAULT_CYCLOCONVERTER_PARAMS.rdsOnSec_mOhm);

    // With alpha = 0, R_ds(on) stays strictly at 25°C value
    const coldRes = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      alphaPri_pctPerC: 0,
      alphaSec_pctPerC: 0,
    });
    const rdsSecCold_Ohm = DEFAULT_CYCLOCONVERTER_PARAMS.rdsOnSec_mOhm * 1e-3;
    assert.ok(Math.abs(coldRes.thermal.rdsOnSecHot_mOhm - DEFAULT_CYCLOCONVERTER_PARAMS.rdsOnSec_mOhm) < 1e-9);
    assert.ok(Math.abs(coldRes.losses.secConduction_W - 4 * rdsSecCold_Ohm * coldRes.stress.iLrRmsTotal_A ** 2) < 1e-9);
  });

  it('models ambient (R_thJA) vs heatsink (R_thJC + R_thCS) thermal resistance and MOSFET temperature coefficient', () => {
    // Default 3kW SiC configuration uses heatsink model and converges safely below 125°C
    const default3kw = calculateCycloconverterDab(DEFAULT_CYCLOCONVERTER_PARAMS);
    assert.equal(default3kw.valid, true);
    assert.equal(default3kw.thermal.model, 'heatsink');
    assert.equal(default3kw.thermal.converged, true);
    assert.equal(default3kw.thermal.thermalRunaway, false);
    assert.ok(default3kw.thermal.maxTj_C < 125);

    // At 1.2kW, both ambient (R_thJA) and heatsink (R_thJC + R_thCS) converge cleanly
    const ambientRes = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      pRated_W: 1200,
      thermalModel: 'ambient',
      tRef_C: 45,
    });
    assert.equal(ambientRes.valid, true);
    assert.equal(ambientRes.thermal.model, 'ambient');
    assert.equal(ambientRes.thermal.converged, true);
    assert.equal(ambientRes.thermal.thermalRunaway, false);
    assert.equal(ambientRes.thermal.rthEffPri_CPerW, DEFAULT_CYCLOCONVERTER_PARAMS.rthJaPri_CPerW);
    assert.equal(ambientRes.thermal.rthEffSec_CPerW, DEFAULT_CYCLOCONVERTER_PARAMS.rthJaSec_CPerW);

    // Verify self-consistent electro-thermal fixed point: T_j = T_ref + P_die_per_fet * R_th_eff
    const expectedTjPri =
      ambientRes.thermal.tRef_C +
      ambientRes.thermal.priDieLossPerFet_W * ambientRes.thermal.rthEffPri_CPerW;
    const expectedTjSec =
      ambientRes.thermal.tRef_C +
      ambientRes.thermal.secDieLossPerFet_W * ambientRes.thermal.rthEffSec_CPerW;
    assert.ok(Math.abs(ambientRes.thermal.tjPri_C - expectedTjPri) < 0.05);
    assert.ok(Math.abs(ambientRes.thermal.tjSec_C - expectedTjSec) < 0.05);

    // Verify gate drive loss is excluded from die thermal dissipation
    const expectedPriDie =
      (ambientRes.losses.priConduction_W + ambientRes.losses.priSwitching_W) /
      (4 * DEFAULT_CYCLOCONVERTER_PARAMS.nParallelPri);
    const expectedSecDie =
      (ambientRes.losses.secConduction_W +
        ambientRes.losses.secDeadTime_W +
        ambientRes.losses.secSwitching_W) /
      (8 * DEFAULT_CYCLOCONVERTER_PARAMS.nParallelSec);
    assert.ok(Math.abs(ambientRes.thermal.priDieLossPerFet_W - expectedPriDie) < 1e-9);
    assert.ok(Math.abs(ambientRes.thermal.secDieLossPerFet_W - expectedSecDie) < 1e-9);

    // Heatsink model uses R_thJC + R_thCS -> dramatically lower junction temperature & hot R_ds(on), higher efficiency
    const heatsinkRes = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      pRated_W: 1200,
      thermalModel: 'heatsink',
      tRef_C: 45,
    });
    assert.equal(heatsinkRes.valid, true);
    assert.equal(heatsinkRes.thermal.model, 'heatsink');
    assert.equal(heatsinkRes.thermal.converged, true);
    assert.ok(
      Math.abs(
        heatsinkRes.thermal.rthEffPri_CPerW -
          (DEFAULT_CYCLOCONVERTER_PARAMS.rthJcPri_CPerW + DEFAULT_CYCLOCONVERTER_PARAMS.rthCsPri_CPerW),
      ) < 1e-9,
    );
    assert.ok(heatsinkRes.thermal.maxTj_C < ambientRes.thermal.maxTj_C);
    assert.ok(heatsinkRes.thermal.rdsOnPriHot_mOhm < ambientRes.thermal.rdsOnPriHot_mOhm);
    assert.ok(heatsinkRes.thermal.rdsOnSecHot_mOhm < ambientRes.thermal.rdsOnSecHot_mOhm);
    assert.ok(heatsinkRes.losses.totalLoss_W < ambientRes.losses.totalLoss_W);
    assert.ok(heatsinkRes.losses.efficiency_pct > ambientRes.losses.efficiency_pct);

    // Higher ambient temperature increases T_j and conduction losses via positive alpha
    const hotAmbRes = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      pRated_W: 1200,
      thermalModel: 'ambient',
      tRef_C: 85,
    });
    assert.ok(hotAmbRes.thermal.maxTj_C > ambientRes.thermal.maxTj_C);
    assert.ok(hotAmbRes.losses.priConduction_W > ambientRes.losses.priConduction_W);
    assert.ok(hotAmbRes.losses.secConduction_W > ambientRes.losses.secConduction_W);
    assert.ok(hotAmbRes.losses.efficiency_pct < ambientRes.losses.efficiency_pct);

    // Sub-25°C heatsink reduces R_ds(on) below 25°C nominal value
    const coldSinkRes = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      thermalModel: 'heatsink',
      tRef_C: -10,
      pRated_W: 1000,
    });
    assert.ok(coldSinkRes.thermal.tjPri_C < 25);
    assert.ok(coldSinkRes.thermal.rdsOnPriHot_mOhm < DEFAULT_CYCLOCONVERTER_PARAMS.rdsOnPri_mOhm);
  });

  it('triggers over-temperature warnings and clamps thermal runaway above 250°C', () => {
    const warnRes = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      thermalModel: 'ambient',
      tRef_C: 80,
      rthJaPri_CPerW: 14,
      rthJaSec_CPerW: 14,
    });
    assert.equal(warnRes.valid, true);
    assert.ok(warnRes.thermal.maxTj_C > 125);
    assert.ok(
      warnRes.warnings.some(
        (w) => w.includes('高温降额警戒') || w.includes('结温超限告警') || w.includes('严重过温'),
      ),
    );

    const runawayRes = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      thermalModel: 'ambient',
      tRef_C: 85,
      rthJaPri_CPerW: 45,
      rthJaSec_CPerW: 45,
      alphaPri_pctPerC: 0.9,
      alphaSec_pctPerC: 0.9,
    });
    assert.equal(runawayRes.valid, true);
    assert.equal(runawayRes.thermal.thermalRunaway, true);
    assert.equal(runawayRes.thermal.overTempRunaway175, true);
    assert.ok(runawayRes.thermal.maxTj_C <= 250);
    assert.ok(runawayRes.warnings.some((w) => w.includes('严重过温 / 热失控告警')));
  });

  it('synthesizes 2 high-frequency switching cycles consistently for microscope view', () => {
    const wf = synthesizeHighFreqWaveforms(DEFAULT_CYCLOCONVERTER_PARAMS, 90, 100);
    assert.equal(wf.time_us.length, 201);
    assert.ok(Math.abs(wf.time_us[wf.time_us.length - 1] - 2 * wf.period_us) < 1e-2);
    assert.ok(wf.iLrPeak_A > 0);
    assert.ok(wf.vCrPeak_V > 0);
    // High-frequency microscope waveform includes primary & magnetizing currents
    assert.equal(wf.iPri_A.length, wf.time_us.length);
    assert.equal(wf.iLm_A.length, wf.time_us.length);
    assert.ok(wf.iLmPeak_A > 0);
    assert.ok(wf.iPriPeak_A > 0);
    for (let idx = 0; idx < wf.time_us.length; idx++) {
      const expectedPri = DEFAULT_CYCLOCONVERTER_PARAMS.turnsRatio_n * wf.iLr_A[idx] + wf.iLm_A[idx];
      assert.ok(
        Math.abs(wf.iPri_A[idx] - expectedPri) < 0.005,
        `Sample ${idx}: i_p (${wf.iPri_A[idx]}) != n*i_Lr + i_Lm (${expectedPri})`,
      );
    }
    // Near zero crossing (15 deg), v_g is much lower than n*V_dc, so secondary typically loses ZVS
    const wfLow = synthesizeHighFreqWaveforms(DEFAULT_CYCLOCONVERTER_PARAMS, 15, 100);
    assert.equal(wfLow.secZvs, false);
  });

  it('models primary magnetizing inductance L_m accurately for peak/RMS, ZVS assistance, and large-Lm limit', () => {
    // 1. Exact triangular magnetizing current at alpha_p = 0: I_Lm,pk = V_dc / (4 * f_s * L_m)
    const lm_uH = 400;
    const resZeroAlpha = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      lm_uH,
      alphaPri_deg: 0,
    });
    assert.equal(resZeroAlpha.valid, true);
    const expectedILmPk0 =
      DEFAULT_CYCLOCONVERTER_PARAMS.vDc_V /
      (4 * DEFAULT_CYCLOCONVERTER_PARAMS.fSw_kHz * 1e3 * lm_uH * 1e-6);
    const expectedILmRms0 = expectedILmPk0 / Math.sqrt(3);
    assert.ok(
      Math.abs(resZeroAlpha.stress.iLmPeakMax_A - expectedILmPk0) < 1e-6,
      `Expected I_Lm,pk=${expectedILmPk0}, got ${resZeroAlpha.stress.iLmPeakMax_A}`,
    );
    assert.ok(
      Math.abs(resZeroAlpha.stress.iLmRmsTotal_A - expectedILmRms0) < 1e-6,
      `Expected I_Lm,rms=${expectedILmRms0}, got ${resZeroAlpha.stress.iLmRmsTotal_A}`,
    );

    // 2. Exact trapezoidal magnetizing current at alpha_p = 60 deg
    const alphaDeg = 60;
    const alphaRad = (alphaDeg * Math.PI) / 180;
    const resTrapezoid = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      lm_uH,
      alphaPri_deg: alphaDeg,
    });
    const expectedILmPk60 = expectedILmPk0 * (1 - alphaRad / Math.PI);
    const expectedILmRms60 = expectedILmPk60 * Math.sqrt((Math.PI + 2 * alphaRad) / (3 * Math.PI));
    assert.ok(Math.abs(resTrapezoid.stress.iLmPeakMax_A - expectedILmPk60) < 1e-6);
    assert.ok(Math.abs(resTrapezoid.stress.iLmRmsTotal_A - expectedILmRms60) < 1e-6);

    // 3. Smaller L_m increases magnetizing current, makes primary turn-on current more negative (assists ZVS),
    //    leaves secondary i_Lr unchanged, and increases primary RMS current
    const resSmallLm = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      lm_uH: 150,
    });
    const resLargeLm = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      lm_uH: 1e7,
    });
    assert.ok(Math.abs(resSmallLm.stress.iLrRmsTotal_A - resLargeLm.stress.iLrRmsTotal_A) < 1e-9);
    assert.ok(resSmallLm.stress.iLmPeakMax_A > resLargeLm.stress.iLmPeakMax_A);
    assert.ok(resSmallLm.slices[90].iPriTurnOn_A < resLargeLm.slices[90].iPriTurnOn_A);
    assert.ok(resSmallLm.stress.iPriRmsTotal_A > resLargeLm.stress.iPriRmsTotal_A);

    // 4. Very large L_m converges to ideal I_p,rms = n * I_Lr,rms
    assert.ok(
      Math.abs(
        resLargeLm.stress.iPriRmsTotal_A -
          DEFAULT_CYCLOCONVERTER_PARAMS.turnsRatio_n * resLargeLm.stress.iLrRmsTotal_A,
      ) < 1e-3,
    );

    // 5. Rejects non-positive L_m
    const invalidLm = calculateCycloconverterDab({
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      lm_uH: 0,
    });
    assert.equal(invalidLm.valid, false);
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

function assertFiniteTrajectory(res: OptimizationRunResult, label: string) {
  assert.equal(res.valid, true, `${label}: expected valid result`);
  assert.equal(res.trajectory.length, 180, `${label}: expected 180 trajectory points`);

  const numericSummaryFields: Array<keyof typeof res.summary> = [
    'avgEfficiency',
    'totalLoss_W',
    'maxIrms',
    'rmsILrTotal',
    'maxIpeak',
    'zvsCoveragePri',
    'zvsCoverageSec',
    'zvsCoverageFull',
    'maxPhiDeg',
    'powerTrackingErrorPct',
    'solveTimeMs',
  ];
  for (const field of numericSummaryFields) {
    const val = res.summary[field];
    assert.equal(Number.isFinite(val), true, `${label}: summary.${field} must be finite, got ${val}`);
  }

  for (let i = 0; i < res.trajectory.length; i++) {
    const pt = res.trajectory[i];
    for (const key of [
      'theta',
      'v_ac',
      'p_ref',
      'p_actual',
      'D1',
      'D2',
      'phi',
      'fs',
      'I_rms',
      'I_peak',
      'loss_total',
      'loss_cond',
      'loss_sw',
      'loss_core',
    ] as const) {
      assert.equal(
        Number.isFinite(pt[key]),
        true,
        `${label}: point[${i}].${key} must be finite, got ${pt[key]}`,
      );
    }
    // Quarter-cycle exact symmetry check
    const mirror = res.trajectory[res.trajectory.length - 1 - i];
    assert.ok(Math.abs(pt.fs - mirror.fs) < 1e-9, `${label}: fs symmetry mismatch at i=${i}`);
    assert.ok(Math.abs(pt.D1 - mirror.D1) < 1e-9, `${label}: D1 symmetry mismatch at i=${i}`);
    assert.ok(Math.abs(pt.D2 - mirror.D2) < 1e-9, `${label}: D2 symmetry mismatch at i=${i}`);
    assert.ok(Math.abs(pt.I_rms - mirror.I_rms) < 1e-9, `${label}: I_rms symmetry mismatch at i=${i}`);
  }
}

describe('Cycloconverter-DAB Multi-Strategy Optimization Architecture', () => {
  const testConditions = [
    {
      name: '轻载 15% (450W)',
      params: { ...DEFAULT_CYCLOCONVERTER_PARAMS, pRated_W: 450 },
    },
    {
      name: '重载 100% (3000W)',
      params: { ...DEFAULT_CYCLOCONVERTER_PARAMS, pRated_W: 3000 },
    },
    {
      name: '宽压高母线 (550V DC, 2000W)',
      params: { ...DEFAULT_CYCLOCONVERTER_PARAMS, vDc_V: 550, pRated_W: 2000 },
    },
    {
      name: '宽压低母线 (320V DC, 1800W)',
      params: { ...DEFAULT_CYCLOCONVERTER_PARAMS, vDc_V: 320, pRated_W: 1800 },
    },
  ];

  const allIds: OptimizationStrategyId[] = OPTIMIZATION_STRATEGIES.map((s) => s.id);

  for (const cond of testConditions) {
    it(`verifies all 5 strategies under ${cond.name}: finite, symmetric, power-tracking, and Strategy 3/4 >= Fixed-Freq`, () => {
      const resultsById = new Map<OptimizationStrategyId, OptimizationRunResult>();

      for (const id of allIds) {
        const res = runOptimizationStrategy(id, {
          params: cond.params,
          objective: 'min_loss',
          samplePoints: 180,
        });
        assertFiniteTrajectory(res, `${cond.name} / ${id}`);

        // Power curve strictly tracks P_ref(theta) = 2 * P_avg * sin^2(theta)
        assert.equal(
          res.summary.hasPowerLimitViolation,
          false,
          `${cond.name} / ${id}: unexpected power limit violation`,
        );
        assert.ok(
          res.summary.powerTrackingErrorPct < 0.1,
          `${cond.name} / ${id}: power tracking error too high (${res.summary.powerTrackingErrorPct.toFixed(3)}%)`,
        );

        // Verify exact reference formula p_ref(theta) = 2 * P_avg * sin^2(theta)
        const midPt = res.trajectory[90];
        const expectedMidP = 2 * cond.params.pRated_W * Math.sin((midPt.theta * Math.PI) / 180) ** 2;
        assert.ok(
          Math.abs(midPt.p_ref - expectedMidP) < 1e-3 && Math.abs(midPt.p_actual - expectedMidP) < 1.0,
          `${cond.name} / ${id}: mid-cycle power mismatch`,
        );

        resultsById.set(id, res);
      }

      const fixedLoss = resultsById.get('fixed_freq_kkt')!.summary.totalLoss_W;
      const gridLoss = resultsById.get('adaptive_grid_coord')!.summary.totalLoss_W;
      const psoLoss = resultsById.get('coupled_pso')!.summary.totalLoss_W;

      // Strategy 3 & Strategy 4 must not be worse than fixed-frequency KKT (allowing tiny smoothness margin)
      assert.ok(
        gridLoss <= fixedLoss + 0.5,
        `${cond.name}: Strategy 3 loss (${gridLoss.toFixed(2)}W) should be <= Fixed-Freq (${fixedLoss.toFixed(2)}W)`,
      );
      assert.ok(
        psoLoss <= fixedLoss + 1.0,
        `${cond.name}: Strategy 4 PSO loss (${psoLoss.toFixed(2)}W) should be <= Fixed-Freq (${fixedLoss.toFixed(2)}W)`,
      );

      // Verify single-source-of-truth physics consistency with calculateCycloconverterDab()
      const pfmRes = resultsById.get('pfm_tps_decoupled')!;
      const fullEngineRes = calculateCycloconverterDab(
        cond.params,
        undefined,
        trajectoryToControlSchedule(pfmRes.trajectory),
      );
      assert.ok(
        Math.abs(fullEngineRes.losses.totalLoss_W - pfmRes.summary.totalLoss_W) < 1e-4,
        `${cond.name}: engine vs strategy loss mismatch (${fullEngineRes.losses.totalLoss_W} vs ${pfmRes.summary.totalLoss_W})`,
      );
      assert.ok(
        Math.abs(fullEngineRes.losses.efficiency_pct - pfmRes.summary.avgEfficiency) < 1e-4,
        `${cond.name}: engine vs strategy efficiency mismatch`,
      );
    });
  }

  it('supports min_current and zvs_priority objectives on Strategy 3 & 4 without NaN', () => {
    const lightHighBus = {
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
      vDc_V: 500,
      pRated_W: 600,
    };

    const fixedMinI = runOptimizationStrategy('fixed_freq_kkt', {
      params: lightHighBus,
      objective: 'min_current',
      samplePoints: 180,
    });
    const gridMinI = runOptimizationStrategy('adaptive_grid_coord', {
      params: lightHighBus,
      objective: 'min_current',
      samplePoints: 180,
    });
    const psoZvs = runOptimizationStrategy('coupled_pso', {
      params: lightHighBus,
      objective: 'zvs_priority',
      samplePoints: 180,
    });

    assertFiniteTrajectory(fixedMinI, 'fixed_freq_kkt/min_current');
    assertFiniteTrajectory(gridMinI, 'adaptive_grid_coord/min_current');
    assertFiniteTrajectory(psoZvs, 'coupled_pso/zvs_priority');

    assert.ok(
      gridMinI.summary.rmsILrTotal <= fixedMinI.summary.rmsILrTotal + 0.15,
      `Expected Strategy 3 RMS current (${gridMinI.summary.rmsILrTotal.toFixed(2)}A) <= Fixed-Freq (${fixedMinI.summary.rmsILrTotal.toFixed(2)}A)`,
    );
  });
});
