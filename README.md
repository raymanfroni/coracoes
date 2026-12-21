# Corações ♥️🖤 — extensão para Owlbear Rodeo

Selecione um token da camada **CHARACTER**: no menu do token aparece o item **Corações**.
Ele abre um painel com os outros personagens, cada um com 3 corações vermelhos (afeto) e
3 pretos (ressentimento). Clique no coração para acender; clique no último aceso para apagar.
Passe o mouse (ou toque) em um coração para ver o efeito daquela quantidade.

Sem ícone na barra de cima, sem confirmações, sem histórico e sem controle por cena.

## Rodar / publicar
Node 20.19+ (ou 22).
```bash
npm install
npm test
npm run dev      # http://localhost:5173/manifest.json
```
Publicação: GitHub Pages pelo workflow `.github/workflows/deploy.yml`
(Settings → Pages → Source: GitHub Actions). Manifesto final:
`https://raymanfroni.github.io/coracoes/manifest.json`

## Detalhes
- Dados ficam no próprio token (`com.onepiece.coracoes/char`), ligados ao **ID** do token alvo.
- Vínculos não são recíprocos. Máximo 3 de cada cor por vínculo.
- Token duplicado nasce sem corações. Se um token for apagado, os corações dele somem junto
  (os que outros têm *por ele* continuam e aparecem como "removido").
- Qualquer pessoa que possa editar o token consegue mudar os corações dele.
