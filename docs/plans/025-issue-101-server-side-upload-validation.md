# Plan: Issue #101 — Validação server-side de uploads (metadata + assinatura + dimensões)

- **Issue:** `#101 SECURITY: Validate upload metadata and magic bytes server-side`
- **Base:** `develop`
- **Branch sugerida:** `fix/issue-101-server-side-upload-validation`
- **Lane:** segurança de Storage (independente da #102, mas complementar)
- **Status deste documento:** implementado na branch `fix/issue-101-server-side-upload-validation` (2026-12-02); gates `typecheck`, `lint`, `test` (76 arquivos / 537 testes) e `build` verdes. Desvios registrados na seção 10.
- **Skills/MCPs:** guias locais do Next.js 16 em `node_modules/next/dist/docs/` (Route Handlers, Proxy, `proxyClientMaxBodySize`) foram lidos. O MCP do Supabase não foi usado (leitura desnecessária e política read-only). Nenhuma skill adicional foi necessária.

---

## 1. Contexto e diagnóstico

### 1.1 Fatos verificados

| Fato                                                                                                                                               | Evidência                                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Os três uploads vão **direto do browser** ao Storage, com `contentType: file.type` e caminho montado no cliente.                                   | `src/features/listings/services/listing-storage.service.ts:52-103`; `src/features/chat/services/chat-storage.service.ts:39-78`; `src/features/profile/services/profile-storage.service.ts:16-67` |
| A validação atual é apenas `file.type` + `file.size` + extensão do nome, todos controlados pelo cliente.                                           | `src/features/listings/schemas/listing.schemas.ts:99-118`; `src/features/chat/schemas/chat.schemas.ts:78-97`; `src/features/profile/schemas/profile.schemas.ts:86-96`                            |
| O único fluxo com checagem pós-write é listings, e ela usa `storage.info` (metadata), não o conteúdo real.                                         | `src/features/listings/services/listing-image.service.ts:36-114`                                                                                                                                 |
| Avatar e chat **não** têm validação server-side do objeto após o write.                                                                            | `src/features/profile/services/profile.actions.ts:45-68`; `src/features/chat/services/chat.actions.ts:120-154`                                                                                   |
| O chat já checa participação no servidor via RPC `is_conversation_participant`, derivada de `auth.uid()`, mas **depois** do upload no fluxo atual. | `src/features/chat/services/chat.service.ts:226-248`; `src/features/chat/services/chat.actions.ts:120-154`; `migrations/0010_chat_signed_url_authorization.sql:11-38`                            |
| Os buckets já têm limites de MIME/tamanho e policies de path; `product-images` foi endurecido na #102.                                             | `migrations/0016_product_images_bucket_limits.sql:17-101`; `migrations/0006_profile_avatars.sql:8-75`; `migrations/0007_chat.sql:359-437`                                                        |
| RLS é a fronteira de autorização; nenhum fluxo usa service role.                                                                                   | `src/lib/supabase/server.ts:8-33`; `src/lib/supabase/client.ts:7-13`; `docs/adr/0003-supabase-with-rls-as-authorization-boundary.md`                                                             |
| O `proxy.ts` roda em todas as rotas não-estáticas, inclusive `/api/*`.                                                                             | `proxy.ts:15-45`                                                                                                                                                                                 |
| `getAuthRedirectTarget` redireciona apenas prefixos de página; `/api/*` hoje não casa com nenhum prefixo protegido.                                | `src/features/auth/utils/auth-routes.ts:7-13,58-72`                                                                                                                                              |
| `requireUser` **redireciona** para login; não serve para uma rota de API que precisa responder JSON.                                               | `src/features/auth/services/session.service.ts:48-56`                                                                                                                                            |
| Next 16 faz Proxy = antigo middleware; o body é clonado/armazenado em memória quando o proxy atua, com limite padrão de **10 MB**.                 | `node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md:15-17`; `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/proxyClientMaxBodySize.md:7-9,69-81` |
| Não existe dependência de parsing de imagem no projeto.                                                                                            | `package.json`                                                                                                                                                                                   |
| `cacheComponents: true` está ativo; Route Handlers `POST` são dinâmicos por definição.                                                             | `next.config.ts:43`; `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md:49-51`                                                                                          |
| Há apenas um Route Handler hoje (`/auth/callback`), então o padrão de rota de API ainda não está estabelecido.                                     | `src/app/auth/callback/route.ts`                                                                                                                                                                 |
| Testes seguem Vitest + Testing Library, com `vi.mock` de `@/lib/supabase/*` e mocks hoisted.                                                       | `src/features/chat/tests/chat-storage.service.test.ts:1-28`; `src/features/profile/tests/profile-storage.service.test.ts:1-35`                                                                   |

### 1.2 Problemas (impacto concreto)

1. **Conteúdo não é validado.** Um cliente pode declarar `image/png` e enviar bytes arbitrários; as policies do bucket só olham MIME declarado, tamanho e shape do path. O objeto fica armazenado e é servido como imagem.
2. **Bypass trivial da UI.** Qualquer `fetch` direto ao endpoint do Storage, ou um bundle antigo, ignora as validações de `src/features/*/schemas`. O servidor da aplicação nunca vê os bytes.
3. **Tamanho “declarado” pelo cliente.** `file.size` é apenas uma propriedade do Blob no browser; o servidor não mede os bytes efetivamente recebidos.
4. **Dimensões ilimitadas.** Imagens com dimensões absurdas (decompression bombs ou arquivos gigantes de pixels) entram no catálogo/avatar/chat e degradam renderização e consumo de memória no browser.
5. **Chat grava antes de confirmar participação no fluxo do cliente.** A RLS impede o write de não-participante, mas a checagem explícita server-side exigida por S10 não acontece antes do upload.
6. **Erros crus e estado parcial.** Fluxos atuais registram `error` do Supabase no console e podem deixar objetos órfãos quando a persistência falha; a issue exige falha fechada antes do write e mensagens humanas.
7. **Sem ponto único de validação de conteúdo.** Cada feature reimplementa MIME/extensão/tamanho, com regras que já divergem (chat não aceita `image/jpg`; avatar aceita; listing aceita).

### 1.3 Fora de escopo (confirmado)

Malware scanning SaaS, mudança de `public/private` dos buckets, revalidação de objetos legados, novos formatos, rate limiting, redimensionamento/compressão, migration de policies, desativação de upload direto ao Storage nesta issue.

---

## 2. Decisões de arquitetura (A1–A10)

### A1 — Transporte: três Route Handlers `POST` em `src/app/api/uploads/*`

**Decisão:** o browser envia `multipart/form-data` para uma rota da aplicação; a rota resolve a sessão com `createClient()` de `src/lib/supabase/server.ts`, valida os bytes e só então grava no Storage usando o **mesmo client user-scoped** (nunca service role). O Storage continua aplicando RLS.

Rotas:

- `POST /api/uploads/listings`
- `POST /api/uploads/avatar`
- `POST /api/uploads/chat`

**Por que Route Handler e não Server Action:**

- Server Action tem limite de body padrão de 1 MB (`serverActions.bodySizeLimit`), exigindo configuração global para chegar a 5 MB e afetando todas as actions.
- Server Actions são vinculadas à página e ao ciclo de formulário; `requireUser` redireciona, o que produz HTML de login em vez de JSON de erro.
- Route Handler permite status HTTP explícitos (`401/403/413/415`), teste de bypass direto com `Request` e contrato estável para os três fluxos.
- O Route Handler é dinâmico por `POST`, compatível com `cacheComponents: true`, e roda no runtime Node (necessário para `@supabase/ssr` + `cookies()`).

**Por que não URL assinada de upload:** o servidor emitiria a URL sem ver os bytes; o cliente enviaria direto ao Storage. Isso não permite validar antes do write.

**Por que não Edge runtime:** não há ganho; o parser é CPU-bound leve e o Supabase SSR é mais simples no runtime Node. Declarar `export const runtime = "nodejs"` nas três rotas.

**Proxy e redirecionamento:** o matcher atual já inclui `/api/*` (`proxy.ts:41-45`), o que é desejável para renovar a sessão. Para garantir que uma rota de API nunca seja redirecionada para `/login`, adicionar em `getAuthRedirectTarget` uma saída antecipada: `pathname === "/api" || pathname.startsWith("/api/")` → `null`. Isso é defesa para o futuro (hoje `/api` não casa com `PROTECTED_PATH_PREFIXES`) e é testável em `auth-routes.test.ts`.

**Body e memória:** o limite padrão de 10 MB do proxy cobre 5 MB + overhead multipart. Não alterar `next.config.ts`. Um body maior que 10 MB é truncado pelo Next; `request.formData()` falha e a rota responde 400 fail-closed. Um body entre 5 MB e 10 MB é lido e rejeitado por tamanho efetivo (413). Nenhum streaming é necessário: o parser precisa dos bytes completos e o teto é 5 MB.

**CSRF:** além do cookie `SameSite`, validar `Origin` quando presente: se `Origin` existir e divergir de `new URL(request.url).origin`, responder 403 antes de ler o body. Requisições sem `Origin` (testes, clientes não-browser) seguem para a validação normal; a autorização real continua na sessão + RLS.

**Alternativas rejeitadas:** Server Action (limite de body e semântica de redirect); signed upload URL (não valida bytes); upload direto com validação “otimista” no cliente (não é fronteira); desativar INSERT direto via policy nesta issue (quebraria clientes antigos e exigiria migration, ver A9).

### A2 — Limites de dimensão por fluxo

Mínimo universal: **1×1**. Dimensão indeterminável, zero, negativa ou acima do limite → rejeitar (S6).

| Fluxo                      | Dimensão máxima por lado | Pixels máximos | Justificativa                                                                                                                              |
| -------------------------- | ------------------------ | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Anúncio (`product-images`) | 16.384 px                | 200.000.000 px | Aceita fotos de 108 MP (12.000×9.000) e 200 MP (16.320×12.240) de celulares atuais, além de panoramas; rejeita dimensões absurdas.         |
| Avatar (`avatars`)         | 12.288 px                | 120.000.000 px | Aceita 108 MP e fotos de 64 MP (9.248×6.936), mas limita panoramas extremos; o avatar é exibido em tamanho pequeno e gravado em path fixo. |
| Chat (`chat-images`)       | 16.384 px                | 200.000.000 px | Mesmo pipeline de câmera do anúncio; não há transformação.                                                                                 |

Observações:

- O parser é **header-only**: não há decode no servidor, então o limite de pixels não protege contra decode server-side (não existe); ele limita abuso e protege o browser que renderiza o objeto.
- Um “decompression bomb” que declare dimensões pequenas mas tenha payload gigante não é detectado por header-only; isso é uma limitação documentada e aceita. O limite de bytes (2/5 MB) e o limite de pixels cobrem o caso realista.
- Os valores ficam em constantes por feature (`src/features/listings/constants.ts`, `src/features/chat/constants.ts`, `src/features/profile/schemas/profile.schemas.ts`) e são passados ao validador compartilhado; não criar tabela mágica no `src/lib`.

### A3 — Mensagens exatas (pt-BR, sem jargão)

Reutilizar as mensagens existentes. Criar **no máximo uma** mensagem nova por fluxo, para “arquivo ilegível/corrompido/truncado/dimensões inválidas”. Não usar “MIME”, “magic bytes”, “Storage” ou “servidor”.

| Motivo                                         | Listing                                                                               | Avatar                                                                                | Chat                                                                                    |
| ---------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Vazio                                          | `O arquivo de imagem está vazio.` (existente)                                         | `O arquivo de imagem está vazio.` (reuso)                                             | `O arquivo de imagem está vazio.` (existente)                                           |
| Tipo fora da allowlist / assinatura divergente | `Formato não suportado. Use JPG, PNG ou WebP.` (existente)                            | `Formato de imagem não suportado. Use JPG, PNG ou WebP.` (existente)                  | `Formato não suportado. Use uma imagem JPG, PNG ou WebP.` (existente)                   |
| Acima do limite de bytes                       | `A imagem deve ter no máximo 5 MB.` (existente)                                       | `A imagem deve ter no máximo 2MB.` (existente, manter exatamente)                     | `A imagem deve ter no máximo 5 MB.` (existente)                                         |
| Corrompido/truncado/dimensões inválidas        | **NOVA:** `Não foi possível ler esta imagem. Envie uma foto JPG, PNG ou WebP válida.` | **NOVA:** `Não foi possível ler esta imagem. Envie uma foto JPG, PNG ou WebP válida.` | **NOVA:** `Não foi possível ler esta imagem. Envie uma imagem JPG, PNG ou WebP válida.` |
| Não autenticado                                | `Sua sessão expirou. Entre novamente.` (existente em profile)                         | `Entre na sua conta para alterar seu avatar.` (existente)                             | `Sua sessão expirou. Entre novamente.` (existente em profile)                           |
| Não participante / conversa inválida           | —                                                                                     | —                                                                                     | `Esta conversa não está disponível.` (existente)                                        |
| Falha ao verificar participação                | —                                                                                     | —                                                                                     | `Não foi possível verificar esta conversa. Tente novamente.` (existente)                |
| Falha de infraestrutura no upload              | `Não foi possível enviar a imagem. Tente novamente.` (existente)                      | `Não foi possível fazer upload da imagem.` (existente)                                | `Não foi possível enviar a imagem. Tente novamente.` (existente)                        |

O corpo JSON inclui `code` interno para testes/logs; o cliente usa apenas `error`. Nenhuma mensagem do Supabase é repassada.

### A4 — Parser: próprio, mínimo, header-only, sem dependência

**Decisão:** implementar parser próprio em `src/lib/uploads/image-header.ts`, sem adicionar dependência (regra do projeto: nova dependência exige aprovação explícita, não concedida). A viabilidade foi verificada: os três formatos permitem extrair dimensões dos headers com varredura limitada e fail-closed.

Responsabilidades:

- Detectar família real por assinatura: `jpeg`, `png`, `webp`.
- Extrair `width`/`height` e validar consistência mínima de estrutura.
- Nunca lançar exceção para o chamador: retornar resultado discriminado (o validador converte em mensagem/`code`).
- Limites de varredura: número máximo de segmentos/chunks (ex.: 1.024), leitura sempre com checagem de bounds, rejeitar qualquer comprimento que ultrapasse o buffer.

Regras por formato (contrato para o DEV):

- **JPEG**
  - Exigir `FF D8 FF` no início.
  - Percorrer marcadores com checagem de comprimento (2 bytes big-endian, inclui o próprio campo). Pular `APPn`, `DQT`, `DHT`, `COM` etc. por comprimento.
  - Aceitar SOF0/1/2/3, 5/6/7, 9/10/11, 13/14/15 (excluir `C4` DHT, `C8` JPG, `CC` DAC). Ler precisão, altura e largura; validar `length === 8 + 3 * components` e `1 <= components <= 4`.
  - Exigir SOF **antes** de `SOS` (`FF DA`); se chegar a `SOS` sem SOF, rejeitar.
  - Após `SOS`, exigir que exista `FF D9` (EOI) em algum ponto do restante do buffer. Isso rejeita truncados sem quebrar Motion Photos (que têm EOI antes do vídeo anexado).
  - Rejeitar dimensão 0, marcador inválido, comprimento inválido, buffer que termina no meio de um segmento e estouro do limite de segmentos.
  - CMYK (4 componentes) e progressivo (SOF2) são aceitos, pois as dimensões estão no frame header.

- **PNG**
  - Exigir assinatura `89 50 4E 47 0D 0A 1A 0A`.
  - Exigir `IHDR` como primeiro chunk, com `length === 13`; ler largura/altura big-endian uint32; validar bit depth (`1,2,4,8,16`) e color type (`0,2,3,4,6`); validar CRC32 do `IHDR`.
  - Percorrer chunks com bounds; exigir ao menos um `IDAT` e um `IEND`; validar o CRC fixo do `IEND` (`AE 42 60 82`).
  - Aceitar chunks desconhecidos/APNG (`acTL`) por skip; não decodificar IDAT.
  - Rejeitar ausência de `IEND` (truncado), chunk fora de bounds, CRC inválido do IHDR e dimensão 0.
  - CRC32: tabela pequena local (polinômio `0xEDB88320`), sem dependência.

- **WebP**
  - Exigir `RIFF` nos bytes 0–3, tamanho RIFF little-endian nos bytes 4–7 (`declared + 8 <= bytes.length`; se `declared + 8 > bytes.length`, truncado → rejeitar) e `WEBP` nos bytes 8–11.
  - Primeiro chunk em 12:
    - `VP8 `: chunk size ≥ 10; validar assinatura `9D 01 2A` nos bytes 3–5 do payload; largura/altura = uint16 LE dos bytes 6–7 e 8–9, mascaradas com `0x3FFF`.
    - `VP8L`: chunk size ≥ 5; exigir byte `0x2F`; ler 32 bits LE dos bytes 1–4; largura = `(bits & 0x3FFF) + 1`, altura = `((bits >> 14) & 0x3FFF) + 1`.
    - `VP8X`: chunk size ≥ 10; largura = 24 bits LE dos bytes 4–6 + 1; altura = 24 bits LE dos bytes 7–9 + 1 (canvas). Aceitar WebP animado (os chunks `ANIM`/`ANMF` não precisam ser decodificados).
    - Qualquer outro primeiro chunk → rejeitar.
  - Rejeitar chunk size fora do RIFF, dimensão 0 e assinatura interna inválida.

**Se o parser se mostrar inviável** em algum formato durante a implementação: parar, registrar o bloqueio neste plano e pedir aprovação de dependência. Não assumir aprovação. Pela análise atual, não há bloqueio.

### A5 — Canonicalização de extensão

- Família detectada → extensão canônica: `jpeg` → **`jpg`**, `png` → `png`, `webp` → `webp`.
- `image/jpeg` e `image/jpg` (quando permitidos pelo fluxo) pertencem à família `jpeg`; o `contentType` gravado é sempre o canônico (`image/jpeg`).
- **Não** usar a extensão do nome do arquivo enviado. O nome é ignorado para path e content-type.
- Paths legados `.jpeg` continuam legíveis: as policies de SELECT aceitam `jpeg` (`migrations/0006_profile_avatars.sql:28-36`, `0016:62-64`) e as validações de leitura existentes aceitam `jpeg` (`src/features/listings/schemas/listing.schemas.ts:120-129`, `src/features/profile/schemas/profile.schemas.ts:98-109`). Chat nunca aceitou `jpeg` em policy (`0007:407-408`).
- Isso evita mudanças em regex, paths e testes existentes; novos uploads passam a usar apenas `jpg` para JPEG.

### A6 — Formatos aceitos

- JPEG baseline, progressivo, CMYK e Motion Photo: aceitos se o frame header trouxer dimensões válidas.
- PNG/APNG: aceitos se IHDR/IEND forem válidos; APNG não é transformado.
- WebP lossy, lossless e animado (VP8X): aceitos se o header permitir dimensões com segurança.
- Nenhum formato novo entra na allowlist. A allowlist por fluxo é a mesma de hoje (P1).

### A7 — Defesa em profundidade

Manter as checagens pós-upload existentes, sem transformá-las na fonte de verdade:

- `validateListingImagesForUser` continua validando path, extensão, `storage.info`, `contentType` e tamanho antes de persistir o anúncio (`src/features/listings/services/listing-image.service.ts:36-114`). Ela passa a ser segunda camada, não a única.
- `isAvatarPathForUser` continua validando o path retornado antes da action (`src/features/profile/services/profile-storage.service.ts:58-60`; `profile.actions.ts:49-51`).
- `validateChatAttachmentPath` e a checagem de participação continuam na action (`src/features/chat/services/chat.actions.ts:120-154`).
- RLS e policies de bucket permanecem inalteradas. O route handler usa o client user-scoped, então um bug de path ainda é barrado pelo banco.

### A8 — Cleanup quando o write sucede e a persistência falha

- **Chat:** comportamento atual preservado. O hook faz upload → `sendChatImageAction`; se a action falhar, chama `deleteChatImage` (`src/features/chat/hooks/use-send-chat-message.ts:100-116,137-148`). O route não cria mensagem e não muda esse fluxo. A checagem de participação no route é adicional e anterior ao write.
- **Listing:** upload e persistência continuam separados; imagem enviada e não persistida é removível pelo próprio UI (`use-listing-images.ts:302-307`). Não introduzir novo estado visual.
- **Avatar:** `upsert: true` em `<uid>/avatar.<ext>` é mantido. Falha de validação ocorre **antes** do write, preservando o avatar atual (P4). Falha de persistência após o write continua com o comportamento pré-existente (o arquivo pode já ter sido sobrescrito); corrigir isso exigiria um path versionado no bucket `avatars` e migration de policy — fora de escopo. Registrar como limitação conhecida, não como regressão desta issue.
- Nenhuma compensação automática nova no route. Se o upload falhar, não há objeto; se a resposta falhar após o upload, o cliente trata como erro e o objeto fica órfão como hoje (listings/avatar). Não criar “retry” ou “cleanup” silencioso que possa apagar objeto de outro fluxo.

### A9 — Rollout e clientes antigos

- **Não** desativar INSERT direto no Storage nesta issue. Isso exigiria migration de policy, quebraria bundles antigos e iria além do escopo aprovado. A defesa em profundidade é: policy de bucket (MIME/tamanho/path) + novo route handler para clientes novos + validações pós-upload existentes.
- O deploy é atômico por deployment no Next; clientes com bundle antigo continuam conseguindo upload direto sob as policies atuais. Após o deploy, novos bundles usam as rotas.
- Uma issue futura pode restringir writes a um caminho de servidor/signed upload; isso não é pré-requisito para AC1–AC17.

### A10 — Logging sanitizado (opcional, incluído)

- Rejeições: `console.warn("[uploads] rejected", { flow, code, byteLength })`.
- Falhas 5xx: `console.error("[uploads] failed", { flow, code, status })`.
- **Nunca** logar nome de arquivo, path, `user_id`, bytes, base64, headers ou a mensagem crua do Supabase.
- `code` é o enum interno; não vai para a UI.
- Não criar infraestrutura de observabilidade nova; `docs/architecture/observability.md` documenta o formato.

---

## 3. Desenho da solução

### 3.1 Módulos e arquivos

```
src/lib/uploads/
  types.ts             # UploadFlow, UploadErrorCode, UploadResult, ValidatedImage
  image-header.ts      # detectImageHeader(bytes): leitura de JPEG/PNG/WebP + CRC32
  validate-image.ts    # validateUploadImage(file, rules): MIME declarado, bytes efetivos, assinatura, dimensões
  server.ts            # getUploadContext(): createClient() + auth.getUser(); devolve { supabase, userId } ou erro
  http.ts              # status por code, json de erro, checagem de Origin, log sanitizado
  client.ts            # postUploadFormData(url, formData): fetch + parse JSON, erro genérico

src/app/api/uploads/
  listings/route.ts
  avatar/route.ts
  chat/route.ts

src/features/listings/services/listing-upload.service.ts
src/features/profile/services/profile-upload.service.ts
src/features/chat/services/chat-upload.service.ts
```

`src/lib/uploads/*` não importa `src/features/*`. As regras específicas (allowlist, limites, mensagens, bucket, path, upsert) ficam nos serviços de cada feature. O parser é infraestrutura compartilhada genuína, não domínio de uma feature.

### 3.2 Contrato do validador compartilhado

Tipos (sem código de produção neste plano):

- `UploadFlow = "listing" | "avatar" | "chat"`
- `UploadErrorCode = "invalid_request" | "unauthenticated" | "forbidden" | "unsupported_type" | "signature_mismatch" | "empty" | "too_large" | "corrupt" | "invalid_dimensions" | "upload_failed" | "unavailable"` (ver §10)
- `UploadImageRules = { allowedMimeTypes, maxBytes, maxDimension, maxPixels, messages }`
- `ValidatedImage = { bytes: Uint8Array, family, mimeType, extension, width, height }`
- `validateUploadImage(file, rules)` retorna `{ ok: true, data: ValidatedImage }` ou `{ ok: false, code, error, byteLength? }`.

Ordem interna obrigatória (falha fechada no primeiro erro):

1. Normalizar `file.type` (trim/lowercase; ignorar parâmetros após `;`). Se não estiver na allowlist → `unsupported_type`.
2. `file.size <= 0` → `empty`; `file.size > maxBytes` → `too_large` (early exit antes de ler).
3. Ler bytes com `arrayBuffer()`; `byteLength <= 0` → `empty`; `byteLength > maxBytes` → `too_large` (medição efetiva, S3).
4. Detectar família por assinatura. Sem assinatura reconhecida → `corrupt`.
5. Mapear família para MIME canônico e extensão. Se a família não corresponde ao MIME declarado → `signature_mismatch` (assinatura divergente; ver §10).
6. Extrair dimensões; qualquer ambiguidade/erro do parser → `corrupt`.
7. Validar `width >= 1 && height >= 1`, `<= maxDimension` e `width * height <= maxPixels`; senão → `invalid_dimensions`.
8. Retornar bytes + família + MIME canônico + extensão + dimensões.

### 3.3 Contrato HTTP das rotas

Todas: `POST`, `Content-Type: multipart/form-data`, `runtime = "nodejs"`, resposta JSON com `Cache-Control: no-store`.

| Rota                    | Campos                   | Sessão                     | Regras                                       | Sucesso                                        |
| ----------------------- | ------------------------ | -------------------------- | -------------------------------------------- | ---------------------------------------------- |
| `/api/uploads/listings` | `file`                   | obrigatória                | allowlist listing, 5 MB, dims listing        | `200 { ok: true, data: { storagePath, url } }` |
| `/api/uploads/avatar`   | `file`                   | obrigatória                | allowlist avatar, 2 MB, dims avatar          | `200 { ok: true, data: { avatarPath } }`       |
| `/api/uploads/chat`     | `conversationId`, `file` | obrigatória + participação | UUID válido, allowlist chat, 5 MB, dims chat | `200 { ok: true, data: { attachmentPath } }`   |

Erros (mesmo shape em todas): `{ ok: false, code, error }`.

| `code`               | HTTP |
| -------------------- | ---- |
| `invalid_request`    | 400  |
| `empty`              | 400  |
| `corrupt`            | 400  |
| `invalid_dimensions` | 400  |
| `unauthenticated`    | 401  |
| `forbidden`          | 403  |
| `too_large`          | 413  |
| `unsupported_type`   | 415  |
| `signature_mismatch` | 400  |
| `upload_failed`      | 500  |
| `unavailable`        | 503  |

Regras de request:

- `file` ausente ou não-Blob → `invalid_request` com mensagem do fluxo (para listing/chat: `Formato não suportado...`; para avatar: `Formato de imagem não suportado...`). Nunca ecoar o valor recebido.
- Campos extras (`userId`, `path`, `filename`, `contentType`) são **ignorados**. O path e o content-type são derivados no servidor.
- Chat: `conversationId` precisa passar em `isConversationId` antes de qualquer RPC; inválido → 403 com `Esta conversa não está disponível.` (não revelar se existe).
- `Origin` presente e diferente de `new URL(request.url).origin` → 403 com a mensagem genérica de falha de upload do fluxo (`Não foi possível enviar a imagem. Tente novamente.` em listing/chat; `Não foi possível fazer upload da imagem.` em avatar). Não criar mensagem nova nem revelar o motivo técnico.
- `Content-Length` declarado, quando numérico e maior que `maxBytes + 1 MB`, pode ser rejeitado com 413 antes do parse (defesa de memória). O header nunca é a única checagem; a medição efetiva continua obrigatória.
- `request.formData()` que lança (multipart inválido/truncado) → 400 com a mensagem de “imagem ilegível” do fluxo; nunca logar o body.

### 3.4 Regras por fluxo

| Item                  | Listings                                             | Avatar                                               | Chat                                                      |
| --------------------- | ---------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------- |
| Bucket                | `product-images`                                     | `avatars`                                            | `chat-images`                                             |
| Allowlist declarada   | `image/jpeg`, `image/jpg`, `image/png`, `image/webp` | `image/jpeg`, `image/jpg`, `image/png`, `image/webp` | `image/jpeg`, `image/png`, `image/webp` (sem `image/jpg`) |
| Bytes máximos         | 5 MB (`LISTING_IMAGE_MAX_BYTES`)                     | 2 MB (`AVATAR_MAX_SIZE_BYTES`)                       | 5 MB (`CHAT_IMAGE_MAX_BYTES`)                             |
| Dimensão máxima       | 16.384 / 200 MP                                      | 12.288 / 120 MP                                      | 16.384 / 200 MP                                           |
| Path                  | `<uid>/<Date.now()>-<uuid>.<ext>`                    | `<uid>/avatar.<ext>`                                 | `<conversationId>/<uid>/<uuid>.<ext>`                     |
| `upsert`              | `false`                                              | `true`                                               | `false`                                                   |
| `cacheControl`        | `"3600"`                                             | `"3600"`                                             | `"3600"`                                                  |
| `contentType`         | MIME canônico detectado                              | MIME canônico detectado                              | MIME canônico detectado                                   |
| Autorização adicional | sessão                                               | sessão                                               | sessão + `is_conversation_participant` antes do write     |
| Retorno               | `storagePath` + URL pública (`getPublicUrl`)         | `avatarPath`                                         | `attachmentPath`                                          |

`uid` vem exclusivamente de `supabase.auth.getUser()` no servidor. Nenhum `userId` de prop, form ou query é usado no path.

### 3.5 Fluxo de autorização

1. `getUploadContext()` cria o client SSR (`src/lib/supabase/server.ts:8-33`) e chama `auth.getUser()`.
2. Erro de infraestrutura → `unavailable` (503), sem tentar write.
3. Sem usuário → `unauthenticated` (401), sem tentar write.
4. Chat: `checkConversationParticipation(conversationId)` (`src/features/chat/services/chat.service.ts:226-248`) na mesma sessão. `forbidden` → 403 sem write; `unavailable` → 503 sem write.
5. Upload com o client user-scoped. A policy de INSERT do bucket revalida owner-folder/participação; um bug de path falha no banco, não no cliente.
6. Nunca usar `SUPABASE_SERVICE_ROLE_KEY`; nunca importar `src/lib/supabase/admin` (não existe).

### 3.6 Fluxo de cleanup

- Falha de validação: nenhum write, nenhum cleanup necessário.
- Falha de upload: nenhum objeto criado; retorno 500.
- Chat: após upload, a action de mensagem pode falhar; o hook existente remove a imagem (`use-send-chat-message.ts:100-116`). O route não cria mensagem.
- Avatar/listing: comportamento atual preservado (A8). Nenhum novo estado visual.

---

## 4. Mapa de mudanças por arquivo

### 4.1 Criar

| Arquivo                                                       | Conteúdo                                                                                        |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `src/lib/uploads/types.ts`                                    | Tipos/enums compartilhados (`UploadFlow`, `UploadErrorCode`, `ValidatedImage`, `UploadResult`). |
| `src/lib/uploads/image-header.ts`                             | Detecção de família + parser JPEG/PNG/WebP + CRC32, com bounds e caps.                          |
| `src/lib/uploads/validate-image.ts`                           | Pipeline de validação da seção 3.2.                                                             |
| `src/lib/uploads/server.ts`                                   | `getUploadContext()` (sessão + client).                                                         |
| `src/lib/uploads/http.ts`                                     | Mapa `code → status`, `jsonError`, checagem de `Origin`, log sanitizado.                        |
| `src/lib/uploads/client.ts`                                   | `postUploadFormData` (fetch + parse + erro genérico).                                           |
| `src/app/api/uploads/listings/route.ts`                       | Handler fino → `listing-upload.service`.                                                        |
| `src/app/api/uploads/avatar/route.ts`                         | Handler fino → `profile-upload.service`.                                                        |
| `src/app/api/uploads/chat/route.ts`                           | Handler fino → `chat-upload.service`.                                                           |
| `src/features/listings/services/listing-upload.service.ts`    | Regras listing + path + upload + URL pública.                                                   |
| `src/features/profile/services/profile-upload.service.ts`     | Regras avatar + path fixo + `upsert`.                                                           |
| `src/features/chat/services/chat-upload.service.ts`           | Regras chat + participação + path.                                                              |
| `src/lib/uploads/tests/fixtures.ts`                           | Builders byte-level (não é arquivo de teste executável).                                        |
| `src/lib/uploads/tests/image-header.test.ts`                  | Testes do parser.                                                                               |
| `src/lib/uploads/tests/validate-image.test.ts`                | Testes do pipeline.                                                                             |
| `src/features/listings/tests/listing-upload-route.test.ts`    | Rota listing.                                                                                   |
| `src/features/profile/tests/profile-upload-route.test.ts`     | Rota avatar.                                                                                    |
| `src/features/chat/tests/chat-upload-route.test.ts`           | Rota chat.                                                                                      |
| `src/features/listings/tests/listing-storage.service.test.ts` | Cliente listing via fetch.                                                                      |
| `docs/adr/0009-server-side-upload-validation.md`              | ADR da decisão A1/A4 (durável).                                                                 |

### 4.2 Modificar

| Arquivo                                                     | Mudança                                                                                                                                                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/features/listings/services/listing-storage.service.ts` | Remover `createClient`, `EXTENSION_BY_MIME`, `resolveExtension`; `uploadListingImage(file)` chama `postUploadFormData("/api/uploads/listings", ...)`. `deleteListingImage` permanece igual. |
| `src/features/chat/services/chat-storage.service.ts`        | `uploadChatImage(conversationId, file)` chama a rota; remover upload direto. `getChatImageUrl`/`deleteChatImage` permanecem.                                                                |
| `src/features/profile/services/profile-storage.service.ts`  | `uploadAvatarClient(file, userId)` chama a rota e mantém `isAvatarPathForUser`; remover upload direto e `avatarExtensionsByMimeType`. Cleanup permanece.                                    |
| `src/features/listings/hooks/use-listing-images.ts`         | Remover `userId` das options e da chamada de upload; o resto do estado permanece.                                                                                                           |
| `src/features/listings/components/listing-form.tsx`         | Remover a prop `userId` (não é mais usada) e o repasse ao hook.                                                                                                                             |
| `src/features/listings/components/listing-editor.tsx`       | Parar de passar `userId` ao `ListingForm`; continuar usando para `getListingForOwner`.                                                                                                      |
| `src/features/chat/hooks/use-send-chat-message.ts`          | Remover `userId` das options; chamar `uploadChatImage(conversationId, image)`.                                                                                                              |
| `src/features/chat/components/message-composer.tsx`         | Remover `userId` da prop e do hook.                                                                                                                                                         |
| `src/features/chat/components/chat-window.tsx`              | Parar de passar `userId` ao `MessageComposer` (manter `currentUserId` onde já é usado).                                                                                                     |
| `src/features/auth/utils/auth-routes.ts`                    | `getAuthRedirectTarget` retorna `null` para `/api` e `/api/*`.                                                                                                                              |
| `src/features/listings/constants.ts`                        | Adicionar `LISTING_IMAGE_MAX_DIMENSION` e `LISTING_IMAGE_MAX_PIXELS`.                                                                                                                       |
| `src/features/chat/constants.ts`                            | Adicionar `CHAT_IMAGE_MAX_DIMENSION` e `CHAT_IMAGE_MAX_PIXELS`.                                                                                                                             |
| `src/features/profile/schemas/profile.schemas.ts`           | Adicionar `AVATAR_MAX_DIMENSION` e `AVATAR_MAX_PIXELS` ao lado de `AVATAR_MAX_SIZE_BYTES`.                                                                                                  |
| `src/features/auth/tests/auth-routes.test.ts`               | Casos de `/api/*` anônimo e autenticado → `null`.                                                                                                                                           |
| Testes existentes de listing/chat/profile                   | Atualizar assinaturas/props e mocks de fetch (ver seção 5).                                                                                                                                 |

### 4.3 Não alterar

- `migrations/**` (nenhuma mudança de schema, bucket ou policy).
- `src/components/ui/**`.
- `src/features/products/**`, `favorites/**`, `dashboard/**`, `landing/**`, `legal/**`.
- `next.config.ts` (não mexer em `proxyClientMaxBodySize`; o default cobre os limites).
- `proxy.ts` (o guard fica em `getAuthRedirectTarget`, que o proxy já usa).
- `src/lib/supabase/{client,server,middleware}.ts`.
- `AGENTS.md`, `PRODUCT.md`, `DESIGN.md` (sem mudança visual/produto).

---

## 5. Plano de testes

Convenções: Vitest; mocks hoisted; mock de `@/lib/supabase/server` nas rotas; mock de `fetch` nos serviços client. Testes de parser e rota usam `// @vitest-environment node` (Request/FormData/File nativos); testes de componente continuam em jsdom.

### 5.1 Parser (`src/lib/uploads/tests/image-header.test.ts`)

Fixtures byte-level em `src/lib/uploads/tests/fixtures.ts`:

- JPEG: SOI + APP0 + SOF0/2 + SOS + bytes de entropia + EOI; builders para largura/altura, progressivo, CMYK (4 componentes), JPEG sem SOF, JPEG sem EOI (truncado), marcador com comprimento inválido, SOF com `components` inconsistente.
- PNG: assinatura + IHDR com CRC correto + IDAT + IEND; builders para 1×1, 800×600, largura 0, IHDR com CRC errado, ausência de IEND, chunk com comprimento fora do buffer, chunk desconhecido (APNG).
- WebP: RIFF/VP8 com assinatura válida, VP8L, VP8X com canvas e `ANIM`; builders para RIFF size maior que o buffer (truncado), assinatura interna errada, primeiro chunk desconhecido, dimensão 0.
- Casos genéricos: buffer vazio, bytes aleatórios, GIF/PDF/HTML disfarçados.

Casos:

- Aceita cada variante válida e retorna largura/altura corretas.
- Rejeita cada variante corrompida/truncada com `ok: false` e nunca lança.
- Para todo prefixo truncado de uma fixture válida (loop), o parser retorna falha (fail-closed).
- Limite de dimensões é responsabilidade do validador, não do parser: o parser pode retornar dimensões grandes; os testes de limite ficam em `validate-image.test.ts`.

### 5.2 Validador (`src/lib/uploads/tests/validate-image.test.ts`)

- MIME declarado fora da allowlist → `unsupported_type` (inclui `image/gif`, `image/svg+xml`, `text/html`).
- Chat rejeita `image/jpg`; listing/avatar aceitam e canonicalizam para `image/jpeg` + `.jpg`.
- Assinatura divergente: declarado `image/png` + bytes JPEG → `signature_mismatch` (ver §10); declarado `image/jpeg` + bytes PNG → `signature_mismatch`.
- Corrompido/truncado → `corrupt`.
- `file.size` mentiroso: objeto com `size: 10` e `arrayBuffer()` de 6 MB → `too_large` (medição efetiva).
- Vazio (`byteLength = 0`) → `empty`.
- Dimensões 0, `> maxDimension`, `width * height > maxPixels` → `invalid_dimensions`.
- Válido retorna `{ family, mimeType, extension, width, height, bytes }` coerentes.

### 5.3 Rotas e autorização

Todas com `// @vitest-environment node`, `vi.mock("@/lib/supabase/server")`, `vi.mock` de `@/lib/uploads/server` apenas se necessário (preferir mockar o `createClient` para exercitar `getUploadContext`). Importar `POST` de `@/app/api/uploads/<flow>/route`.

Para cada fluxo:

- 200 com arquivo válido; `storage.from(bucket).upload` chamado **uma vez** com:
  - path derivado do uid mockado;
  - `contentType` canônico;
  - `upsert` correto (`false`/`true`);
  - `cacheControl: "3600"`;
  - bytes validados (mesmo `Uint8Array`).
- 401 sem usuário; `upload` **não** chamado.
- 403 com `Origin` divergente; `upload` não chamado.
- 415 com MIME fora da allowlist; `upload` não chamado.
- 400 com assinatura divergente/corrompido/truncado; `upload` não chamado.
- 413 com bytes acima do limite; `upload` não chamado.
- 400 com dimensões 0/excessivas; `upload` não chamado.
- 500 quando `upload` retorna erro; resposta não contém `error.message` do Supabase.
- Form com `userId`/`path`/`filename` extras: path continua usando o uid mockado (S9/AC10).
- Chat: `conversationId` inválido → 403 sem RPC e sem upload; RPC `false` → 403 sem upload; RPC `error` → 503 sem upload; `conversationId` válido + participante → upload no path `<conversationId>/<uid>/<uuid>.<ext>`.
- Avatar: path exato `<uid>/avatar.<ext>` e `upsert: true`.
- Listing: path `<uid>/<timestamp>-<uuid>.<ext>` e URL pública retornada.

**AC8:** em todo teste de rejeição, assertar `expect(uploadMock).not.toHaveBeenCalled()` (e `insert`/`rpc` quando aplicável).

**AC9 (bypass da UI):** os testes acima constroem `Request` multipart diretamente, sem passar por componentes/hook — é o bypass explícito.

### 5.4 Serviços client e hooks

- `listing-storage.service.test.ts` (novo): `fetch` mockado; verifica URL, método, `FormData` com `file`, sucesso mapeado para `{storagePath,url}`, erro de rede/JSON inválido → mensagem genérica; garante que o serviço **não** chama Supabase Storage.
- `chat-storage.service.test.ts`: adicionar casos de `uploadChatImage` (URL, campo `conversationId`, `file`, mapeamento de erro); manter os testes de autorização de leitura/remoção.
- `profile-storage.service.test.ts`: reescrever o setup de upload para mockar `fetch`; manter os testes de ordem `upload → action → cleanup → url`, falha da action sem cleanup, falha de cleanup sem perder sucesso e path retornado inválido.
- `use-send-chat-message.test.ts`: atualizar expectativa para `uploadChatImage(conversationId, file)`; manter testes de falha de upload sem action e falha de action com cleanup.
- `listing-form.test.tsx` / `image-uploader.test.tsx` / `message-composer.test.tsx`: remover a prop `userId` dos renders e ajustar mocks; nenhum teste de UI nova.

### 5.5 Proxy/auth

- `auth-routes.test.ts`: `getAuthRedirectTarget({ isAuthenticated: false, pathname: "/api/uploads/listings" })` → `null`; autenticado → `null`; garantir que `/dashboard` continua redirecionando.

### 5.6 Gates

Executar `bun run typecheck`, `bun run lint`, `bun run test`, `bun run build`.

---

## 6. Riscos, compatibilidade e rollout

| Risco                                                              | Mitigação                                                                                                                                      |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Parser rejeitar imagem válida exótica                              | Testes com JPEG progressivo/CMYK/Motion Photo, PNG/APNG e WebP animado; mensagem única e acionável; limites generosos (A2).                    |
| Parser aceitar arquivo estruturalmente válido mas não renderizável | Limitação consciente de header-only; não é malware scanning. Documentar em `storage-policy-audit.md`.                                          |
| Memória do Route Handler                                           | Teto de 5 MB + `Content-Length` early exit + limite de 10 MB do proxy; sem streaming.                                                          |
| Body > 10 MB truncado pelo proxy                                   | `formData()` falha → 400 fail-closed; nenhum write.                                                                                            |
| Cliente antigo continua upload direto                              | Policies de bucket permanecem; A9 documenta a dívida e a issue futura.                                                                         |
| Avatar sobrescrito antes da action falhar                          | Comportamento pré-existente; validação falha antes do write preserva o avatar. Correção exigiria path versionado + migration (fora de escopo). |
| `Origin` ausente em clientes não-browser                           | Permitido; a sessão + RLS continuam a fronteira.                                                                                               |
| Testes de rota dependentes de `cookies()`                          | Mockar `@/lib/supabase/server` evita o contexto Next; testes rodam em ambiente node.                                                           |
| Deploy parcial (rota nova indisponível)                            | Deploy atômico do Next; se a rota falhar, o cliente mostra a mensagem genérica existente e não grava.                                          |

Compatibilidade:

- Nenhuma migration; buckets e policies inalterados (AC14).
- Objetos legados válidos continuam legíveis (P6).
- URLs públicas de listing/avatar e signed URLs de chat inalteradas.
- Nenhuma mudança em `public/private`.

Rollout: um único PR. Ordem de deploy não importa para o banco (sem schema). Após merge, monitorar logs sanitizados `[uploads] rejected` por `code` para detectar falso positivo do parser.

---

## 7. Critérios de aceite → evidência

| AC   | Evidência                                                                                                                      |
| ---- | ------------------------------------------------------------------------------------------------------------------------------ |
| AC1  | Três rotas + três serviços server-side; testes das três rotas.                                                                 |
| AC2  | `validate-image.test.ts` (MIME fora da allowlist) + testes de rota 415.                                                        |
| AC3  | `validate-image.test.ts` (assinatura divergente) + testes de rota 400.                                                         |
| AC4  | `image-header.test.ts` (corrompido/truncado) + testes de rota 400.                                                             |
| AC5  | `validate-image.test.ts` (limite + `file.size` mentiroso) + rota 413.                                                          |
| AC6  | `validate-image.test.ts` (0, > lado, > pixels) + rota 400.                                                                     |
| AC7  | Testes de rota 200: `contentType` canônico, extensão canônica, path correto, `upsert` correto.                                 |
| AC8  | `expect(upload).not.toHaveBeenCalled()` em todo caso de rejeição.                                                              |
| AC9  | Testes de rota constroem `Request` multipart direto, sem UI.                                                                   |
| AC10 | 401 sem sessão; path derivado do uid mockado mesmo com `userId` no form; chat 403 para não participante/RPC falso, sem upload. |
| AC11 | Testes de hook/serviço: falha de validação não chama action/cleanup; avatar atual não é tocado; nenhuma mensagem criada.       |
| AC12 | Testes assertam `error` exato e ausência de `error.message` do Supabase; code review do logging.                               |
| AC13 | Nenhum componente/estado visual novo; apenas remoção de props não usadas.                                                      |
| AC14 | Nenhum arquivo em `migrations/` alterado.                                                                                      |
| AC15 | Parser + validador + rota + serviço client por fluxo.                                                                          |
| AC16 | quatro gates verdes.                                                                                                           |
| AC17 | `docs/architecture/storage-policy-audit.md` §6 e `docs/architecture/observability.md` #101 reconciliados; ADR 0009.            |

---

## 8. Ordem de implementação e paralelização

### Fase 0 — Fundação (bloqueante; um único owner)

1. `src/lib/uploads/{types,image-header,validate-image}.ts` + fixtures + testes do parser/validador.
2. `src/lib/uploads/{server,http,client}.ts` + contratos de erro.
3. Guard `/api` em `auth-routes.ts` + teste.
4. ADR 0009.

**Gate:** `bun run test -- src/lib/uploads` e `bun run typecheck` verdes antes de paralelizar.

### Fase 1 — Três fluxos em paralelo (após Fase 0 congelada)

| Lane                 | Arquivos (ownership exclusivo)                                                                                                                                                                                                                                                                                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **DEV-A — Listings** | `src/app/api/uploads/listings/route.ts`; `src/features/listings/services/listing-upload.service.ts`; `src/features/listings/services/listing-storage.service.ts`; `src/features/listings/hooks/use-listing-images.ts`; `src/features/listings/components/listing-form.tsx`; `src/features/listings/components/listing-editor.tsx`; `src/features/listings/constants.ts`; testes de listing. |
| **DEV-B — Avatar**   | `src/app/api/uploads/avatar/route.ts`; `src/features/profile/services/profile-upload.service.ts`; `src/features/profile/services/profile-storage.service.ts`; `src/features/profile/schemas/profile.schemas.ts`; testes de profile.                                                                                                                                                         |
| **DEV-C — Chat**     | `src/app/api/uploads/chat/route.ts`; `src/features/chat/services/chat-upload.service.ts`; `src/features/chat/services/chat-storage.service.ts`; `src/features/chat/hooks/use-send-chat-message.ts`; `src/features/chat/components/message-composer.tsx`; `src/features/chat/components/chat-window.tsx`; `src/features/chat/constants.ts`; testes de chat.                                  |

Regras de paralelização:

- `src/lib/uploads/**` e `src/app/api/uploads/**` (contratos) são congelados na Fase 0; mudanças exigem coordenação com o owner da fundação.
- Nenhuma lane edita `migrations/`, `next.config.ts`, `proxy.ts` ou `src/lib/supabase/**`.
- Testes de rota importam os handlers das rotas; se um handler ainda não existir, a lane cria o seu.

### Fase 2 — Integração e gates

1. Revisão dos três fluxos em conjunto (mensagens, paths, status).
2. Atualizar docs (`storage-policy-audit.md`, `observability.md`).
3. Rodar os quatro gates.
4. Revisão com `security-reviewer` e `architect` (read-only).

---

## 9. Documentação

### Atualizar

- `docs/architecture/storage-policy-audit.md` §6: mover “validação server-side de metadata e magic bytes” de “ainda pendente” para “implementado (#101)”, citando as três rotas, o parser header-only, os limites por fluxo e a limitação (sem decode/malware scanning). Manter explícito que o upload direto ao Storage ainda é aceito por clientes antigos (A9).
- `docs/architecture/observability.md` §4, entrada `SECURITY: Verify upload metadata and magic bytes server-side (#101)`: status implementado, acceptance reconciliado, formato de log sanitizado (`flow`, `code`, `byteLength`; sem PII) e link para este plano.
- `docs/adr/0009-server-side-upload-validation.md`: decisão durável (Route Handlers, parser próprio header-only, client user-scoped/RLS, sem dependência, sem migration).
- Este plano: marcar status final e desvios, se houver, ao concluir.

### Não alterar

- `DESIGN.md`, `PRODUCT.md`, `AGENTS.md`.
- `docs/adr/0001`–`0008` (preservar histórico).
- `migrations/**`.
- `docs/architecture/supabase.md` e `docs/architecture/listings.md` (sem mudança de schema/policy; só tocar se a revisão detectar drift real).

---

## 10. Desvios de implementação

1. **`export const runtime = "nodejs"` removido das três rotas.** O plano
   (A1/3.3) pedia o export explícito, mas Next.js 16.4.6 com
   `cacheComponents: true` falha o build com
   `Route segment config "runtime" is not compatible with nextConfig.cacheComponents`.
   Route Handlers já rodam no runtime Node.js por padrão; nenhum runtime Edge
   foi introduzido e o comportamento não muda. Nenhuma alteração em
   `next.config.ts`.
2. **Novo `code` interno `signature_mismatch` (HTTP 400).** O contrato HTTP
   exige 400 para assinatura divergente, mas o mapa de códigos do plano só
   tinha `unsupported_type` → 415. Para não devolver 415 em um caso que o plano
   pede 400, a divergência declarado × real virou um código interno próprio,
   mantendo a mesma mensagem de `unsupportedType` do fluxo. `code` é interno
   (A3) e não vai para a UI; o teste do validador para esse caso passou a
   assertar `signature_mismatch` em vez de `unsupported_type`.

## Apêndice — Decisões fechadas (resumo para o DEV)

1. **Transporte:** 3 Route Handlers `POST` em `src/app/api/uploads/*`, runtime Node, JSON, sem Server Action.
2. **Sessão:** `createClient()` server + `auth.getUser()`; 401 quando ausente; 503 quando indisponível.
3. **Autorização:** RLS continua a fronteira; chat checa participação **antes** do write; nunca service role.
4. **Path:** sempre derivado do uid do servidor; chat inclui `conversationId` validado; nenhum campo de path/userId do cliente é usado.
5. **Parser:** próprio, header-only, fail-closed; sem nova dependência; se inviável, parar e pedir aprovação.
6. **Dimensões:** 1×1 mínimo; listing/chat 16.384 e 200 MP; avatar 12.288 e 120 MP.
7. **Extensão:** canônica `jpg|png|webp`; `image/jpg` canonicaliza para `image/jpeg`; nome do arquivo ignorado.
8. **Mensagens:** reutilizar as existentes; exatamente uma nova por fluxo para “imagem ilegível”.
9. **Defesa em profundidade:** `storage.info`/validações pós-upload permanecem; policies e buckets não mudam.
10. **Cleanup:** preservar o comportamento atual; nenhuma compensação nova; limitação de avatar documentada.
11. **Rollout:** não desativar upload direto ao Storage nesta issue; documentar a dívida e a issue futura.
12. **Logs:** sanitizados, sem nome/path/uid/bytes; apenas `flow`, `code`, `byteLength`.
