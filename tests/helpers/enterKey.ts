import { fireEvent } from '@testing-library/react';

/** One Enter keydown on whatever has the focus. As in a browser, a button takes it as a click unless it is prevented. */
export function pressEnter(repeat = false) {
  const target = document.activeElement ?? document.body;
  const allowed = fireEvent.keyDown(target, { key: 'Enter', repeat });
  if (allowed && target instanceof HTMLButtonElement && !target.disabled) fireEvent.click(target);
}

export function releaseEnter() {
  fireEvent.keyUp(document.activeElement ?? document.body, { key: 'Enter' });
}

/** Enter held down until the keyboard repeats it, with the Shift of a Shift+Tab let go late, as hands do. */
export function holdEnter() {
  pressEnter();
  fireEvent.keyUp(document.activeElement ?? document.body, { key: 'Shift' });
  for (let i = 0; i < 3; i += 1) pressEnter(true);
  releaseEnter();
}
