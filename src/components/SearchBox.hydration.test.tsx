// @vitest-environment jsdom
import React, { act } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SearchBox } from "./SearchBox";
import { loadSearchIndex, type SearchItem } from "../lib/searchIndex";

vi.mock("../lib/searchIndex", () => ({ loadSearchIndex: vi.fn() }));

const items: SearchItem[] = [{
  id: "sample",
  name: "Sample Project",
  nameLower: "sample project",
  searchText: "sample project",
  shortDescription: "",
  logo: null,
  logoFallback: null,
}];

let container: HTMLDivElement;
let root: Root | undefined;
let destination: { href: string };
let resolveIndex: (items: SearchItem[]) => void;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  destination = { href: "" };
  vi.stubGlobal("window", new Proxy(window, {
    get(target, key) {
      if (key === "location") return destination;
      const value = Reflect.get(target, key);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }));
  vi.mocked(loadSearchIndex).mockReset();
  vi.mocked(loadSearchIndex).mockReturnValue(new Promise((resolve) => { resolveIndex = resolve; }));
  container = document.createElement("div");
  document.body.append(container);
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  container.remove();
  vi.unstubAllGlobals();
});

async function hydrate(focused = true) {
  const box = <SearchBox indexUrl="/search.json" base="/catalog" />;
  container.innerHTML = renderToString(box);
  const input = container.querySelector("input")!;
  input.value = "Sample";
  if (focused) input.focus();
  await act(async () => { root = hydrateRoot(container, box); });
  return input;
}

function press(input: HTMLInputElement, key: string) {
  act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); });
}

describe("search hydration", () => {
  it("keeps the query and shows suggestions when the index arrives", async () => {
    const input = await hydrate();
    expect(input.value).toBe("Sample");
    expect(loadSearchIndex).toHaveBeenCalledOnce();
    await act(async () => { resolveIndex(items); });
    expect(input.value).toBe("Sample");
    expect(input.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector('[role="option"]')?.textContent).toContain("Sample Project");
    press(input, "ArrowDown");
    press(input, "Enter");
    expect(destination.href).toBe("/catalog/software/sample/");
  });

  it("uses the preserved query for Enter before the index arrives", async () => {
    const input = await hydrate();
    press(input, "Enter");
    expect(destination.href).toBe("/catalog/software/?q=Sample");
  });

  it("keeps edits made while the index loads and supports clearing", async () => {
    const input = await hydrate();
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Sample Project");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { resolveIndex(items); });
    expect(input.value).toBe("Sample Project");
    act(() => { container.querySelector<HTMLButtonElement>('[aria-label="Clear search"]')!.click(); });
    expect(input.value).toBe("");
    expect(container.querySelector('[role="option"]')).toBeNull();
  });

  it("preserves text even if the field lost focus before hydration", async () => {
    const input = await hydrate(false);
    expect(input.value).toBe("Sample");
    expect(loadSearchIndex).not.toHaveBeenCalled();
    act(() => { input.focus(); });
    await act(async () => { resolveIndex(items); });
    expect(input.value).toBe("Sample");
    expect(container.querySelector('[role="option"]')).not.toBeNull();
  });
});
