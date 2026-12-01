import type { TopologyPlugin } from '../types/topology';
import {
  calculateInterleavedHalfBridgeStress,
  type InterleavedHalfBridgeParams,
} from './interleaved-bidir-half-bridge/physics';

/**
 * Pure TypeScript (DOM-free, React-free) topology registry for Web Workers
 * and headless engines. Never import .tsx components here — Vite's @react-refresh
 * assumes `window` exists and will crash module Web Workers in dev mode.
 */
const physicsRegistry = new Map<string, TopologyPlugin>();

function registerPhysicsTopology<T extends Record<string, number | string>>(
  plugin: Pick<TopologyPlugin<T>, 'id' | 'loadPowerParamKey' | 'calculateStress'>,
): void {
  physicsRegistry.set(plugin.id, plugin as unknown as TopologyPlugin);
}

registerPhysicsTopology<InterleavedHalfBridgeParams>({
  id: 'interleaved-bidir-half-bridge',
  loadPowerParamKey: 'pOut_W',
  calculateStress: calculateInterleavedHalfBridgeStress,
});

export function getPhysicsTopology(id: string): TopologyPlugin | undefined {
  return physicsRegistry.get(id);
}
