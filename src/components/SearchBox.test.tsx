// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SearchBox } from "./SearchBox";

vi.mock("../lib/searchIndex", () => ({
  loadSearchIndex: vi.fn().mockResolvedValue([]),
}));

let container: HTMLDivElement;
let root: Root;
let input: HTMLInputElement;
let destination: { href: string };

describe("search history restoration", () => {
  beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    // Keep the document mounted when Enter starts navigation.
    destination = { href: "" };
    vi.stubGlobal("window", new Proxy(window, {
      get(target, key) {
        if (key === "location") return destination;
        const value = Reflect.get(target, key);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => {
      root.render(<SearchBox indexUrl="/search-index.json" base="/catalog" />);
    });
    input = container.querySelector("input")!;
    act(() => {
      // Use the native setter so React sees the edit as user input.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Sample query");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(destination.href).toBe("/catalog/software/?q=Sample%20query");
    expect(input.disabled).toBe(true);
    expect(container.querySelector('[aria-label="Loading"]')).not.toBeNull();
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  });

  it("restores an editable query and removes the spinner for a cached page", () => {
    act(() => {
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    });
    expect(input.disabled).toBe(false);
    expect(container.querySelector('[aria-label="Loading"]')).toBeNull();
    expect(input.value).toBe("Sample query");
    const clear = container.querySelector<HTMLButtonElement>('[aria-label="Clear search"]')!;
    expect(clear).not.toBeNull();
    act(() => { clear.click(); });
    expect(input.value).toBe("");
  });

  it("keeps navigation pending for a pageshow without a cached page", () => {
    act(() => {
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false }));
    });
    expect(input.disabled).toBe(true);
    expect(container.querySelector('[aria-label="Loading"]')).not.toBeNull();
    expect(input.value).toBe("Sample query");
  });
});

describe("text composition", () => {
  beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    destination = { href: "" };
    vi.stubGlobal("window", new Proxy(window, {
      get(target, key) {
        if (key === "location") return destination;
        const value = Reflect.get(target, key);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => {
      root.render(<SearchBox indexUrl="/search-index.json" base="/catalog" />);
    });
    input = container.querySelector("input")!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "東京");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  });

  it.each([
    ["while composing", { isComposing: true }],
    ["that ends a composition in Safari", { keyCode: 229 }],
  ])("leaves Enter %s to the input method", (_, init) => {
    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init });
    act(() => { input.dispatchEvent(event); });
    expect(destination.href).toBe("");
    expect(event.defaultPrevented).toBe(false);
    expect(input.disabled).toBe(false);

    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    expect(destination.href).toBe("/catalog/software/?q=%E6%9D%B1%E4%BA%AC");
  });

  it("keeps the text when Escape cancels a composition", () => {
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, isComposing: true }));
    });
    expect(input.value).toBe("東京");
  });
});

describe("open suggestions", () => {
  beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    destination = { href: "" };
    vi.stubGlobal("window", new Proxy(window, {
      get(target, key) {
        if (key === "location") return destination;
        const value = Reflect.get(target, key);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }));
    const { loadSearchIndex } = await import("../lib/searchIndex");
    vi.mocked(loadSearchIndex).mockResolvedValueOnce([{
      id: "sample",
      name: "Sample",
      shortDescription: "A sample tool",
      logo: null,
      logoFallback: null,
      nameLower: "sample",
      searchText: "sample a sample tool",
    }]);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => {
      root.render(<SearchBox indexUrl="/suggestions-index.json" base="/catalog" />);
    });
    input = container.querySelector("input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "sam");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  });

  const press = (init: MouseEventInit) => {
    const option = container.querySelector('[role="option"]')!;
    act(() => { option.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, ...init })); });
  };

  it("opens the software page on a left press", () => {
    press({ button: 0 });
    expect(destination.href).toBe("/catalog/software/sample/");
  });

  it.each([
    ["a right press", { button: 2 }],
    ["a middle press", { button: 1 }],
    ["Ctrl+press", { button: 0, ctrlKey: true }],
    ["Cmd+press", { button: 0, metaKey: true }],
    ["Shift+press", { button: 0, shiftKey: true }],
  ])("leaves %s to the link", (_, init) => {
    press(init);
    expect(destination.href).toBe("");
    const link = container.querySelector<HTMLAnchorElement>('[role="option"] a')!;
    expect(link.getAttribute("href")).toBe("/catalog/software/sample/");
  });

  const escape = () => {
    const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    act(() => { input.dispatchEvent(event); });
    return event;
  };

  it("closes the list on Escape and keeps the text and focus", () => {
    act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); });
    expect(escape().defaultPrevented).toBe(true);
    expect(container.querySelector('[role="listbox"]')).toBeNull();
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(input.hasAttribute("aria-activedescendant")).toBe(false);
    expect(input.value).toBe("sam");
    expect(document.activeElement).toBe(input);
  });

  it.each([
    ["ArrowDown", () => input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }))],
    ["a click", () => input.click()],
  ])("reopens the list on %s after Escape", (_, reopen) => {
    escape();
    act(() => { reopen(); });
    expect(container.querySelector('[role="listbox"]')).not.toBeNull();
    expect(input.getAttribute("aria-expanded")).toBe("true");
  });

  it("clears the field on a second Escape", () => {
    escape();
    escape();
    expect(input.value).toBe("");
    expect(document.activeElement).toBe(input);
  });
});
