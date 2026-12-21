import { describe, expect, it } from "vitest";
import { canControl, emptyChar, grantHeart, isLocked, parseChar, releaseUse, revokeHeart, spendHearts, totals } from "../src/rules";
import type { CharData, HeartColor } from "../src/types";

let n = 0;
const ctx = (scene = 1) => ({ now: 1000, sceneNumber: scene, id: () => `id${++n}` });

function grant(d: CharData, color: HeartColor, times: number, target = "zoro"): CharData {
  let cur = d;
  for (let i = 0; i < times; i++) {
    const r = grantHeart(cur, { targetId: target, targetName: target.toUpperCase(), color, reason: `cena ${i}` }, ctx());
    if (!r.ok) throw new Error(r.error);
    cur = r.value;
  }
  return cur;
}

const luffy = () => emptyChar("luffy", "LUFFY");

describe("conceder corações", () => {
  it("adiciona até três vermelhos", () => {
    const d = grant(luffy(), "red", 3);
    expect(d.bonds.zoro.red).toHaveLength(3);
    expect(d.bonds.zoro.red[0].reason).toBe("cena 0");
  });
  it("adiciona até três pretos", () => {
    expect(grant(luffy(), "black", 3).bonds.zoro.black).toHaveLength(3);
  });
  it("recusa o quarto coração da mesma cor", () => {
    const d = grant(luffy(), "red", 3);
    const r = grantHeart(d, { targetId: "zoro", targetName: "ZORO", color: "red", reason: "" }, ctx());
    expect(r.ok).toBe(false);
  });
  it("aceita 3 vermelhos E 3 pretos no mesmo vínculo", () => {
    const d = grant(grant(luffy(), "red", 3), "black", 3);
    expect(totals(d)).toEqual({ red: 3, black: 3 });
  });
  it("não cria vínculo recíproco", () => {
    const d = grant(luffy(), "red", 3);
    expect(d.bonds.luffy).toBeUndefined();
    expect(Object.keys(emptyChar("zoro", "ZORO").bonds)).toHaveLength(0);
  });
  it("recusa vínculo consigo mesmo", () => {
    const r = grantHeart(luffy(), { targetId: "luffy", targetName: "LUFFY", color: "red", reason: "" }, ctx());
    expect(r.ok).toBe(false);
  });
});

describe("gastar corações", () => {
  const spend = (d: CharData, color: HeartColor, count: number, effectId: string, scene = 1) =>
    spendHearts(d, { targetId: "zoro", color, count, effectId }, ctx(scene));

  it("gasta 1 coração e consome exatamente 1", () => {
    const r = spend(grant(luffy(), "red", 3), "red", 1, "red1-d6");
    expect(r.ok && r.value.bonds.zoro.red).toHaveLength(2);
  });
  it("gasta 2 corações e consome exatamente 2 (efeito do nível 2)", () => {
    const r = spend(grant(luffy(), "red", 3), "red", 2, "red2-adv");
    expect(r.ok && r.value.bonds.zoro.red).toHaveLength(1);
    if (r.ok) expect(r.value.history.at(-1)).toMatchObject({ kind: "spend", count: 2, remaining: 1 });
  });
  it("gasta 3 corações pretos com a alternativa escolhida", () => {
    const r = spend(grant(luffy(), "black", 3), "black", 3, "black3-fail");
    expect(r.ok && r.value.bonds.zoro.black).toHaveLength(0);
  });
  it("recusa gastar mais do que possui", () => {
    const r = spend(grant(luffy(), "red", 2), "red", 3, "red3-d10");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/só tem 2/);
  });
  it("recusa vínculo inexistente", () => {
    expect(spend(luffy(), "red", 1, "red1-d6").ok).toBe(false);
  });
  it("recusa efeito de outro nível ou outra cor", () => {
    const d = grant(luffy(), "red", 3);
    expect(spend(d, "red", 2, "red1-d6").ok).toBe(false);
    expect(spend(d, "red", 1, "black1-d6").ok).toBe(false);
    expect(spend(d, "red", 1, "nada").ok).toBe(false);
  });
  it("recusa quantidades inválidas", () => {
    const d = grant(luffy(), "red", 3);
    for (const c of [0, 4, -1, 1.5]) expect(spend(d, "red", c, "red1-d6").ok).toBe(false);
  });
  it("bloqueia um segundo gasto na mesma cena (mesma cor ou outra)", () => {
    const d = grant(grant(luffy(), "red", 3), "black", 3);
    const first = spend(d, "red", 1, "red1-d6");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(isLocked(first.value, 1)).toBe(true);
    expect(spend(first.value, "red", 1, "red1-d6").ok).toBe(false);
    expect(spend(first.value, "black", 1, "black1-d6").ok).toBe(false);
  });
  it("o bloqueio vale para todos os vínculos do personagem", () => {
    let d = grant(luffy(), "red", 1, "zoro");
    d = grant(d, "red", 1, "sanji");
    const r = spend(d, "red", 1, "red1-d6");
    if (!r.ok) throw new Error(r.error);
    const other = spendHearts(r.value, { targetId: "sanji", color: "red", count: 1, effectId: "red1-d6" }, ctx(1));
    expect(other.ok).toBe(false);
  });
  it("nova cena libera o uso e mantém os corações restantes", () => {
    const d = grant(luffy(), "red", 3);
    const r = spend(d, "red", 1, "red1-d6", 1);
    if (!r.ok) throw new Error(r.error);
    expect(isLocked(r.value, 2)).toBe(false); // cena narrativa 2 = nova cena
    const again = spend(r.value, "red", 1, "red1-d6", 2);
    expect(again.ok && again.value.bonds.zoro.red).toHaveLength(1);
  });
  it("não altera o objeto original (imutabilidade)", () => {
    const d = grant(luffy(), "red", 3);
    spend(d, "red", 3, "red3-d10");
    expect(d.bonds.zoro.red).toHaveLength(3);
  });
  it("corações gastos nunca voltam sozinhos", () => {
    const r = spend(grant(luffy(), "red", 1), "red", 1, "red1-d6");
    if (!r.ok) throw new Error(r.error);
    expect(r.value.bonds.zoro.red).toHaveLength(0);
    expect(totals(r.value).red).toBe(0);
  });
});

describe("correções do mestre", () => {
  it("remove um coração específico", () => {
    const d = grant(luffy(), "red", 3);
    const id = d.bonds.zoro.red[1].id;
    const r = revokeHeart(d, { targetId: "zoro", color: "red", heartId: id }, ctx());
    expect(r.ok && r.value.bonds.zoro.red.map((h) => h.id)).not.toContain(id);
  });
  it("libera o uso do personagem sem devolver corações", () => {
    const s = spendHearts(grant(luffy(), "red", 1), { targetId: "zoro", color: "red", count: 1, effectId: "red1-d6" }, ctx());
    if (!s.ok) throw new Error(s.error);
    const r = releaseUse(s.value, ctx());
    expect(r.ok && r.value.usedScene).toBeNull();
    expect(r.ok && r.value.bonds.zoro.red).toHaveLength(0);
  });
});

describe("permissões e validação de dados", () => {
  it("jogador só controla personagens atribuídos a ele; mestre controla todos", () => {
    const d = { ...luffy(), owners: ["p1"] };
    expect(canControl(d, "p1", false)).toBe(true);
    expect(canControl(d, "p2", false)).toBe(false);
    expect(canControl(d, "qualquer", true)).toBe(true);
  });
  it("detecta token duplicado (tokenId diferente do id do item)", () => {
    const d = grant(luffy(), "red", 1);
    expect(parseChar(d, "luffy")).not.toBeNull();
    expect(parseChar(d, "luffy-copia")).toBeNull();
  });
  it("descarta lixo e limita a 3 corações ao ler dados externos", () => {
    const d = grant(luffy(), "red", 3);
    const dirty = JSON.parse(JSON.stringify(d));
    dirty.bonds.zoro.red.push({ id: "x", reason: "", at: 0, scene: 0 });
    const p = parseChar(dirty, "luffy");
    expect(p?.bonds.zoro.red).toHaveLength(3);
    expect(parseChar({ v: 2 }, "luffy")).toBeNull();
    expect(parseChar(null, "luffy")).toBeNull();
  });
  it("histórico é limitado", () => {
    let d = luffy();
    for (let i = 0; i < 100; i++) {
      const r = grantHeart(d, { targetId: `t${i % 50}`, targetName: "T", color: "red", reason: "" }, ctx());
      if (r.ok) d = r.value;
    }
    expect(d.history.length).toBeLessThanOrEqual(40);
  });
});
