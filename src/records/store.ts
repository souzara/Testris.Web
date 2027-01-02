import { insertRecord, parseRecords, rankRecords, type GameRecord } from './records';

/** Exclusiva do jogo, porque o endereço do site pode ser compartilhado com outros projetos. */
export const RECORDS_KEY = 'testris.web:records:v1';

/** Recordes salvos no navegador ou, se ele não permitir, guardados até a página ser fechada. */
export class RecordStore {
  /** Só os registros que não puderam ser gravados. */
  private unsaved: GameRecord[] = [];

  /** `getStorage` é uma função porque o próprio acesso ao armazenamento pode lançar erro. */
  constructor(private readonly getStorage: () => Pick<Storage, 'getItem' | 'setItem'>) {}

  list(): GameRecord[] {
    try {
      return this.read();
    } catch {
      return this.unsaved;
    }
  }

  /** Salva a partida, se ela entrar na lista, e devolve o seu lugar ou `null`. */
  add(record: GameRecord): number | null {
    try {
      // Lê de novo antes de gravar, para manter o que outra aba salvou.
      const { records, place } = insertRecord(this.read(), record);
      if (place !== null) {
        this.getStorage().setItem(RECORDS_KEY, JSON.stringify(records));
        this.unsaved = [];
      }
      return place;
    } catch {
      const { place } = insertRecord(this.list(), record);
      if (place !== null) {
        this.unsaved = rankRecords([...this.unsaved, record]);
      }
      return place;
    }
  }

  private read(): GameRecord[] {
    const saved = parseRecords(this.getStorage().getItem(RECORDS_KEY));
    return rankRecords([...saved, ...this.unsaved]);
  }
}
