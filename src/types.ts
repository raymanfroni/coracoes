export type HeartColor = "red" | "black";

export interface Heart {
  id: string;
  reason: string;
  at: number; // timestamp
  scene: number; // número da cena narrativa em que foi concedido
}

export interface Bond {
  name: string; // último nome conhecido do alvo (para quando o token for removido)
  red: Heart[];
  black: Heart[];
}

export type HistoryKind = "grant" | "revoke" | "spend" | "release";

export interface HistoryEntry {
  id: string;
  kind: HistoryKind;
  at: number;
  scene: number;
  targetId?: string;
  targetName?: string;
  color?: HeartColor;
  count?: number;
  effectId?: string;
  effectLabel?: string;
  remaining?: number; // corações restantes daquela cor no vínculo
  reason?: string;
  by?: string; // id do jogador que executou
}

export interface CharData {
  v: 1;
  tokenId: string; // deve ser igual ao id do item; se diferir, o token foi duplicado
  name: string;
  owners: string[]; // ids de jogadores (OBR.player.id) que controlam este personagem
  bonds: Record<string, Bond>; // chave = id do token alvo
  usedScene: number | null; // número da cena narrativa em que já gastou corações
  history: HistoryEntry[];
  rev: number; // contador de revisão
}

export interface SceneLogEntry {
  number: number;
  at: number;
}

export interface SceneState {
  number: number; // cena narrativa atual
  startedAt: number;
  log: SceneLogEntry[];
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** Pedido de gasto enviado pelo jogador ao mestre. */
export interface SpendRequest {
  requestId: string;
  type: "spend";
  tokenId: string;
  targetId: string;
  color: HeartColor;
  count: number;
  effectId: string;
  claimedPlayerId: string;
}

export interface SpendResponse {
  requestId: string;
  ok: boolean;
  error?: string;
}
