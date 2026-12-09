// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { initRadarTabs } from './radarTabs';

const tick = () => new Promise((resolve) => setTimeout(resolve));
const selected = () =>
  document.querySelector('[aria-selected="true"]')?.getAttribute('data-radar-tab');
const visiblePanels = () =>
  [...document.querySelectorAll<HTMLElement>('[data-radar-panel]')]
    .filter((panel) => !panel.hidden)
    .map((panel) => panel.dataset.radarPanel);

beforeEach(() => {
  document.documentElement.removeAttribute('data-opencode-badges-hidden');
  document.head.innerHTML = `<style>
    :root[data-opencode-badges-hidden] #radar-tab-badges,
    :root[data-opencode-badges-hidden] #radar-panel-badges { display: none !important; }
  </style>`;
  document.body.innerHTML = `
    <div data-radar-tabs>
      <button id="radar-tab-badges" aria-selected="true" data-radar-tab="badges">Badges</button>
      <button id="radar-tab-activity" aria-selected="false" data-radar-tab="activity">Activity score</button>
      <div id="radar-panel-badges" data-radar-panel="badges"></div>
      <div id="radar-panel-activity" data-radar-panel="activity" hidden></div>
    </div>`;
});

describe('radar tabs', () => {
  it('switches to Activity score when badges get hidden later', async () => {
    initRadarTabs(document.querySelector('[data-radar-tabs]')!);
    expect(selected()).toBe('badges');

    document.documentElement.setAttribute('data-opencode-badges-hidden', '');
    await tick();

    expect(selected()).toBe('activity');
    expect(visiblePanels()).toEqual(['activity']);
  });

  it('switches to Activity score when badges are hidden at load', () => {
    document.documentElement.setAttribute('data-opencode-badges-hidden', '');
    initRadarTabs(document.querySelector('[data-radar-tabs]')!);

    expect(selected()).toBe('activity');
    expect(visiblePanels()).toEqual(['activity']);
  });
});
