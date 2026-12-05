import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/**
 * React.lazy for named exports, so heavy views can be split into their own
 * chunk without changing how the module exports them:
 *
 *   const FooView = lazyNamed(() => import('./FooView'), 'FooView');
 *
 * Render inside a <Suspense> boundary.
 */
export function lazyNamed<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  M extends Record<K, ComponentType<any>>,
  K extends keyof M,
>(loader: () => Promise<M>, name: K): LazyExoticComponent<M[K]> {
  return lazy(() => loader().then((mod) => ({ default: mod[name] })));
}
