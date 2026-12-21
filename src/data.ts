import { MAX_HEARTS } from "./constants";

export type HeartColor = "red" | "black";

/** Corações do próprio token: 0 a 3 vermelhos e 0 a 3 pretos. */
export interface CharData {
  v: 2;
  tokenId: string; // se for diferente do id do item, o token foi duplicado
  red: number;
  black: number;
}

export const emptyChar = (tokenId: string): CharData => ({ v: 2, tokenId, red: 0, black: 0 });

const clamp = (n: unknown): number => Math.max(0, Math.min(MAX_HEARTS, Math.floor(Number(n) || 0)));

/** Lê dados dos metadados; null se não existirem ou vierem de outro token (duplicado). */
export function parseChar(raw: unknown, tokenId: string): CharData | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<CharData>;
  if (r.v !== 2 || r.tokenId !== tokenId) return null;
  return { v: 2, tokenId, red: clamp(r.red), black: clamp(r.black) };
}

/** Clicar no coração n: se já é o último aceso, apaga ele; senão, acende até n. */
export function nextCount(current: number, clicked: number): number {
  return current === clicked ? clicked - 1 : clicked;
}

export function setHearts(data: CharData, color: HeartColor, count: number): CharData {
  return { ...data, [color]: clamp(count) };
}
