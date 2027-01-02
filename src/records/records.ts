// Regras da lista de recordes: não dependem da página nem de onde a lista fica salva.

export interface GameRecord {
  readonly score: number;
  readonly level: number;
  readonly lines: number;
  /** Data e hora do fim da partida, em texto ISO. */
  readonly date: string;
}

export const MAX_RECORDS = 10;

/** Ordena e corta a lista. Em empate de pontos, a partida mais antiga fica na frente. */
export function rankRecords(records: readonly GameRecord[]): GameRecord[] {
  return [...records]
    .sort((a, b) => b.score - a.score || Date.parse(a.date) - Date.parse(b.date))
    .slice(0, MAX_RECORDS);
}

/** Inclui uma partida e informa o lugar dela, a partir de 1, ou `null` se não entrou. */
export function insertRecord(
  records: readonly GameRecord[],
  record: GameRecord,
): { records: GameRecord[]; place: number | null } {
  const ranked = rankRecords(isValidRecord(record) ? [...records, record] : records);
  const index = ranked.indexOf(record);
  return { records: ranked, place: index >= 0 ? index + 1 : null };
}

/** Lê a lista salva. O que não atende às regras é ignorado, sem afetar os demais registros. */
export function parseRecords(text: string | null): GameRecord[] {
  let data: unknown;
  try {
    data = JSON.parse(text ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(data)) {
    return [];
  }
  return rankRecords(
    data
      .filter(isValidRecord)
      .map(({ score, level, lines, date }) => ({ score, level, lines, date })),
  );
}

function isValidRecord(value: unknown): value is GameRecord {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const { score, level, lines, date } = value as Record<string, unknown>;
  return (
    isIntegerFrom(1, score) &&
    isIntegerFrom(1, level) &&
    isIntegerFrom(0, lines) &&
    typeof date === 'string' &&
    !Number.isNaN(Date.parse(date))
  );
}

function isIntegerFrom(minimum: number, value: unknown): boolean {
  return Number.isSafeInteger(value) && (value as number) >= minimum;
}
