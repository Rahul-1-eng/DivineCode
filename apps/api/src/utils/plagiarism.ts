// apps/api/src/utils/plagiarism.ts

import { tokenizeForSimilarity } from './winnowingSimilarity';

/**
 * Normalizes code for the legacy similarity interface; this is not an AST parser.
 */
export function normalizeCodeForAST(code: string): string {
  return code
    .replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '') // Strip comments
    .replace(/".*?"|'.*?'/g, '"STR"')        // Normalize strings to prevent string-bypass
    .replace(/\b\d+\b/g, 'NUM')              // Normalize specific numbers
    .replace(/\s+/g, '')                     // Erase all whitespace/formatting
    .trim();
}

/**
 * Calculates identifier-normalized token 3-gram Jaccard similarity.
 * Returns a score between 0.0 and 1.0.
 */
export function calculateStructuralSimilarity(s1: string, s2: string): number {
  const getNGrams = (source: string, n: number) => {
    const grams = new Set<string>();
    const tokens = tokenizeForSimilarity(source);
    for (let i = 0; i <= tokens.length - n; i++) {
      grams.add(JSON.stringify(tokens.slice(i, i + n)));
    }
    return grams;
  };
  
  const set1 = getNGrams(s1, 3);
  const set2 = getNGrams(s2, 3);
  if (set1.size === 0 && set2.size === 0) return 1;
  
  let intersection = 0;
  set1.forEach(g => { if (set2.has(g)) intersection++; });
  const union = set1.size + set2.size - intersection;
  return intersection / union;
}