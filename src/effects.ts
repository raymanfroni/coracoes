import type { HeartColor } from "./types";

export interface EffectOption {
  id: string;
  label: string;
}

export interface EffectLevel {
  name: string;
  options: EffectOption[]; // se houver mais de uma, o jogador escolhe APENAS UMA
}

type Level = 1 | 2 | 3;

/** Efeitos fixos definidos pelo sistema. Não alterar sem alterar as regras do jogo. */
export const EFFECTS: Record<HeartColor, Record<Level, EffectLevel>> = {
  red: {
    1: {
      name: "Afeto I",
      options: [{ id: "red1-d6", label: "Adicionar 1d6 ao resultado de um teste" }],
    },
    2: {
      name: "Afeto II",
      options: [
        { id: "red2-adv", label: "Obter vantagem em um teste" },
        { id: "red2-d8", label: "Adicionar 1d8 ao resultado de um teste" },
      ],
    },
    3: {
      name: "Afeto III",
      options: [
        { id: "red3-d10", label: "Adicionar 1d10 ao resultado de um teste" },
        { id: "red3-auto", label: "Transformar uma falha em sucesso automaticamente" },
      ],
    },
  },
  black: {
    1: {
      name: "Ressentimento I",
      options: [{ id: "black1-d6", label: "Receber 1d6 de resistência contra uma ação ou influência daquela pessoa" }],
    },
    2: {
      name: "Ressentimento II",
      options: [{ id: "black2-dis", label: "Impor desvantagem em um teste realizado por aquela pessoa" }],
    },
    3: {
      name: "Ressentimento III",
      options: [
        { id: "black3-d12", label: "Receber 1d12 de resistência contra aquela pessoa" },
        { id: "black3-fail", label: "Fazer aquela pessoa errar um teste automaticamente" },
      ],
    },
  },
};

export function effectLevel(color: HeartColor, count: number): EffectLevel | null {
  if (count !== 1 && count !== 2 && count !== 3) return null;
  return EFFECTS[color][count as Level];
}

export function findEffect(color: HeartColor, count: number, effectId: string): EffectOption | null {
  return effectLevel(color, count)?.options.find((o) => o.id === effectId) ?? null;
}

export const COLOR_NAME: Record<HeartColor, string> = { red: "vermelho", black: "preto" };
export const COLOR_NAME_PLURAL: Record<HeartColor, string> = { red: "vermelhos", black: "pretos" };
