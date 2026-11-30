import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildWindingsPatch,
  calculateFlyback,
  DEFAULT_FLYBACK_PARAMS,
  FLYBACK_SCENARIOS,
  parseSecondaryWindings,
  synthesizeFlybackWaveforms,
  type FlybackSecondaryWinding,
} from '../src/topologies/flyback/engine.ts';

describe('Flyback Converter Physics & Multi-Switch Array Engine', () => {
  it('computes default 800V->24V 240W 2S1P CCM operating point accurately', () => {
    const res = calculateFlyback(DEFAULT_FLYBACK_PARAMS);

    assert.equal(res.valid, true);
    assert.equal(res.pOut_W, 240);
    assert.equal(res.nSeries, 2);
    assert.equal(res.nParallel, 1);
    assert.equal(res.totalPriSwitches, 2);

    // SR mode: V_f = 0 -> V_or = n * V_out = 10 * 24 = 240 V
    assert.ok(Math.abs(res.vOr_V - 240) < 1e-9);
    // L_lk = 2% * 800 uH = 16 uH
    assert.ok(Math.abs(res.lLk_uH - 16) < 1e-9);

    // CCM mode at nominal 800V
    assert.equal(res.nominal.mode, 'CCM');
    const expectedD = 240 / (800 + 240);
    assert.ok(Math.abs(res.nominal.dutyCycle - expectedD) < 1e-9);
    assert.ok(res.nominal.iValPri_A > 0);
    assert.ok(res.nominal.iPkPri_A > res.nominal.iValPri_A);

    // Max single-switch V_ds at V_in_max = 1000V: (1000 + 340) / 2 * 1.1 = 737 V
    const expectedVdsMax = ((1000 + 340) / 2) * 1.1;
    assert.ok(Math.abs(res.vdsSingleMax_V - expectedVdsMax) < 1e-9);
    // 737V < 0.8 * 1200V = 960V -> no overvoltage warning
    assert.equal(
      res.warnings.some((w) => w.code === 'VDS_OVER_RATED' || w.code === 'VDS_DERATING'),
      false,
    );

    // Loss sum consistency (including transformer core & copper losses)
    const L = res.nominal.losses;
    const sum =
      L.priConductionTotal_W +
      L.priSwitchingTotal_W +
      L.rcdClamp_W +
      L.secRectification_W +
      L.gateDriveTotal_W +
      L.xfmrCore_W +
      L.xfmrCopper_W;
    assert.ok(Math.abs(sum - L.totalLoss_W) < 1e-9);
    assert.ok(Math.abs(L.xfmrCore_W + L.xfmrCopper_W - L.xfmrTotal_W) < 1e-9);
    assert.ok(L.xfmrCore_W > 0 && L.xfmrCopper_W > 0);
    const expectedEff = (240 / (240 + L.totalLoss_W)) * 100;
    assert.ok(Math.abs(L.efficiency_pct - expectedEff) < 1e-9);
    assert.ok(L.efficiency_pct > 80 && L.efficiency_pct < 99);
  });

  it('transitions smoothly across CCM / BCM / DCM without NaN or discontinuity', () => {
    const base = calculateFlyback(DEFAULT_FLYBACK_PARAMS);
    const lCrit = base.nominal.lCrit_uH;
    assert.ok(lCrit > 0 && Number.isFinite(lCrit));

    // Exactly at boundary L_m = L_crit -> BCM
    const atBcm = calculateFlyback({ ...DEFAULT_FLYBACK_PARAMS, lm_uH: lCrit });
    assert.equal(atBcm.valid, true);
    assert.equal(atBcm.nominal.mode, 'BCM');
    assert.ok(atBcm.nominal.iValPri_A < 1e-6);

    // Just below and just above L_crit should have continuous I_pk, I_rms, D
    const justBelow = calculateFlyback({ ...DEFAULT_FLYBACK_PARAMS, lm_uH: lCrit * 0.999 });
    const justAbove = calculateFlyback({ ...DEFAULT_FLYBACK_PARAMS, lm_uH: lCrit * 1.001 });
    assert.ok(Math.abs(justBelow.nominal.dutyCycle - justAbove.nominal.dutyCycle) < 1e-3);
    assert.ok(Math.abs(justBelow.nominal.iPkPri_A - justAbove.nominal.iPkPri_A) < 1e-2);
    assert.ok(Math.abs(justBelow.nominal.iRmsPri_A - justAbove.nominal.iRmsPri_A) < 1e-2);

    // Light load DCM (small L_m / low I_out)
    const dcm = calculateFlyback({ ...DEFAULT_FLYBACK_PARAMS, lm_uH: 150, iOut_A: 2 });
    assert.equal(dcm.valid, true);
    assert.equal(dcm.nominal.mode, 'DCM');
    assert.equal(dcm.nominal.iValPri_A, 0);
    assert.ok(dcm.nominal.dutyCycle + dcm.nominal.dutyCycleSec < 1);
    // DCM has ZCS turn-on -> turn-on overlap loss must be 0, Coss loss > 0
    assert.equal(dcm.nominal.losses.priTurnOnOverlap_W, 0);
    assert.ok(dcm.nominal.losses.priCoss_W > 0);
  });

  it('scales voltage stress, current stress, and conduction loss properly for N_s=2, N_p=2 array', () => {
    const p11 = calculateFlyback({
      ...DEFAULT_FLYBACK_PARAMS,
      nSeries: 1,
      nParallel: 1,
      kvUnbal: 1.0,
      kiUnbal: 1.0,
    });
    const p21 = calculateFlyback({
      ...DEFAULT_FLYBACK_PARAMS,
      nSeries: 2,
      nParallel: 1,
      kvUnbal: 1.0,
      kiUnbal: 1.0,
    });
    const p22 = calculateFlyback({
      ...DEFAULT_FLYBACK_PARAMS,
      nSeries: 2,
      nParallel: 2,
      kvUnbal: 1.0,
      kiUnbal: 1.0,
    });

    // Series doubles conduction loss and halves per-switch V_ds
    assert.ok(Math.abs(p21.vdsSingleMax_V - p11.vdsSingleMax_V / 2) < 1e-9);
    assert.ok(
      Math.abs(p21.nominal.losses.priConductionTotal_W - 2 * p11.nominal.losses.priConductionTotal_W) <
        1e-9,
    );

    // Adding 2x parallel halves per-switch RMS current and halves total conduction loss (back to 1x of 1S1P)
    assert.ok(Math.abs(p22.nominal.iRmsSingle_A - p21.nominal.iRmsSingle_A / 2) < 1e-9);
    assert.ok(
      Math.abs(p22.nominal.losses.priConductionTotal_W - p11.nominal.losses.priConductionTotal_W) <
        1e-9,
    );
    // Gate drive loss scales linearly with N_s * N_p (4x for 2S2P vs 1S1P)
    assert.ok(
      Math.abs(p22.nominal.losses.priGateDrive_W - 4 * p11.nominal.losses.priGateDrive_W) < 1e-9,
    );
  });

  it('switches cleanly between Diode and Synchronous Rectification modes', () => {
    const sr = calculateFlyback({
      ...DEFAULT_FLYBACK_PARAMS,
      secWindingsJson: '',
      secRectMode: 'sr',
    });
    const diode = calculateFlyback({
      ...DEFAULT_FLYBACK_PARAMS,
      secWindingsJson: '',
      secRectMode: 'diode',
      vfSec_V: 0.7,
    });

    assert.equal(sr.valid, true);
    assert.equal(diode.valid, true);
    // Diode V_or includes V_f: 10 * (24 + 0.7) = 247 V vs SR 240 V
    assert.ok(Math.abs(diode.vOr_V - 247) < 1e-9);
    assert.ok(Math.abs(sr.vOr_V - 240) < 1e-9);
    // Diode conduction loss = V_f * I_out = 0.7 * 10 = 7 W, secGateDrive = 0
    assert.ok(Math.abs(diode.nominal.losses.secRectification_W - 7.0) < 1e-9);
    assert.equal(diode.nominal.losses.secGateDrive_W, 0);
    assert.ok(sr.nominal.losses.secGateDrive_W > 0);
  });

  it('supports multi-winding outputs with custom names, different turns ratios, and main feedback selection', () => {
    const windings: FlybackSecondaryWinding[] = [
      {
        id: 'w-main',
        name: '主控 +24V',
        vOut_V: 24,
        iOut_A: 5,
        turnsRatio_n: 10,
        rectMode: 'sr',
        vf_V: 0.65,
        rdsOn_mOhm: 2,
        qg_nC: 100,
        vgs_V: 10,
        isMainFeedback: true,
      },
      {
        id: 'w-aux',
        name: '驱动电源 +15V',
        vOut_V: 15,
        iOut_A: 2,
        turnsRatio_n: 15.3,
        rectMode: 'diode',
        vf_V: 0.65,
        rdsOn_mOhm: 5,
        qg_nC: 50,
        vgs_V: 10,
        isMainFeedback: false,
      },
      {
        id: 'w-logic',
        name: '逻辑 +5V',
        vOut_V: 5,
        iOut_A: 4,
        turnsRatio_n: 30, // deliberately mismatched vs ideal ~43.6
        rectMode: 'diode',
        vf_V: 0.5,
        rdsOn_mOhm: 5,
        qg_nC: 50,
        vgs_V: 10,
        isMainFeedback: false,
      },
    ];

    const params = {
      ...DEFAULT_FLYBACK_PARAMS,
      ...buildWindingsPatch(windings),
    };
    const res = calculateFlyback(params);
    assert.equal(res.valid, true);
    assert.equal(res.windings.length, 3);
    assert.equal(res.mainFeedbackWinding.name, '主控 +24V');
    // Total P_out = 24*5 + 15*2 + 5*4 = 120 + 30 + 20 = 170 W
    assert.ok(Math.abs(res.pOut_W - 170) < 1e-9);
    // V_or governed by main feedback winding (24V * 10 = 240V)
    assert.ok(Math.abs(res.vOr_V - 240) < 1e-9);
    // Mismatch warning triggered for w-logic
    assert.ok(res.warnings.some((w) => w.code === 'TURNS_MISMATCH_w-logic'));

    // Switching main feedback to w-aux updates V_or to 15.3 * (15 + 0.65) = 239.445 V
    const switched = windings.map((w) => ({
      ...w,
      isMainFeedback: w.id === 'w-aux',
    }));
    const resSwitched = calculateFlyback({
      ...DEFAULT_FLYBACK_PARAMS,
      ...buildWindingsPatch(switched),
    });
    assert.equal(resSwitched.mainFeedbackWinding.id, 'w-aux');
    assert.ok(Math.abs(resSwitched.vOr_V - 15.3 * 15.65) < 1e-6);

    // Waveforms include all 3 secondary windings
    const wf = synthesizeFlybackWaveforms(
      params,
      res.nominal,
      res.vOr_V,
      res.lLk_uH,
      2.5,
      100,
    );
    assert.equal(wf.iSecByWinding.length, 3);
    assert.equal(wf.iSecByWinding[1].name, '驱动电源 +15V');

    // Serialization roundtrip preserves custom names and feedback flag
    const parsedBack = parseSecondaryWindings(params);
    assert.equal(parsedBack.length, 3);
    assert.equal(parsedBack[1].name, '驱动电源 +15V');
    assert.equal(parsedBack[0].isMainFeedback, true);
    assert.equal(parsedBack[1].isMainFeedback, false);
  });

  it('rejects invalid V_clamp <= V_or and triggers derating warnings when V_ds exceeds 80%', () => {
    const badClamp = calculateFlyback({
      ...DEFAULT_FLYBACK_PARAMS,
      vClamp_V: 240, // == V_or
    });
    assert.equal(badClamp.valid, false);
    assert.ok(badClamp.validationError?.includes('V_clamp'));

    const lowRated = calculateFlyback({
      ...DEFAULT_FLYBACK_PARAMS,
      nSeries: 1, // V_ds_max = (1000+340)*1.1 = 1474 V > 1200 V
    });
    assert.equal(lowRated.valid, true);
    assert.ok(lowRated.warnings.some((w) => w.code === 'VDS_OVER_RATED'));
  });

  it('computes flyback transformer core loss, air gap, turns, and saturation warnings using shared core catalog', () => {
    const res = calculateFlyback(DEFAULT_FLYBACK_PARAMS);
    const xf = res.nominal.transformer;

    assert.equal(xf.coreCatalogId, 'PQ1/PQ35/35');
    assert.equal(xf.coreLabel, 'PQ35/35');
    assert.equal(xf.materialId, 'BP95');
    assert.equal(xf.primaryTurns, 50);

    // Check analytical B_pk = L_m * I_pk / (N_p * A_e) in mT
    const expectedBpk_mT =
      ((DEFAULT_FLYBACK_PARAMS.lm_uH * 1e-6 * res.nominal.iPkPri_A) /
        (50 * 181.4e-6)) *
      1e3;
    assert.ok(Math.abs(xf.bpk_mT - expectedBpk_mT) < 1e-6);

    // Check analytical target AL = L_m / N_p^2 (nH/N^2) = 800e-6 / 2500 * 1e9 = 320 nH/N^2
    assert.ok(Math.abs(xf.alRequired_nH - 320) < 1e-6);
    assert.ok(xf.airGap_mm > 0.3 && xf.airGap_mm < 1.5);
    assert.equal(xf.airGapInsufficientTurns, false);

    // Primary + 1 secondary winding (n=10 -> Ns = 5T exact)
    assert.equal(xf.windings.length, 2);
    assert.equal(xf.windings[0].turns, 50);
    assert.equal(xf.windings[1].turns, 5);
    assert.ok(xf.windings[1].turnsRoundError_pct < 1e-6);
    assert.ok(xf.coreLoss_W > 0 && xf.copperLossTotal_W > 0);
    assert.ok(res.transformerWorstSatRatio < 0.8);

    // Force saturation by using tiny core & few turns
    const sat = calculateFlyback({
      ...DEFAULT_FLYBACK_PARAMS,
      xfmrCoreCatalogId: 'EE/EE25/10/6',
      xfmrAe_mm2: 40,
      xfmrLe_mm: 49.7,
      xfmrVe_mm3: 1988,
      xfmrPrimaryTurns: 12,
    });
    assert.equal(sat.valid, true);
    assert.ok(sat.transformerWorstSatRatio >= 1);
    assert.ok(sat.warnings.some((w) => w.code === 'XFMR_SATURATION'));
    assert.ok(sat.warnings.some((w) => w.code === 'XFMR_TURNS_TOO_LOW'));
  });

  it('validates all built-in scenario presets and synthesizes finite waveforms', () => {
    for (const sc of FLYBACK_SCENARIOS) {
      const merged = { ...DEFAULT_FLYBACK_PARAMS, ...sc.patch };
      const res = calculateFlyback(merged);
      assert.equal(res.valid, true, `Scenario ${sc.id} should be valid`);
      assert.ok(
        res.transformerWorstSatRatio < 1,
        `Scenario ${sc.id} transformer should not saturate (satRatio=${res.transformerWorstSatRatio.toFixed(2)})`,
      );

      const wf = synthesizeFlybackWaveforms(
        merged,
        res.nominal,
        res.vOr_V,
        res.lLk_uH,
        2.5,
        150,
      );
      assert.ok(wf.time_us.length > 300);
      assert.ok(wf.vdsSingle_V.every((v) => Number.isFinite(v) && v >= 0));
      assert.ok(wf.iPri_A.every((v) => Number.isFinite(v) && v >= 0));
      assert.ok(wf.iSec_A.every((v) => Number.isFinite(v) && v >= 0));
    }
  });
});
