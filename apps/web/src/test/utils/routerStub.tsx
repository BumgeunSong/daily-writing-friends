import type { ComponentType, ReactElement, ReactNode } from 'react';
import { createRoutesStub, Outlet } from 'react-router';
import type { InitialEntry } from 'react-router';

export type StubRoutes = Parameters<typeof createRoutesStub>[0];

interface RouterStubOptions {
  initialEntries?: InitialEntry[];
  Wrapper?: ComponentType<{ children: ReactNode }>;
}

/**
 * Builds a `createRoutesStub` component. When `Wrapper` is given, it sits in a
 * pathless layout route above every route, so its state survives navigation the
 * way an app-level provider does.
 */
export function createRouterStub(routes: StubRoutes, { Wrapper }: Pick<RouterStubOptions, 'Wrapper'> = {}) {
  if (!Wrapper) return createRoutesStub(routes);
  return createRoutesStub([
    {
      Component: () => (
        <Wrapper>
          <Outlet />
        </Wrapper>
      ),
      children: routes,
    },
  ]);
}

/** Mounts `routes` at `initialEntries` and returns the element to render. */
export function inRoutesStub(routes: StubRoutes, { initialEntries, Wrapper }: RouterStubOptions = {}): ReactElement {
  const Stub = createRouterStub(routes, { Wrapper });
  return <Stub initialEntries={initialEntries} />;
}

/** Mounts `ui` under a catch-all route so it renders at any location. */
export function inRouterStub(ui: ReactElement, { initialEntries, Wrapper }: RouterStubOptions = {}): ReactElement {
  return inRoutesStub([{ path: '*', Component: () => ui }], { initialEntries, Wrapper });
}
