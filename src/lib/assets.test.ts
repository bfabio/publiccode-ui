import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';

async function assets(base?: string) {
  vi.resetModules();
  vi.stubEnv('ASSETS_URL', base);
  return import('./assets.js');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('catalog image sources', () => {
  it('loads images from the cache when ASSETS_URL is set', async () => {
    const { resolveCatalogAsset } = await assets('https://cache.example/');
    const source = 'https://images.example/Logo.svg';
    const hash = createHash('sha1').update(source).digest('hex');
    expect(resolveCatalogAsset(source, '')).toEqual({
      src: `https://cache.example/${hash.slice(0, 2)}/${hash.slice(2)}.svg`,
      fallback: source,
    });
  });

  it.each([undefined, ''])('loads absolute images directly for %s', async (base) => {
    const { resolveCatalogAsset } = await assets(base);
    const source = 'https://images.example/Logo.svg?version=2';
    expect(resolveCatalogAsset(source, '')).toEqual({ src: source, fallback: null });
  });

  it.each([
    ['https://github.com/Owner/Project.git', 'https://raw.githubusercontent.com/Owner/Project/HEAD/images/Logo.svg'],
    ['https://bitbucket.org/Owner/Project', 'https://bitbucket.org/Owner/Project/raw/HEAD/images/Logo.svg'],
    ['https://gitlab.example/Group/Project', 'https://gitlab.example/Group/Project/-/raw/HEAD/images/Logo.svg'],
  ])('resolves relative images from %s preserving path case', async (repo, source) => {
    const { resolveCatalogAsset } = await assets('');
    expect(resolveCatalogAsset('./images/Logo.svg', repo)).toEqual({ src: source, fallback: null });
  });

  it('uses direct sources for logos, screenshot logos and screenshot lists', async () => {
    const { resolveLogoAsset, resolveScreenshotAssets } = await assets('');
    const description = { screenshots: ['shot.png'] };
    const publiccode = { url: 'https://github.com/Owner/Project', description: { en: description } };
    const shot = { src: 'https://raw.githubusercontent.com/Owner/Project/HEAD/shot.png', fallback: null };
    expect(resolveLogoAsset(publiccode)).toEqual(shot);
    expect(resolveScreenshotAssets(publiccode, description)).toEqual([shot]);
    expect(resolveLogoAsset({ ...publiccode, logo: 'logo.svg' })).toEqual({
      src: 'https://raw.githubusercontent.com/Owner/Project/HEAD/logo.svg', fallback: null,
    });
  });

  it('keeps missing images and unresolvable relative paths absent', async () => {
    const { resolveCatalogAsset, resolveLogoAsset, resolveScreenshotAssets } = await assets('');
    expect(resolveCatalogAsset(null, '')).toBeNull();
    expect(resolveCatalogAsset('logo.svg', 'invalid')).toBeNull();
    expect(resolveLogoAsset({})).toBeNull();
    expect(resolveScreenshotAssets({}, { screenshots: ['logo.svg', ''] })).toEqual([]);
  });

  it('preserves absolute URLs as required by the image fields', async () => {
    const { resolveCatalogAsset } = await assets('');
    const source = 'https://github.com/Owner/Project/blob/main/Logo.svg';
    expect(resolveCatalogAsset(source, '')).toEqual({ src: source, fallback: null });
  });
});
