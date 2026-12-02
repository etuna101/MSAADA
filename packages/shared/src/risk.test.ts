import { describe, expect, it } from 'vitest';
import { detectRiskKeywords } from './risk.js';

describe('detectRiskKeywords', () => {
  it('detects English self-harm phrases', () => {
    const res = detectRiskKeywords('Sometimes I feel like I want to die after exams');
    expect(res.isRisk).toBe(true);
    expect(res.matchedKeywords).toContain('want to die');
  });

  it('detects Kiswahili and Sheng phrases', () => {
    expect(detectRiskKeywords('nataka kujiua leo').isRisk).toBe(true);
    expect(detectRiskKeywords('bro nimechoka na life nataka kudie').isRisk).toBe(true);
  });

  it('supports admin-configured extra keywords', () => {
    const res = detectRiskKeywords('feeling completely hopeless tonight', ['completely hopeless']);
    expect(res.isRisk).toBe(true);
    expect(res.matchedKeywords).toContain('completely hopeless');
  });

  it('does not flag ordinary exam stress messages', () => {
    const res = detectRiskKeywords(
      'I am stressed about my engineering exam tomorrow and cannot sleep',
    );
    expect(res.isRisk).toBe(false);
    expect(res.matchedKeywords).toEqual([]);
  });
});
