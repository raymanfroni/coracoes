/**
 * Script de fundo. Roda em todos os clientes, mas SÓ o mestre principal age.
 *
 * Responsabilidades (todas dele):
 *  1. Receber pedidos de gasto dos jogadores, validar e gravar (autoridade única => sem gasto duplo).
 *  2. Reverter alterações feitas por jogadores diretamente nos dados dos corações (anti-adulteração).
 *  3. Limpar dados copiados quando um token é duplicado (o clone nasce sem vínculos).
 *  4. Arquivar os dados de tokens removidos e restaurá-los se o token voltar.
 */
import OBR, { isImage, type Item } from "@owlbear-rodeo/sdk";
import { CH_REQUEST, CH_RESPONSE, KEY_CHAR } from "./constants";
import { canControl, parseChar, spendHearts } from "./rules";
import {
  type Archive,
  getArchive,
  getSceneState,
  isCharacter,
  mutateChar,
  setArchive,
  uid,
} from "./store";
import type { SpendRequest, SpendResponse } from "./types";

const MAX_ARCHIVE = 30;
const known = new Map<string, string>(); // tokenId -> JSON dos dados aceitos
const missingSince = new Map<string, number>();
let archiveCache: Archive = {};
let queue: Promise<unknown> = Promise.resolve();
let guardTimer: ReturnType<typeof setTimeout> | undefined;
let guarding = false;
let guardAgain = false;

/** Só um mestre processa pedidos: o de menor connectionId (evita processar em dobro com 2 GMs). */
async function isLeadGM(): Promise<boolean> {
  if ((await OBR.player.getRole()) !== "GM") return false;
  const me = await OBR.player.getConnectionId();
  const others = (await OBR.party.getPlayers()).filter((p) => p.role === "GM").map((p) => p.connectionId);
  return [me, ...others].sort()[0] === me;
}

function respond(r: SpendResponse): void {
  void OBR.broadcast.sendMessage(CH_RESPONSE, r);
}

function validRequest(d: unknown): d is SpendRequest {
  const r = d as Partial<SpendRequest> | null;
  return (
    !!r &&
    r.type === "spend" &&
    typeof r.requestId === "string" &&
    r.requestId.length < 80 &&
    typeof r.tokenId === "string" &&
    typeof r.targetId === "string" &&
    (r.color === "red" || r.color === "black") &&
    typeof r.count === "number" &&
    typeof r.effectId === "string"
  );
}

async function handleSpend(connectionId: string, data: unknown): Promise<void> {
  if (!validRequest(data)) return;
  if (!(await isLeadGM())) return;

  const players = await OBR.party.getPlayers();
  const sender = players.find((p) => p.connectionId === connectionId);
  if (!sender) return respond({ requestId: data.requestId, ok: false, error: "Jogador não identificado." });

  const scene = await getSceneState();
  const res = await mutateChar(data.tokenId, (cur) => {
    if (!canControl(cur, sender.id, sender.role === "GM")) {
      return { ok: false, error: "Você não controla este personagem." };
    }
    return spendHearts(
      cur,
      { targetId: data.targetId, color: data.color, count: data.count, effectId: data.effectId },
      { now: Date.now(), sceneNumber: scene.number, id: uid, by: sender.id },
    );
  });
  respond(res.ok ? { requestId: data.requestId, ok: true } : { requestId: data.requestId, ok: false, error: res.error });
}

/* ---------- Guardião: adulteração, duplicatas e arquivo ---------- */

async function guard(items: Item[]): Promise<void> {
  if (!(await isLeadGM()) || !(await OBR.scene.isReady())) return;

  const party = await OBR.party.getPlayers();
  const playerIds = new Set(party.filter((p) => p.role === "PLAYER").map((p) => p.id));
  const byPlayer = (item: Item) => playerIds.has(item.lastModifiedUserId);
  const present = new Set(items.map((i) => i.id));

  const reverts: { id: string; json: string }[] = [];
  const clears: string[] = [];
  const restores: { id: string; json: string }[] = [];

  for (const item of items) {
    if (!isImage(item)) continue;
    const raw = item.metadata[KEY_CHAR];
    const k = known.get(item.id);
    const parsed = raw === undefined ? null : parseChar(raw, item.id);

    if (!parsed) {
      if (k !== undefined) {
        // Dados sumiram ou foram corrompidos.
        if (byPlayer(item)) reverts.push({ id: item.id, json: k });
        else known.delete(item.id);
      } else if (raw !== undefined) {
        clears.push(item.id); // token duplicado: nasce sem vínculos
      } else if (isCharacter(item) && archiveCache[item.id]) {
        restores.push({ id: item.id, json: JSON.stringify(archiveCache[item.id].data) });
      }
      continue;
    }

    const json = JSON.stringify(parsed);
    if (k === undefined || k === json) known.set(item.id, json);
    else if (byPlayer(item)) reverts.push({ id: item.id, json: k });
    else known.set(item.id, json);
  }

  if (reverts.length) {
    await OBR.scene.items.updateItems(
      (i) => reverts.some((r) => r.id === i.id),
      (draft) => {
        for (const d of draft) {
          const r = reverts.find((x) => x.id === d.id);
          if (r) d.metadata[KEY_CHAR] = JSON.parse(r.json);
        }
      },
    );
    void OBR.notification.show(
      "Corações: um jogador alterou os dados dos corações diretamente. A alteração foi desfeita.",
      "WARNING",
    );
  }
  if (clears.length) {
    await OBR.scene.items.updateItems(
      (i) => clears.includes(i.id),
      (draft) => {
        for (const d of draft) delete d.metadata[KEY_CHAR];
      },
    );
  }
  if (restores.length) {
    await OBR.scene.items.updateItems(
      (i) => restores.some((r) => r.id === i.id),
      (draft) => {
        for (const d of draft) {
          const r = restores.find((x) => x.id === d.id);
          if (r) {
            d.metadata[KEY_CHAR] = JSON.parse(r.json);
            known.set(d.id, r.json);
          }
        }
      },
    );
    const next = { ...archiveCache };
    for (const r of restores) delete next[r.id];
    await setArchive(next);
  }

  // Tokens que sumiram da cena: arquiva depois de confirmar duas verificações seguidas.
  const now = Date.now();
  const toArchive: string[] = [];
  for (const id of [...known.keys()]) {
    if (present.has(id)) {
      missingSince.delete(id);
      continue;
    }
    const since = missingSince.get(id);
    if (since === undefined) {
      missingSince.set(id, now);
      scheduleGuard(1800);
    } else if (now - since >= 1500) toArchive.push(id);
  }
  if (toArchive.length) {
    const next: Archive = { ...archiveCache };
    for (const id of toArchive) {
      const data = parseChar(JSON.parse(known.get(id) as string), id);
      if (data) next[id] = { data, archivedAt: now };
      known.delete(id);
      missingSince.delete(id);
    }
    const trimmed = Object.entries(next)
      .sort((a, b) => b[1].archivedAt - a[1].archivedAt)
      .slice(0, MAX_ARCHIVE);
    try {
      await setArchive(Object.fromEntries(trimmed));
    } catch (e) {
      console.error("[Corações] não foi possível arquivar personagens removidos", e);
      void OBR.notification.show("Corações: não foi possível arquivar um personagem removido.", "ERROR");
    }
  }
}

function scheduleGuard(delay = 250): void {
  clearTimeout(guardTimer);
  guardTimer = setTimeout(async () => {
    if (guarding) {
      guardAgain = true;
      return;
    }
    guarding = true;
    try {
      if (await OBR.scene.isReady()) await guard(await OBR.scene.items.getItems());
    } catch (e) {
      console.error("[Corações] guardião", e);
    } finally {
      guarding = false;
      if (guardAgain) {
        guardAgain = false;
        scheduleGuard();
      }
    }
  }, delay);
}

async function resetBaseline(): Promise<void> {
  known.clear();
  missingSince.clear();
  archiveCache = (await OBR.scene.isReady()) ? await getArchive() : {};
}

OBR.onReady(() => {
  void resetBaseline().then(() => scheduleGuard(50));

  OBR.broadcast.onMessage(CH_REQUEST, (event) => {
    queue = queue.then(() => handleSpend(event.connectionId, event.data)).catch((e) => {
      console.error("[Corações] pedido de gasto", e);
    });
  });

  OBR.scene.items.onChange(() => scheduleGuard());
  OBR.scene.onReadyChange((ready) => {
    void (async () => {
      await resetBaseline();
      if (ready) scheduleGuard(300);
    })();
  });
  OBR.scene.onMetadataChange(async () => {
    archiveCache = (await OBR.scene.isReady()) ? await getArchive() : {};
  });
  OBR.party.onChange(() => scheduleGuard(400));
});

