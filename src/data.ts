import { MAX_HEARTS } from "./constants";

export type HeartColor = "red" | "black";

export interface Bond {
  name: string; // último nome conhecido do alvo
  red: number;
  black: number;
}

export interface CharData {
  v: 1;
  tokenId: string; // se for diferente do id do item, o token foi duplicado
  name: string;
  bonds: Record<string, Bond>; // chave = id do token alvo (nunca o nome)
}

export const emptyChar = (tokenId: string, name: string): CharData => ({ v: 1, tokenId, name, bonds: {} });

const clamp = (n: unknown): number => Math.max(0, Math.min(MAX_HEARTS, Math.floor(Number(n) || 0)));

/** Lê dados vindos dos metadados; devolve null se não existirem ou vierem de outro token (duplicado). */
export function parseChar(raw: unknown, tokenId: string): CharData | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<CharData>;
  if (r.v !== 1 || r.tokenId !== tokenId || typeof r.bonds !== "object" || r.bonds === null) return null;
  const bonds: Record<string, Bond> = {};
  for (const [id, b] of Object.entries(r.bonds)) {
    const x = b as Partial<Bond>;
    bonds[id] = { name: String(x?.name ?? "?"), red: clamp(x?.red), black: clamp(x?.black) };
  }
  return { v: 1, tokenId, name: String(r.name ?? ""), bonds };
}

/** Clicar no coração n: se já é o último aceso, apaga ele; senão, acende até n. */
export function nextCount(current: number, clicked: number): number {
  return current === clicked ? clicked - 1 : clicked;
}

export function setHearts(data: CharData, targetId: string, targetName: string, color: HeartColor, count: number): CharData {
  const bond = data.bonds[targetId] ?? { name: targetName, red: 0, black: 0 };
  return { ...data, bonds: { ...data.bonds, [targetId]: { ...bond, name: targetName, [color]: clamp(count) } } };
}
