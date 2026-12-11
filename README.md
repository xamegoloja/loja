# Loja Xamego — consulta dos proprietários

Página web (só consulta) publicada no GitHub Pages. Lê uma cópia dos dados da loja guardada no Supabase.

- Só proprietários cadastrados conseguem entrar e ver dados (regra no próprio banco).
- A chave em `config.js` é a **publicável** (feita para ficar pública); ela sozinha não enxerga nada.
- Nada aqui altera dados da loja.

Arquivos: `index.html` (telas), `app.js` (base e consultas), `alteracoes.js` / `estoque.js` / `precos.js` / `compras.js`
(pedidos de alteração com a loja desligada), `relatorios.js` (relatórios gerais), `css/` (visual), `config.js` (endereço do banco).
