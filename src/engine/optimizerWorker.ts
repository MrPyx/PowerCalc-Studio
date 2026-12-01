import { getPhysicsTopology } from '../topologies/physicsRegistry';
import type { ComponentConfig } from '../types/components';
import {
  computeGrid,
  optimize,
  sampleParallel,
  type GridRequest,
  type OptimizeRequest,
  type ParallelRequest,
} from './optimizer';

interface JobBase {
  jobId: number;
  pluginId: string;
  params: Record<string, number | string>;
  components: ComponentConfig;
}

type Job =
  | (JobBase & { kind: 'grid'; req: GridRequest })
  | (JobBase & { kind: 'optimize'; req: OptimizeRequest })
  | (JobBase & { kind: 'parallel'; req: ParallelRequest });

self.addEventListener('message', (e: MessageEvent<Job>) => {
  const { jobId, kind, pluginId, params, components } = e.data;
  const plugin = getPhysicsTopology(pluginId);
  if (!plugin) {
    postMessage({ jobId, kind, error: `unknown topology: ${pluginId}` });
    return;
  }
  try {
    if (e.data.kind === 'grid') {
      const result = computeGrid(plugin, params, components, e.data.req, (done, total) =>
        postMessage({ jobId, kind: 'progress', done, total }),
      );
      postMessage({ jobId, kind, result });
    } else if (e.data.kind === 'optimize') {
      const result = optimize(plugin, params, components, e.data.req);
      postMessage({ jobId, kind, result });
    } else {
      const result = sampleParallel(plugin, params, components, e.data.req);
      postMessage({ jobId, kind, result });
    }
  } catch (err) {
    postMessage({ jobId, kind, error: String(err) });
  }
});