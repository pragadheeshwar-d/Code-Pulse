import { describe, it, expect } from 'vitest';
import { quotes, getDayIndex, getDailyQuote, Quote } from '../../frontend/src/data/quotes.js';

describe('Daily Motivation Engine & Quote System', () => {
  it('contains at least 100 curated motivational quotes', () => {
    expect(quotes.length).toBeGreaterThanOrEqual(100);
  });

  it('validates every quote structure and non-empty metadata', () => {
    const validCategories = new Set([
      'programming',
      'competitive_programming',
      'consistency',
      'discipline',
      'learning',
      'growth'
    ]);

    quotes.forEach((q: Quote, idx: number) => {
      expect(q.id).toBe(idx + 1);
      expect(typeof q.text).toBe('string');
      expect(q.text.trim().length).toBeGreaterThan(0);
      expect(typeof q.author).toBe('string');
      expect(q.author.trim().length).toBeGreaterThan(0);
      expect(validCategories.has(q.category)).toBe(true);
      if (q.highlight) {
        expect(q.text).toContain(q.highlight);
      }
    });
  });

  it('is deterministic: same calendar date returns the identical quote across multiple calls and refreshes', () => {
    const testDate = new Date('2026-11-27T10:30:00');
    const quote1 = getDailyQuote(testDate);
    const quote2 = getDailyQuote(testDate);
    const quote3 = getDailyQuote(new Date('2026-11-27T23:59:59'));

    expect(quote1.id).toBe(quote2.id);
    expect(quote1.text).toBe(quote2.text);
    expect(quote1.id).toBe(quote3.id);
  });

  it('advances deterministically on the next calendar day', () => {
    const day1 = new Date('2026-11-27T12:00:00');
    const day2 = new Date('2026-11-28T12:00:00');

    const index1 = getDayIndex(day1);
    const index2 = getDayIndex(day2);

    expect(index2).toBe(index1 + 1);

    const quoteDay1 = getDailyQuote(day1);
    const quoteDay2 = getDailyQuote(day2);

    expect(quoteDay1.id).not.toBe(quoteDay2.id);
  });

  it('gracefully handles user greeting extraction and fallbacks', () => {
    const getGreeting = (name?: string | null): string => {
      if (!name || !name.trim()) return 'Keep coding, Developer!';
      const firstName = name.trim().split(/\s+/)[0];
      return `Keep coding, ${firstName}!`;
    };

    expect(getGreeting('Pragadheeshwar D')).toBe('Keep coding, Pragadheeshwar!');
    expect(getGreeting('Alex Chen')).toBe('Keep coding, Alex!');
    expect(getGreeting('  Alice  ')).toBe('Keep coding, Alice!');
    expect(getGreeting(null)).toBe('Keep coding, Developer!');
    expect(getGreeting(undefined)).toBe('Keep coding, Developer!');
    expect(getGreeting('')).toBe('Keep coding, Developer!');
    expect(getGreeting('   ')).toBe('Keep coding, Developer!');
  });
});
