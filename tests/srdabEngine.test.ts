import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSrdab,
  DEFAULT_SRDAB_PARAMS,
  SRDAB_SCENARIOS,
} from '../src/topologies/srdab/engine.ts';

describe('SRDAB Secondary Series Resonant Dual Active Bridge Engine', () => {
  it('solves benchmark V1=400V, V2=48V, n=8, fsw=100kHz, fr~80kHz, P=2kW with ZVS and waveform odd symmetry', () => {
    const res = calculateSrdab({
      ...DEFAULT_SRDAB_PARAMS,
      v1_V: 400,
      v2_V: 48,
      turnsRatio_n: 8,
      fSw_kHz: 100,
      lr_uH: 2.2,
      cr_uF: 1.8,
      controlMode: 'power',
      pOut_W: 2000,
    });

    assert.equal(res.valid, true);
    assert.equal(res.direction, 'forward');
    // fr = 1/(2*pi*sqrt(2.2e-6 * 1.8e-6)) = 79.98 kHz
    assert.ok(Math.abs(res.fr_kHz - 80.0) < 0.2, `fr=${res.fr_kHz}`);
    assert.ok(Math.abs(res.normFreq_F - 1.25) < 0.01, `F=${res.normFreq_F}`);
    assert.ok(Math.abs(res.voltageGain_M - 0.96) < 1e-4);
    // Exact power matches 2000 W target
    assert.ok(Math.abs(res.pActual_W - 2000) < 0.5, `pActual=${res.pActual_W}`);
    // FHA reference is close to exact power (within ~15%)
    assert.ok(Math.abs(res.pFha_W - res.pActual_W) / res.pActual_W < 0.15);
    // Both primary and secondary achieve ZVS at M=0.96, F=1.25, 2kW
    assert.equal(res.zvsPri.state, 'zvs', `zvsPri=${res.zvsPri.label}`);
    assert.equal(res.zvsSec.state, 'zvs', `zvsSec=${res.zvsSec.label}`);
    // Reasonable capacitor peak voltage (around 50-70 V for 48V port at 2kW)
    assert.ok(res.vCrPeak_V > 30 && res.vCrPeak_V < 100, `vCrPeak=${res.vCrPeak_V}`);
    // High efficiency (> 94%, < 99.5%)
    assert.ok(res.efficiency_pct > 94 && res.efficiency_pct < 99.5, `eta=${res.efficiency_pct}`);

    // Verify half-wave odd symmetry on synthesized waveforms: i(t + Ts/2) = -i(t), vCr(t + Ts/2) = -vCr(t)
    const wf = res.waveforms!;
    assert.ok(wf !== null);
    const ptsPerCycle = (wf.time_us.length - 1) / wf.cycles;
    const halfStep = Math.round(ptsPerCycle / 2);
    for (let k = 0; k < halfStep; k++) {
      assert.ok(
        Math.abs(wf.iLr_A[k] + wf.iLr_A[k + halfStep]) < 1e-3,
        `iLr symmetry failed at k=${k}`,
      );
      assert.ok(
        Math.abs(wf.vCr_V[k] + wf.vCr_V[k + halfStep]) < 1e-3,
        `vCr symmetry failed at k=${k}`,
      );
    }
  });

  it('supports bidirectional reverse power flow (V2 -> V1) and manual phase-shift mode', () => {
    const rev = calculateSrdab({
      ...DEFAULT_SRDAB_PARAMS,
      controlMode: 'power',
      pOut_W: -2000,
    });
    assert.equal(rev.valid, true);
    assert.equal(rev.direction, 'reverse');
    assert.ok(rev.phi_deg < 0);
    assert.ok(Math.abs(rev.pActual_W - -2000) < 0.5);

    const manual = calculateSrdab({
      ...DEFAULT_SRDAB_PARAMS,
      controlMode: 'phase',
      phiManual_deg: rev.phi_deg,
    });
    assert.equal(manual.valid, true);
    assert.ok(Math.abs(manual.pActual_W - rev.pActual_W) < 1.0);
  });

  it('warns on capacitive region (F < 1) and clamps when target power exceeds P_max', () => {
    const cap = calculateSrdab({
      ...DEFAULT_SRDAB_PARAMS,
      fSw_kHz: 60, // fr ~ 80 kHz => F ~ 0.75 < 1
      controlMode: 'phase',
      phiManual_deg: 25,
    });
    assert.equal(cap.valid, true);
    assert.ok(cap.normFreq_F < 1);
    assert.ok(cap.warnings.some((w) => w.message.includes('容性区')));

    const over = calculateSrdab({
      ...DEFAULT_SRDAB_PARAMS,
      controlMode: 'power',
      pOut_W: 20000,
    });
    assert.equal(over.valid, true);
    assert.equal(over.powerClamped, true);
    assert.ok(over.warnings.some((w) => w.severity === 'error'));
  });

  it('validates all built-in SRDAB scenario presets', () => {
    for (const sc of SRDAB_SCENARIOS) {
      const merged = { ...DEFAULT_SRDAB_PARAMS, ...sc.patch };
      const res = calculateSrdab(merged);
      assert.equal(res.valid, true, `scenario ${sc.id} should be valid`);
      assert.ok(Number.isFinite(res.efficiency_pct) && res.efficiency_pct > 90);
    }
  });
});
