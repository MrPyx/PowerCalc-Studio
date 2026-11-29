import type { CoreCatalogEntry, CoreMaterial } from '../types/magnetics';
import catalogJson from './coreCatalog.json' with { type: 'json' };
import materialsJson from './coreMaterials.json' with { type: 'json' };

export const CORE_CATALOG = catalogJson.cores as unknown as CoreCatalogEntry[];
export const CORE_MATERIALS = materialsJson.materials as unknown as CoreMaterial[];

export const CORE_SERIES = [...new Set(CORE_CATALOG.map((c) => c.series))];

export const POWER_MATERIALS = CORE_MATERIALS.filter(
  (m) => m.class !== 'high_mu',
);

export function findCore(id: string | null | undefined): CoreCatalogEntry | undefined {
  if (!id) return undefined;
  return CORE_CATALOG.find((c) => c.id === id);
}

export function findMaterial(id: string | undefined): CoreMaterial | undefined {
  if (!id) return undefined;
  return CORE_MATERIALS.find((m) => m.id === id);
}