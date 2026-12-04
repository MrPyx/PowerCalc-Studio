import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CORE_CATALOG, findCore } from '../src/data/magneticsData';
import {
  DEFAULT_BOBBIN_GEOMETRY,
  DEFAULT_OPERATING_SPEC,
  buildInductorParamsFromDesign,
  calculateInductorDcBiasCurve,
  calculateInductorDesign,
  extractCoreWindowGeometry,
  extractDesignInputFromInductorParams,
  solveInductanceFromBmax_uH,
  type InductorDesignInput,
} from '../src/engine/magneticsDesigner';
import { isValidInductorPreset } from '../src/presets/inductorPresetLibrary';
import {
  DEFAULT_CORE,
  DEFAULT_WINDING,
  INDUCTOR_PRESETS,
  type InductorPreset,
} from '../src/presets/inductorPresets';
import {
  groupPresetsByFolder,
  isValidPresetFolder,
  type PresetFolder,
} from '../src/presets/presetFolders';
import { isValidMosfetPreset } from '../src/presets/presetLibrary';
import { MOSFET_PRESETS } from '../src/presets/devicePresets';
import { applyInductorPresetToTopologyParams } from '../src/utils/topologyMagneticsBridge';
import { buildMagneticsCalcDetails } from '../src/components/MagneticsWorkbench/magneticsCalcDetails';

function makeBaseInput(): InductorDesignInput {
  return {
    targetInductance_uH: 10,
    core: { ...DEFAULT_CORE }, // PQ1/PQ26/25, BP95, 8 turns
    winding: { ...DEFAULT_WINDING }, // flat 2x0.5mm, 2 layers, copper
    bobbin: { ...DEFAULT_BOBBIN_GEOMETRY },
    operating: { ...DEFAULT_OPERATING_SPEC },
    rth_CPerW: 15,
  };
}

describe('Core Window Geometry Extraction', () => {
  it('parses all 566 catalog cores with positive, finite dimensions', () => {
    for (const c of CORE_CATALOG) {
      const g = extractCoreWindowGeometry(c, c.ae_mm2);
      assert.ok(Number.isFinite(g.windowWidth_mm) && g.windowWidth_mm > 0, c.id);
      assert.ok(Number.isFinite(g.windowHeight_mm) && g.windowHeight_mm > 0, c.id);
      assert.ok(Number.isFinite(g.centerLegA_mm) && g.centerLegA_mm > 0, c.id);
      assert.ok(Number.isFinite(g.centerLegB_mm) && g.centerLegB_mm > 0, c.id);
      assert.equal(g.windowArea_mm2, g.windowWidth_mm * g.windowHeight_mm);
    }
  });

  it('distinguishes symmetric EE/PQ pairs (2*F) vs EI (single F) and round vs rectangular legs', () => {
    const pq26 = findCore('PQ1/PQ26/25');
    assert.ok(pq26);
    const gPq = extractCoreWindowGeometry(pq26, pq26.ae_mm2);
    assert.equal(gPq.centerLegShape, 'round');
    assert.equal(gPq.source, 'catalog');
    assert.equal(gPq.windowWidth_mm, 2 * pq26.dims_mm.F);
    assert.ok(Math.abs(gPq.windowHeight_mm - (pq26.dims_mm.E - pq26.dims_mm.D) / 2) < 1e-6);

    const ei = CORE_CATALOG.find((c) => c.series === 'EI');
    assert.ok(ei);
    const gEi = extractCoreWindowGeometry(ei, ei.ae_mm2);
    assert.equal(gEi.centerLegShape, 'rectangular');
    assert.equal(gEi.windowWidth_mm, ei.dims_mm.F);

    const ee = findCore('EE/EE25/10/6');
    assert.ok(ee);
    const gEe = extractCoreWindowGeometry(ee, ee.ae_mm2);
    assert.equal(gEe.centerLegShape, 'rectangular');
    assert.equal(gEe.windowWidth_mm, 2 * ee.dims_mm.F);
  });

  it('guards against bolt-hole diameter D on PM62/49 and falls back cleanly for custom cores', () => {
    const pm62 = CORE_CATALOG.find((c) => c.type === 'PM62/49');
    assert.ok(pm62);
    const gPm = extractCoreWindowGeometry(pm62, pm62.ae_mm2);
    assert.ok(gPm.centerLegA_mm > 20, 'should not use 5.55mm bolt hole as center leg diameter');

    const gCustom = extractCoreWindowGeometry(undefined, 100);
    assert.equal(gCustom.source, 'estimated');
    assert.ok(gCustom.windowWidth_mm > 0 && gCustom.windowHeight_mm > 0);
  });
});

describe('Magnetics Design Engine (Winding Fit, MLT, DCR, J, Air Gap, Losses)', () => {
  it('computes exact analytical layer-by-layer MLT and coil length for round center leg', () => {
    const input = makeBaseInput();
    input.bobbin = {
      ...DEFAULT_BOBBIN_GEOMETRY,
      bobbinWall_mm: 1.0,
      marginSide_mm: 1.0,
      interLayerTape_mm: 0.1,
      outerClearance_mm: 0.5,
      leadLength_mm: 20,
    };
    input.core.turns = 8;
    input.winding.layers = 2; // 4 turns per layer
    input.winding.flatWidth_mm = 2.0;
    input.winding.flatThickness_mm = 0.5;
    input.winding.flatInsulation_mm = 0.1;

    const res = calculateInductorDesign(input);
    const legD = res.effectiveCenterLegA_mm;
    const hLayer = 0.6; // 0.5 + 0.1
    const u0 = 1.0 + hLayer / 2;
    const u1 = 1.0 + (hLayer + 0.1) + hLayer / 2;
    const expectedMlt0 = Math.PI * legD + 2 * Math.PI * u0;
    const expectedMlt1 = Math.PI * legD + 2 * Math.PI * u1;
    const expectedTotalM = (4 * expectedMlt0 + 4 * expectedMlt1 + 20) / 1000;

    assert.equal(res.layerDetails.length, 2);
    assert.ok(Math.abs(res.layerDetails[0].mlt_mm - expectedMlt0) < 1e-6);
    assert.ok(Math.abs(res.layerDetails[1].mlt_mm - expectedMlt1) < 1e-6);
    assert.ok(res.layerDetails[1].mlt_mm > res.layerDetails[0].mlt_mm);
    assert.ok(Math.abs(res.totalLength_m - expectedTotalM) < 1e-6);
  });

  it('distinguishes flatwise vs edgewise orientation and detects width/height overflow', () => {
    const flatwise = makeBaseInput();
    flatwise.core.turns = 10;
    flatwise.winding.layers = 1;
    flatwise.winding.flatWidth_mm = 2.5;
    flatwise.winding.flatThickness_mm = 0.5;
    flatwise.winding.flatOrientation = 'flatwise';

    const resFlat = calculateInductorDesign(flatwise);
    assert.equal(resFlat.widthFits, false, '10 turns of 2.6mm wide flatwise should overflow PQ26 window width');
    assert.equal(resFlat.fits, false);
    assert.equal(resFlat.fitStatus, 'overflow');

    const edgewise = makeBaseInput();
    edgewise.core.turns = 10;
    edgewise.winding.layers = 1;
    edgewise.winding.flatWidth_mm = 2.5;
    edgewise.winding.flatThickness_mm = 0.5;
    edgewise.winding.flatOrientation = 'edgewise';

    const resEdge = calculateInductorDesign(edgewise);
    assert.equal(resEdge.widthFits, true, 'edgewise 0.6mm pitch fits 10 turns easily in width');
    assert.ok(resEdge.usedWidth_mm < resFlat.usedWidth_mm);
    assert.ok(resEdge.usedHeight_mm > resFlat.usedHeight_mm);
  });

  it('handles litz wire estimated OD, manual OD override, and parallel layout', () => {
    const input = makeBaseInput();
    input.winding = {
      ...DEFAULT_WINDING,
      type: 'litz',
      litzStrandDiameter_mm: 0.1,
      litzStrandCount: 100,
      litzPackingFactor: 1.25,
      litzOuterDiameterOverride_mm: null,
      layers: 2,
      parallel: 2,
      parallelLayout: 'width',
    };
    const resAuto = calculateInductorDesign(input);
    assert.ok(Math.abs((resAuto.litzEstimatedOd_mm ?? 0) - 1.25) < 1e-6);
    assert.ok(Math.abs(resAuto.turnPitchWidth_mm - 2.5) < 1e-6);
    assert.ok(Math.abs(resAuto.layerThickness_mm - 1.25) < 1e-6);

    input.winding.litzOuterDiameterOverride_mm = 1.6;
    input.winding.parallelLayout = 'height';
    const resOverride = calculateInductorDesign(input);
    assert.ok(Math.abs(resOverride.turnPitchWidth_mm - 1.6) < 1e-6);
    assert.ok(Math.abs(resOverride.layerThickness_mm - 3.2) < 1e-6);
  });

  it('computes current density J, DCR_25 < DCR_hot, and air gap with fringing correction', () => {
    const input = makeBaseInput();
    input.targetInductance_uH = 10;
    input.operating = {
      ...DEFAULT_OPERATING_SPEC,
      currentMode: 'dc_ripple',
      iDc_A: 10,
      deltaI_A: 0,
      tAmb_C: 25,
      operatingTemp_C: 100,
    };
    // flat 2x0.5mm = 1.0 mm² bare copper => J = 10 A/mm²
    const res = calculateInductorDesign(input);
    assert.ok(Math.abs(res.totalConductorBareArea_mm2 - 1.0) < 1e-6);
    assert.ok(Math.abs(res.currentDensity_A_per_mm2 - 10.0) < 1e-6);
    assert.equal(res.currentDensityLevel, 'critical');
    assert.ok(res.dcrHot_mOhm > res.dcr25_mOhm);
    assert.ok(res.fringingFactor > 1.0);
    assert.ok(res.requiredGap_mm > res.idealGap_mm);
    assert.equal(res.needsMoreTurnsForL, false);

    // Asking for impossible target L with 1 turn triggers needsMoreTurnsForL
    const impossible = makeBaseInput();
    impossible.core.turns = 1;
    impossible.targetInductance_uH = 500;
    const resImp = calculateInductorDesign(impossible);
    assert.equal(resImp.needsMoreTurnsForL, true);
    assert.ok(resImp.warnings.some((w) => w.severity === 'error' && w.text.includes('电感量不足')));
  });

  it('supports ac_ripple and hf_ac current modes cleanly', () => {
    const acInput = makeBaseInput();
    acInput.operating = {
      ...DEFAULT_OPERATING_SPEC,
      currentMode: 'ac_ripple',
      iRms_A: 12,
      deltaI_A: 4,
      iPeak_A: 19,
      fsw_kHz: 20,
    };
    const resAc = calculateInductorDesign(acInput);
    assert.equal(resAc.effectiveIRms_A, 12);
    assert.ok(resAc.copperDc_W > 0 && resAc.copperAc_W > 0 && resAc.coreLoss_W > 0);

    const hfInput = makeBaseInput();
    hfInput.operating = {
      ...DEFAULT_OPERATING_SPEC,
      currentMode: 'hf_ac',
      iRms_A: 25,
      iPeak_A: 35,
      fsw_kHz: 100,
    };
    const resHf = calculateInductorDesign(hfInput);
    assert.equal(resHf.effectiveIRms_A, 25);
    assert.equal(resHf.effectiveIPeak_A, 35);
    assert.ok(Math.abs(resHf.bac_mT - resHf.bpk_mT) < 1e-6);
  });

  it('computes OCP B_max, saturation margin, warnings, and exact manual reverse-solved inductance L', () => {
    const input = makeBaseInput();
    input.targetInductance_uH = 10;
    input.core.turns = 8; // PQ26/25 Ae = 118 mm²
    input.operating = {
      ...DEFAULT_OPERATING_SPEC,
      iDc_A: 20,
      deltaI_A: 6,
      iOcp_A: 30,
      bMaxTarget_mT: 320,
      operatingTemp_C: 85,
    };

    const res = calculateInductorDesign(input);
    const expectedBmax = ((10 * 30) / (8 * input.core.ae_mm2)) * 1e3;
    assert.equal(res.effectiveIOcp_A, 30);
    assert.ok(Math.abs(res.bMaxOcp_mT - expectedBmax) < 1e-6);
    assert.ok(Math.abs(res.ocpMargin_mT - (res.bsat_mT - expectedBmax)) < 1e-6);
    assert.ok(res.ocpSaturationRatio < 1);

    // Reverse solve L from target B_max=320 mT, I_ocp=30 A, N=8, Ae=118 mm²
    const solvedL = solveInductanceFromBmax_uH(320, 30, 8, input.core.ae_mm2);
    assert.ok(solvedL !== null && solvedL > 0);
    const verifyInput = { ...input, targetInductance_uH: solvedL };
    const verifyRes = calculateInductorDesign(verifyInput);
    assert.ok(
      Math.abs(verifyRes.bMaxOcp_mT - 320) < 1e-6,
      'applying reverse-solved L should yield exact target B_max at I_ocp',
    );

    // Invalid inputs return null
    assert.equal(solveInductanceFromBmax_uH(320, 0, 8, 118), null);
    assert.equal(solveInductanceFromBmax_uH(0, 30, 8, 118), null);
    assert.equal(solveInductanceFromBmax_uH(320, 30, 0, 118), null);

    // Extreme I_ocp triggers OCP saturation error warning
    const satInput = makeBaseInput();
    satInput.operating = { ...DEFAULT_OPERATING_SPEC, iOcp_A: 60 };
    const satRes = calculateInductorDesign(satInput);
    assert.ok(satRes.ocpSaturationRatio >= 1);
    assert.ok(satRes.ocpMargin_mT <= 0);
    assert.ok(
      satRes.warnings.some((w) => w.severity === 'error' && w.text.includes('过流保护饱和')),
    );
  });
});

describe('Preset Serialization, Backward Compatibility & Topology Bridge', () => {
  it('round-trips InductorDesignInput through InductorParams and validates all factory presets', () => {
    for (const p of INDUCTOR_PRESETS) {
      assert.equal(isValidInductorPreset(p), true, `factory preset ${p.id} should be valid`);
      assert.ok((p.params.inductance_uH ?? 0) > 0);
      assert.ok((p.params.winding?.length_m ?? 0) > 0);
    }

    const input = makeBaseInput();
    input.targetInductance_uH = 15;
    input.winding.flatOrientation = 'edgewise';
    const res = calculateInductorDesign(input);
    const params = buildInductorParamsFromDesign(input, res, {
      presetId: 'ind-test',
      name: '测试电感',
    });
    const preset: InductorPreset = {
      id: 'ind-test',
      label: '测试电感',
      subtitle: '单元测试',
      params,
    };
    assert.equal(isValidInductorPreset(preset), true);

    const restored = extractDesignInputFromInductorParams(
      params,
      DEFAULT_CORE,
      DEFAULT_WINDING,
    );
    assert.equal(restored.targetInductance_uH, 15);
    assert.equal(restored.winding.flatOrientation, 'edgewise');
    assert.equal(restored.core.turns, input.core.turns);
  });

  it('keeps legacy InductorPresets without new optional fields valid and safely omits inductance sync', () => {
    const legacyPreset: InductorPreset = {
      id: 'legacy-1',
      label: '旧版预设',
      subtitle: '不含感量与骨架',
      params: {
        presetId: 'legacy-1',
        name: '旧版预设',
        dcr25_mOhm: 12,
        coreLossMode: 'manual',
        coreLossManual_W: 1.2,
        steinmetz: { k: 120, alpha: 1.4, beta: 2.1, ve_cm3: 5, ae_mm2: 80, turns: 10 },
        rth_CPerW: 15,
      },
    };
    assert.equal(isValidInductorPreset(legacyPreset), true);

    const npcPatch = applyInductorPresetToTopologyParams('npc-three-level', legacyPreset);
    assert.ok(npcPatch);
    assert.equal('lf_uH' in npcPatch, false);
    assert.equal(npcPatch.lfDcr25_mOhm, 12);

    const designed = INDUCTOR_PRESETS[0];
    const srdabPatch = applyInductorPresetToTopologyParams('srdab', designed);
    assert.ok(srdabPatch);
    assert.equal(srdabPatch.lr_uH, designed.params.inductance_uH);
    assert.equal(srdabPatch.lrDcr_mOhm, designed.params.dcr25_mOhm);

    const hericPatch = applyInductorPresetToTopologyParams('heric', designed);
    assert.ok(hericPatch);
    assert.equal(hericPatch.lfSingle_uH, designed.params.inductance_uH);
  });
});

describe('Magnetics Calculation Process Details', () => {
  function assertValidDetailSet(input: InductorDesignInput) {
    const res = calculateInductorDesign(input);
    const details = buildMagneticsCalcDetails(input, res);

    assert.equal(details.layerDetails.length, res.layers);

    const checkOne = (name: string, d: { formula: string; steps: { label: string; expr: string }[]; note?: string }) => {
      assert.ok(d.formula.trim().length > 0, `${name}: empty formula`);
      assert.ok(d.steps.length > 0, `${name}: empty steps`);
      assert.equal(d.formula.includes('NaN'), false, `${name}: NaN in formula`);
      assert.equal(d.formula.includes('undefined'), false, `${name}: undefined in formula`);
      for (const s of d.steps) {
        assert.ok(s.label.trim().length > 0, `${name}: empty step label`);
        assert.ok(s.expr.trim().length > 0, `${name}: empty step expr`);
        assert.equal(s.expr.includes('NaN'), false, `${name}: NaN in "${s.expr}"`);
        assert.equal(s.expr.includes('undefined'), false, `${name}: undefined in "${s.expr}"`);
      }
      if (d.note) {
        assert.equal(d.note.includes('NaN'), false, `${name}: NaN in note`);
        assert.equal(d.note.includes('undefined'), false, `${name}: undefined in note`);
      }
    };

    for (const [k, v] of Object.entries(details)) {
      if (k === 'layerDetails') {
        (v as typeof details.layerDetails).forEach((ld, i) =>
          checkOne(`layerDetails[${i}]`, ld),
        );
      } else {
        checkOne(k, v as typeof details.coreLoss);
      }
    }
    return { res, details };
  }

  it('builds complete NaN-free calculation steps for flat copper wire in dc_ripple mode', () => {
    const input = makeBaseInput();
    const { details } = assertValidDetailSet(input);
    assert.ok(details.racOverRdc.formula.includes('sinh'));
    assert.ok(details.copperAcLoss.steps.some((s) => s.label.includes('第 1 次谐波')));
    assert.ok(details.airGapCalculation.formula.includes('F_f'));
  });

  it('covers litz wire (estimated & overridden OD), CCA material, ac_ripple and hf_ac modes', () => {
    const litzCca = makeBaseInput();
    litzCca.winding = {
      ...litzCca.winding,
      type: 'litz',
      material: 'cca',
      ccaCopperWeightPct: 30,
      litzStrandDiameter_mm: 0.1,
      litzStrandCount: 120,
      litzOuterDiameterOverride_mm: 1.65,
      parallel: 2,
      parallelLayout: 'height',
      layers: 3,
    };
    litzCca.operating = {
      ...litzCca.operating,
      currentMode: 'ac_ripple',
      iRms_A: 12,
      deltaI_A: 4,
      iPeak_A: 19,
    };
    const { details: d1 } = assertValidDetailSet(litzCca);
    assert.ok(d1.litzOuterDiameter.steps.some((s) => s.expr.includes('实测外径覆盖')));
    assert.ok(d1.coilResistance.steps.some((s) => s.label.includes('铜包铝')));
    assert.ok(d1.racOverRdc.formula.includes('J₀'));

    const hfAc = makeBaseInput();
    hfAc.winding.type = 'flat';
    hfAc.winding.flatOrientation = 'edgewise';
    hfAc.winding.material = 'aluminum';
    hfAc.operating = {
      ...hfAc.operating,
      currentMode: 'hf_ac',
      iRms_A: 15,
      iPeak_A: 22,
    };
    const { details: d2 } = assertValidDetailSet(hfAc);
    assert.ok(d2.copperAcLoss.formula.includes('F_r(f_sw) − 1'));
  });

  it('handles custom cores, manual geometry overrides, and needsMoreTurnsForL cleanly', () => {
    const input = makeBaseInput();
    input.targetInductance_uH = 50000; // exceeds ungapped max L
    input.core.catalogId = null;
    input.core.materialId = 'NON_EXISTENT';
    input.bobbin.windowWidthOverride_mm = 18;
    input.bobbin.windowHeightOverride_mm = 7;
    input.bobbin.centerLegShapeOverride = 'rectangular';
    input.bobbin.centerLegAOverride_mm = 10;
    input.bobbin.centerLegBOverride_mm = 12;
    const { res, details } = assertValidDetailSet(input);
    assert.equal(res.needsMoreTurnsForL, true);
    assert.ok(details.airGapCalculation.steps.some((s) => s.label.includes('未开隙最大电感不足')));
    assert.ok(details.coreGeometrySummary.steps.some((s) => s.expr.includes('手动覆盖')));
  });
});

describe('Inductor DC Bias Curve L(I_dc)', () => {
  it('matches zero-bias L0, decreases monotonically, and verifies analytical I_sat (-20% / -30%)', () => {
    const input = makeBaseInput();
    const res = calculateInductorDesign(input);
    const curve = calculateInductorDcBiasCurve(input, res);

    assert.ok(Math.abs(curve.l0_uH - input.targetInductance_uH) < 1e-6);
    assert.ok(curve.pointsOp.length >= 100);
    assert.ok(Math.abs(curve.pointsOp[0].inductance_uH - curve.l0_uH) < 1e-4);

    // Strictly non-increasing L(I) and non-decreasing B(I)
    for (let i = 1; i < curve.pointsOp.length; i++) {
      assert.ok(
        curve.pointsOp[i].inductance_uH <= curve.pointsOp[i - 1].inductance_uH + 1e-9,
        `L should not increase with DC bias at index ${i}`,
      );
      assert.ok(
        curve.pointsOp[i].b_mT >= curve.pointsOp[i - 1].b_mT - 1e-9,
        `B should not decrease with DC bias at index ${i}`,
      );
    }

    // Exact analytical saturation currents
    assert.ok(curve.iSat20_A !== null && curve.iSat30_A !== null);
    assert.ok(curve.iSat20_A! > 0 && curve.iSat30_A! > curve.iSat20_A!);

    const pt20 = curve.pointsOp.find((p) => Math.abs(p.iDc_A - curve.iSat20_A!) < 1e-6);
    const pt30 = curve.pointsOp.find((p) => Math.abs(p.iDc_A - curve.iSat30_A!) < 1e-6);
    assert.ok(pt20 && Math.abs(pt20.retentionPct - 80) < 0.05);
    assert.ok(pt30 && Math.abs(pt30.retentionPct - 70) < 0.05);

    // 25°C reference curve should have higher B_sat and higher I_sat(-30%) than 85°C hot curve
    assert.equal(curve.hasTemp25Ref, true);
    assert.ok(curve.iSat30At25_A !== null && curve.iSat30At25_A! > curve.iSat30_A!);
  });

  it('supports custom X-axis range resampling and ungapped cores without NaN', () => {
    const input = makeBaseInput();
    const res = calculateInductorDesign(input);
    const zoomed = calculateInductorDcBiasCurve(input, res, {
      xMin_A: 15,
      xMax_A: 45,
      sampleCount: 60,
    });
    assert.equal(zoomed.xMin_A, 15);
    assert.equal(zoomed.xMax_A, 45);
    assert.ok(Math.abs(zoomed.pointsOp[0].iDc_A - 15) < 1e-9);
    assert.ok(Math.abs(zoomed.pointsOp[zoomed.pointsOp.length - 1].iDc_A - 45) < 1e-9);

    // Ungapped core (target L exceeds ungapped L)
    const ungapped = makeBaseInput();
    ungapped.targetInductance_uH = 50000;
    const resUngapped = calculateInductorDesign(ungapped);
    const curveUngapped = calculateInductorDcBiasCurve(ungapped, resUngapped);
    assert.ok(Number.isFinite(curveUngapped.l0_uH) && curveUngapped.l0_uH > 0);
    assert.ok(Math.abs(curveUngapped.l0_uH - resUngapped.ungappedL_uH) < 1e-4);
    assert.ok(curveUngapped.pointsOp.every((p) => Number.isFinite(p.inductance_uH)));
  });
});

describe('Preset Folder Validation & Grouping (Inductors & MOSFETs)', () => {
  it('validates PresetFolder records and optional folderId on Inductor & MOSFET presets', () => {
    assert.equal(
      isValidPresetFolder({ id: 'f1', name: '48V 平台', description: '双向半桥', color: 'indigo' }),
      true,
    );
    assert.equal(isValidPresetFolder({ id: '', name: 'empty-id' }), false);
    assert.equal(isValidPresetFolder({ id: 'f1', name: '   ' }), false);
    assert.equal(isValidPresetFolder({ id: 'f1', name: 'bad-color', color: 'neon' }), false);

    const indWithFolder: InductorPreset = { ...INDUCTOR_PRESETS[0], folderId: 'f1' };
    assert.equal(isValidInductorPreset(indWithFolder), true);
    assert.equal(
      isValidInductorPreset({ ...INDUCTOR_PRESETS[0], folderId: 123 as unknown as string }),
      false,
    );

    const mosWithFolder = { ...MOSFET_PRESETS[0], folderId: 'f1' };
    assert.equal(isValidMosfetPreset(mosWithFolder), true);
    assert.equal(
      isValidMosfetPreset({ ...MOSFET_PRESETS[0], folderId: null as unknown as string }),
      false,
    );
  });

  it('groups presets by folder and cleanly falls back orphaned folderIds to unfiled', () => {
    const folders: PresetFolder[] = [
      { id: 'f1', name: '48V 平台', color: 'cyan' },
      { id: 'f2', name: '高压 SiC', color: 'emerald' },
    ];
    const items = [
      { id: 'a', folderId: 'f1' },
      { id: 'b', folderId: 'f2' },
      { id: 'c', folderId: 'deleted-folder' },
      { id: 'd' },
    ];
    const { grouped, unfiled } = groupPresetsByFolder(items, folders);
    assert.equal(grouped.length, 2);
    assert.deepEqual(grouped[0].items.map((x) => x.id), ['a']);
    assert.deepEqual(grouped[1].items.map((x) => x.id), ['b']);
    assert.deepEqual(unfiled.map((x) => x.id), ['c', 'd']);
  });
});


