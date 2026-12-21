import OBR, { isImage, type Image, type Item, type Metadata } from "@owlbear-rodeo/sdk";
import { KEY_ARCHIVE, KEY_CHAR, KEY_SCENE, MAX_SCENE_LOG } from "./constants";
import { emptyChar, parseChar } from "./rules";
import type { CharData, Result, SceneState } from "./types";

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Personagens = imagens (tokens) na camada CHARACTER. */
export function isCharacter(item: Item): item is Image {
  return item.layer === "CHARACTER" && isImage(item);
}

export function charactersFrom(items: Item[]): Image[] {
  return items.filter(isCharacter);
}

/** Lê os dados do item; null se não houver, estiver corrompido ou vier de um token duplicado. */
export function readData(item: Item): CharData | null {
  return parseChar(item.metadata[KEY_CHAR], item.id);
}

export function displayName(item: Item): string {
  return item.name?.trim() || "Sem nome";
}

/* ---------- Cena narrativa (guardada nos metadados da cena do Owlbear) ---------- */

export function parseSceneState(md: Metadata): SceneState {
  const raw = md[KEY_SCENE] as Partial<SceneState> | undefined;
  if (!raw || typeof raw.number !== "number" || raw.number < 1) return { number: 1, startedAt: 0, log: [] };
  return {
    number: Math.floor(raw.number),
    startedAt: Number(raw.startedAt) || 0,
    log: Array.isArray(raw.log) ? raw.log.slice(-MAX_SCENE_LOG) : [],
  };
}

export async function getSceneState(): Promise<SceneState> {
  return parseSceneState(await OBR.scene.getMetadata());
}

/** Só o mestre chama isto. Um único valor muda: todos os bloqueios caem de uma vez. */
export async function startNewScene(): Promise<SceneState> {
  const cur = await getSceneState();
  const now = Date.now();
  const next: SceneState = {
    number: cur.number + 1,
    startedAt: now,
    log: [...cur.log, { number: cur.number + 1, at: now }].slice(-MAX_SCENE_LOG),
  };
  await OBR.scene.setMetadata({ [KEY_SCENE]: next });
  return next;
}

/* ---------- Arquivo de personagens removidos ---------- */

export interface ArchiveEntry {
  data: CharData;
  archivedAt: number;
}
export type Archive = Record<string, ArchiveEntry>;

export function parseArchive(md: Metadata): Archive {
  const raw = md[KEY_ARCHIVE];
  if (!raw || typeof raw !== "object") return {};
  const out: Archive = {};
  for (const [id, e] of Object.entries(raw as Record<string, ArchiveEntry>)) {
    const data = parseChar(e?.data, id);
    if (data) out[id] = { data, archivedAt: Number(e.archivedAt) || 0 };
  }
  return out;
}

export async function getArchive(): Promise<Archive> {
  return parseArchive(await OBR.scene.getMetadata());
}

export async function setArchive(a: Archive): Promise<void> {
  await OBR.scene.setMetadata({ [KEY_ARCHIVE]: a });
}

/* ---------- Escrita atômica por personagem ---------- */

/**
 * Aplica uma regra ao personagem DENTRO do callback do updateItems.
 * O callback recebe o estado mais recente que este cliente conhece, então a regra
 * (por exemplo "tem corações suficientes?") é validada de novo imediatamente antes de gravar.
 * Só grava se a regra aceitar.
 */
export async function mutateChar(
  tokenId: string,
  rule: (current: CharData) => Result<CharData>,
): Promise<Result<CharData>> {
  let outcome: Result<CharData> = { ok: false, error: "Personagem não encontrado na cena." };
  await OBR.scene.items.updateItems(
    (item) => item.id === tokenId && isCharacter(item),
    (items) => {
      const item = items[0];
      if (!item) return;
      const base = readData(item as Item) ?? emptyChar(item.id, displayName(item as Item));
      base.name = displayName(item as Item);
      const res = rule(base);
      outcome = res;
      if (res.ok) item.metadata[KEY_CHAR] = res.value;
    },
  );
  return outcome;
}

export async function getMe(): Promise<{ id: string; role: "GM" | "PLAYER" }> {
  return { id: OBR.player.id, role: await OBR.player.getRole() };
}
