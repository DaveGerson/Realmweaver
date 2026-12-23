// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { setDeviceFormFactorOverride } from '@/utils/deviceScale';
import { useUiStyle } from '@/utils/uiStyle';

const initialWidth = window.innerWidth;
function resize(width: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  window.dispatchEvent(new Event('resize'));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resize(initialWidth);
  localStorage.clear();
});

it('follows the viewport despite legacy profile and global style choices', () => {
  localStorage.setItem('rw.ui-style.v1', 'illustrated');
  localStorage.setItem('rw.ui-style.by-device.v1', JSON.stringify({
    enabled: true, byFormFactor: { mobile: 'classic', tablet: 'classic' },
  }));
  resize(1440);
  const { result } = renderHook(useUiStyle);
  expect(result.current).toBe('classic');
  for (const width of [1023, 820, 673, 390, 844]) {
    act(() => resize(width));
    expect(result.current).toBe('illustrated');
  }
  act(() => resize(1024));
  expect(result.current).toBe('classic');
});

it('keeps a landscape touch tablet on Illustrated and follows a primary input change', () => {
  const pointer = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal('matchMedia', () => pointer);
  resize(1180);
  const { result } = renderHook(useUiStyle);
  expect(result.current).toBe('illustrated');
  act(() => {
    pointer.matches = false;
    pointer.dispatchEvent(new Event('change'));
  });
  expect(result.current).toBe('classic');
});

it('lets a user adjust a scale profile without switching layouts', () => {
  resize(1440);
  setDeviceFormFactorOverride('mobile');
  const { result } = renderHook(useUiStyle);
  expect(result.current).toBe('classic');
  setDeviceFormFactorOverride('laptop');
  act(() => resize(390));
  expect(result.current).toBe('illustrated');
});
