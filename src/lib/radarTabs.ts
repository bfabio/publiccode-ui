// Tabs of the software chart popover. The badges preference can hide the
// selected tab, at load or later from another tab, leaving the popover
// empty until a click, so a hidden selection moves to a visible tab.
export function initRadarTabs(root: HTMLElement): void {
  const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-radar-tab]'));
  const panels = Array.from(root.querySelectorAll<HTMLElement>('[data-radar-panel]'));
  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      const active = tab.dataset.radarTab;
      for (const candidate of tabs) {
        candidate.setAttribute('aria-selected', String(candidate === tab));
      }
      for (const panel of panels) {
        panel.hidden = panel.dataset.radarPanel !== active;
      }
    });
  }
  const selectVisible = () => {
    const selected = tabs.find((tab) => tab.getAttribute('aria-selected') === 'true');
    if (selected && getComputedStyle(selected).display === 'none') {
      tabs.find((tab) => getComputedStyle(tab).display !== 'none')?.click();
    }
  };
  selectVisible();
  new MutationObserver(selectVisible).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-opencode-badges-hidden'],
  });
}
