export const ID = "com.onepiece.coracoes";

/** Chaves de metadados (sempre com prefixo, para não colidir com outras extensões). */
export const KEY_CHAR = `${ID}/char`; // dentro do item (token)
export const KEY_SCENE = `${ID}/scene`; // dentro da cena do Owlbear
export const KEY_ARCHIVE = `${ID}/archive`; // dentro da cena: registros de tokens removidos

/** Canais de broadcast (jogador → mestre e resposta). */
export const CH_REQUEST = `${ID}/request`;
export const CH_RESPONSE = `${ID}/response`;

export const MAX_HEARTS = 3;
export const MAX_HISTORY = 40; // entradas por personagem
export const MAX_REASON = 200; // caracteres por justificativa
export const MAX_SCENE_LOG = 30;
export const REQUEST_TIMEOUT_MS = 8000;
