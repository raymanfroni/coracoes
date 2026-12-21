// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { KEY_CHAR } from "../src/constants";
import { emptyChar, grantHeart } from "../src/rules";

const world = vi.hoisted(() => ({
  role: "GM" as "GM" | "PLAYER",
  items: [] as Record<string, any>[],
}));

vi.mock("@owlbear-rodeo/sdk", () => ({
  isImage: (i: { type: string }) => i.type === "IMAGE",
  default: {
    onReady: (cb: () => void) => void cb(),
    player: { id: "gm1", getRole: async () => world.role, onChange: () => () => {} },
    party: { getPlayers: async () => [{ id: "p1", name: "Ana", role: "PLAYER", connectionId: "c1" }], onChange: () => () => {} },
    notification: { show: vi.fn() },
    broadcast: { onMessage: () => () => {}, sendMessage: async () => {} },
    scene: {
      isReady: async () => true,
      onReadyChange: () => () => {},
      onMetadataChange: () => () => {},
      getMetadata: async () => ({}),
      setMetadata: async () => {},
      items: {
        getItems: async () => structuredClone(world.items),
        onChange: () => () => {},
        updateItems: async (f: (i: any) => boolean, fn: (d: any[]) => void) => {
          const t = world.items.filter(f);
          const d = structuredClone(t);
          fn(d);
          d.forEach((x, i) => Object.assign(t[i], x));
        },
      },
    },
  },
}));

const tok = (id: string, name: string) => ({ id, name, type: "IMAGE", layer: "CHARACTER", metadata: {}, lastModifiedUserId: "gm1", image: { url: "u" } });
const tick = () => new Promise((r) => setTimeout(r, 60));
const click = (sel: string) => (document.querySelector(sel) as HTMLElement).click();

beforeEach(async () => {
  document.body.innerHTML = `<div id="app"></div><div id="tip" hidden></div>`;
  world.role = "GM";
  world.items = [tok("luffy", "LUFFY"), tok("zoro", "ZORO")];
  let d = { ...emptyChar("luffy", "LUFFY"), owners: ["p1"] };
  for (let i = 0; i < 2; i++) {
    const r = grantHeart(d, { targetId: "zoro", targetName: "ZORO", color: "red", reason: "Confiou em mim" }, { now: 1, sceneNumber: 1, id: () => `h${i}` });
    if (r.ok) d = r.value;
  }
  world.items[0].metadata[KEY_CHAR] = d;
  vi.resetModules();
  await import("../src/main");
  await tick();
});

describe("painel", () => {
  it("mestre vê personagens, cena e o botão NOVA CENA", () => {
    const html = document.body.innerHTML;
    expect(html).toContain("LUFFY");
    expect(html).toContain("ZORO");
    expect(html).toContain("NOVA CENA");
    expect(html).toContain("Cena 1");
  });
  it("navega até o vínculo, vê justificativa e a área GASTAR CORAÇÕES", async () => {
    click('[data-act="open-char"][data-id="luffy"]');
    await tick();
    expect(document.body.innerHTML).toContain("GERENCIAR VÍNCULOS");
    expect(document.body.innerHTML).toContain("USO DISPONÍVEL");
    click('[data-act="open-bond"][data-target="zoro"]');
    await tick();
    const html = document.body.innerHTML;
    expect(html).toContain("LUFFY → ZORO");
    expect(html).toContain("Confiou em mim");
    expect(html).toContain("GASTAR CORAÇÕES");
    // só há 2 vermelhos: o botão 3 fica desabilitado
    expect((document.querySelector('[data-act="spend-pick"][data-color="red"][data-count="3"]') as HTMLButtonElement).disabled).toBe(true);
    expect((document.querySelector('[data-act="spend-pick"][data-color="red"][data-count="2"]') as HTMLButtonElement).disabled).toBe(false);
  });
  it("escolher 2 corações mostra o efeito do nível 2 com alternativas", async () => {
    click('[data-act="open-char"][data-id="luffy"]');
    await tick();
    click('[data-act="open-bond"][data-target="zoro"]');
    await tick();
    click('[data-act="spend-pick"][data-color="red"][data-count="2"]');
    await tick();
    const html = document.body.innerHTML;
    expect(html).toContain("EFEITO DISPONÍVEL");
    expect(html).toContain("Obter vantagem em um teste");
    expect(html).toContain("1d8");
    expect((document.querySelector('[data-act="spend-confirm"]') as HTMLButtonElement).disabled).toBe(true); // falta escolher
  });
  it("tooltip mostra o efeito ao tocar no coração", async () => {
    click('[data-act="open-char"][data-id="luffy"]');
    await tick();
    click('[data-act="open-bond"][data-target="zoro"]');
    await tick();
    click('[data-tip-color="black"][data-tip-n="3"]');
    const tip = document.getElementById("tip") as HTMLElement;
    expect(tip.hidden).toBe(false);
    expect(tip.innerHTML).toContain("1d12");
    expect(tip.innerHTML).toContain("errar um teste automaticamente");
  });
});
