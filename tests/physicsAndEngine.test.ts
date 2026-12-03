import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { calcInductorLossAtTemp } from '../src/engine/lossModel.ts';
import {
  computeGrid,
  evaluatePoint,
  generateLhsUnitSamples,
  optimize,
  sampleParallel,
} from '../src/engine/optimizer.ts';
import { runSimulation } from '../src/engine/simulator.ts';
import { solveElectroThermal } from '../src/engine/thermalSolver.ts';
import {
  kHzToHz,
  mOhmToOhm,
  nCToC,
  nsToS,
  pFToF,
  uHToH,
} from '../src/engine/units.ts';
import {
  cloneMosfetPreset,
  createDefaultComponents,
} from '../src/presets/devicePresets.ts';
import { interleavedBidirHalfBridgePlugin } from '../src/topologies/interleaved-bidir-half-bridge/index.ts';

function assertClose(actual: number, expected: number, tol = 1e-4): void {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `Expected ${actual} to be within ${tol} of ${expected}`,
  );
}

describe('Unit conversions', () => {
  it('converts standard power electronics units accurately', () => {
    assertClose(uHToH(10), 1e-5, 1e-12);
    assertClose(mOhmToOhm(1.5), 0.0015, 1e-12);
    assertClose(kHzToHz(100), 100000, 1e-9);
    assertClose(nsToS(50), 5e-8, 1e-15);
    assertClose(nCToC(135), 1.35e-7, 1e-15);
    assertClose(pFToF(1450), 1.45e-9, 1e-15);
  });
});

describe('Interleaved Bidirectional Half-Bridge Physics (Layer 1)', () => {
  it('computes 48V->24V 1kW N=2 Buck with 100% ripple cancellation at D=0.5', () => {
    const stress = interleavedBidirHalfBridgePlugin.calculateStress({
      mode: 'buck',
      phaseCount: 2,
      vHigh_V: 48,
      vLow_V: 24,
      pOut_W: 1000,
      fsw_kHz: 100,
      inductance_uH: 10,
      deadTime_ns: 50,
    });

    assert.equal(stress.valid, true);
    assertClose(stress.dutyCycleHS, 0.5, 1e-6);
    assertClose(stress.dutyCycleLS, 0.5, 1e-6);
    assert.equal(stress.conductionMode, 'CCM');

    // I_L,avg = 1000 / 24 / 2 = 20.8333 A
    assertClose(stress.inductor.iAvg_A, 1000 / 24 / 2, 1e-4);
    // deltaI = 24 * (48 - 24) / (48 * 10e-6 * 100e3) = 12.0 A
    assertClose(stress.inductor.deltaI_A, 12.0, 1e-4);
    // D = 0.5 & N = 2 -> exact zero total ripple
    assertClose(stress.inductor.totalDeltaI_A, 0, 1e-6);
    assertClose(stress.inductor.rippleCancelPct, 100, 1e-4);

    const lowCap = stress.capacitors.find((c) => c.id === 'low-side')!;
    const highCap = stress.capacitors.find((c) => c.id === 'high-side')!;
    assertClose(lowCap.iRms_A, 0, 1e-5);
    assertClose(highCap.iRms_A, 12 / (2 * Math.sqrt(3)), 1e-2);

    assert.ok(stress.waveforms);
    assert.equal(stress.waveforms.phaseCurrents.length, 2);
    assert.equal(stress.waveforms.time_us[0], 0);
    assertClose(
      stress.waveforms.time_us[stress.waveforms.time_us.length - 1],
      20,
      1e-4,
    );
  });

  it('computes 100% ripple cancellation for N=3 at D=1/3 and N=4 at D=0.25', () => {
    const s3 = interleavedBidirHalfBridgePlugin.calculateStress({
      mode: 'buck',
      phaseCount: 3,
      vHigh_V: 48,
      vLow_V: 16,
      pOut_W: 1000,
      fsw_kHz: 100,
      inductance_uH: 10,
      deadTime_ns: 50,
    });
    assertClose(s3.inductor.totalDeltaI_A, 0, 1e-6);
    assertClose(s3.inductor.rippleCancelPct, 100, 1e-4);

    const s4 = interleavedBidirHalfBridgePlugin.calculateStress({
      mode: 'buck',
      phaseCount: 4,
      vHigh_V: 48,
      vLow_V: 12,
      pOut_W: 1000,
      fsw_kHz: 100,
      inductance_uH: 10,
      deadTime_ns: 50,
    });
    assertClose(s4.inductor.totalDeltaI_A, 0, 1e-6);
    assertClose(s4.inductor.rippleCancelPct, 100, 1e-4);
  });

  it('matches analytical single-phase (N=1) RMS capacitor currents at D=0.5', () => {
    const stress = interleavedBidirHalfBridgePlugin.calculateStress({
      mode: 'buck',
      phaseCount: 1,
      vHigh_V: 48,
      vLow_V: 24,
      pOut_W: 1000,
      fsw_kHz: 100,
      inductance_uH: 10,
      deadTime_ns: 50,
    });

    const Io = 1000 / 24;
    const dI = 12;
    const D = 0.5;
    const expectedLowCapRms = dI / (2 * Math.sqrt(3));
    const expectedHighCapRms = Math.sqrt(
      Io * Io * D * (1 - D) + (D * dI * dI) / 12,
    );

    assertClose(stress.inductor.totalDeltaI_A, dI, 1e-6);
    assertClose(stress.inductor.rippleCancelPct, 0, 1e-6);
    assertClose(
      stress.capacitors.find((c) => c.id === 'low-side')!.iRms_A,
      expectedLowCapRms,
      1e-2,
    );
    assertClose(
      stress.capacitors.find((c) => c.id === 'high-side')!.iRms_A,
      expectedHighCapRms,
      1e-2,
    );
  });

  it('detects FCCM reverse inductor current at light load and transitions smoothly at BCM', () => {
    const light = interleavedBidirHalfBridgePlugin.calculateStress({
      mode: 'buck',
      phaseCount: 2,
      vHigh_V: 48,
      vLow_V: 24,
      pOut_W: 100,
      fsw_kHz: 100,
      inductance_uH: 10,
      deadTime_ns: 50,
    });

    assert.equal(light.conductionMode, 'FCCM');
    assert.ok(light.inductor.iValley_A < 0);

    const hs = light.switches.find((s) => s.id === 'hs')!;
    const ls = light.switches.find((s) => s.id === 'ls')!;
    assert.equal(hs.iOn_A, 0);
    assertClose(hs.iDtOn_A, Math.abs(light.inductor.iValley_A), 1e-5);
    assertClose(ls.iOff_A, Math.abs(light.inductor.iValley_A), 1e-5);

    // Exact BCM point: I_L,avg = deltaI/2 = 6 A -> P_out = 6 * 2 * 24 = 288 W
    const bcm = interleavedBidirHalfBridgePlugin.calculateStress({
      mode: 'buck',
      phaseCount: 2,
      vHigh_V: 48,
      vLow_V: 24,
      pOut_W: 288,
      fsw_kHz: 100,
      inductance_uH: 10,
      deadTime_ns: 50,
    });
    assert.equal(bcm.conductionMode, 'BCM');
    assertClose(bcm.inductor.iValley_A, 0, 1e-6);
  });

  it('models Boost mode with LS as active switch and HS as synchronous rectifier', () => {
    const boost = interleavedBidirHalfBridgePlugin.calculateStress({
      mode: 'boost',
      phaseCount: 2,
      vHigh_V: 48,
      vLow_V: 24,
      pOut_W: 1000,
      fsw_kHz: 100,
      inductance_uH: 10,
      deadTime_ns: 50,
    });

    assert.equal(boost.valid, true);
    assertClose(boost.dutyCycleHS, 0.5, 1e-6);
    assertClose(boost.dutyCycleLS, 0.5, 1e-6);

    const hs = boost.switches.find((s) => s.id === 'hs')!;
    const ls = boost.switches.find((s) => s.id === 'ls')!;
    assert.equal(ls.isActiveSwitch, true);
    assert.equal(hs.isActiveSwitch, false);
    assert.ok(ls.iOn_A > 0);
    assert.ok(ls.iOff_A > 0);
    assert.equal(hs.iOn_A, 0);
    assert.ok(hs.iDtOn_A > 0);
  });

  it('rejects invalid voltage configuration (V_L >= V_H)', () => {
    const invalid = interleavedBidirHalfBridgePlugin.calculateStress({
      mode: 'buck',
      phaseCount: 2,
      vHigh_V: 24,
      vLow_V: 48,
      pOut_W: 1000,
      fsw_kHz: 100,
      inductance_uH: 10,
      deadTime_ns: 50,
    });
    assert.equal(invalid.valid, false);
    assert.ok(invalid.validationError);
  });
});

describe('Electro-Thermal Coupling & Loss Engine (Layer 2)', () => {
  it('sums all 11 loss breakdown buckets identically to totalLoss_W and satisfies efficiency formula', () => {
    const components = createDefaultComponents();
    const result = runSimulation(
      interleavedBidirHalfBridgePlugin,
      interleavedBidirHalfBridgePlugin.defaultParams,
      components,
    );

    assert.equal(result.stress.valid, true);
    assert.equal(result.thermal.converged, true);

    const b = result.breakdown;
    const sum11 =
      b.hsConduction_W +
      b.hsSwitching_W +
      b.lsConduction_W +
      b.lsSwitching_W +
      b.reverseRecovery_W +
      b.deadTime_W +
      b.gateDrive_W +
      b.coss_W +
      b.inductorTotal_W +
      b.capacitorEsr_W +
      b.lineResistance_W;

    assertClose(sum11, result.totalLoss_W, 1e-9);
    const expectedEff =
      (result.stress.pOut_W / (result.stress.pOut_W + result.totalLoss_W)) * 100;
    assertClose(result.efficiency_pct, expectedEff, 1e-9);
    assert.equal(result.sweep.length, 19);
  });

  it('splits turn-on / turn-off losses and models body-diode reverse recovery on the hard-switching FET', () => {
    const components = createDefaultComponents();
    const stress = interleavedBidirHalfBridgePlugin.calculateStress(
      interleavedBidirHalfBridgePlugin.defaultParams,
      { includeWaveforms: false },
    );
    const res = solveElectroThermal(stress, components);
    const hs = res.switches.find((s) => s.id === 'hs')!;
    const ls = res.switches.find((s) => s.id === 'ls')!;

    assertClose(hs.turnOn_W + hs.turnOff_W, hs.switching_W, 1e-9);
    assert.ok(hs.turnOn_W > 0);
    assert.ok(hs.turnOff_W > hs.turnOn_W); // peak > valley current in CCM

    // Buck CCM: HS hard turn-on commutates LS body diode -> Qrr loss on HS only
    const qrr = components.lsMosfet.qrr_nC ?? 0;
    assert.ok(qrr > 0);
    const expectedRr =
      qrr * 1e-9 * components.lsMosfet.nParallel * stress.switches[0].vds_V *
      stress.fsw_kHz * 1e3 * stress.phaseCount;
    assertClose(hs.reverseRecovery_W, expectedRr, 1e-9);
    assertClose(ls.reverseRecovery_W, 0, 1e-12); // LS turns on at ZVS
    assertClose(
      res.breakdown.reverseRecovery_W,
      hs.reverseRecovery_W + ls.reverseRecovery_W,
      1e-12,
    );

    // FCCM light load: both FETs turn on at ZVS -> no reverse recovery
    const lightStress = interleavedBidirHalfBridgePlugin.calculateStress(
      { ...interleavedBidirHalfBridgePlugin.defaultParams, pOut_W: 100 },
      { includeWaveforms: false },
    );
    const lightRes = solveElectroThermal(lightStress, components);
    assertClose(lightRes.breakdown.reverseRecovery_W, 0, 1e-12);
  });

  it('scales MOSFET losses accurately when nParallel = 2 at fixed junction temperature', () => {
    const stress = interleavedBidirHalfBridgePlugin.calculateStress(
      interleavedBidirHalfBridgePlugin.defaultParams,
      { includeWaveforms: false },
    );

    const comp1 = createDefaultComponents();
    comp1.thermal = { model: 'ambient', tRef_C: 25 };
    comp1.hsMosfet = {
      ...cloneMosfetPreset('ipt015n10n5'),
      rthJA_CPerW: 0,
      nParallel: 1,
    };
    comp1.lsMosfet = { ...comp1.hsMosfet };

    const comp2 = createDefaultComponents();
    comp2.thermal = { model: 'ambient', tRef_C: 25 };
    comp2.hsMosfet = {
      ...cloneMosfetPreset('ipt015n10n5'),
      rthJA_CPerW: 0,
      nParallel: 2,
    };
    comp2.lsMosfet = { ...comp2.hsMosfet };

    const res1 = solveElectroThermal(stress, comp1);
    const res2 = solveElectroThermal(stress, comp2);

    assertClose(
      res2.breakdown.hsConduction_W,
      res1.breakdown.hsConduction_W / 2,
      1e-9,
    );
    assertClose(
      res2.breakdown.gateDrive_W,
      res1.breakdown.gateDrive_W * 2,
      1e-9,
    );
    assertClose(res2.breakdown.coss_W, res1.breakdown.coss_W * 2, 1e-9);
  });

  it('computes Steinmetz B_ac = 50 mT for 10uH, 12A ripple, 10 turns, 120mm2', () => {
    const stress = interleavedBidirHalfBridgePlugin.calculateStress(
      interleavedBidirHalfBridgePlugin.defaultParams,
      { includeWaveforms: false },
    );
    const indParams = createDefaultComponents().inductor;
    indParams.coreLossMode = 'steinmetz';
    indParams.steinmetz = {
      k: 120,
      alpha: 1.45,
      beta: 2.1,
      ve_cm3: 10,
      ae_mm2: 120,
      turns: 10,
    };

    const indRes = calcInductorLossAtTemp(stress.inductor, indParams, 25);
    assert.ok(indRes.bac_mT !== undefined);
    assertClose(indRes.bac_mT, 50, 1e-4);
    assert.ok(indRes.core_W > 0);
  });

  it('detects thermal runaway without producing NaN or Infinity', () => {
    const comp = createDefaultComponents();
    comp.hsMosfet = {
      ...cloneMosfetPreset('ipt015n10n5'),
      rthJA_CPerW: 80,
      alpha_pctPerC: 1.2,
    };
    comp.lsMosfet = { ...comp.hsMosfet };

    const res = runSimulation(
      interleavedBidirHalfBridgePlugin,
      {
        ...interleavedBidirHalfBridgePlugin.defaultParams,
        pOut_W: 2500,
      },
      comp,
    );

    assert.equal(Number.isFinite(res.thermal.maxTj_C), true);
    assert.equal(res.thermal.overTempRunaway175, true);
    assert.equal(res.thermal.thermalRunaway, true);
  });
});

describe('Loss-feedback closed loop (Boost input current includes losses)', () => {
  const baseParams = {
    ...interleavedBidirHalfBridgePlugin.defaultParams,
    phaseCount: 4,
    vHigh_V: 48,
    vLow_V: 24,
    pOut_W: 2000,
  };

  it('applies lossFeedback_W only to the input-side (low-side) current in Boost', () => {
    const ideal = interleavedBidirHalfBridgePlugin.calculateStress(
      { ...baseParams, mode: 'boost' },
      { includeWaveforms: false },
    );
    const fed = interleavedBidirHalfBridgePlugin.calculateStress(
      { ...baseParams, mode: 'boost' },
      { includeWaveforms: false, lossFeedback_W: 40 },
    );
    assertClose(
      fed.inductor.iAvg_A - ideal.inductor.iAvg_A,
      40 / 24 / 4,
      1e-9,
    );
    assertClose(fed.iInAvg_A - ideal.iInAvg_A, 40 / 24, 1e-9);

    const buckIdeal = interleavedBidirHalfBridgePlugin.calculateStress(
      { ...baseParams, mode: 'buck' },
      { includeWaveforms: false },
    );
    const buckFed = interleavedBidirHalfBridgePlugin.calculateStress(
      { ...baseParams, mode: 'buck' },
      { includeWaveforms: false, lossFeedback_W: 40 },
    );
    assertClose(buckFed.inductor.iAvg_A, buckIdeal.inductor.iAvg_A, 1e-12);
    assertClose(buckFed.iInAvg_A - buckIdeal.iInAvg_A, 40 / 48, 1e-9);
  });

  it('converges so that Boost inductor power equals P_out + totalLoss', () => {
    const components = createDefaultComponents();
    const res = runSimulation(
      interleavedBidirHalfBridgePlugin,
      { ...baseParams, mode: 'boost' },
      components,
    );
    assert.equal(res.stress.valid, true);
    assert.equal(res.thermal.converged, true);
    const inductorPower_W =
      res.stress.inductor.iAvg_A * res.stress.phaseCount * 24;
    assertClose(inductorPower_W, res.stress.pOut_W + res.totalLoss_W, 0.05);
    assertClose(
      res.stress.iInAvg_A * 24,
      res.stress.pOut_W + res.totalLoss_W,
      0.05,
    );
    const expectedEff =
      (res.stress.pOut_W / (res.stress.pOut_W + res.totalLoss_W)) * 100;
    assertClose(res.efficiency_pct, expectedEff, 1e-9);
  });

  it('breaks the D=0.5 symmetry: Boost losses exceed Buck losses with identical FETs', () => {
    const components = createDefaultComponents();
    const buck = runSimulation(
      interleavedBidirHalfBridgePlugin,
      { ...baseParams, mode: 'buck' },
      components,
    );
    const boost = runSimulation(
      interleavedBidirHalfBridgePlugin,
      { ...baseParams, mode: 'boost' },
      components,
    );
    assert.ok(boost.totalLoss_W > buck.totalLoss_W);

    // Buck inductor is on the output side: feedback must not change its losses
    const buckNoFeedback = solveElectroThermal(
      interleavedBidirHalfBridgePlugin.calculateStress(
        { ...baseParams, mode: 'buck' },
        { includeWaveforms: false },
      ),
      components,
    );
    assertClose(buck.totalLoss_W, buckNoFeedback.totalLoss_W, 1e-9);
  });
});

describe('Magnetics: winding copper loss & material core loss (Phase 1)', () => {
  const flatWinding = {
    type: 'flat' as const,
    material: 'copper' as const,
    ccaCopperWeightPct: 10,
    length_m: 1,
    parallel: 1,
    flatWidth_mm: 2,
    flatThickness_mm: 1,
    layers: 1,
    litzStrandDiameter_mm: 0.1,
    litzStrandCount: 100,
  };
  const stress = {
    phaseCount: 1,
    inductance_uH: 10,
    fsw_kHz: 100,
    iAvg_A: 20,
    iRms_A: Math.sqrt(400 + 144 / 12),
    iPeak_A: 26,
    iValley_A: 14,
    deltaI_A: 12,
    totalDeltaI_A: 0,
    rippleCancelPct: 100,
    rippleCancelVsInPhasePct: 0,
  };
  const finiteClose = (a: number, b: number, tol = 1e-3) => {
    assert.ok(Number.isFinite(a), `result not finite: ${a}`);
    assertClose(a, b, tol);
  };

  it('computes flat copper wire DCR and weight from resistivity/geometry', async () => {
    const { calcWindingDc } = await import('../src/engine/magnetics.ts');
    const dc = calcWindingDc(flatWinding);
    finiteClose(dc.dcr25_Ohm * 1e3, 8.62, 1e-6);
    finiteClose(dc.weight_kg * 1e3, 17.92, 1e-6);
    const al = calcWindingDc({ ...flatWinding, material: 'aluminum' });
    finiteClose(al.dcr25_Ohm / dc.dcr25_Ohm, 2.65 / 1.724, 1e-6);
    finiteClose(al.weight_kg / dc.weight_kg, 2700 / 8960, 1e-6);
  });

  it('converts CCA copper weight fraction to area fraction for parallel conduction', async () => {
    const { conductorProps } = await import('../src/engine/magnetics.ts');
    const cca = conductorProps('cca', 10);
    const vCu = 0.1 / 8960 / (0.1 / 8960 + 0.9 / 2700);
    finiteClose(cca.rho25_OhmM, 1 / (vCu / 1.724e-8 + (1 - vCu) / 2.65e-8), 1e-12);
    finiteClose(cca.density_kgM3, 1 / (0.1 / 8960 + 0.9 / 2700), 1e-6);
    assert.ok(cca.rho25_OhmM > 1.724e-8 && cca.rho25_OhmM < 2.65e-8);
  });

  it('matches skin depth and Dowell/round-wire AC resistance factors', async () => {
    const { skinDepth_m, roundWireFr, dowellFr } = await import('../src/engine/magnetics.ts');
    finiteClose(skinDepth_m(1.724e-8, 1e5) * 1e3, 0.209, 0.002);
    finiteClose(roundWireFr(0.1e-3, 0.209e-3), 1 + Math.pow(0.1 / 0.209, 4) / 768, 1e-5);
    finiteClose(dowellFr(0.209e-3, 0.209e-3, 1), 1.0857, 0.001);
    assert.ok(dowellFr(0.209e-3, 0.209e-3, 3) > dowellFr(0.209e-3, 0.209e-3, 1));
  });

  it('splits copper loss into Idc²Rdc + ripple harmonic AC loss', () => {
    const params = {
      ...createDefaultComponents().inductor,
      copperLossMode: 'winding' as const,
      winding: { ...flatWinding, length_m: 0.5, flatThickness_mm: 0.5 },
    };
    const res = calcInductorLossAtTemp(stress, params, 25);
    const rdc = (1.724e-8 * 0.5) / (2 * 0.5 * 1e-6);
    finiteClose(res.copperDc_W ?? NaN, 400 * rdc, 1e-9);
    const pacFund = (144 / 12) * rdc * (res.racOverRdc ?? 1);
    assert.ok((res.copperAc_W ?? 0) >= pacFund);
    assert.ok((res.copperAc_W ?? 0) < pacFund * 1.05);
    finiteClose(res.copper_W, (res.copperDc_W ?? 0) + (res.copperAc_W ?? 0), 1e-9);
    finiteClose(res.dcr25_mOhm ?? NaN, rdc * 1e3, 1e-6);
  });

  it('anchors material core loss to manufacturer Pcv point with temperature interpolation', async () => {
    const { calcMaterialCoreLoss, interpByTemp } = await import('../src/engine/magnetics.ts');
    const { findMaterial } = await import('../src/data/magneticsData.ts');
    const mat = findMaterial('BP95');
    assert.ok(mat);
    const core = { catalogId: null, materialId: 'BP95', ae_mm2: 120, le_mm: 83, ve_mm3: 10000, turns: 10 };
    // ΔI=48A → Bac = 10µH·48/(2·10·120mm²) = 200mT
    const s2 = { ...stress, deltaI_A: 48, iPeak_A: 44, iValley_A: -4 };
    const res = calcMaterialCoreLoss(s2, core, mat, 100);
    finiteClose(res.bac_mT, 200, 1e-6);
    finiteClose(res.core_W, 3.0, 1e-6); // 300 kW/m³ × 10 cm³
    finiteClose(res.bsat_mT, 410, 1e-6);
    finiteClose(interpByTemp(mat.pcv_kW_per_m3, 90), 310, 1e-9);
  });

  it('warns on saturation and coarse litz strands', async () => {
    const { calcMaterialCoreLoss, calcWindingCopperLoss } = await import('../src/engine/magnetics.ts');
    const { findMaterial } = await import('../src/data/magneticsData.ts');
    const mat = findMaterial('BP95');
    assert.ok(mat);
    const core = { catalogId: null, materialId: 'BP95', ae_mm2: 120, le_mm: 83, ve_mm3: 10000, turns: 10 };
    const sat = calcMaterialCoreLoss({ ...stress, iPeak_A: 100, iValley_A: 0 }, core, mat, 100);
    assert.ok(sat.saturationRatio >= 1);
    assert.ok(sat.warnings.some((w) => w.includes('饱和')));
    const coarse = calcWindingCopperLoss(
      { ...flatWinding, type: 'litz', litzStrandDiameter_mm: 0.5, litzStrandCount: 20 },
      stress,
      100,
    );
    assert.ok(coarse.warnings.some((w) => w.includes('利兹')));
  });

  it('keeps legacy manual DCR + manual core loss path unchanged', () => {
    const params = createDefaultComponents().inductor;
    const res = calcInductorLossAtTemp(stress, params, 25);
    finiteClose(res.copper_W, stress.iRms_A ** 2 * 3.5e-3, 1e-9);
    finiteClose(res.core_W, params.coreLossManual_W, 1e-9);
    assert.equal(res.copperDc_W, undefined);
  });

  it('ships valid factory inductor presets referencing real catalog cores', async () => {
    const { INDUCTOR_PRESETS, cloneInductorPreset } = await import('../src/presets/inductorPresets.ts');
    const { findCore } = await import('../src/data/magneticsData.ts');
    assert.ok(INDUCTOR_PRESETS.length >= 3);
    for (const p of INDUCTOR_PRESETS) {
      assert.ok(p.params.core?.catalogId);
      assert.ok(findCore(p.params.core?.catalogId), `missing core ${p.params.core?.catalogId}`);
      assert.equal(p.params.copperLossMode, 'winding');
      assert.equal(p.params.coreLossMode, 'material');
    }
    const a = cloneInductorPreset('pq26-bp95-flat');
    const b = cloneInductorPreset('pq26-bp95-flat');
    assert.notEqual(a.winding, b.winding);
    assert.notEqual(a.core, b.core);
  });
});

describe('Multi-Dimensional Optimizer (Layer 3)', () => {
  it('heatmap grid best cell is feasible and matches a direct re-evaluation', () => {
    const components = createDefaultComponents();
    const params = { ...interleavedBidirHalfBridgePlugin.defaultParams };
    const grid = computeGrid(interleavedBidirHalfBridgePlugin, params, components, {
      x: { key: 'fsw_kHz', min: 50, max: 200 },
      y: { key: 'inductance_uH', min: 4, max: 40 },
      objective: 'rated',
      tjLimit: 150,
      resolution: 12,
    });
    assert.equal(grid.cells.length, 144);
    assert.ok(grid.best);
    assert.equal(grid.best.state, 'ok');
    const re = evaluatePoint(
      interleavedBidirHalfBridgePlugin,
      { ...params, fsw_kHz: grid.best.x, inductance_uH: grid.best.y },
      components,
      'rated',
    );
    assertClose(re.eff, grid.best.eff, 1e-9);
    for (const c of grid.cells) {
      if (c.state === 'ok') assert.ok(c.eff <= grid.best.eff + 1e-9);
    }
  });

  it('coordinate-descent optimization never returns worse efficiency than the current operating point', () => {
    const components = createDefaultComponents();
    const params = { ...interleavedBidirHalfBridgePlugin.defaultParams };
    const current = evaluatePoint(interleavedBidirHalfBridgePlugin, params, components, 'rated');
    const result = optimize(interleavedBidirHalfBridgePlugin, params, components, {
      axes: [
        { key: 'fsw_kHz', min: 50, max: 200 },
        { key: 'inductance_uH', min: 4, max: 40 },
      ],
      objective: 'rated',
      tjLimit: 150,
    });
    assert.ok(result);
    assert.ok(result.eff >= current.eff - 1e-9);
    assert.ok(result.tj <= 150);
    assert.equal(result.values.phaseCount, undefined);
    const re = evaluatePoint(
      interleavedBidirHalfBridgePlugin,
      { ...params, ...result.values },
      components,
      'rated',
    );
    assertClose(re.eff, result.eff, 1e-9);
  });

  it('keeps phase count fixed at the slice value instead of searching it', () => {
    const components = createDefaultComponents();
    const params = { ...interleavedBidirHalfBridgePlugin.defaultParams };
    const result = optimize(interleavedBidirHalfBridgePlugin, params, components, {
      axes: [
        { key: 'fsw_kHz', min: 50, max: 200 },
        { key: 'inductance_uH', min: 4, max: 40 },
      ],
      objective: 'rated',
      tjLimit: 150,
      fixed: { phaseCount: 4 },
    });
    assert.ok(result);
    assert.equal(result.values.phaseCount, undefined);
    const re = evaluatePoint(
      interleavedBidirHalfBridgePlugin,
      { ...params, phaseCount: 4, ...result.values },
      components,
      'rated',
    );
    assertClose(re.eff, result.eff, 1e-9);
  });

  it('sampleParallel uses deterministic stratified LHS with uniform marginal coverage', () => {
    const unitA = generateLhsUnitSamples(3, 60, 42);
    const unitB = generateLhsUnitSamples(3, 60, 42);
    assert.deepEqual(unitA, unitB);
    assert.equal(unitA.length, 60);

    // Every dimension must have exactly 1 sample in each of the 60 equal strata
    for (let d = 0; d < 3; d++) {
      const counts = new Array<number>(60).fill(0);
      for (const row of unitA) {
        assert.ok(row[d] >= 0 && row[d] < 1);
        const bin = Math.floor(row[d] * 60);
        counts[bin] += 1;
      }
      assert.ok(
        counts.every((c) => c === 1),
        `dimension ${d} did not satisfy exact LHS stratification`,
      );
    }

    const components = createDefaultComponents();
    const params = { ...interleavedBidirHalfBridgePlugin.defaultParams };
    const req = {
      axes: [
        { key: 'fsw_kHz', min: 50, max: 200 },
        { key: 'inductance_uH', min: 4, max: 40 },
      ],
      objective: 'rated' as const,
      tjLimit: 150,
      samples: 80,
    };
    const p1 = sampleParallel(interleavedBidirHalfBridgePlugin, params, components, req);
    const p2 = sampleParallel(interleavedBidirHalfBridgePlugin, params, components, req);
    assert.deepEqual(p1, p2);
    assert.equal(p1.rows.length, 80);

    // Check 10-bin marginal uniformity on both axes and constraint satisfaction
    const xBins = new Array<number>(10).fill(0);
    const yBins = new Array<number>(10).fill(0);
    for (const [x, y, eff] of p1.rows) {
      assert.ok(x >= 50 && x <= 200);
      assert.ok(y >= 4 && y <= 40);
      assert.ok(eff >= p1.effMin - 1e-3 && eff <= p1.effMax + 1e-3);
      xBins[Math.min(9, Math.floor(((x - 50) / 150) * 10))] += 1;
      yBins[Math.min(9, Math.floor(((y - 4) / 36) * 10))] += 1;
    }
    assert.ok(xBins.every((c) => c === 8), `expected 8 per x-bin, got ${xBins}`);
    assert.ok(yBins.every((c) => c === 8), `expected 8 per y-bin, got ${yBins}`);
  });

  it('sampleParallel filters out points exceeding tjLimit or invalid domain', () => {
    const components = createDefaultComponents();
    const params = { ...interleavedBidirHalfBridgePlugin.defaultParams, pOut_W: 2000 };
    const tjLimit = 100;
    const res = sampleParallel(interleavedBidirHalfBridgePlugin, params, components, {
      axes: [
        { key: 'fsw_kHz', min: 50, max: 250 },
        { key: 'inductance_uH', min: 4, max: 40 },
      ],
      objective: 'rated',
      tjLimit,
      samples: 60,
    });
    for (const [fsw, ind] of res.rows) {
      const ev = evaluatePoint(
        interleavedBidirHalfBridgePlugin,
        { ...params, fsw_kHz: fsw, inductance_uH: ind },
        components,
        'rated',
      );
      assert.equal(ev.valid, true);
      assert.ok(ev.tj <= tjLimit + 1e-9);
    }
  });

  it('optimize with Nelder-Mead local refinement matches or beats grid optimum and respects tight tjLimit', () => {
    const components = createDefaultComponents();
    const params = { ...interleavedBidirHalfBridgePlugin.defaultParams, pOut_W: 1500 };
    const axes = [
      { key: 'fsw_kHz', min: 50, max: 250 },
      { key: 'inductance_uH', min: 4, max: 40 },
    ];
    const tjLimit = 125;

    const grid = computeGrid(interleavedBidirHalfBridgePlugin, params, components, {
      x: axes[0],
      y: axes[1],
      objective: 'rated',
      tjLimit,
      resolution: 12,
    });
    assert.ok(grid.best);

    const opt = optimize(interleavedBidirHalfBridgePlugin, params, components, {
      axes,
      objective: 'rated',
      tjLimit,
      start: { fsw_kHz: grid.best.x, inductance_uH: grid.best.y },
    });
    assert.ok(opt);
    assert.ok(opt.eff >= grid.best.eff - 1e-9);
    assert.ok(opt.tj <= tjLimit + 1e-9);
    assert.ok(opt.values.fsw_kHz >= 50 && opt.values.fsw_kHz <= 250);
    assert.ok(opt.values.inductance_uH >= 4 && opt.values.inductance_uH <= 40);

    const re = evaluatePoint(
      interleavedBidirHalfBridgePlugin,
      { ...params, ...opt.values },
      components,
      'rated',
    );
    assert.equal(re.valid, true);
    assertClose(re.eff, opt.eff, 1e-9);
    assert.ok(re.tj <= tjLimit + 1e-9);
  });

  it('optimize navigates coupled diagonal ridges via Nelder-Mead refinement', () => {
    // Synthetic topology where inductance & frequency couple along a diagonal ridge (x - y = 0)
    // with optimum at (x*, y*) = (0.73, 0.73) — deliberately off the 13-point coarse grid
    const components = createDefaultComponents();
    const target = 0.73;
    const ridgePlugin = {
      ...interleavedBidirHalfBridgePlugin,
      id: 'synthetic-ridge',
      calculateStress: (p: Record<string, number | string>) => {
        const x = Number(p.x ?? 0);
        const y = Number(p.y ?? 0);
        const base = interleavedBidirHalfBridgePlugin.calculateStress(
          interleavedBidirHalfBridgePlugin.defaultParams,
          { includeWaveforms: false },
        );
        // Strongly coupled ridge: small penalty along (x+y), huge penalty off diagonal (x-y)
        const offDiag = x - y;
        const along = (x + y) / 2 - target;
        const lossScale = 1 + 40 * offDiag * offDiag + 2 * along * along;
        return {
          ...base,
          switches: base.switches.map((sw) => ({
            ...sw,
            iRms_A: sw.iRms_A * Math.sqrt(lossScale),
          })),
        };
      },
    };

    const opt = optimize(
      ridgePlugin,
      { x: 0.2, y: 0.2 },
      components,
      {
        axes: [
          { key: 'x', min: 0, max: 1 },
          { key: 'y', min: 0, max: 1 },
        ],
        objective: 'rated',
        tjLimit: 150,
      },
    );
    assert.ok(opt);
    assertClose(opt.values.x, target, 0.02);
    assertClose(opt.values.y, target, 0.02);
  });
});
