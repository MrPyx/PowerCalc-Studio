import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import {
  DEFAULT_BOBBIN_GEOMETRY,
  DEFAULT_OPERATING_SPEC,
  calculateInductorDesign,
  type InductorDesignInput,
} from '../src/engine/magneticsDesigner.ts';
import { createDefaultComponents } from '../src/presets/devicePresets.ts';
import { DEFAULT_CORE, DEFAULT_WINDING } from '../src/presets/inductorPresets.ts';
import { DEFAULT_CYCLOCONVERTER_PARAMS } from '../src/topologies/cycloconverter-dab/engine.ts';
import { DEFAULT_FLYBACK_PARAMS } from '../src/topologies/flyback/engine.ts';
import { DEFAULT_HERIC_PARAMS } from '../src/topologies/heric/engine.ts';
import { calculateInterleavedHalfBridgeStress } from '../src/topologies/interleaved-bidir-half-bridge/physics.ts';
import { DEFAULT_NPC_PARAMS } from '../src/topologies/npc-three-level/engine.ts';
import { DEFAULT_SRDAB_PARAMS } from '../src/topologies/srdab/engine.ts';
import type { TopologyPlugin } from '../src/types/topology.ts';
import {
  buildComparisonCsv,
  buildComparisonWorkbook,
} from '../src/utils/comparisonExport.ts';
import {
  isValidMagneticsSnapshot,
  isValidTopologySnapshot,
} from '../src/utils/comparisonStorage.ts';
import { extractMagneticsSnapshot } from '../src/utils/magneticsSnapshotExtractor.ts';
import { extractTopologySnapshot } from '../src/utils/topologySnapshotExtractor.ts';

function makeStubPlugin(
  id: string,
  name: string,
  defaultParams: Record<string, number | string>,
  usesSharedDevicePanel = false,
): TopologyPlugin {
  return {
    id,
    name,
    shortName: name,
    category: 'DC-DC',
    description: name,
    groups: [],
    fields: [],
    defaultParams,
    usesSharedDevicePanel,
    calculateStress: calculateInterleavedHalfBridgeStress as TopologyPlugin['calculateStress'],
    synthesizeWaveforms: () => ({ time_us: [], period_us: 10, iPhaseA_A: [], iTotal_A: [], vSw_V: [] }),
  };
}

const TEST_TOPOLOGIES: TopologyPlugin[] = [
  makeStubPlugin(
    'interleaved-bidir-half-bridge',
    '交错并联双向半桥',
    {
      mode: 'buck',
      vHigh_V: 48,
      vLow_V: 24,
      pOut_W: 1000,
      fsw_kHz: 100,
      phaseCount: 2,
      inductance_uH: 10,
      deadTime_ns: 60,
      tAmb_C: 45,
    },
    true,
  ),
  makeStubPlugin(
    'cycloconverter-dab',
    '高频链周波变换 DAB',
    DEFAULT_CYCLOCONVERTER_PARAMS as unknown as Record<string, number | string>,
  ),
  makeStubPlugin(
    'flyback-converter',
    '反激变换器',
    DEFAULT_FLYBACK_PARAMS as unknown as Record<string, number | string>,
  ),
  makeStubPlugin(
    'heric',
    'HERIC 单相逆变',
    DEFAULT_HERIC_PARAMS as unknown as Record<string, number | string>,
  ),
  makeStubPlugin(
    'srdab',
    'SRDAB 串联谐振双有源桥',
    DEFAULT_SRDAB_PARAMS as unknown as Record<string, number | string>,
  ),
  makeStubPlugin(
    'npc-three-level',
    '三电平 NPC',
    DEFAULT_NPC_PARAMS as unknown as Record<string, number | string>,
  ),
];

test('extractTopologySnapshot extracts valid metrics and loss slices for all 6 topologies', () => {
  const components = createDefaultComponents();

  for (const plugin of TEST_TOPOLOGIES) {
    const snap = extractTopologySnapshot({
      plugin,
      params: { ...plugin.defaultParams },
      components: plugin.usesSharedDevicePanel !== false ? components : undefined,
      existingCountInPool: 0,
    });

    assert.equal(snap.kind, 'topology');
    assert.equal(isValidTopologySnapshot(snap), true);
    assert.equal(snap.topologyId, plugin.id);
    assert.ok(snap.name.includes('#1'), `expected #1 in ${snap.name}`);
    assert.ok(snap.metrics.length >= 15, `${plugin.id} should have rich metrics`);
    assert.ok(snap.lossSlices.length >= 3, `${plugin.id} should have loss slices`);
    assert.ok(
      Number.isFinite(snap.chartKpis.efficiency_pct),
      `${plugin.id} efficiency_pct should be finite`,
    );
    assert.ok(
      Number.isFinite(snap.chartKpis.totalLoss_W),
      `${plugin.id} totalLoss_W should be finite`,
    );
  }
});

test('extractMagneticsSnapshot extracts core, winding, saturation, loss, and thermal metrics', () => {
  const input: InductorDesignInput = {
    targetInductance_uH: 10,
    core: { ...DEFAULT_CORE },
    winding: { ...DEFAULT_WINDING },
    bobbin: { ...DEFAULT_BOBBIN_GEOMETRY },
    operating: { ...DEFAULT_OPERATING_SPEC },
    rth_CPerW: 15,
  };
  const result = calculateInductorDesign(input);
  const snap = extractMagneticsSnapshot({
    designInput: input,
    result,
    sourceLabel: '测试电感A',
    sourceSubtitle: '48V-24V 100kHz',
    existingCount: 0,
  });

  assert.equal(snap.kind, 'magnetics');
  assert.equal(isValidMagneticsSnapshot(snap), true);
  assert.equal(snap.name, '测试电感A · #1');
  assert.equal(snap.note, '48V-24V 100kHz');
  assert.ok(snap.metrics.length >= 25);
  assert.equal(snap.lossSlices.length, 3);
  assert.ok(Number.isFinite(snap.chartKpis.totalLoss_W));
  assert.ok(Number.isFinite(snap.chartKpis.bpk_mT));
});

test('buildComparisonCsv and buildComparisonWorkbook produce valid UTF-8 BOM CSV and 3-sheet XLSX', () => {
  const hb = TEST_TOPOLOGIES[0];
  const components = createDefaultComponents();

  const snap1 = extractTopologySnapshot({
    plugin: hb,
    params: { ...hb.defaultParams, fsw_kHz: 100 },
    components,
    existingCountInPool: 0,
  });
  const snap2 = extractTopologySnapshot({
    plugin: hb,
    params: { ...hb.defaultParams, fsw_kHz: 150 },
    components,
    existingCountInPool: 1,
  });

  const csv = buildComparisonCsv([snap1, snap2], snap1.id);
  assert.ok(csv.startsWith('\uFEFF'), 'CSV should include UTF-8 BOM');
  assert.ok(csv.includes('[基准]'), 'CSV should mark baseline column');
  assert.ok(csv.includes('整机效率 η'));

  const wb = buildComparisonWorkbook([snap1, snap2], snap1.id);
  assert.deepEqual(wb.SheetNames, ['对比总览', '损耗明细', '原始输入参数']);

  const overviewRows = XLSX.utils.sheet_to_json(wb.Sheets['对比总览'], {
    header: 1,
  }) as unknown[][];
  assert.ok(overviewRows.length > 20);
  const lossRows = XLSX.utils.sheet_to_json(wb.Sheets['损耗明细'], {
    header: 1,
  }) as unknown[][];
  assert.equal(lossRows.length, 3); // header + 2 snapshots
});

test('magnetics comparison export builds valid CSV and 3-sheet XLSX', () => {
  const input1: InductorDesignInput = {
    targetInductance_uH: 10,
    core: { ...DEFAULT_CORE },
    winding: { ...DEFAULT_WINDING },
    bobbin: { ...DEFAULT_BOBBIN_GEOMETRY },
    operating: { ...DEFAULT_OPERATING_SPEC },
    rth_CPerW: 15,
  };
  const input2: InductorDesignInput = {
    ...input1,
    targetInductance_uH: 15,
    core: { ...DEFAULT_CORE, turns: DEFAULT_CORE.turns + 2 },
  };
  const s1 = extractMagneticsSnapshot({
    designInput: input1,
    result: calculateInductorDesign(input1),
    existingCount: 0,
  });
  const s2 = extractMagneticsSnapshot({
    designInput: input2,
    result: calculateInductorDesign(input2),
    existingCount: 1,
  });

  const csv = buildComparisonCsv([s1, s2], s1.id);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('磁件总损耗 P_total'));

  const wb = buildComparisonWorkbook([s1, s2], s1.id);
  assert.deepEqual(wb.SheetNames, ['对比总览', '损耗明细', '原始输入参数']);
});
