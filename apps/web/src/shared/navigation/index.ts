/**
 * Single chokepoint for page-level routing primitives. The RN port replaces
 * this module with expo-router shims of the same shape — call sites unchanged.
 *
 * Router infrastructure (RouterProvider, loaders, Outlet, etc.) intentionally
 * stays imported directly from react-router; it's web-specific glue the
 * RN app rewrites entirely.
 */
export {
  useParams,
  useNavigate,
  useLocation,
  useSearchParams,
  Link,
  Navigate,
} from 'react-router';

export type {
  LinkProps,
  NavigateProps,
  Params,
  NavigateFunction,
  NavigateOptions,
} from 'react-router';

/** Read required route params, narrowing `string | undefined` to `string` or null (see useRequiredParams). */
export { useRequiredParams } from './useRequiredParams';

/** Validate untrusted `location.state` against a zod schema (see readLocationState). */
export { readLocationState } from './readLocationState';
