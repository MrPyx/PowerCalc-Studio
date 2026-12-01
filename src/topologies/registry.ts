import type { TopologyPlugin } from '../types/topology';
import { cycloconverterDabPlugin } from './cycloconverter-dab';
import { flybackPlugin } from './flyback';
import { hericPlugin } from './heric';
import { interleavedBidirHalfBridgePlugin } from './interleaved-bidir-half-bridge';
import { srdabPlugin } from './srdab';

const registry = new Map<string, TopologyPlugin>();

export function registerTopology<T extends Record<string, number | string>>(
  plugin: TopologyPlugin<T>,
): void {
  registry.set(plugin.id, plugin as unknown as TopologyPlugin);
}

export function getTopology(id: string): TopologyPlugin | undefined {
  return registry.get(id);
}

export function listTopologies(): TopologyPlugin[] {
  return Array.from(registry.values());
}

// Built-in topology registrations
registerTopology(interleavedBidirHalfBridgePlugin);
registerTopology(cycloconverterDabPlugin);
registerTopology(flybackPlugin);
registerTopology(hericPlugin);
registerTopology(srdabPlugin);

export interface PlannedTopologyStub {
  id: string;
  name: string;
  statusText: string;
}

export const PLANNED_TOPOLOGIES: PlannedTopologyStub[] = [
  { id: 'llc-resonant', name: 'LLC 谐振变换器', statusText: '待扩展' },
  { id: 'psfb', name: '移相全桥 PSFB', statusText: '待扩展' },
  { id: 'totem-pole-pfc', name: '图腾柱无桥 PFC', statusText: '待扩展' },
];
