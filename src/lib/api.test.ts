import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([[3, 7], [7, 3]])('keeps the requested log period when %i days precedes %i', async (first, second) => {
  vi.resetModules();
  vi.stubEnv('API_URL', 'https://example.org/v1');
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-09T12:00:00Z'));
  const logs = [1, 5].map(days => ({
    id: `${days}-days-old`,
    createdAt: new Date(Date.now() - days * 86400000).toISOString(),
  }));
  vi.stubGlobal('fetch', async (url: string) => {
    const from = new URL(url).searchParams.get('from')!;
    return { ok: true, json: async () => ({ data: logs.filter(log => log.createdAt >= from), links: {} }) };
  });

  const { fetchLogs } = await import('./api.js');
  await fetchLogs({ days: first });
  const ids = (await fetchLogs({ days: second })).map((log: { id: string }) => log.id);

  expect(ids).toEqual(second === 3 ? ['1-days-old'] : ['1-days-old', '5-days-old']);
});
