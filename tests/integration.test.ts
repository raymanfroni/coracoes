import { beforeEach, describe, expect, it, vi } from "vitest";
import { KEY_CHAR, KEY_SCENE, CH_REQUEST, CH_RESPONSE } from "../src/constants";
import { emptyChar, grantHeart } from "../src/rules";

/* ---------- Owlbear simulado em memória ---------- */
type AnyItem = Record<string, any>;
const world = vi.hoisted(() => ({
  items: [] as Record<string, any>[],
  sceneMd: {} as Record<string, unknown>,
  party: [] as Record<string, any>[],
  me: { id: "gm1", role: "GM", conn: "conn-gm" },
  handlers: new Map<string, (e: any) => void>(),
  sent: [] as { channel: string; data: any }[],
  readyCbs: [] as (() => void)[],
  itemsCbs: [] as (() => void)[],
}));

vi.mock("@owlbear-rodeo/sdk", () => {
  const OBR = {
    onReady: (cb: () => void) => void cb(),
    player: {
      get id() { return world.me.id; },
      getRole: async () => world.me.role,
      getConnectionId: async () => world.me.conn,
    },
    party: { getPlayers: async () => world.party, onChange: () => () => {} },
    notification: { show: vi.fn() },
    broadcast: {
      onMessage: (ch: string, cb: (e: any) => void) => { world.handlers.set(ch, cb); return () => world.handlers.delete(ch); },
      sendMessage: async (channel: string, data: unknown) => { world.sent.push({ channel, data }); },
    },
    scene: {
      isReady: async () => true,
      onReadyChange: () => () => {},
      onMetadataChange: () => () => {},
      getMetadata: async () => world.sceneMd,
      setMetadata: async (u: Record<string, unknown>) => { Object.assign(world.sceneMd, u); },
      items: {
        getItems: async (f?: (i: AnyItem) => boolean) => structuredClone(f ? world.items.filter(f) : world.items),
        onChange: (cb: () => void) => { world.itemsCbs.push(cb); return () => {}; },
        updateItems: async (f: (i: AnyItem) => boolean, fn: (d: AnyItem[]) => void) => {
          const targets = world.items.filter(f);
          const drafts = structuredClone(targets);
          fn(drafts);
          drafts.forEach((d, i) => Object.assign(targets[i], d));
        },
      },
    },
  };
  return { default: OBR, isImage: (i: { type: string }) => i.type === "IMAGE" };
});

const token = (id: string, name: string, extra: AnyItem = {}): AnyItem => ({
  id, name, type: "IMAGE", layer: "CHARACTER", metadata: {}, lastModifiedUserId: "gm1", image: { url: "x" }, ...extra,
});

function giveHearts(id: string, owners: string[], reds: number) {
  let d = { ...emptyChar(id, id.toUpperCase()), owners };
  for (let i = 0; i < reds; i++) {
    const r = grantHeart(d, { targetId: "zoro", targetName: "ZORO", color: "red", reason: "x" }, { now: 1, sceneNumber: 1, id: () => `h${i}-${Math.random()}` });
    if (r.ok) d = r.value;
  }
  world.items.find((i) => i.id === id)!.metadata[KEY_CHAR] = d;
}

const lastResponse = () => world.sent.filter((s) => s.channel === CH_RESPONSE).at(-1)?.data;
const send = async (conn: string, data: any) => {
  world.handlers.get(CH_REQUEST)!({ connectionId: conn, data });
  await new Promise((r) => setTimeout(r, 30)); // fila interna
};
const req = (over: Record<string, unknown> = {}) => ({
  requestId: `r${Math.random()}`, type: "spend", tokenId: "luffy", targetId: "zoro", color: "red", count: 1, effectId: "red1-d6", claimedPlayerId: "p1", ...over,
});

beforeEach(async () => {
  world.items = [token("luffy", "LUFFY"), token("zoro", "ZORO")];
  world.sceneMd = {};
  world.sent = [];
  world.handlers.clear();
  world.party = [
    { id: "p1", connectionId: "conn-p1", role: "PLAYER", name: "Ana" },
    { id: "p2", connectionId: "conn-p2", role: "PLAYER", name: "Beto" },
  ];
  vi.resetModules();
  await import("../src/background");
  await new Promise((r) => setTimeout(r, 20));
});

describe("pedido de gasto de jogador (autoridade do mestre)", () => {
  it("dono gasta: desconta, bloqueia a cena e responde ok", async () => {
    giveHearts("luffy", ["p1"], 3);
    await send("conn-p1", req({ count: 2, effectId: "red2-d8" }));
    expect(lastResponse().ok).toBe(true);
    const d = world.items[0].metadata[KEY_CHAR];
    expect(d.bonds.zoro.red).toHaveLength(1);
    expect(d.usedScene).toBe(1);
  });
  it("jogador que não é dono é recusado e nada muda", async () => {
    giveHearts("luffy", ["p1"], 3);
    await send("conn-p2", req({ claimedPlayerId: "p1" })); // tenta se passar por p1
    expect(lastResponse().ok).toBe(false);
    expect(world.items[0].metadata[KEY_CHAR].bonds.zoro.red).toHaveLength(3);
  });
  it("dois pedidos simultâneos: só um passa (sem gasto duplo)", async () => {
    giveHearts("luffy", ["p1"], 3);
    world.handlers.get(CH_REQUEST)!({ connectionId: "conn-p1", data: req({ requestId: "a" }) });
    world.handlers.get(CH_REQUEST)!({ connectionId: "conn-p1", data: req({ requestId: "b" }) });
    await new Promise((r) => setTimeout(r, 60));
    const oks = world.sent.filter((s) => s.channel === CH_RESPONSE && s.data.ok).length;
    expect(oks).toBe(1);
    expect(world.items[0].metadata[KEY_CHAR].bonds.zoro.red).toHaveLength(2);
  });
  it("recusa gastar mais do que possui", async () => {
    giveHearts("luffy", ["p1"], 1);
    await send("conn-p1", req({ count: 3, effectId: "red3-d10" }));
    expect(lastResponse().ok).toBe(false);
  });
  it("depois de NOVA CENA o mesmo jogador pode gastar de novo", async () => {
    giveHearts("luffy", ["p1"], 3);
    await send("conn-p1", req());
    expect(lastResponse().ok).toBe(true);
    await send("conn-p1", req());
    expect(lastResponse().ok).toBe(false); // mesma cena
    const { startNewScene } = await import("../src/store");
    await startNewScene();
    expect((world.sceneMd[KEY_SCENE] as any).number).toBe(2);
    await send("conn-p1", req());
    expect(lastResponse().ok).toBe(true);
    expect(world.items[0].metadata[KEY_CHAR].bonds.zoro.red).toHaveLength(1); // 3 - 1 - 1
  });
  it("ignora mensagens malformadas", async () => {
    await send("conn-p1", { lixo: true });
    expect(world.sent.filter((s) => s.channel === CH_RESPONSE)).toHaveLength(0);
  });
  it("jogador desconhecido (connectionId inexistente) é recusado", async () => {
    giveHearts("luffy", ["p1"], 3);
    await send("conn-fantasma", req());
    expect(lastResponse().ok).toBe(false);
  });
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const poke = async (ms = 450) => { world.itemsCbs.forEach((cb) => cb()); await wait(ms); };

describe("guardião do mestre", () => {
  it("desfaz alteração direta de um jogador nos corações", async () => {
    giveHearts("luffy", ["p1"], 1);
    await poke(); // aceita como base
    const honest = JSON.stringify(world.items[0].metadata[KEY_CHAR]);
    const cheat = structuredClone(world.items[0].metadata[KEY_CHAR]);
    cheat.bonds.zoro.red.push({ id: "fraude", reason: "", at: 0, scene: 1 }, { id: "fraude2", reason: "", at: 0, scene: 1 });
    world.items[0].metadata[KEY_CHAR] = cheat;
    world.items[0].lastModifiedUserId = "p1";
    await poke();
    expect(JSON.stringify(world.items[0].metadata[KEY_CHAR])).toBe(honest);
  });
  it("aceita alteração feita pelo mestre", async () => {
    giveHearts("luffy", ["p1"], 1);
    await poke();
    const d = structuredClone(world.items[0].metadata[KEY_CHAR]);
    d.bonds.zoro.red.push({ id: "legit", reason: "", at: 0, scene: 1 });
    world.items[0].metadata[KEY_CHAR] = d;
    world.items[0].lastModifiedUserId = "gm1";
    await poke();
    expect(world.items[0].metadata[KEY_CHAR].bonds.zoro.red).toHaveLength(2);
  });
  it("token duplicado nasce sem vínculos", async () => {
    giveHearts("luffy", ["p1"], 2);
    await poke();
    world.items.push(token("luffy-copia", "LUFFY", { metadata: { [KEY_CHAR]: structuredClone(world.items[0].metadata[KEY_CHAR]) } }));
    await poke();
    expect(world.items[2].metadata[KEY_CHAR]).toBeUndefined();
    expect(world.items[0].metadata[KEY_CHAR].bonds.zoro.red).toHaveLength(2); // original intacto
  });
  it("token removido tem os dados arquivados (não são apagados)", async () => {
    giveHearts("luffy", ["p1"], 2);
    await poke();
    world.items = world.items.filter((i) => i.id !== "luffy");
    await poke(); // 1ª verificação marca ausência
    await wait(2000); // 2ª verificação confirma e arquiva
    const archive = world.sceneMd["com.onepiece.coracoes/archive"] as Record<string, any>;
    expect(archive.luffy.data.bonds.zoro.red).toHaveLength(2);
  }, 10000);
});
