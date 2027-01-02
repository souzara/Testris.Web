/**
 * Sorteio próprio da apresentação, com números em [0, 1). Não usa `Math.random`, para não
 * interferir no sorteio das peças.
 */
export function seededRandom(seed: number): () => number {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return value / 2147483647;
  };
}
