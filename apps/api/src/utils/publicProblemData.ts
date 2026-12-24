export function publicTestcases(value: unknown, privileged = false): any[] {
  let cases: unknown = value;
  if (typeof cases === 'string') { try { cases = JSON.parse(cases); } catch { return []; } }
  if (!Array.isArray(cases)) return [];
  if (privileged) return cases;
  return cases.filter(tc => tc && typeof tc === 'object' && typeof tc.input==='string' && typeof tc.expectedOutput==='string' && (tc.isPublic === true || (tc.isPublic !== false && tc.type === 'SAMPLE')) && tc.type !== 'HIDDEN').map(tc => ({
    input: tc.input, expectedOutput: tc.expectedOutput, isPublic: true, type: 'SAMPLE'
  }));
}
