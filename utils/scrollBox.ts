/** Bringing a part of a page into view by the box that scrolls it, so a phone's header never moves with it. */

/** The nearest box around an element that scrolls: a page, or a panel's list. */
function boxAround(el: HTMLElement): HTMLElement | null {
  for (let box = el.parentElement; box; box = box.parentElement) {
    if (box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY)) return box;
  }
  return null;
}

/** Scrolls the box around an element until the element is at its top, with a little room over it. */
export function scrollToTop(el: HTMLElement, room = 16): void {
  const box = boxAround(el);
  if (box) box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - room;
}
