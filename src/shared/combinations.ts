/** Every k-element subset of `items`, each subset keeping the input order. */
export function combinations<T>(items: readonly T[], k: number): T[][] {
  const out: T[][] = [];
  const current: T[] = [];

  const pick = (start: number): void => {
    if (current.length === k) {
      out.push([...current]);
      return;
    }
    for (let i = start; i <= items.length - (k - current.length); i++) {
      current.push(items[i]);
      pick(i + 1);
      current.pop();
    }
  };

  pick(0);
  return out;
}
