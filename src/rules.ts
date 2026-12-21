import { MAX_HEARTS, MAX_HISTORY, MAX_REASON } from "./constants";
import { COLOR_NAME_PLURAL, effectLevel, findEffect } from "./effects";
import type { Bond, CharData, Heart, HeartColor, HistoryEntry, Result } from "./types";

/**
 * Regras do jogo. Funções PURAS: recebem dados, devolvem dados novos (ou erro).
 * Nada aqui fala com o Owlbear, o que permite testar tudo isoladamente.
 */

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T = never>(error: string): Result<T> => ({ ok: false, error });

export function emptyChar(tokenId: string, name: string): CharData {
  return { v: 1, tokenId, name, owners: [], bonds: {}, usedScene: null, history: [], rev: 0 };
}

export function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export function emptyBond(name: string): Bond {
  return { name, red: [], black: [] };
}

export function heartsOf(bond: Bond | undefined, color: HeartColor): Heart[] {
  return bond ? bond[color] : [];
}

export function totals(data: CharData): { red: number; black: number } {
  let red = 0;
  let black = 0;
  for (const b of Object.values(data.bonds)) {
    red += b.red.length;
    black += b.black.length;
  }
  return { red, black };
}

/** O personagem já usou corações na cena narrativa atual? */
export function isLocked(data: CharData, sceneNumber: number): boolean {
  return data.usedScene === sceneNumber;
}

function pushHistory(data: CharData, entry: HistoryEntry): void {
  data.history.push(entry);
  if (data.history.length > MAX_HISTORY) data.history.splice(0, data.history.length - MAX_HISTORY);
}

function bump(data: CharData): CharData {
  data.rev += 1;
  return data;
}

interface Ctx {
  now: number;
  sceneNumber: number;
  id: () => string;
  by?: string;
}

/** Mestre concede um coração (com justificativa opcional). Máximo de 3 por cor, por vínculo. */
export function grantHeart(
  input: CharData,
  a: { targetId: string; targetName: string; color: HeartColor; reason: string },
  ctx: Ctx,
): Result<CharData> {
  if (a.targetId === input.tokenId) return fail("Um personagem não pode ter vínculo consigo mesmo.");
  if (a.color !== "red" && a.color !== "black") return fail("Cor de coração inválida.");
  const data = clone(input);
  const bond = (data.bonds[a.targetId] ??= emptyBond(a.targetName));
  bond.name = a.targetName;
  if (bond[a.color].length >= MAX_HEARTS) {
    return fail(`Este vínculo já tem ${MAX_HEARTS} corações ${COLOR_NAME_PLURAL[a.color]}.`);
  }
  const reason = a.reason.trim().slice(0, MAX_REASON);
  bond[a.color].push({ id: ctx.id(), reason, at: ctx.now, scene: ctx.sceneNumber });
  pushHistory(data, {
    id: ctx.id(),
    kind: "grant",
    at: ctx.now,
    scene: ctx.sceneNumber,
    targetId: a.targetId,
    targetName: a.targetName,
    color: a.color,
    count: 1,
    remaining: bond[a.color].length,
    reason,
    by: ctx.by,
  });
  return ok(bump(data));
}

/** Mestre corrige um registro removendo um coração (o mais recente, ou um específico). */
export function revokeHeart(
  input: CharData,
  a: { targetId: string; color: HeartColor; heartId?: string },
  ctx: Ctx,
): Result<CharData> {
  const data = clone(input);
  const bond = data.bonds[a.targetId];
  if (!bond || bond[a.color].length === 0) return fail("Não há coração para remover.");
  const list = bond[a.color];
  const idx = a.heartId ? list.findIndex((h) => h.id === a.heartId) : list.length - 1;
  if (idx < 0) return fail("Coração não encontrado.");
  list.splice(idx, 1);
  pushHistory(data, {
    id: ctx.id(),
    kind: "revoke",
    at: ctx.now,
    scene: ctx.sceneNumber,
    targetId: a.targetId,
    targetName: bond.name,
    color: a.color,
    count: 1,
    remaining: list.length,
    by: ctx.by,
  });
  return ok(bump(data));
}

export interface SpendArgs {
  targetId: string;
  color: HeartColor;
  count: number;
  effectId: string;
}

/**
 * Gasta `count` corações de UMA cor em UM vínculo.
 * Valida tudo de novo, com o estado mais recente, antes de descontar.
 * Gastar N corações consome exatamente N e aplica apenas o efeito do nível N.
 * Remove os corações mais antigos primeiro.
 */
export function spendHearts(input: CharData, a: SpendArgs, ctx: Ctx): Result<CharData> {
  if (!Number.isInteger(a.count) || a.count < 1 || a.count > MAX_HEARTS) {
    return fail("Escolha entre 1 e 3 corações.");
  }
  if (a.color !== "red" && a.color !== "black") return fail("Cor de coração inválida.");
  if (isLocked(input, ctx.sceneNumber)) {
    return fail("Este personagem já usou corações nesta cena. Aguarde a próxima cena.");
  }
  const bond = input.bonds[a.targetId];
  const available = bond ? bond[a.color].length : 0;
  if (available < a.count) {
    return fail(`Você só tem ${available} coração(ões) ${COLOR_NAME_PLURAL[a.color]} neste vínculo.`);
  }
  const effect = findEffect(a.color, a.count, a.effectId);
  if (!effect) return fail("Efeito inválido para essa quantidade de corações.");

  const data = clone(input);
  const b = data.bonds[a.targetId];
  b[a.color].splice(0, a.count);
  data.usedScene = ctx.sceneNumber;
  pushHistory(data, {
    id: ctx.id(),
    kind: "spend",
    at: ctx.now,
    scene: ctx.sceneNumber,
    targetId: a.targetId,
    targetName: b.name,
    color: a.color,
    count: a.count,
    effectId: effect.id,
    effectLabel: effect.label,
    remaining: b[a.color].length,
    by: ctx.by,
  });
  return ok(bump(data));
}

/** Correção do mestre: libera o uso deste personagem na cena atual (não devolve corações). */
export function releaseUse(input: CharData, ctx: Ctx): Result<CharData> {
  if (input.usedScene === null) return fail("Este personagem não está bloqueado.");
  const data = clone(input);
  data.usedScene = null;
  pushHistory(data, { id: ctx.id(), kind: "release", at: ctx.now, scene: ctx.sceneNumber, by: ctx.by });
  return ok(bump(data));
}

export function setOwners(input: CharData, owners: string[]): Result<CharData> {
  const data = clone(input);
  data.owners = [...new Set(owners)];
  return ok(bump(data));
}

export function canControl(data: CharData, playerId: string, isGM: boolean): boolean {
  return isGM || data.owners.includes(playerId);
}

/** Valida o formato de um valor lido dos metadados (nunca confiar em dados vindos da rede). */
export function parseChar(raw: unknown, tokenId: string): CharData | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<CharData>;
  if (r.v !== 1 || r.tokenId !== tokenId) return null; // tokenId diferente = token duplicado
  if (typeof r.name !== "string" || !Array.isArray(r.owners) || typeof r.bonds !== "object" || r.bonds === null) return null;
  if (!Array.isArray(r.history) || typeof r.rev !== "number") return null;
  const bonds: Record<string, Bond> = {};
  for (const [k, b] of Object.entries(r.bonds)) {
    if (!b || typeof b !== "object") continue;
    const bb = b as Partial<Bond>;
    const clean = (l: unknown): Heart[] =>
      (Array.isArray(l) ? l : [])
        .filter((h) => h && typeof h.id === "string")
        .slice(0, MAX_HEARTS)
        .map((h) => ({ id: String(h.id), reason: String(h.reason ?? ""), at: Number(h.at) || 0, scene: Number(h.scene) || 0 }));
    bonds[k] = { name: String(bb.name ?? "?"), red: clean(bb.red), black: clean(bb.black) };
  }
  return {
    v: 1,
    tokenId,
    name: r.name,
    owners: r.owners.filter((o): o is string => typeof o === "string"),
    bonds,
    usedScene: typeof r.usedScene === "number" ? r.usedScene : null,
    history: r.history as HistoryEntry[],
    rev: r.rev,
  };
}

export { effectLevel };
