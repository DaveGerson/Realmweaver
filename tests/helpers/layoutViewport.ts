const originalWidth = Object.getOwnPropertyDescriptor(window, 'innerWidth');

function resize(width: PropertyDescriptor) {
  Object.defineProperty(window, 'innerWidth', width);
  window.dispatchEvent(new Event('resize'));
}

/** Give jsdom a desktop-width window. */
export function setLayoutViewport(_layout: 'classic') {
  resize({ configurable: true, writable: true, value: 1440 });
}

export function restoreViewport() {
  if (originalWidth) resize(originalWidth);
}
