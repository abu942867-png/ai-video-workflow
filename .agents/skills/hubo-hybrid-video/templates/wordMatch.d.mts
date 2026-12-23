export function findMatchesInTokens<T extends {t: string; sf: number; ef: number}>(
  tokens: readonly T[], phrase: string
): Array<{first: T; last: T}>;
