import type { NpcParams, NpcVariant } from './engine';

/**
 * Patch applied when switching NPC variant (I-NPC / ANPC / T-NPC); adapts the
 * outer MOSFET voltage class when the user still uses the default preset.
 * Kept outside ResultView so the plugin definition doesn't pull in the (lazy) view.
 */
export function buildVariantSwitchPatch(
  prev: NpcParams,
  nextVariant: NpcVariant,
): Partial<NpcParams> {
  const patch: Partial<NpcParams> = { npcVariant: nextVariant };
  // Smart outer MOSFET voltage class adaptation when user hasn't customized away from default presets
  if (
    nextVariant === 'tnpc' &&
    prev.npcVariant !== 'tnpc' &&
    prev.outerMosfetPresetId === 'imza65r027m1h' &&
    prev.vDc_V > 520
  ) {
    Object.assign(patch, {
      outerMosfetPresetId: 'c3m0032120d',
      vdsMaxOuter_V: 1200,
      rdsOnOuter_mOhm: 32,
      alphaOuter_pctPerC: 0.4,
      trOuter_ns: 18,
      tfOuter_ns: 12,
      cossOuter_pF: 150,
      qgOuter_nC: 85,
      vgsOuter_V: 15,
      vsdOuter_V: 4.2,
      qrrOuter_nC: 185,
      rthOuter_CPerW: 8,
    });
  } else if (
    nextVariant !== 'tnpc' &&
    prev.npcVariant === 'tnpc' &&
    prev.outerMosfetPresetId === 'c3m0032120d' &&
    prev.vDc_V <= 1050
  ) {
    Object.assign(patch, {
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
    });
  }
  return patch;
}
