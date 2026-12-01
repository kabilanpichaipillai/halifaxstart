import { afterEach, describe, expect, it, vi } from 'vitest';
import { keepTabInside } from './dialogFocus';

// #180: how Tab moves inside a dialog, pinned before keepTabInside is split up.
function dialog() {
  const container = document.createElement('div');
  container.innerHTML = '<button>First</button><button disabled>Off</button><a href="/x">Middle</a><button>Last</button>';
  document.body.append(container);
  const [first, , middle, last] = container.children;
  return { container, first, middle, last };
}

const press = (key, shiftKey = false) => ({ key, shiftKey, preventDefault: vi.fn() });

afterEach(() => {
  document.body.innerHTML = '';
});

describe('keepTabInside', () => {
  it('wraps Tab from the last control to the first', () => {
    const { container, first, last } = dialog();
    last.focus();
    const event = press('Tab');
    keepTabInside(event, container);
    expect(document.activeElement).toBe(first);
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it('wraps Shift+Tab from the first control to the last', () => {
    const { container, first, last } = dialog();
    first.focus();
    const event = press('Tab', true);
    keepTabInside(event, container);
    expect(document.activeElement).toBe(last);
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it.each([
    ['Tab in the middle', 'middle', 'Tab', false],
    ['Shift+Tab on the last', 'last', 'Tab', true],
    ['Tab on the first', 'first', 'Tab', false],
    ['another key on the last', 'last', 'Enter', false],
  ])('leaves %s to the browser', (_, start, key, shift) => {
    const nodes = dialog();
    nodes[start].focus();
    const event = press(key, shift);
    keepTabInside(event, nodes.container);
    expect(document.activeElement).toBe(nodes[start]);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it('does nothing without a dialog', () => {
    const event = press('Tab');
    keepTabInside(event, null);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });
});
