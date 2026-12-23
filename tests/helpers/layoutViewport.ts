import { syncUiStyleToDocument, type UiStyle } from '@/utils/uiStyle';

const originalWidth = Object.getOwnPropertyDescriptor(window, 'innerWidth');

function resize(width: PropertyDescriptor) {
  Object.defineProperty(window, 'innerWidth', width);
  window.dispatchEvent(new Event('resize'));
  syncUiStyleToDocument();
}

/** Mount a component at a representative desktop or tablet width in jsdom. */
export function setLayoutViewport(layout: UiStyle) {
  resize({ configurable: true, writable: true, value: layout === 'classic' ? 1440 : 820 });
}

export function restoreViewport() {
  if (originalWidth) resize(originalWidth);
}
