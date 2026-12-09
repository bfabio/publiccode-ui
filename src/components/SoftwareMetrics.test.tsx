// @vitest-environment jsdom
import React from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SoftwareActivity } from "../types/analysis";

const data = vi.hoisted(() => ({ current: { activity: null, stats: null, loaded: false } as {
  activity: SoftwareActivity | null;
  stats: null;
  loaded: boolean;
} }));

vi.mock("../lib/useActivityData", () => ({ useActivityData: () => data.current }));

import { SoftwareMetrics } from "./SoftwareMetrics";

const activity: SoftwareActivity = {
  v: 1,
  contributors: 4,
  commitsAllTime: 120,
  commitsRecent: 9,
  pullRequestsAllTime: 30,
  pullRequestsRecent: 2,
  stars: 15,
  forks: 3,
  issuesOpen: 5,
  issuesClosed: 40,
  oldestCommit: "2020-03-01T00:00:00Z",
  tags: 6,
  recentDays: 180,
  t: "2026-12-01T00:00:00Z",
};

const rows = (html: string) => {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return {
    labels: [...doc.querySelectorAll("dt")].map((dt) => dt.textContent),
    badge: doc.querySelector(".activity-score-badge"),
  };
};

describe("software metrics card while loading", () => {
  it("lays out the rows of the loaded card", () => {
    data.current = { activity: null, stats: null, loaded: false };
    const loading = rows(renderToString(<SoftwareMetrics softwareId="sw" catalogId={null} />));
    data.current = { activity, stats: null, loaded: true };
    const loaded = rows(renderToString(<SoftwareMetrics softwareId="sw" catalogId={null} />));

    expect(loading.labels).toEqual(loaded.labels);
    expect(loading.badge).not.toBeNull();
  });

  it("leaves out the first commit row when the data has none", () => {
    const { oldestCommit: _, ...noOldest } = activity;
    data.current = { activity: null, stats: null, loaded: false };
    const loading = rows(renderToString(<SoftwareMetrics softwareId="sw" catalogId={null} hasOldestCommit={false} />));
    data.current = { activity: noOldest, stats: null, loaded: true };
    const loaded = rows(renderToString(<SoftwareMetrics softwareId="sw" catalogId={null} hasOldestCommit={false} />));

    expect(loading.labels).toEqual(loaded.labels);
  });
});
