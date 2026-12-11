import { describe, expect, it } from 'vitest';
import { contrastMarkColor, hexLuminance, hslTripletToHex } from './colorUtils';

describe('liquidGlass colorUtils', () => {
  it('converts standard HSL triplets to hex', () => {
    expect(hslTripletToHex('0 100% 50%')).toBe('#ff0000');
    expect(hslTripletToHex('120 100% 50%')).toBe('#00ff00');
    expect(hslTripletToHex('240 100% 50%')).toBe('#0000ff');
    expect(hslTripletToHex('0 0% 98%')).toBe('#fafafa');
    expect(hslTripletToHex('240 10% 4%')).toBe('#09090b');
  });

  it('falls back gracefully on empty or invalid values', () => {
    expect(hslTripletToHex(undefined)).toBe('#3291ff');
    expect(hslTripletToHex('not-a-color', '#123456')).toBe('#123456');
  });

  it('picks readable mark contrast for dark vs near-white primaries', () => {
    expect(hexLuminance('#fafafa')).toBeGreaterThan(0.9);
    expect(contrastMarkColor('#fafafa')).toBe('#18181b');
    expect(contrastMarkColor('#3291ff')).toBe('#ffffff');
    expect(contrastMarkColor('#09090b')).toBe('#ffffff');
  });
});
