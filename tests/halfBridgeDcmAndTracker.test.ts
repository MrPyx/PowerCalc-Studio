import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { solveWithLossFeedback } from '../src/engine/simulator.ts';
import { solveElectroThermal } from '../src/engine/thermalSolver.ts';
import { createDefaultComponents } from '../src/presets/devicePresets.ts';
import { cloneInductorPreset } from '../src/presets/inductorPresets.ts';
import { findOptimalFsw_kHz } from '../src/topologies/interleaved-bidir-half-bridge/frequencyTracker.ts';
import {
  calculateInterleavedHalfBridgeStress,
  type InterleavedHalfBridgeParams,
} from '../src/topologies/interleaved-bidir-half-bridge/physics.ts';
import type { TopologyPlugin } from '../src/types/topology.ts';

const PLUGIN_STUB = {
  calculateStress: calculateInterleavedHalfBridgeStress,
} as TopologyPlugin<InterleavedHalfBridgeParams>;

function assertClose(actual: number, expected: number, tol = 1e-4): void {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `Expected ${actual} to be within ${tol} of ${expected} (diff=${Math.abs(actual - expected)})`,
  );
}

const BASE_PARAMS: InterleavedHalfBridgeParams = {
  mode: 'buck',
  phaseCount: 2,
  enableDcm: 0,
  vHigh_V: 48,
  vLow_V: 24,
  pOut_W: 1000,
  fsw_kHz: 100,
  autoTrackEfficiency: 0,
  inductance_uH: 10,
  deadTime_ns: 50,
};

function denseBruteForceBest(
  params: InterleavedHalfBridgeParams,
  components: ReturnType<typeof createDefaultComponents>,
  fMin: number,
  fMax: number,
  steps = 120,
) {
  let bestEff = -Infinity;
  let bestF = fMin;
  let bestRunaway = true;
  for (let i = 0; i <= steps; i++) {
    const f = fMin + ((fMax - fMin) * i) / steps;
    const { stress, et } = solveWithLossFeedback(
      PLUGIN_STUB,
      { ...params, fsw_kHz: f },
      components,
      { includeWaveforms: false },
    );
    if (!stress.valid || !et || !Number.isFinite(et.efficiency_pct)) continue;
    const runaway = et.thermal.thermalRunaway;
    if (
      (bestRunaway && !runaway) ||
      (bestRunaway === runaway && et.efficiency_pct > bestEff)
    ) {
      bestEff = et.efficiency_pct;
      bestF = f;
      bestRunaway = runaway;
    }
  }
  return { bestEff, bestF, bestRunaway };
}

describe('Synchronous DCM Physics (Buck & Boost)', () => {
  it('computes exact analytical Buck DCM duties, currents, ZCS/ZCD stresses, and zero reverse recovery', () => {
    // 48V -> 24V, N=2, L=10uH, fsw=100kHz -> BCM at P_out = 288W; P_out = 72W is deep DCM (1/4 of BCM)
    const params: InterleavedHalfBridgeParams = {
      ...BASE_PARAMS,
      mode: 'buck',
      pOut_W: 72,
      enableDcm: 1,
    };
    const stress = calculateInterleavedHalfBridgeStress(params, {
      includeWaveforms: true,
    });

    assert.equal(stress.valid, true);
    assert.equal(stress.conductionMode, 'DCM');

    // At 1/4 of BCM power: D1 = 0.5 * sqrt(1/4) = 0.25, D2 = 0.25, D_idle = 0.50
    // I_pk = (48-24) / (10e-6 * 100e3) * 0.25 = 6.0 A
    assertClose(stress.dutyCycleHS, 0.25, 1e-6);
    assertClose(stress.dutyCycleLS, 0.25, 1e-6);
    assertClose(stress.inductor.iPeak_A, 6.0, 1e-6);
    assertClose(stress.inductor.iValley_A, 0, 1e-9);
    assertClose(stress.inductor.deltaI_A, 6.0, 1e-6);
    assertClose(stress.inductor.iAvg_A, 72 / 24 / 2, 1e-6);
    // Analytical I_L,rms = I_pk * sqrt((D1+D2)/3) = 6 * sqrt(0.5/3)
    assertClose(stress.inductor.iRms_A, 6 * Math.sqrt(0.5 / 3), 1e-6);

    const hs = stress.switches.find((s) => s.id === 'hs')!;
    const ls = stress.switches.find((s) => s.id === 'ls')!;
    assertClose(hs.iRms_A, 6 * Math.sqrt(0.25 / 3), 1e-6);
    assertClose(ls.iRms_A, 6 * Math.sqrt(0.25 / 3), 1e-6);
    assertClose(hs.iAvg_A * 2 * 48, 72, 1e-6); // power conservation

    // ZCS turn-on, hard turn-off for HS; ZVS turn-on, ZCD turn-off for LS
    assert.equal(hs.iOn_A, 0);
    assertClose(hs.iOff_A, 6.0, 1e-6);
    assert.equal(hs.iDtOn_A, 0);
    assert.equal(hs.iDtOff_A, 0);
    assert.equal(ls.iOn_A, 0);
    assert.equal(ls.iOff_A, 0);
    assert.equal(ls.iDtOn_A, 0);
    assertClose(ls.iDtOff_A, 6.0, 1e-6);

    // Zero reverse recovery in DCM
    const et = solveElectroThermal(stress, createDefaultComponents());
    assert.equal(et.breakdown.reverseRecovery_W, 0);

    // Waveform never goes negative in DCM
    assert.ok(stress.waveforms);
    for (const series of stress.waveforms.phaseCurrents) {
      for (const v of series.values) {
        assert.ok(v >= -1e-9, `Negative phase current in DCM: ${v}`);
      }
    }
  });

  it('computes Boost DCM accurately and converges cleanly with loss feedback', () => {
    const components = createDefaultComponents();
    const params: InterleavedHalfBridgeParams = {
      ...BASE_PARAMS,
      mode: 'boost',
      pOut_W: 80,
      enableDcm: 1,
    };
    const { stress, et } = solveWithLossFeedback(PLUGIN_STUB, params, components, {
      includeWaveforms: true,
    });
    assert.equal(stress.valid, true);
    assert.ok(et);
    assert.equal(stress.conductionMode, 'DCM');
    assert.equal(stress.inductor.iValley_A, 0);
    assert.ok(stress.dutyCycleHS + stress.dutyCycleLS < 1);
    assert.equal(et.breakdown.reverseRecovery_W, 0);

    // Boost power conservation: inductor input power = P_out + totalLoss
    const indPower = stress.inductor.iAvg_A * stress.phaseCount * 24;
    assertClose(indPower, params.pOut_W + et.totalLoss_W, 0.05);

    const ls = stress.switches.find((s) => s.id === 'ls')!;
    const hs = stress.switches.find((s) => s.id === 'hs')!;
    assert.equal(ls.iOn_A, 0);
    assertClose(ls.iOff_A, stress.inductor.iPeak_A, 1e-6);
    assert.equal(hs.iOn_A, 0);
    assert.equal(hs.iOff_A, 0);
    assertClose(hs.iDtOff_A, stress.inductor.iPeak_A, 1e-6);
  });

  it('transitions continuously across BCM boundary between DCM and CCM in Buck and Boost', () => {
    for (const mode of ['buck', 'boost'] as const) {
      // Exact BCM at P = 288 W (without loss feedback)
      const justBelow = calculateInterleavedHalfBridgeStress(
        { ...BASE_PARAMS, mode, enableDcm: 1, pOut_W: 287.5 },
        { includeWaveforms: false },
      );
      const justAbove = calculateInterleavedHalfBridgeStress(
        { ...BASE_PARAMS, mode, enableDcm: 1, pOut_W: 288.5 },
        { includeWaveforms: false },
      );

      assert.equal(justBelow.conductionMode, 'DCM');
      assert.equal(justAbove.conductionMode, 'CCM');
      assertClose(justBelow.dutyCycleHS, justAbove.dutyCycleHS, 2e-3);
      assertClose(justBelow.dutyCycleLS, justAbove.dutyCycleLS, 2e-3);
      assertClose(justBelow.inductor.iPeak_A, justAbove.inductor.iPeak_A, 0.05);
      assertClose(justBelow.inductor.iRms_A, justAbove.inductor.iRms_A, 0.05);
    }
  });

  it('prevents narrow-pulse discretization aliasing at extreme light load / high voltage ratio in DCM', () => {
    // D1 ≈ 0.0002 < 1/2400: discrete sampling alone would miss the pulse completely!
    const extreme: InterleavedHalfBridgeParams = {
      mode: 'buck',
      phaseCount: 8,
      enableDcm: 1,
      vHigh_V: 800,
      vLow_V: 12,
      pOut_W: 10,
      fsw_kHz: 10,
      autoTrackEfficiency: 0,
      inductance_uH: 1,
      deadTime_ns: 50,
    };
    const stress = calculateInterleavedHalfBridgeStress(extreme, {
      includeWaveforms: false,
    });
    assert.equal(stress.valid, true);
    assert.equal(stress.conductionMode, 'DCM');

    const hs = stress.switches.find((s) => s.id === 'hs')!;
    const ls = stress.switches.find((s) => s.id === 'ls')!;
    assert.ok(hs.iRms_A > 0, `Expected non-zero HS RMS, got ${hs.iRms_A}`);
    assert.ok(ls.iRms_A > 0, `Expected non-zero LS RMS, got ${ls.iRms_A}`);
    assert.ok(stress.inductor.iRms_A > 0);
    for (const cap of stress.capacitors) {
      assert.ok(cap.iRms_A > 0 && Number.isFinite(cap.iRms_A));
    }
    // Power conservation
    assertClose(hs.iAvg_A * 8 * 800, 10, 1e-5);
  });

  it('handles pOut_W = 0 cleanly in DCM without NaN or Infinity', () => {
    const stress = calculateInterleavedHalfBridgeStress(
      { ...BASE_PARAMS, enableDcm: 1, pOut_W: 0 },
      { includeWaveforms: true },
    );
    assert.equal(stress.valid, true);
    assert.equal(stress.conductionMode, 'DCM');
    assert.equal(stress.inductor.iPeak_A, 0);
    assert.equal(stress.inductor.iRms_A, 0);
    assert.ok(Number.isFinite(stress.capacitors[0].iRms_A));
  });

  it('improves light-load efficiency in DCM compared to FCCM', () => {
    const components = createDefaultComponents();
    const fccm = solveWithLossFeedback(
      PLUGIN_STUB,
      { ...BASE_PARAMS, pOut_W: 50, enableDcm: 0 },
      components,
      { includeWaveforms: false },
    );
    const dcm = solveWithLossFeedback(
      PLUGIN_STUB,
      { ...BASE_PARAMS, pOut_W: 50, enableDcm: 1 },
      components,
      { includeWaveforms: false },
    );
    assert.equal(fccm.stress.conductionMode, 'FCCM');
    assert.equal(dcm.stress.conductionMode, 'DCM');
    assert.ok(dcm.et!.efficiency_pct > fccm.et!.efficiency_pct);
  });

  it('models asynchronous diode-only DCM (dcmSyncRect=0) with V_sd*I_avg conduction and zero freewheeling gate/dead-time loss', () => {
    const components = createDefaultComponents();
    for (const mode of ['buck', 'boost'] as const) {
      const params: InterleavedHalfBridgeParams = {
        ...BASE_PARAMS,
        mode,
        pOut_W: 72,
        enableDcm: 1,
        dcmSyncRect: 0,
      };
      const { stress, et } = solveWithLossFeedback(PLUGIN_STUB, params, components, {
        includeWaveforms: false,
      });
      assert.equal(stress.valid, true);
      assert.ok(et);
      assert.equal(stress.conductionMode, 'DCM');

      const freewheelId = mode === 'buck' ? 'ls' : 'hs';
      const activeId = mode === 'buck' ? 'hs' : 'ls';
      const fwStress = stress.switches.find((s) => s.id === freewheelId)!;
      const actStress = stress.switches.find((s) => s.id === activeId)!;
      const fwLoss = et.switches.find((s) => s.id === freewheelId)!;
      const actLoss = et.switches.find((s) => s.id === activeId)!;

      assert.equal(fwStress.diodeOnly, true);
      assert.equal(actStress.diodeOnly, false);
      assert.equal(fwLoss.gateDrive_W, 0);
      assert.equal(fwLoss.deadTime_W, 0);
      assert.equal(fwLoss.switching_W, 0);
      assert.equal(fwLoss.reverseRecovery_W, 0);
      assert.ok(actLoss.gateDrive_W > 0);

      // Exact diode conduction loss = V_sd * I_avg * N
      const vsd =
        mode === 'buck'
          ? (components.syncSameMosfet ? components.hsMosfet.vsd_V : components.lsMosfet.vsd_V)
          : components.hsMosfet.vsd_V;
      assertClose(fwLoss.conduction_W, vsd * fwStress.iAvg_A * stress.phaseCount, 1e-6);
    }
  });
});

describe('Optimal Frequency Tracking + Simultaneous DCM Mode Verification', () => {
  it('tracks optimal frequency accurately across power sweep when BOTH enableDcm=1 and autoTrackEfficiency=1 (Buck & Boost)', () => {
    const components = createDefaultComponents();
    const bounds = { min: 10, max: 500 };
    const powers = [15, 50, 150, 288, 500, 1000, 2000];

    for (const mode of ['buck', 'boost'] as const) {
      for (const phaseCount of [1, 2, 4]) {
        for (const pOut_W of powers) {
          const params: InterleavedHalfBridgeParams = {
            ...BASE_PARAMS,
            mode,
            phaseCount,
            pOut_W,
            enableDcm: 1,
            autoTrackEfficiency: 1,
          };

          const tracked = findOptimalFsw_kHz(params, components, bounds);
          assert.equal(tracked.valid, true, `Failed for ${mode} N=${phaseCount} P=${pOut_W}`);
          assert.ok(
            tracked.fsw_kHz >= bounds.min && tracked.fsw_kHz <= bounds.max,
            `Out of bounds: ${tracked.fsw_kHz}`,
          );
          assert.ok(Number.isFinite(tracked.efficiency_pct));

          // Re-evaluating at tracked.fsw_kHz must match exactly (no rounding flip across BCM!)
          const re = solveWithLossFeedback(
            PLUGIN_STUB,
            { ...params, fsw_kHz: tracked.fsw_kHz },
            components,
            { includeWaveforms: false },
          );
          assert.equal(re.stress.valid, true);
          assert.ok(re.et);
          assertClose(re.et.efficiency_pct, tracked.efficiency_pct, 1e-6);
          assert.equal(re.stress.conductionMode, tracked.conductionMode);

          // Must match or beat dense brute-force reference across [10, 500] kHz
          const ref = denseBruteForceBest(params, components, bounds.min, bounds.max, 120);
          assert.ok(
            tracked.efficiency_pct >= ref.bestEff - 0.03,
            `Tracker suboptimal for ${mode} N=${phaseCount} P=${pOut_W}W (DCM=1): ` +
              `tracked=${tracked.efficiency_pct.toFixed(3)}% @ ${tracked.fsw_kHz}kHz (${tracked.conductionMode}) vs ` +
              `ref=${ref.bestEff.toFixed(3)}% @ ${ref.bestF.toFixed(2)}kHz`,
          );
        }
      }
    }
  });

  it('handles simultaneous DCM + optimal tracking with realistic magnetic core & winding loss model', () => {
    const components = createDefaultComponents();
    components.inductor = cloneInductorPreset('pq26-bp95-flat');
    const bounds = { min: 20, max: 300 };

    for (const mode of ['buck', 'boost'] as const) {
      for (const pOut_W of [30, 120, 400, 1000]) {
        const params: InterleavedHalfBridgeParams = {
          ...BASE_PARAMS,
          mode,
          pOut_W,
          enableDcm: 1,
          autoTrackEfficiency: 1,
        };
        const tracked = findOptimalFsw_kHz(params, components, bounds);
        assert.equal(tracked.valid, true);
        assert.ok(tracked.fsw_kHz >= bounds.min && tracked.fsw_kHz <= bounds.max);

        const ref = denseBruteForceBest(params, components, bounds.min, bounds.max, 100);
        assert.ok(
          tracked.efficiency_pct >= ref.bestEff - 0.03,
          `Magnetic model suboptimal for ${mode} P=${pOut_W}W: ` +
            `tracked=${tracked.efficiency_pct.toFixed(3)}% @ ${tracked.fsw_kHz}kHz vs ` +
            `ref=${ref.bestEff.toFixed(3)}% @ ${ref.bestF.toFixed(2)}kHz`,
        );
      }
    }
  });

  it('tracks optimal frequency accurately when enableDcm=0 (FCCM/CCM) and respects custom bounds', () => {
    const components = createDefaultComponents();
    const bounds = { min: 30, max: 200 };

    for (const pOut_W of [50, 250, 1000]) {
      const params: InterleavedHalfBridgeParams = {
        ...BASE_PARAMS,
        pOut_W,
        enableDcm: 0,
        autoTrackEfficiency: 1,
      };
      const tracked = findOptimalFsw_kHz(params, components, bounds);
      assert.equal(tracked.valid, true);
      assert.ok(tracked.fsw_kHz >= bounds.min && tracked.fsw_kHz <= bounds.max);
      assert.notEqual(tracked.conductionMode, 'DCM');

      const ref = denseBruteForceBest(params, components, bounds.min, bounds.max, 100);
      assert.ok(
        tracked.efficiency_pct >= ref.bestEff - 0.03,
        `FCCM tracker suboptimal for P=${pOut_W}W: tracked=${tracked.efficiency_pct.toFixed(3)}% vs ref=${ref.bestEff.toFixed(3)}%`,
      );
    }
  });

  it('handles degenerate bounds and invalid inputs gracefully without NaN', () => {
    const components = createDefaultComponents();

    const degenerate = findOptimalFsw_kHz(
      { ...BASE_PARAMS, enableDcm: 1, autoTrackEfficiency: 1, pOut_W: 100 },
      components,
      { min: 80, max: 80 },
    );
    assert.equal(degenerate.valid, true);
    assert.equal(degenerate.fsw_kHz, 80);

    const invalidV = findOptimalFsw_kHz(
      { ...BASE_PARAMS, enableDcm: 1, autoTrackEfficiency: 1, vHigh_V: 20, vLow_V: 24 },
      components,
      { min: 10, max: 500 },
    );
    assert.equal(invalidV.valid, false);
    assert.ok(Number.isFinite(invalidV.fsw_kHz));

    const zeroP = findOptimalFsw_kHz(
      { ...BASE_PARAMS, enableDcm: 1, autoTrackEfficiency: 1, pOut_W: 0 },
      components,
      { min: 10, max: 500 },
    );
    assert.ok(Number.isFinite(zeroP.fsw_kHz));
  });

  it('tracks optimal frequency accurately when enableDcm=1, dcmSyncRect=0 (diode-only DCM) and autoTrackEfficiency=1', () => {
    const components = createDefaultComponents();
    const bounds = { min: 10, max: 500 };

    for (const mode of ['buck', 'boost'] as const) {
      for (const pOut_W of [15, 60, 200, 500, 1200]) {
        const params: InterleavedHalfBridgeParams = {
          ...BASE_PARAMS,
          mode,
          pOut_W,
          enableDcm: 1,
          dcmSyncRect: 0,
          autoTrackEfficiency: 1,
        };
        const tracked = findOptimalFsw_kHz(params, components, bounds);
        assert.equal(tracked.valid, true, `Failed for async DCM ${mode} P=${pOut_W}`);
        assert.ok(tracked.fsw_kHz >= bounds.min && tracked.fsw_kHz <= bounds.max);
        assert.ok(Number.isFinite(tracked.efficiency_pct));

        const re = solveWithLossFeedback(
          PLUGIN_STUB,
          { ...params, fsw_kHz: tracked.fsw_kHz },
          components,
          { includeWaveforms: false },
        );
        assert.equal(re.stress.valid, true);
        assertClose(re.et!.efficiency_pct, tracked.efficiency_pct, 1e-6);

        const ref = denseBruteForceBest(params, components, bounds.min, bounds.max, 120);
        assert.ok(
          tracked.efficiency_pct >= ref.bestEff - 0.05,
          `Async DCM tracker suboptimal for ${mode} P=${pOut_W}W: ` +
            `tracked=${tracked.efficiency_pct.toFixed(3)}% @ ${tracked.fsw_kHz}kHz (${tracked.conductionMode}) vs ` +
            `ref=${ref.bestEff.toFixed(3)}% @ ${ref.bestF.toFixed(2)}kHz`,
        );
      }
    }
  });
});
