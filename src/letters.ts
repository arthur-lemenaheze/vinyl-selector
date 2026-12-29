export interface LetterGroup<T> {
  letter: string;
  items: T[];
}

export function initialOf(text: string): string {
  const first = text.trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').charAt(0).toUpperCase();
  return /^[A-Z]$/.test(first) ? first : '#';
}

// Groups consecutive items: the input must already be sorted by the same key.
export function groupByInitial<T>(items: T[], key: (item: T) => string): LetterGroup<T>[] {
  const groups: LetterGroup<T>[] = [];
  for (const item of items) {
    const letter = initialOf(key(item));
    const last = groups[groups.length - 1];
    if (last?.letter === letter) last.items.push(item);
    else groups.push({ letter, items: [item] });
  }
  return groups;
}
