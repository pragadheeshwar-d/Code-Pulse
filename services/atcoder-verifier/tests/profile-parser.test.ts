import { describe, it, expect } from 'vitest';
import { parseAtCoderProfileHtml, isExactTokenMatch } from '../src/services/profile-parser.js';

describe('AtCoder Profile Parser', () => {
  const token = 'CP-0123456789ABCDEF0123456789ABCDEF';

  it('extracts Affiliation from valid English AtCoder HTML', () => {
    const html = `
      <html><head><title>Pragadheeshwar - AtCoder</title></head><body>
        <a href="/users/Pragadheeshwar">Pragadheeshwar</a>
        <table class="dl-table">
          <tr><th>Affiliation</th><td>  ${token}  </td></tr>
        </table>
      </body></html>
    `;
    const parsed = parseAtCoderProfileHtml(html, 'Pragadheeshwar');
    expect(parsed.valid).toBe(true);
    expect(parsed.affiliation).toBe(token);
    expect(isExactTokenMatch(parsed.affiliation!, token)).toBe(true);
  });

  it('decodes HTML entities and supports Japanese 所属 label', () => {
    const html = `
      <html><head><title>tourist - AtCoder</title></head><body>
        <table class="dl-table">
          <tr><th>所属</th><td>ITMO &amp; University</td></tr>
        </table>
      </body></html>
    `;
    const parsed = parseAtCoderProfileHtml(html, 'tourist');
    expect(parsed.valid).toBe(true);
    expect(parsed.affiliation).toBe('ITMO & University');
  });

  it('rejects substring matches (requires exact complete token)', () => {
    expect(isExactTokenMatch(`prefix ${token}`, token)).toBe(false);
    expect(isExactTokenMatch(`${token} suffix`, token)).toBe(false);
    expect(isExactTokenMatch(token.toLowerCase(), token)).toBe(false);
    expect(isExactTokenMatch(token, token)).toBe(true);
  });

  it('rejects missing Affiliation field', () => {
    const html = `<html><head><title>tourist - AtCoder</title></head><body><table><tr><th>Rank</th><td>1</td></tr></table></body></html>`;
    const parsed = parseAtCoderProfileHtml(html, 'tourist');
    expect(parsed.valid).toBe(false);
    expect(parsed.errorCode).toBe('MISSING_AFFILIATION');
  });

  it('rejects multiple/ambiguous Affiliation fields', () => {
    const html = `
      <html><head><title>tourist - AtCoder</title></head><body>
        <table>
          <tr><th>Affiliation</th><td>${token}</td></tr>
          <tr><th>Affiliation</th><td>Other</td></tr>
        </table>
      </body></html>
    `;
    const parsed = parseAtCoderProfileHtml(html, 'tourist');
    expect(parsed.valid).toBe(false);
    expect(parsed.errorCode).toBe('AMBIGUOUS_PROFILE');
  });

  it('rejects malformed HTML or username mismatch', () => {
    expect(parseAtCoderProfileHtml('not html', 'tourist').errorCode).toBe('INVALID_HTML');
    const wrongUserHtml = `<html><head><title>other - AtCoder</title></head><body><tr><th>Affiliation</th><td>${token}</td></tr></body></html>`;
    expect(parseAtCoderProfileHtml(wrongUserHtml, 'tourist').errorCode).toBe('AMBIGUOUS_PROFILE');
  });
});
