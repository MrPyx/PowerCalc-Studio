import assert from 'node:assert/strict';
import { describe, it, beforeEach } from 'node:test';
import {
  createDefaultComponents,
  type MosfetPreset,
  type ScenarioPreset,
} from '../src/presets/devicePresets';
import {
  DEFAULT_CORE,
  DEFAULT_WINDING,
  type InductorPreset,
} from '../src/presets/inductorPresets';
import {
  factoryScenarioPresets,
  loadScenarioPresetLibrary,
} from '../src/presets/scenarioPresetLibrary';
import { listTopologies } from '../src/topologies/registry';
import { serializeSecondaryWindings } from '../src/topologies/flyback/engine';
import {
  buildConfigSnapshot,
  loadWorkspaceState,
  mergeImportedSnapshotState,
  parseConfigJson,
  persistImportedLibraries,
  saveWorkspaceState,
} from '../src/utils/configIO';
import type { ComponentConfig } from '../src/types/components';

// Minimal in-memory localStorage mock for Node test environment
class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  clear(): void {
    this.map.clear();
  }
}

const memStorage = new MemoryStorage();
Object.defineProperty(globalThis, 'localStorage', {
  value: memStorage,
  configurable: true,
});

function createCustomComponents(): ComponentConfig {
  const base = createDefaultComponents();
  return {
    syncSameMosfet: false,
    hsMosfet: {
      ...base.hsMosfet,
      presetId: 'custom-sic-hs',
      name: 'Custom SiC HS 1200V',
      vdsMax_V: 1200,
      rdsOn25_mOhm: 16.5,
      qrr_nC: 88,
      nParallel: 2,
    },
    lsMosfet: {
      ...base.lsMosfet,
      presetId: 'custom-si-ls',
      name: 'Custom Si LS 150V',
      vdsMax_V: 150,
      rdsOn25_mOhm: 2.1,
      qrr_nC: 42,
      nParallel: 3,
    },
    inductor: {
      presetId: 'custom-ind-1',
      name: 'Custom PQ40 Litz',
      dcr25_mOhm: 4.2,
      copperLossMode: 'winding',
      winding: {
        ...DEFAULT_WINDING,
        type: 'litz',
        material: 'cca',
        ccaCopperWeightPct: 15,
        length_m: 1.25,
        parallel: 2,
        litzStrandDiameter_mm: 0.08,
        litzStrandCount: 180,
      },
      coreLossMode: 'material',
      coreLossManual_W: 2.5,
      steinmetz: {
        k: 95,
        alpha: 1.5,
        beta: 2.3,
        ve_cm3: 18.2,
        ae_mm2: 205.2,
        turns: 14,
      },
      core: {
        ...DEFAULT_CORE,
        catalogId: 'PQ1/PQ40/40',
        materialId: 'BP96',
        ae_mm2: 205.2,
        le_mm: 104.9,
        ve_mm3: 21525.48,
        turns: 14,
      },
      rth_CPerW: 9.5,
    },
    capacitors: {
      highSideEsr_mOhm: 3.5,
      lowSideEsr_mOhm: 1.8,
    },
    thermal: {
      model: 'heatsink',
      tRef_C: 65,
    },
  };
}

describe('Unified JSON Config Snapshot Export & Import', () => {
  const topologies = listTopologies();

  beforeEach(() => {
    memStorage.clear();
  });

  it('replicates 100% of workspace, magnetics, MOSFETs, scenarios, and sliderRanges on full export/import', () => {
    const customComponents = createCustomComponents();
    const flybackWindings = serializeSecondaryWindings([
      {
        id: 'w1',
        name: '主输出 24V',
        vOut_V: 24,
        iOut_A: 8,
        turnsRatio_n: 9.5,
        rectMode: 'sr',
        vf_V: 0.65,
        rdsOn_mOhm: 2.2,
        qg_nC: 90,
        vgs_V: 10,
        isMainFeedback: true,
      },
      {
        id: 'w2',
        name: '辅助 12V',
        vOut_V: 12,
        iOut_A: 2.5,
        turnsRatio_n: 19,
        rectMode: 'diode',
        vf_V: 0.55,
        rdsOn_mOhm: 5,
        qg_nC: 40,
        vgs_V: 10,
        isMainFeedback: false,
      },
    ]);

    const paramsByTopology: Record<string, Record<string, number | string>> = {
      'interleaved-bidir-half-bridge': {
        ...topologies[0].defaultParams,
        mode: 'boost',
        phaseCount: 4,
        vHigh_V: 400,
        vLow_V: 120,
        pOut_W: 6500,
        fsw_kHz: 75,
        inductance_uH: 22,
        deadTime_ns: 60,
      },
      'cycloconverter-dab': {
        ...topologies[1].defaultParams,
        vDc_V: 450,
        pRated_W: -2500,
        fSw_kHz: 95,
        priMosfetPresetId: 'custom-sic-hs',
        magCoreLoss_W: 18.5,
      },
      'flyback-converter': {
        ...topologies[2].defaultParams,
        vInNom_V: 900,
        nSeries: 3,
        nParallel: 2,
        secWindingsJson: flybackWindings,
        xfmrCoreCatalogId: 'PQ1/PQ40/40',
        xfmrMaterialId: 'BP96',
        xfmrPrimaryTurns: 62,
      },
    };

    const customScenario: ScenarioPreset = {
      id: 'user-custom-buck-4ph',
      label: '用户自定义 4 相 Boost 6.5kW',
      description: '测试自定义工况',
      topologyId: 'interleaved-bidir-half-bridge',
      topologyParams: { ...paramsByTopology['interleaved-bidir-half-bridge'] },
      components: customComponents,
    };

    // Intentionally omit all factory flyback scenarios to verify they don't resurrect after reload
    const scenariosOnPcA = [customScenario];

    const customMosfets: MosfetPreset[] = [
      {
        id: 'custom-sic-hs',
        label: 'Custom SiC HS 1200V',
        subtitle: 'User custom MOSFET',
        params: customComponents.hsMosfet,
      },
    ];

    const customInductors: InductorPreset[] = [
      {
        id: 'custom-ind-1',
        label: 'Custom PQ40 Litz',
        subtitle: 'User custom inductor',
        params: customComponents.inductor,
      },
    ];

    const sliderRangesOnPcA = {
      'interleaved-bidir-half-bridge': {
        pOut_W: { min: 100, max: 12000 },
      },
      'flyback-converter': {
        lm_uH: { min: 100, max: 8000 },
      },
    };

    const activeScenarioByTopology = {
      'interleaved-bidir-half-bridge': 'user-custom-buck-4ph',
      'cycloconverter-dab': '',
      'flyback-converter': '',
    };

    const snapshot = buildConfigSnapshot({
      scope: 'all',
      activeTopologyId: 'flyback-converter',
      paramsByTopology,
      activeScenarioByTopology,
      components: customComponents,
      scenarios: scenariosOnPcA,
      mosfets: customMosfets,
      inductors: customInductors,
      sliderRanges: sliderRangesOnPcA,
      topologies,
    });

    const jsonText = JSON.stringify(snapshot, null, 2);

    // Import on fresh PC B
    const parsed = parseConfigJson(jsonText, topologies);
    assert.equal(parsed.ok, true);
    if (!parsed.ok || parsed.format !== 'snapshot') {
      assert.fail('Expected v2 snapshot format');
    }

    const merged = mergeImportedSnapshotState({
      snapshot: parsed.data,
      current: {
        topologyId: topologies[0].id,
        paramsByTopology: Object.fromEntries(
          topologies.map((t) => [t.id, { ...t.defaultParams }]),
        ),
        activeScenarioByTopology: {},
        components: createDefaultComponents(),
        scenarios: factoryScenarioPresets(),
        mosfets: [],
        inductors: [],
        sliderRanges: {},
      },
      allTopologyIds: topologies.map((t) => t.id),
    });

    assert.equal(merged.topologyId, 'flyback-converter');
    assert.deepEqual(merged.paramsByTopology, paramsByTopology);
    assert.deepEqual(merged.components, customComponents);
    assert.deepEqual(merged.activeScenarioByTopology, activeScenarioByTopology);
    assert.deepEqual(merged.scenarios, scenariosOnPcA);
    assert.deepEqual(merged.mosfets, customMosfets);
    assert.deepEqual(merged.inductors, customInductors);
    assert.deepEqual(merged.sliderRanges, sliderRangesOnPcA);

    // Persist to PC B localStorage & verify reload does not resurrect deleted factory scenarios
    persistImportedLibraries({
      scenarios: merged.scenarios,
      mosfets: merged.mosfets,
      inductors: merged.inductors,
      sliderRanges: merged.sliderRanges,
      seededTopologyIds: merged.seededTopologyIds,
    });
    saveWorkspaceState({
      topologyId: merged.topologyId,
      paramsByTopology: merged.paramsByTopology,
      components: merged.components,
      activeScenarioByTopology: merged.activeScenarioByTopology,
    });

    const reloadedScenarios = loadScenarioPresetLibrary();
    assert.deepEqual(reloadedScenarios, scenariosOnPcA);

    const reloadedWorkspace = loadWorkspaceState(
      topologies,
      reloadedScenarios,
      () => '',
    );
    assert.equal(reloadedWorkspace.topologyId, 'flyback-converter');
    assert.deepEqual(reloadedWorkspace.paramsByTopology, paramsByTopology);
    assert.deepEqual(reloadedWorkspace.components, customComponents);
    assert.deepEqual(
      reloadedWorkspace.activeScenarioByTopology,
      activeScenarioByTopology,
    );
  });

  it('supports exporting & importing a single selected topology without clobbering other topologies', () => {
    const pcAFlybackParams = {
      ...topologies[2].defaultParams,
      vInNom_V: 1100,
      xfmrPrimaryTurns: 77,
    };
    const pcAFlybackScenario: ScenarioPreset = {
      id: 'flyback-custom-a',
      label: 'PC-A Flyback 1100V',
      description: 'Custom flyback',
      topologyId: 'flyback-converter',
      topologyParams: pcAFlybackParams,
      components: createDefaultComponents(),
    };
    const pcAMosfet: MosfetPreset = {
      id: 'pc-a-fet',
      label: 'PC-A FET',
      subtitle: '1200V',
      params: createDefaultComponents().hsMosfet,
    };

    const snapshot = buildConfigSnapshot({
      scope: 'selected',
      selectedTopologyIds: ['flyback-converter'],
      activeTopologyId: 'interleaved-bidir-half-bridge',
      paramsByTopology: {
        'flyback-converter': pcAFlybackParams,
      },
      activeScenarioByTopology: {
        'flyback-converter': 'flyback-custom-a',
      },
      components: createCustomComponents(),
      scenarios: [pcAFlybackScenario],
      mosfets: [pcAMosfet],
      inductors: [],
      sliderRanges: {
        'flyback-converter': { fsw_kHz: { min: 30, max: 300 } },
        'interleaved-bidir-half-bridge': { pOut_W: { min: 10, max: 9999 } },
      },
      topologies,
    });

    assert.deepEqual(snapshot.topologyIds, ['flyback-converter']);
    assert.equal(snapshot.components, undefined);
    assert.equal(snapshot.libraries.inductors, undefined);
    assert.equal(snapshot.libraries.sliderRanges['interleaved-bidir-half-bridge'], undefined);

    const parsed = parseConfigJson(JSON.stringify(snapshot), topologies);
    assert.equal(parsed.ok, true);
    if (!parsed.ok || parsed.format !== 'snapshot') {
      assert.fail('Expected v2 snapshot');
    }

    // PC B already has custom half-bridge state & local MOSFET
    const pcBHalfBridgeParams = {
      ...topologies[0].defaultParams,
      vHigh_V: 96,
      pOut_W: 2222,
    };
    const pcBComponents = createCustomComponents();
    const pcBMosfet: MosfetPreset = {
      id: 'pc-b-local-fet',
      label: 'PC-B Local FET',
      subtitle: '100V',
      params: pcBComponents.hsMosfet,
    };
    const pcBHalfBridgeScenario: ScenarioPreset = {
      id: 'pc-b-hb-scenario',
      label: 'PC-B HB',
      description: 'Keep me',
      topologyId: 'interleaved-bidir-half-bridge',
      topologyParams: pcBHalfBridgeParams,
      components: pcBComponents,
    };

    const merged = mergeImportedSnapshotState({
      snapshot: parsed.data,
      current: {
        topologyId: 'interleaved-bidir-half-bridge',
        paramsByTopology: {
          'interleaved-bidir-half-bridge': pcBHalfBridgeParams,
          'cycloconverter-dab': { ...topologies[1].defaultParams },
          'flyback-converter': { ...topologies[2].defaultParams },
        },
        activeScenarioByTopology: {
          'interleaved-bidir-half-bridge': 'pc-b-hb-scenario',
          'flyback-converter': '',
        },
        components: pcBComponents,
        scenarios: [pcBHalfBridgeScenario],
        mosfets: [pcBMosfet],
        inductors: [],
        sliderRanges: {
          'interleaved-bidir-half-bridge': { vHigh_V: { min: 20, max: 200 } },
        },
      },
      allTopologyIds: topologies.map((t) => t.id),
    });

    // Flyback updated to PC A
    assert.equal(merged.topologyId, 'flyback-converter');
    assert.deepEqual(merged.paramsByTopology['flyback-converter'], pcAFlybackParams);
    assert.equal(merged.activeScenarioByTopology['flyback-converter'], 'flyback-custom-a');
    assert.deepEqual(merged.sliderRanges['flyback-converter'], {
      fsw_kHz: { min: 30, max: 300 },
    });

    // Half-bridge preserved on PC B
    assert.deepEqual(
      merged.paramsByTopology['interleaved-bidir-half-bridge'],
      pcBHalfBridgeParams,
    );
    assert.deepEqual(merged.components, pcBComponents);
    assert.equal(
      merged.activeScenarioByTopology['interleaved-bidir-half-bridge'],
      'pc-b-hb-scenario',
    );
    assert.deepEqual(merged.sliderRanges['interleaved-bidir-half-bridge'], {
      vHigh_V: { min: 20, max: 200 },
    });
    assert.equal(
      merged.scenarios.some((s) => s.id === 'pc-b-hb-scenario'),
      true,
    );
    assert.equal(
      merged.scenarios.some((s) => s.id === 'flyback-custom-a'),
      true,
    );
    // Both PC A and PC B MOSFET presets are present
    assert.deepEqual(
      merged.mosfets.map((m) => m.id),
      ['pc-a-fet', 'pc-b-local-fet'],
    );
  });

  it('fixes legacy v1 single-design import to preserve full inductor core, winding, and material mode', () => {
    const customComponents = createCustomComponents();
    const legacyV1 = {
      app: 'PowerCalc Studio',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      topologyId: 'interleaved-bidir-half-bridge',
      topologyParams: {
        ...topologies[0].defaultParams,
        vHigh_V: 72,
      },
      components: customComponents,
    };

    const parsed = parseConfigJson(JSON.stringify(legacyV1), topologies);
    assert.equal(parsed.ok, true);
    if (!parsed.ok || parsed.format !== 'legacy-design') {
      assert.fail('Expected legacy-design format');
    }
    assert.equal(parsed.data.components.inductor.coreLossMode, 'material');
    assert.equal(parsed.data.components.inductor.copperLossMode, 'winding');
    assert.deepEqual(
      parsed.data.components.inductor.core,
      customComponents.inductor.core,
    );
    assert.deepEqual(
      parsed.data.components.inductor.winding,
      customComponents.inductor.winding,
    );
    assert.equal(parsed.data.components.inductor.presetId, 'custom-ind-1');
  });
});
