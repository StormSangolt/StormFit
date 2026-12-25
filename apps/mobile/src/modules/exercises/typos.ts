/** Finds what a misspelled search word was meant to be (#298). Pure, so it works offline and is easy to test. */
import { expandSearchTerm, matchMuscleQuery, normalizeSearchToken, searchKeywords } from './synonyms';

/** Shorter words must be spelled right: one letter off is too often another word. */
export const MIN_TYPO_LENGTH = 4;

/** One letter wrong, missing or extra, or two neighbours swapped. */
export function isOneTypoAway(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  const restA = a.slice(start);
  const restB = b.slice(start);
  if (restA.length > restB.length) return restA.slice(1) === restB;
  if (restA.length < restB.length) return restA === restB.slice(1);
  if (restA.slice(1) === restB.slice(1)) return true;
  return restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2);
}

/** True also while the word is still being typed: «deadlf» is one typo away from the start of «deadlift». */
function startsLike(typed: string, word: string): boolean {
  if (isOneTypoAway(typed, word)) return true;
  return [typed.length - 1, typed.length, typed.length + 1].some(
    (length) => length >= MIN_TYPO_LENGTH && length < word.length && isOneTypoAway(typed, word.slice(0, length)),
  );
}

export interface TypoMatch {
  /** Words to look for in the exercise names. */
  terms: string[];
  /** Muscle groups, when the word looks like a muscle name. */
  muscles: string[];
}

/** The words, synonyms and muscle names `typed` is one typo away from. Empty for short words. */
export function correctTypo(typed: string, exerciseNames: readonly string[]): TypoMatch {
  const word = normalizeSearchToken(typed);
  const terms = new Set<string>();
  const muscles = new Set<string>();
  if (word.length < MIN_TYPO_LENGTH) return { terms: [], muscles: [] };

  for (const name of exerciseNames) {
    for (const part of name.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
      if (startsLike(word, normalizeSearchToken(part))) terms.add(part);
    }
  }
  for (const keyword of searchKeywords) {
    if (!startsLike(word, keyword)) continue;
    const groups = matchMuscleQuery(keyword);
    if (groups.length > 0) groups.forEach((group) => muscles.add(group));
    // The first term is the Norwegian word itself, which is not in the English names.
    else expandSearchTerm(keyword).slice(1).forEach((term) => terms.add(term));
  }
  return { terms: [...terms], muscles: [...muscles] };
}
