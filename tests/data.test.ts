import { describe, expect, it } from "vitest";
import { emptyChar, nextCount, parseChar, setHearts } from "../src/data";

describe("corações no token", () => {
  it("clicar no coração acende até ele; clicar no último aceso apaga", () => {
    expect(nextCount(0, 2)).toBe(2);
    expect(nextCount(2, 3)).toBe(3);
    expect(nextCount(3, 3)).toBe(2);
    expect(nextCount(1, 1)).toBe(0);
    expect(nextCount(3, 1)).toBe(1);
  });
  it("guarda vermelhos e pretos separados, por ID, sem reciprocidade", () => {
    let d = emptyChar("luffy", "LUFFY");
    d = setHearts(d, "zoro", "ZORO", "red", 3);
    d = setHearts(d, "zoro", "ZORO", "black", 1);
    expect(d.bonds.zoro).toEqual({ name: "ZORO", red: 3, black: 1 });
    expect(emptyChar("zoro", "ZORO").bonds.luffy).toBeUndefined();
  });
  it("nunca passa de 3 nem fica negativo", () => {
    let d = setHearts(emptyChar("a", "A"), "b", "B", "red", 9);
    expect(d.bonds.b.red).toBe(3);
    d = setHearts(d, "b", "B", "red", -2);
    expect(d.bonds.b.red).toBe(0);
  });
  it("token duplicado (tokenId diferente) começa sem corações", () => {
    const d = setHearts(emptyChar("luffy", "LUFFY"), "zoro", "ZORO", "red", 2);
    expect(parseChar(d, "luffy")?.bonds.zoro.red).toBe(2);
    expect(parseChar(d, "luffy-copia")).toBeNull();
  });
  it("ignora dados inválidos", () => {
    expect(parseChar(null, "x")).toBeNull();
    expect(parseChar({ v: 2 }, "x")).toBeNull();
  });
});
