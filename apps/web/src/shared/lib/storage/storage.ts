/**
 * Single chokepoint for key-value storage so the RN port can swap one file.
 *
 * Web Storage can throw on every method (private mode, quota, disabled
 * cookies). Reads fall back to null; writes log a warning so quota bugs stay
 * visible to oncall and Sentry breadcrumbs.
 */
import { swallowSync } from '@/shared/utils/swallowError';

export interface KeyValueStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
  clear(): void;
}

export const storage: KeyValueStorage = {
  get(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (err) {
      console.warn('[storage] set failed', key, err);
    }
  },
  remove(key) {
    swallowSync(() => window.localStorage.removeItem(key), '스토리지 정리는 최선 노력이고 실패해도 흐름을 막지 않는다');
  },
  clear() {
    swallowSync(() => window.localStorage.clear(), '스토리지 정리는 최선 노력이고 실패해도 흐름을 막지 않는다');
  },
};

export const sessionStore: KeyValueStorage = {
  get(key) {
    try {
      return window.sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      window.sessionStorage.setItem(key, value);
    } catch (err) {
      console.warn('[sessionStore] set failed', key, err);
    }
  },
  remove(key) {
    swallowSync(() => window.sessionStorage.removeItem(key), '스토리지 정리는 최선 노력이고 실패해도 흐름을 막지 않는다');
  },
  clear() {
    swallowSync(() => window.sessionStorage.clear(), '스토리지 정리는 최선 노력이고 실패해도 흐름을 막지 않는다');
  },
};
