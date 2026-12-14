import { vi } from 'vitest';

/** jsdom אינו מממש ResizeObserver, שעליו נשענות הלשוניות של PrimeNG (p-tabs). */
export function stubResizeObserver(): void {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
}
