export function pickRandom<T>(items: readonly T[], avoid?: T, random: () => number = Math.random): T | undefined {
  const candidates = avoid !== undefined && items.length > 1 ? items.filter((item) => item !== avoid) : items;
  if (candidates.length === 0) return undefined;
  return candidates[Math.floor(random() * candidates.length)];
}
