export interface ParsedAtCoderProfile {
  valid: boolean;
  usernameMatched: boolean;
  affiliation: string | null;
  errorCode?: 'INVALID_HTML' | 'AMBIGUOUS_PROFILE' | 'MISSING_AFFILIATION';
  reason?: string;
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

export function parseAtCoderProfileHtml(html: string, expectedUsername: string): ParsedAtCoderProfile {
  if (!html || typeof html !== 'string' || !/<html/i.test(html) || !/<body/i.test(html)) {
    return {
      valid: false,
      usernameMatched: false,
      affiliation: null,
      errorCode: 'INVALID_HTML',
      reason: 'Response is not a valid AtCoder HTML profile page.'
    };
  }

  // Confirm page corresponds to the expected AtCoder username
  const escapedUser = expectedUsername.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const titleRegex = new RegExp(`<title>\\s*${escapedUser}\\s*-\\s*AtCoder`, 'i');
  const linkRegex = new RegExp(`/users/${escapedUser}(?:["'/]|\\b)`, 'i');
  if (!titleRegex.test(html) && !linkRegex.test(html)) {
    return {
      valid: false,
      usernameMatched: false,
      affiliation: null,
      errorCode: 'AMBIGUOUS_PROFILE',
      reason: `Profile HTML did not match expected username '${expectedUsername}'.`
    };
  }

  // Extract all Affiliation rows from profile dl-table
  const affiliationMatches = [
    ...html.matchAll(/<th[^>]*>\s*(?:Affiliation|所属)\s*<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/gi)
  ];

  if (affiliationMatches.length === 0) {
    return {
      valid: false,
      usernameMatched: true,
      affiliation: null,
      errorCode: 'MISSING_AFFILIATION',
      reason: 'Affiliation field is missing from the AtCoder profile.'
    };
  }

  if (affiliationMatches.length > 1) {
    return {
      valid: false,
      usernameMatched: true,
      affiliation: null,
      errorCode: 'AMBIGUOUS_PROFILE',
      reason: 'Multiple Affiliation fields found; rejecting ambiguous extraction.'
    };
  }

  const rawCell = affiliationMatches[0][1];
  const stripped = rawCell.replace(/<[^>]+>/g, '');
  const decoded = decodeHtmlEntities(stripped).trim();

  if (!decoded) {
    return {
      valid: false,
      usernameMatched: true,
      affiliation: null,
      errorCode: 'MISSING_AFFILIATION',
      reason: 'Affiliation field is empty.'
    };
  }

  return {
    valid: true,
    usernameMatched: true,
    affiliation: decoded
  };
}

/**
 * Exact token comparison: never performs substring matching or silent token mutation.
 */
export function isExactTokenMatch(extractedAffiliation: string, expectedToken: string): boolean {
  return extractedAffiliation.trim() === expectedToken.trim();
}
