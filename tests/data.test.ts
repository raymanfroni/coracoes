import { describe, expect, it } from "vitest";
import { emptyChar, nextCount, parseChar, setHearts } from "../src/data";

describe("corações do token", () => {
  it("clicar no coração acende até ele; clicar no último aceso apaga", () => {
    expect(nextCount(0, 2)).toBe(2);
    expect(nextCount(2, 3)).toBe(3);
    expect(nextCount(3, 3)).toBe(2);
    expect(nextCount(1, 1)).toBe(0);
    expect(nextCount(3, 1)).toBe(1);
  });
  it("guarda vermelhos e pretos separados", () => {
    let d = setHearts(emptyChar("luffy"), "red", 3);
    d = setHearts(d, "black", 1);
    expect(d).toMatchObject({ red: 3, black: 1 });
  });
  it("nunca passa de 3 nem fica negativo", () => {
    expect(setHearts(emptyChar("a"), "red", 9).red).toBe(3);
    expect(setHearts(emptyChar("a"), "black", -2).black).toBe(0);
  });
  it("token duplicado (tokenId diferente) começa sem corações", () => {
    const d = setHearts(emptyChar("luffy"), "red", 2);
    expect(parseChar(d, "luffy")?.red).toBe(2);
    expect(parseChar(d, "luffy-copia")).toBeNull();
  });
  it("ignora dados inválidos e do formato antigo", () => {
    expect(parseChar(null, "x")).toBeNull();
    expect(parseChar({ v: 1, tokenId: "x", bonds: {} }, "x")).toBeNull();
  });
});
