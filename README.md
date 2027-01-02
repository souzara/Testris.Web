# Testris.Web

Jogo de blocos para navegador, feito em TypeScript, Vite e Canvas, sem framework. Os testes usam Vitest e, no navegador, Playwright.

## Como rodar

O projeto usa o **Node 24.24.0**, fixado em [`.nvmrc`](.nvmrc). O mínimo aceito é o 22.18.

| Comando | O que faz |
| --- | --- |
| `npm ci` | Instala as dependências nas versões do `package-lock.json` |
| `npm run dev` | Serve a página para desenvolvimento |
| `npm run build` | Verifica os tipos e gera o site em `dist` |
| `npm run preview` | Serve localmente o site já compilado |
| `npm test` | Roda os testes, sem navegador |
| `npm run test:e2e` | Roda os testes de navegador |

### Testes de navegador

Usam o Chromium do Playwright, que precisa ser instalado uma vez e de novo quando a versão do Playwright mudar:

```sh
npx playwright install chromium
npm run test:e2e
```

O comando abre o próprio servidor, na porta 4317. Ele não faz parte do `npm test` nem da publicação.

## Estrutura

- `src/rules`: regras do jogo. Não depende do desenho, do Canvas nem da página.
- `src/input`: teclado, gestos do toque, repetição de tecla e avanço do tempo. Também não depende da página.
- `src/records`: lista de recordes e sua gravação no navegador.
- `src/render`: desenho no Canvas e cálculo do tamanho dos blocos.
- `src/main.ts`: liga as regras, o teclado, o toque, os recordes e o desenho à página.
- `e2e`: testes de navegador.

## Publicação

Cada envio (push) em uma branch dispara o workflow [`Publicação`](.github/workflows/publish.yml), que testa e compila o projeto, nesta ordem.

- Na `main`, se os testes e o build passarem, o site é publicado no GitHub Pages: <https://souzara.github.io/Testris.Web/>. Se algum falhar, o site continua como estava.
- As outras branches só testam e compilam. Para ver uma delas antes do merge, rode o projeto localmente.
- Tags não disparam o workflow.

**Onde encontrar o link:** no GitHub, abra **Actions**, escolha a execução da `main` e veja o resumo (**Summary**).

Um novo envio cancela a execução anterior da mesma branch. Executar de novo uma execução antiga da `main` publica a versão antiga.

## Configuração manual

Feita uma única vez, pelo responsável, de preferência antes do primeiro envio à `main`. Não há token nem credencial para cadastrar.

1. No repositório, abra **Settings > Pages**.
2. Em **Build and deployment > Source**, escolha **GitHub Actions**.

Sem isso, os testes e o build rodam, mas a publicação falha. Depois de configurar, execute de novo a última execução da `main` em **Actions**.

No plano gratuito do GitHub, o Pages exige que o repositório seja público.
