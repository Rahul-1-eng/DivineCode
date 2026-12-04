const KEYWORDS = new Set([
  'alignas', 'alignof', 'and', 'as', 'assert', 'async', 'await', 'auto', 'bool', 'break',
  'byte', 'case', 'catch', 'char', 'class', 'const', 'constexpr', 'continue', 'def', 'default',
  'delete', 'do', 'double', 'elif', 'else', 'enum', 'except', 'export', 'extends', 'false',
  'final', 'finally', 'float', 'for', 'foreach', 'from', 'friend', 'func', 'function', 'global',
  'if', 'implements', 'import', 'in', 'inline', 'int', 'interface', 'is', 'lambda', 'let',
  'long', 'module', 'namespace', 'new', 'nil', 'noexcept', 'not', 'null', 'nullptr', 'or',
  'package', 'pass', 'private', 'protected', 'public', 'raise', 'return', 'short', 'signed',
  'static', 'struct', 'super', 'switch', 'template', 'this', 'throw', 'throws', 'true', 'try',
  'typedef', 'typename', 'union', 'unsigned', 'using', 'var', 'virtual', 'void', 'volatile',
  'while', 'with', 'yield'
]);

const TOKEN_PATTERN = /\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|[A-Za-z_$][\w$]*|===|!==|==|!=|<=|>=|=>|->|&&|\|\||\+\+|--|\+=|-=|\*=|\/=|%=?|<<=?|>>=?|[^\s]/g;
const TOKEN_GRAM_SIZE = 5;
const WINDOW_SIZE = 4;
const MINIMUM_TOKEN_COUNT = 12;
const MINIMUM_FINGERPRINT_COUNT = 3;

function hashTokens(tokens: string[]) {
  let hash = 2166136261;
  for (const token of tokens) {
    for (let index = 0; index < token.length; index += 1) {
      hash ^= token.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    hash ^= 0xff;
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function tokenizeForSimilarity(code: string): string[] {
  const tokens = code.match(TOKEN_PATTERN) || [];
  return tokens.flatMap((token) => {
    if (token.startsWith('//') || token.startsWith('/*')) return [];
    if (/^(["'`])/.test(token)) return ['STR'];
    if (/^\d/.test(token)) return ['NUM'];
    if (/^[A-Za-z_$]/.test(token)) return [KEYWORDS.has(token.toLowerCase()) ? token.toLowerCase() : 'ID'];
    return [token];
  });
}

export function winnowCode(code: string): Set<string> {
  const tokens = tokenizeForSimilarity(code);
  if (tokens.length < MINIMUM_TOKEN_COUNT) return new Set();

  const hashes: string[] = [];
  for (let index = 0; index <= tokens.length - TOKEN_GRAM_SIZE; index += 1) {
    hashes.push(hashTokens(tokens.slice(index, index + TOKEN_GRAM_SIZE)));
  }
  if (hashes.length <= WINDOW_SIZE) return new Set(hashes);

  const fingerprints = new Set<string>();
  for (let start = 0; start <= hashes.length - WINDOW_SIZE; start += 1) {
    let minimum = hashes[start];
    for (let index = start + 1; index < start + WINDOW_SIZE; index += 1) {
      if (hashes[index] <= minimum) minimum = hashes[index];
    }
    fingerprints.add(minimum);
  }
  return fingerprints;
}

export function calculateWinnowedSimilarity(codeA: string, codeB: string): number {
  const fingerprintsA = winnowCode(codeA);
  const fingerprintsB = winnowCode(codeB);
  if (
    fingerprintsA.size < MINIMUM_FINGERPRINT_COUNT ||
    fingerprintsB.size < MINIMUM_FINGERPRINT_COUNT
  ) return 0;

  let intersection = 0;
  fingerprintsA.forEach((fingerprint) => {
    if (fingerprintsB.has(fingerprint)) intersection += 1;
  });
  const union = fingerprintsA.size + fingerprintsB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}
