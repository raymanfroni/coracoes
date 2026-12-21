# Corações ♥️🖤 — extensão para Owlbear Rodeo

Selecione **um** token de personagem (imagem na camada **CHARACTER**): no menu do token aparece
**Corações**. O painel mostra só aquele token, com 3 corações vermelhos (afeto) e 3 pretos
(ressentimento). Clique para acender; clique no último aceso para apagar.
Passe o mouse (ou toque) em um coração para ver o efeito daquela quantidade.

Tokens que não são personagem (outras camadas, formas, textos) não recebem corações.

## Rodar / publicar
Node 20.19+ (ou 22): `npm install`, `npm test`, `npm run dev` (http://localhost:5173/manifest.json).
Publicação pelo workflow `.github/workflows/deploy.yml` (Settings → Pages → Source: GitHub Actions):
`https://raymanfroni.github.io/coracoes/manifest.json`

Os dados ficam no próprio token (`com.onepiece.coracoes/char`). Token duplicado nasce sem corações.
