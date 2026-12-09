// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ActivityWeightsMenu } from './ActivityWeightsMenu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

declare const jsdom: { window: Window };

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  // Node's native storage can shadow the storage from the jsdom window.
  vi.stubGlobal('localStorage', jsdom.window.localStorage);
  vi.stubGlobal('sessionStorage', jsdom.window.sessionStorage);
  localStorage.clear();
  sessionStorage.clear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

function renderMenu(restored = false) {
  if (restored) sessionStorage.setItem('activity-drawer', '1');
  act(() => root.render(<><ActivityWeightsMenu /><button>Catalog control</button></>));
  const opener = container.querySelector<HTMLButtonElement>('.activity-weights-btn')!;
  if (!restored) {
    opener.focus();
    act(() => opener.click());
  }
  expect(container.querySelector('[role="dialog"]')).not.toBeNull();
  return opener;
}

it.each(['Escape', 'close button', 'restored panel'])(
  'returns focus to the opener after closing with %s', (method) => {
    const opener = renderMenu(method === 'restored panel');
    const control = container.querySelector<HTMLElement>(
      method === 'close button' ? '.activity-weights-close' : '.weight-input',
    )!;
    control.focus();
    expect(document.activeElement).toBe(control);

    act(() => {
      if (method === 'close button') control.click();
      else control.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(opener.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(opener);
    expect(sessionStorage.getItem('activity-drawer')).toBe('0');
  },
);

it('preserves focus outside the panel when Escape closes it', () => {
  renderMenu();
  const outside = container.lastElementChild as HTMLButtonElement;
  outside.focus();

  act(() => outside.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));

  expect(container.querySelector('[role="dialog"]')).toBeNull();
  expect(document.activeElement).toBe(outside);
});

it('keeps focus on the opener when it toggles the panel closed', () => {
  const opener = renderMenu();

  act(() => opener.click());

  expect(container.querySelector('[role="dialog"]')).toBeNull();
  expect(document.activeElement).toBe(opener);
});
