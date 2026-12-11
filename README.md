# Finanças da família

App de finanças (PWA) que lê e grava na sua planilha de forecast do Google Sheets. Mesmo visual do protótipo: preto, verde-escuro e dourado, com o busto de Adam Smith como ícone.

- **Planilha é a fonte da verdade.** O app não cria abas, colunas nem fórmulas. Ele só grava onde você já grava: o status PAGO/RECEBIDO, as linhas vazias de Variáveis (data, descrição, valor) e as movimentações extras da aba Reserva e investimentos.
- **Dados do app** (categorias, fotos de comprovante, cartão, metas, orçamentos) ficam num arquivo na pasta oculta do app no seu Google Drive (`appDataFolder`). Não aparecem no Drive e não mexem na planilha.
- **Sem servidor.** É um site estático; o login é direto com o Google no seu celular.

## Configurar o Google (uma vez, ~10 minutos)

1. Abra <https://console.cloud.google.com> com a sua conta Google e crie um projeto (pode reaproveitar o projeto do Firebase do Grow Up).
2. Em **APIs e serviços → Biblioteca**, ative **Google Sheets API** e **Google Drive API**.
3. Em **APIs e serviços → Tela de consentimento OAuth**: tipo **Externo**, nome "Finanças da família", seu e-mail de suporte. Em **Usuários de teste**, adicione o seu e-mail (e de quem mais for usar). Pode deixar em modo **Teste**.
4. Em **Credenciais → Criar credenciais → ID do cliente OAuth**: tipo **Aplicativo da Web**. Em **Origens JavaScript autorizadas**, coloque o endereço onde o app está publicado (ex.: `https://henriquelima-droid.github.io`). Não precisa de URI de redirecionamento.
5. Copie o **ID do cliente** (termina em `.apps.googleusercontent.com`). Cole na primeira tela do app, ou em `www/config.js` para valer em todos os aparelhos.

Na primeira entrada o Google mostra o aviso "app não verificado" (normal em modo Teste): toque em **Continuar**. Depois cole o link da planilha.

## Publicar

Cada push na `main` publica a pasta `www/` pelo GitHub Actions (`.github/workflows/pages.yml`). Em **Settings → Pages**, a origem precisa ser **GitHub Actions**.

> GitHub Pages em repositório **privado** exige plano pago do GitHub. Alternativas grátis: deixar o repositório público (o código não tem dados seus: a planilha só abre com o seu login) ou publicar a pasta `www/` no Netlify/Cloudflare Pages.

## Instalar no celular

- **Android (Chrome):** abra o endereço do app → menu ⋮ → **Instalar app**.
- **iPhone (Safari):** abra o endereço → **Compartilhar → Adicionar à Tela de Início**. Notificações no iPhone só funcionam com o app instalado assim (iOS 16.4+).

## O que é real e o que fica para a versão da loja

| Função | Situação |
|---|---|
| Ler e gravar na planilha, 12 meses, categorias, alertas 80%, comprovantes, cartão, metas, relatórios, simulador, importação OFX/CSV | Funciona |
| Desbloqueio por digital/Face ID | Funciona (WebAuthn do aparelho), como atalho do PIN |
| Notificações | Aviso ao abrir o app + lembretes na agenda (.ics) com o app fechado |
| Push com o app fechado, Open Finance | Versão da loja (Capacitor, como o Grow Up) |

## Estrutura

- `www/index.html` — o app (telas e regras)
- `www/google.js` — login Google, Sheets, Drive, biometria, notificações
- `www/config.js` — Client ID do Google (público, não é senha)
- `www/sw.js`, `www/manifest.webmanifest` — instalação e uso offline
- Pasta `www/` pronta para virar app Android com Capacitor depois (mesmo esquema do `treino-app`).
