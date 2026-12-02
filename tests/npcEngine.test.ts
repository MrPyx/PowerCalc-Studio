import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateNpc,
  compareNpcVariants,
  DEFAULT_NPC_PARAMS,
  NPC_SCENARIOS,
  sweepNpcLoadPower,
  synthesizeNpcHfWaveforms,
  type NpcParams,
} from '../src/topologies/npc-three-level/engine.ts';

describe('Non-Isolated Three-Level NPC (TNPC / INPC / ANPC) Physics Engine', () => {
  it('computes benchmark 800V -> 380V/50Hz 10kW 3-phase TNPC inverter accurately', () => {
    const res = calculateNpc({
      ...DEFAULT_NPC_PARAMS,
      npcVariant: 'tnpc',
      phaseMode: 'three-phase',
      modulationMode: 'svpwm',
      vDc_V: 800,
      vGridRms_V: 380,
      fGrid_Hz: 50,
      pOut_W: 10000,
      powerFactor: 1.0,
      fSw_kHz: 20,
      lf_uH: 600,
    });

    assert.equal(res.valid, true);
    assert.equal(res.direction, 'inverter');
    assert.equal(res.phaseCount, 3);
    assert.equal(res.effectiveModulation, 'svpwm');

    const expectedVph = 380 / Math.sqrt(3);
    const expectedM = (Math.SQRT2 * expectedVph) / 400;
    const expectedIph = 10000 / (Math.sqrt(3) * 380);
    assert.ok(Math.abs(res.vPhaseRms_V - expectedVph) < 1e-3);
    assert.ok(Math.abs(res.modulationIndex - expectedM) < 1e-4);
    assert.ok(Math.abs(res.iPhaseRms_A - expectedIph) < 1e-2);

    // TNPC outer blocks V_dc (800V), inner blocks V_dc/2 (400V), no separate clamp group
    assert.equal(res.losses.outer.vBlock_V, 800);
    assert.equal(res.losses.inner.vBlock_V, 400);
    assert.equal(res.losses.clamp, null);

    // Power conservation & realistic high efficiency
    assert.ok(Math.abs(res.pIn_W - (res.pOutAbs_W + res.losses.totalLoss_W)) < 1e-6);
    assert.ok(res.efficiency_pct > 96 && res.efficiency_pct < 99.6, `eta=${res.efficiency_pct}`);

    // Non-zero DC-link bus & neutral-point ripple currents
    assert.ok(res.busRipple.iCdcPosRms_A > 1);
    assert.ok(Math.abs(res.busRipple.iCdcPosRms_A - res.busRipple.iCdcNegRms_A) < 0.05);
    assert.ok(res.busRipple.iNpRms_A > 1);
    assert.ok(res.busRipple.deltaVnpPp_V > 0);
  });

  it('distinguishes TNPC, INPC, and ANPC conduction/clamping physics and ANPC thermal balance', () => {
    const base650: Partial<NpcParams> = {
      outerMosfetPresetId: 'imza65r027m1h',
      vdsMaxOuter_V: 650,
      rdsOnOuter_mOhm: 27,
      alphaOuter_pctPerC: 0.35,
      trOuter_ns: 14,
      tfOuter_ns: 10,
      cossOuter_pF: 185,
      qgOuter_nC: 55,
      vgsOuter_V: 18,
      vsdOuter_V: 3.8,
      qrrOuter_nC: 130,
      rthOuter_CPerW: 10,
    };

    const tnpc = calculateNpc({ ...DEFAULT_NPC_PARAMS, npcVariant: 'tnpc' });
    const inpc = calculateNpc({ ...DEFAULT_NPC_PARAMS, ...base650, npcVariant: 'inpc' });
    const anpc = calculateNpc({ ...DEFAULT_NPC_PARAMS, ...base650, npcVariant: 'anpc' });

    assert.equal(inpc.losses.outer.vBlock_V, 400);
    assert.equal(anpc.losses.outer.vBlock_V, 400);
    assert.ok(inpc.losses.clamp !== null && inpc.losses.clamp.cond_W > 0);
    assert.ok(anpc.losses.clamp !== null && anpc.losses.clamp.cond_W > 0);
    // INPC clamping diode has zero gate drive; ANPC active clamping MOSFET has gate drive
    assert.equal(inpc.losses.clamp.gate_W, 0);
    assert.ok(anpc.losses.clamp.gate_W > 0);

    // ANPC dual-path zero-state eliminates INPC diode Vf drop & lowers inner/clamp conduction loss vs INPC
    assert.ok(
      anpc.losses.inner.cond_W + anpc.losses.clamp.cond_W <
        inpc.losses.inner.cond_W + inpc.losses.clamp.cond_W,
      'ANPC dual-path active clamping should reduce zero-state conduction loss vs INPC diode clamping',
    );
    assert.ok(
      anpc.efficiency_pct > inpc.efficiency_pct,
      `ANPC eta=${anpc.efficiency_pct} should exceed INPC eta=${inpc.efficiency_pct}`,
    );
    // TNPC outer has lower active-state conduction count (1 switch vs 2 in INPC/ANPC)
    assert.ok(tnpc.losses.semiconductorTotal_W > 0);
  });

  it('supports bidirectional rectifier mode (negative P_out) with switching role transfer', () => {
    for (const variant of ['tnpc', 'inpc', 'anpc'] as const) {
      const inv = calculateNpc({ ...DEFAULT_NPC_PARAMS, npcVariant: variant, pOut_W: 10000 });
      const rect = calculateNpc({ ...DEFAULT_NPC_PARAMS, npcVariant: variant, pOut_W: -10000 });

      assert.equal(inv.direction, 'inverter');
      assert.equal(rect.direction, 'rectifier');
      assert.ok(inv.busRipple.iDcAvg_A > 0);
      assert.ok(rect.busRipple.iDcAvg_A < 0);
      assert.ok(Math.abs(rect.iPhaseRms_A - inv.iPhaseRms_A) < 1e-6);

      // Inverter: outer switches bear primary hard switching; Rectifier: inner (TNPC/INPC) or clamp (ANPC) bears hard switching
      assert.ok(inv.losses.outer.swOn_W + inv.losses.outer.swOff_W > 1);
      assert.equal(rect.losses.outer.swOn_W + rect.losses.outer.swOff_W, 0);
      if (variant === 'anpc') {
        assert.ok((rect.losses.clamp?.swOn_W ?? 0) + (rect.losses.clamp?.swOff_W ?? 0) > 1);
      } else {
        assert.ok(rect.losses.inner.swOn_W + rect.losses.inner.swOff_W > 1);
      }

      // Phase A current at 90 deg flips sign cleanly
      const invPeak = inv.lineSlices.find((s) => Math.abs(s.theta_deg - 90) < 2)!;
      const rectPeak = rect.lineSlices.find((s) => Math.abs(s.theta_deg - 90) < 2)!;
      assert.ok(invPeak.iLFundA_A > 0 && rectPeak.iLFundA_A < 0);
      assert.ok(Math.abs(invPeak.iLFundA_A + rectPeak.iLFundA_A) < 1e-3);
    }
  });

  it('matches exact analytical single-phase half-bridge 3-level ripple formula', () => {
    // 1Φ half-bridge: max ripple at d = 0.5 -> ΔI_max = (V_dc / 2) * 0.25 / (L_f * f_sw)
    // V_dc = 800V -> V_dc/2 = 400V; L_f = 500uH; f_sw = 20kHz -> ΔI_max = 400 * 0.25 / (5e-4 * 2e4) = 10.0 A
    const res = calculateNpc({
      ...DEFAULT_NPC_PARAMS,
      phaseMode: 'single-phase',
      vDc_V: 800,
      vGridRms_V: 220,
      pOut_W: 4000,
      fSw_kHz: 20,
      lf_uH: 500,
    });
    assert.equal(res.valid, true);
    assert.equal(res.phaseCount, 1);
    assert.equal(res.effectiveModulation, 'spwm');
    assert.ok(
      Math.abs(res.magnetics.deltaILMax_A - 10.0) < 0.05,
      `deltaILMax=${res.magnetics.deltaILMax_A}`,
    );
  });

  it('synthesizes HF microscope waveforms obeying exact KCL and 3-level pole voltages', () => {
    const wf = synthesizeNpcHfWaveforms(DEFAULT_NPC_PARAMS, 90, 2, 160);
    assert.equal(wf.time_us.length, wf.iLA_A.length);
    assert.equal(wf.iCdcPos_A.length, wf.iCdcNeg_A.length);
    assert.equal(wf.iCdcPos_A.length, wf.iNp_A.length);

    for (let i = 0; i < wf.time_us.length; i++) {
      // Exact phase-A current partitioning: i_L = i_Outer + i_Clamp
      assert.ok(
        Math.abs(wf.iLA_A[i] - (wf.iOuterA_A[i] + wf.iClampA_A[i])) < 1e-6,
      );
      // Exact split-bus neutral-point KCL: i_Cdc+ - i_Cdc- = i_NP
      assert.ok(
        Math.abs(wf.iCdcPos_A[i] - wf.iCdcNeg_A[i] - wf.iNp_A[i]) < 1e-6,
      );
      // 3-level pole voltage strictly in {-400, 0, +400}
      assert.ok(
        wf.vPoleA_V[i] === 400 || wf.vPoleA_V[i] === 0 || wf.vPoleA_V[i] === -400,
      );
    }
  });

  it('triggers over-modulation and voltage rating warnings appropriately', () => {
    const overMod = calculateNpc({
      ...DEFAULT_NPC_PARAMS,
      vDc_V: 500,
      vGridRms_V: 380,
      modulationMode: 'spwm',
    });
    assert.equal(overMod.valid, true);
    assert.ok(overMod.modulationIndex > 1);
    assert.ok(
      overMod.warnings.some((w) => w.severity === 'error' && w.message.includes('调制度')),
    );

    const underRatedOuter = calculateNpc({
      ...DEFAULT_NPC_PARAMS,
      npcVariant: 'tnpc',
      vDc_V: 800,
      vdsMaxOuter_V: 650, // < V_dc = 800V -> error!
    });
    assert.ok(
      underRatedOuter.warnings.some(
        (w) => w.severity === 'error' && w.message.includes('耐压超限'),
      ),
    );
  });

  it('sweeps load power, compares all 3 variants, and validates all built-in NPC scenarios', () => {
    const sweep = sweepNpcLoadPower(DEFAULT_NPC_PARAMS, 10);
    assert.equal(sweep.length, 10);
    assert.ok(sweep.every((p) => Number.isFinite(p.efficiency_pct) && p.efficiency_pct > 85));

    const cmp = compareNpcVariants(DEFAULT_NPC_PARAMS);
    assert.equal(cmp.length, 3);
    assert.deepEqual(
      cmp.map((c) => c.variant),
      ['tnpc', 'inpc', 'anpc'],
    );
    assert.ok(cmp.every((c) => c.efficiency_pct > 95));

    for (const sc of NPC_SCENARIOS) {
      const merged: NpcParams = { ...DEFAULT_NPC_PARAMS, ...sc.patch };
      const res = calculateNpc(merged);
      assert.equal(res.valid, true, `scenario ${sc.id} should be valid`);
      assert.ok(Number.isFinite(res.efficiency_pct) && res.efficiency_pct > 94);
    }
  });
});
