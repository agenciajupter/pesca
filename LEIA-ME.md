# Cardume: como colocar o app no ar e instalar no celular

Tempo estimado: 30 a 40 minutos, uma vez só. Tudo é gratuito, exceto a IA (opcional), que cobra por uso na Anthropic.

Você vai precisar de três contas: **Google** (para o Firebase), **GitHub** e **Mapbox**.

---

## Passo 1: Firebase (login, comunidade e fotos)

1. Acesse **console.firebase.google.com** e clique em **Criar um projeto**. Nome: `cardume`. Pode desativar o Google Analytics.
2. No menu da esquerda: **Criação › Firestore Database › Criar banco de dados**.
   - Local: **southamerica-east1 (São Paulo)**.
   - Escolha **Iniciar no modo de produção**.
3. No menu: **Criação › Authentication › Vamos começar › Método de login**. Ative:
   - **Google** (escolha seu e-mail de suporte e salve). O app só aceita entrada com conta Google.
4. Ainda em **Authentication › Configurações › Domínios autorizados**, clique em **Adicionar domínio** e coloque `SEU-USUARIO.github.io`, trocando SEU-USUARIO pelo seu usuário do GitHub.
5. Em **Firestore Database › Regras**: apague tudo, cole o conteúdo do arquivo **`firestore.rules`** deste pacote e clique em **Publicar**.
6. Clique na engrenagem **› Configurações do projeto › Seus apps** e depois no ícone **`</>`** (Web). Apelido: `cardume`. **Não** marque "Firebase Hosting". Clique em Registrar.
7. Vai aparecer um bloco `firebaseConfig = { apiKey: ..., authDomain: ..., ... }`. Abra o arquivo **`js/config.js`** deste pacote e copie cada valor para o lugar correspondente.

> Esses valores do Firebase podem ficar públicos no GitHub. Quem protege os dados são as regras do passo 5.

## Passo 2: Mapbox (mapa real, satélite e endereços)

1. Crie uma conta em **account.mapbox.com** (gratuita; o plano grátis cobre bem o uso pessoal).
2. Vá em **Tokens › Create a token**. Nome: `cardume`. Deixe os escopos públicos padrão.
3. Em **URL restrictions**, adicione `https://SEU-USUARIO.github.io`. Isso impede que outros sites usem o seu token.
4. Copie o token (começa com `pk.`) e cole em **`mapboxToken`** no arquivo **`js/config.js`**.

## Passo 3: GitHub (hospedagem)

1. Em **github.com**, clique em **New repository**. Nome: `cardume`. Marque **Public** e clique em **Create repository**.
2. Na página do repositório, clique em **uploading an existing file**.
3. Arraste **todo o conteúdo** da pasta `cardume` (os arquivos e as pastas `css`, `js`, `data` e `icons`), não a pasta em si. Depois clique em **Commit changes**.
   - O arquivo `index.html` precisa ficar na raiz do repositório.
4. Vá em **Settings › Pages**. Em **Branch**, escolha **main** e **/ (root)** e clique em **Save**.
5. Espere de 1 a 3 minutos. O endereço do app será:
   **`https://SEU-USUARIO.github.io/cardume/`**

## Passo 4: instalar no celular

- **iPhone (Safari):** abra o endereço, toque em **Compartilhar** (o quadrado com a seta) e depois em **Adicionar à Tela de Início**.
- **Android (Chrome):** abra o endereço, toque nos **⋮** e depois em **Instalar app** (ou "Adicionar à tela inicial").

O ícone do Cardume aparece na tela inicial e o app abre em tela cheia, como um app normal.

## Passo 5: ligar a IA grátis para todo mundo (Gemini, sem código no app)

O assistente de pesca e a identificação de peixes por foto usam a **Gemini, do Google**, no plano grátis. A chave fica num servidor pequeno e gratuito da Cloudflare; quem entra no app com Google usa a IA direto, sem digitar nada. Cada pessoa tem um limite de usos por dia (padrão: 10), para a cota grátis não acabar rápido.

**5.1 Chave da Gemini (grátis, sem cartão)**
1. Acesse **aistudio.google.com** e entre com sua conta Google.
2. Clique em **Get API key › Create API key** e copie a chave. Guarde só para o passo 5.2.

**5.2 Servidor da IA (Cloudflare, grátis, sem cartão)**
1. Acesse **dash.cloudflare.com** e crie uma conta.
2. Crie um **Worker** (modelo "Hello World"), com o nome `cardume-ia`, e clique em **Deploy**.
3. Clique em **Edit code**, apague tudo, cole o conteúdo de **`servidor-ia/worker.js`** e clique em **Deploy**.
4. No Worker › **Settings › Variables and Secrets › Add**:
   - `GEMINI_KEY` · tipo **Secret** · valor: a chave da Gemini
   - `FIREBASE_PROJECT` · tipo **Text** · valor: o `projectId` do Firebase (ex.: `cardume-439ed`)
   - `ALLOWED_ORIGIN` · tipo **Text** · valor: `https://SEU-USUARIO.github.io`
   - `DAILY_LIMIT` · tipo **Text** · valor: `10` (usos por pessoa por dia; mude quando quiser)
5. **Limite por pessoa:** em **Storage & Databases › KV**, crie um namespace chamado `cardume-limites`. Volte no Worker › **Settings › Bindings › Add › KV namespace**, nome da variável `LIMITS`, escolha `cardume-limites`.
6. Copie o endereço do Worker (algo como `https://cardume-ia.SEU-NOME.workers.dev`). Abrindo esse endereço no navegador deve aparecer `"gemini": true, "limites": true`.

**5.3 Ligar no app**
No GitHub, edite **`js/config.js`** e coloque o endereço em `aiProxy: "https://cardume-ia.SEU-NOME.workers.dev",`. Faça o commit.

> A chave fica **só na Cloudflare**, nunca no GitHub. O servidor só atende quem entrou no app com conta Google e só aceita pedidos vindos do seu site. A identificação de um peixe conta como 1 uso.
> Plano grátis da Gemini: a cota diária é dividida por todos os usuários e o Google pode mudá-la. Se acabar, o app avisa e a IA volta no dia seguinte. No plano grátis, o Google pode usar o que é enviado para melhorar os produtos dele.

---

## O que funciona fora do Claude

| Recurso | Fonte |
|---|---|
| Lua, sol, calendário lunar | Cálculo no próprio app (sempre funciona, até sem internet) |
| Clima, vento, pressão, chuva | **Open-Meteo, real** (sem chave) |
| Ondas, temperatura da água, correntes | **Open-Meteo Marine, real** |
| Maré | Modelo estimado (não use para navegação) |
| Mapa, satélite, busca de endereços | Mapbox (seu token) |
| Login, comunidade, curtidas, comentários, presença, fotos | Firebase (seu projeto) |
| Assistente e identificação de peixes | Anthropic (sua chave, opcional) |

## Problemas comuns

- **Aparece "Falta configurar o Firebase":** o `js/config.js` ainda está com `COLE_AQUI`. Revise o passo 1.7 e envie o arquivo de novo no GitHub.
- **O login com Google não abre:** confira o domínio autorizado (passo 1.4).
- **O mapa fica na "Carta offline":** confira o token do Mapbox e a restrição de URL (passo 2).
- **Não consigo publicar capturas:** confira se publicou as regras do Firestore (passo 1.5).
- **Mudei um arquivo e o celular não atualiza:** feche o app e abra de novo (ele busca a versão nova quando há internet).

## Moderação (opcional)

Depois de entrar no app uma vez, abra **Firebase › Authentication › Usuários** e copie o seu **UID**. Cole esse UID:
- em `ownerUid`, no `js/config.js`;
- no lugar de `SEU_UID_AQUI`, no `firestore.rules` (e publique as regras de novo).

Assim você ganha a tela de **Moderação** no Perfil.
