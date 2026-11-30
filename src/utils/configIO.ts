import { createDefaultComponents } from '../presets/devicePresets';
import { getTopology } from '../topologies/registry';
import type { ComponentConfig, MosfetParams } from '../types/components';

export interface DesignFilePayload {
  app: 'PowerCalc Studio';
  schemaVersion: 1;
  exportedAt: string;
  topologyId: string;
  topologyParams: Record<string, number | string>;
  components: ComponentConfig;
}

export function exportDesignJson(
  topologyId: string,
  topologyParams: Record<string, number | string>,
  components: ComponentConfig,
): void {
  const payload: DesignFilePayload = {
    app: 'PowerCalc Studio',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    topologyId,
    topologyParams,
    components,
  };

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  a.href = url;
  a.download = `powercalc-${topologyId}-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export type ParseDesignResult =
  | {
      ok: true;
      data: {
        topologyId: string;
        topologyParams: Record<string, number | string>;
        components: ComponentConfig;
      };
    }
  | { ok: false; error: string };

function mergeMosfet(
  raw: unknown,
  fallback: MosfetParams,
): MosfetParams {
  if (!raw || typeof raw !== 'object') {
    return { ...fallback };
  }
  const obj = raw as Record<string, unknown>;
  const num = (k: keyof MosfetParams, def: number): number => {
    const v = Number(obj[k]);
    return Number.isFinite(v) ? v : def;
  };
  return {
    presetId: typeof obj.presetId === 'string' ? obj.presetId : fallback.presetId,
    name: typeof obj.name === 'string' ? obj.name : fallback.name,
    vdsMax_V:
      obj.vdsMax_V !== undefined && Number.isFinite(Number(obj.vdsMax_V))
        ? Number(obj.vdsMax_V)
        : fallback.vdsMax_V,
    rdsOn25_mOhm: num('rdsOn25_mOhm', fallback.rdsOn25_mOhm),
    alpha_pctPerC: num('alpha_pctPerC', fallback.alpha_pctPerC),
    tr_ns: num('tr_ns', fallback.tr_ns),
    tf_ns: num('tf_ns', fallback.tf_ns),
    qg_nC: num('qg_nC', fallback.qg_nC),
    vgs_V: num('vgs_V', fallback.vgs_V),
    vsd_V: num('vsd_V', fallback.vsd_V),
    qrr_nC:
      obj.qrr_nC !== undefined && Number.isFinite(Number(obj.qrr_nC))
        ? Number(obj.qrr_nC)
        : fallback.qrr_nC,
    coss_pF: num('coss_pF', fallback.coss_pF),
    rthJA_CPerW: num('rthJA_CPerW', fallback.rthJA_CPerW),
    rthJC_CPerW: num('rthJC_CPerW', fallback.rthJC_CPerW),
    rthCS_CPerW: num('rthCS_CPerW', fallback.rthCS_CPerW),
    nParallel: Math.max(1, Math.round(num('nParallel', fallback.nParallel))),
  };
}

export function parseDesignJson(jsonText: string): ParseDesignResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'JSON 格式解析失败，请确认文件内容有效。' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: '配置文件根结构无效。' };
  }

  const record = parsed as Record<string, unknown>;
  if (record.kind === 'preset-library-bundle') {
    return {
      ok: false,
      error: '该文件是全部预设库备份，请使用顶栏「预设库备份 → 导入全部预设库」导入。',
    };
  }
  const topologyId =
    typeof record.topologyId === 'string' ? record.topologyId : '';
  const plugin = getTopology(topologyId);

  if (!plugin) {
    return {
      ok: false,
      error: `未找到已注册的拓扑插件: "${topologyId || '空'}"。`,
    };
  }

  const mergedParams: Record<string, number | string> = {
    ...plugin.defaultParams,
  };
  if (record.topologyParams && typeof record.topologyParams === 'object') {
    const rawParams = record.topologyParams as Record<string, unknown>;
    for (const [k, defaultVal] of Object.entries(plugin.defaultParams)) {
      const candidate = rawParams[k];
      if (typeof defaultVal === 'number') {
        const n = Number(candidate);
        if (Number.isFinite(n)) mergedParams[k] = n;
      } else if (typeof candidate === 'string') {
        mergedParams[k] = candidate;
      }
    }
  }

  const defaults = createDefaultComponents();
  const rawComp =
    record.components && typeof record.components === 'object'
      ? (record.components as Record<string, unknown>)
      : {};

  const rawInd =
    rawComp.inductor && typeof rawComp.inductor === 'object'
      ? (rawComp.inductor as Record<string, unknown>)
      : {};
  const rawStein =
    rawInd.steinmetz && typeof rawInd.steinmetz === 'object'
      ? (rawInd.steinmetz as Record<string, unknown>)
      : {};
  const rawCap =
    rawComp.capacitors && typeof rawComp.capacitors === 'object'
      ? (rawComp.capacitors as Record<string, unknown>)
      : {};
  const rawTherm =
    rawComp.thermal && typeof rawComp.thermal === 'object'
      ? (rawComp.thermal as Record<string, unknown>)
      : {};

  const numOr = (val: unknown, fallback: number): number => {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  };

  const components: ComponentConfig = {
    syncSameMosfet:
      typeof rawComp.syncSameMosfet === 'boolean'
        ? rawComp.syncSameMosfet
        : defaults.syncSameMosfet,
    hsMosfet: mergeMosfet(rawComp.hsMosfet, defaults.hsMosfet),
    lsMosfet: mergeMosfet(rawComp.lsMosfet, defaults.lsMosfet),
    inductor: {
      dcr25_mOhm: numOr(rawInd.dcr25_mOhm, defaults.inductor.dcr25_mOhm),
      coreLossMode:
        rawInd.coreLossMode === 'steinmetz' ? 'steinmetz' : 'manual',
      coreLossManual_W: numOr(
        rawInd.coreLossManual_W,
        defaults.inductor.coreLossManual_W,
      ),
      rth_CPerW: numOr(rawInd.rth_CPerW, defaults.inductor.rth_CPerW),
      steinmetz: {
        k: numOr(rawStein.k, defaults.inductor.steinmetz.k),
        alpha: numOr(rawStein.alpha, defaults.inductor.steinmetz.alpha),
        beta: numOr(rawStein.beta, defaults.inductor.steinmetz.beta),
        ve_cm3: numOr(rawStein.ve_cm3, defaults.inductor.steinmetz.ve_cm3),
        ae_mm2: numOr(rawStein.ae_mm2, defaults.inductor.steinmetz.ae_mm2),
        turns: numOr(rawStein.turns, defaults.inductor.steinmetz.turns),
      },
    },
    capacitors: {
      highSideEsr_mOhm: numOr(
        rawCap.highSideEsr_mOhm,
        defaults.capacitors.highSideEsr_mOhm,
      ),
      lowSideEsr_mOhm: numOr(
        rawCap.lowSideEsr_mOhm,
        defaults.capacitors.lowSideEsr_mOhm,
      ),
    },
    thermal: {
      model: rawTherm.model === 'heatsink' ? 'heatsink' : 'ambient',
      tRef_C: numOr(rawTherm.tRef_C, defaults.thermal.tRef_C),
    },
  };

  return {
    ok: true,
    data: {
      topologyId,
      topologyParams: mergedParams,
      components,
    },
  };
}
