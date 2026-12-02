import type { TopologyPlugin } from '../types/topology';
import { cycloconverterDabPlugin } from './cycloconverter-dab';
import { flybackPlugin } from './flyback';
import { hericPlugin } from './heric';
import { interleavedBidirHalfBridgePlugin } from './interleaved-bidir-half-bridge';
import { npcThreeLevelPlugin } from './npc-three-level';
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
registerTopology(npcThreeLevelPlugin);
