import { createContext, useContext, type ComponentType, type ReactElement, type ReactNode } from 'react';
import { createRoutesStub, type InitialEntry, Outlet } from 'react-router';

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

/**
 * `rerender` on a plain stub does not re-render the matched route component, because the router
 * memoizes it. This stub's route components also read a tick, so `rerenderSameTree()` re-renders
 * them synchronously, like re-rendering a router element with the same children.
 */
export function createRerenderableRouterStub(routes: StubRoutes, { Wrapper }: Pick<RouterStubOptions, 'Wrapper'> = {}) {
  const Tick = createContext(0);
  let tick = 0;
  const tracked = routes.map((route) => {
    const Page = route.Component as ComponentType | undefined;
    if (!Page) return route;
    return {
      ...route,
      Component: () => {
        useContext(Tick);
        return <Page />;
      },
    };
  }) as StubRoutes;
  const Stub = createRouterStub(tracked, { Wrapper });
  return {
    buildTree: (initialEntries: InitialEntry[]): ReactElement => (
      <Tick.Provider value={tick}>
        <Stub initialEntries={initialEntries} />
      </Tick.Provider>
    ),
    advanceTick: () => {
      tick += 1;
    },
  };
}
