import { describe, expect, it } from 'vitest';
import { hasGeminiBaseUrlSuffix, stripGeminiBaseUrlSuffix } from './geminiBaseUrl';

describe('geminiBaseUrl', () => {
  it('strips known version and models suffixes while preserving base path', () => {
    expect(stripGeminiBaseUrlSuffix('https://generativelanguage.googleapis.com')).toBe(
      'https://generativelanguage.googleapis.com',
    );
    expect(
      stripGeminiBaseUrlSuffix('https://generativelanguage.googleapis.com/v1beta/models'),
    ).toBe('https://generativelanguage.googleapis.com');
    expect(stripGeminiBaseUrlSuffix('https://proxy.example/gw/v1beta/models/')).toBe(
      'https://proxy.example/gw',
    );
    expect(stripGeminiBaseUrlSuffix('https://proxy.example/gw/v1beta')).toBe(
      'https://proxy.example/gw',
    );
    expect(stripGeminiBaseUrlSuffix('https://proxy.example/gw/v1alpha/models')).toBe(
      'https://proxy.example/gw',
    );
    expect(stripGeminiBaseUrlSuffix('https://proxy.example/gw/v1alpha')).toBe(
      'https://proxy.example/gw',
    );
    expect(stripGeminiBaseUrlSuffix('https://proxy.example/gw/v1/models')).toBe(
      'https://proxy.example/gw',
    );
    expect(stripGeminiBaseUrlSuffix('https://proxy.example/gw/V1BETA/MODELS/')).toBe(
      'https://proxy.example/gw',
    );
    expect(stripGeminiBaseUrlSuffix('https://proxy.example/gw/')).toBe('https://proxy.example/gw');
  });

  it('detects whether a Gemini base URL includes a redundant suffix', () => {
    expect(hasGeminiBaseUrlSuffix('')).toBe(false);
    expect(hasGeminiBaseUrlSuffix('https://generativelanguage.googleapis.com')).toBe(false);
    expect(hasGeminiBaseUrlSuffix('https://proxy.example/gw')).toBe(false);
    expect(hasGeminiBaseUrlSuffix('https://proxy.example/gw/v1beta')).toBe(true);
    expect(hasGeminiBaseUrlSuffix('https://proxy.example/gw/v1beta/models')).toBe(true);
    expect(hasGeminiBaseUrlSuffix('https://proxy.example/gw/v1beta/models/')).toBe(true);
    expect(hasGeminiBaseUrlSuffix('https://proxy.example/gw/v1')).toBe(true);
  });
});
