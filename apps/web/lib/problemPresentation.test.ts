import {conceptForStatement,hasNativeStatement,safeVideoLink,trustedIllustration} from './problemPresentation';

test('recognizes actual text or allowed illustration, not placeholder or embedded document',()=>{
 expect(hasNativeStatement('<p>No description available for this problem.</p>')).toBe(false);
 expect(hasNativeStatement('<p>Native statement unavailable</p>')).toBe(false);
 expect(hasNativeStatement('<p>You are given an integer array of length n.</p>')).toBe(true);
 expect(hasNativeStatement('<iframe src="https://codeforces.com"></iframe>')).toBe(false);
 expect(hasNativeStatement('<img src="https://espresso.codeforces.com/diagram.png">')).toBe(true);
 expect(hasNativeStatement('<img src="https://evil.example/diagram.png">')).toBe(false);
});
test('only labels clear statement concepts, not guessed or ambiguous data structures',()=>{
 expect(conceptForStatement('<p>You are given an array of positive integers.</p>')).toBe('array');
 expect(conceptForStatement('You are given a grid containing blocked cells.')).toBe('grid');
 expect(conceptForStatement('You are given an undirected graph.')).toBe('graph');
 expect(conceptForStatement('You are given a tree.')).toBe('tree');
 expect(conceptForStatement('Recycling Center')).toBeUndefined();
 expect(conceptForStatement('Given an array. Given a graph.')).toBeUndefined();
});
test('illustration and direct video URLs fail closed on credentials and untrusted schemes',()=>{
 expect(trustedIllustration('https://codeforces.com/predownloaded/icon.png')).toBe(true);
 expect(trustedIllustration('https://codeforces.com/evil.png')).toBe(false);
 expect(trustedIllustration('https://espresso.codeforces.com.evil.invalid/a.png')).toBe(false);
 expect(safeVideoLink('https://example.com/watch')).toBe('https://example.com/watch');
 expect(safeVideoLink('javascript:alert(1)')).toBeUndefined();
 expect(safeVideoLink('https://user@example.com/watch')).toBeUndefined();
});
