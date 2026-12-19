# TSCloud

Nuvem local para alojar, partilhar e editar ficheiros. A base de dados é MySQL. Os ficheiros ficam numa pasta local, cifrados com AES-256-GCM. Os nomes também ficam cifrados no MySQL. A chave mestra fica fora da pasta de dados e fora da base de dados.

A interface está em português, inglês, espanhol e francês, com os mesmos modos e paletas de tema do Synapse.

## O que inclui

- Contas locais, pastas e ficheiros
- Pastas protegidas por palavra-passe
- Partilha por ligação, com leitura ou edição e palavra-passe opcional
- Edição de texto, Markdown e CSV no browser
- Edição de DOCX, XLSX e PPTX com ONLYOFFICE
- Cliente de sincronização para Windows e Linux

No computador, a pasta sincronizada fica em claro. A cifra aplica-se ao disco do servidor.

## Correr com Docker

```bash
node scripts/prepare-env.mjs
docker compose up --build
```

`prepare-env.mjs` cria um ficheiro `.env` com palavras-passe geradas. Não o partilhe nem o envie para o repositório.

Abra `http://127.0.0.1:43127` e crie a primeira conta.

O ONLYOFFICE fica em `http://127.0.0.1:8088`. Na primeira vez o contentor pode demorar alguns minutos a ficar pronto.

## Correr sem Docker

É preciso MySQL 8, Node.js 22 e, para editar documentos Office, um ONLYOFFICE Document Server.

```bash
node scripts/prepare-env.mjs
```

```sql
CREATE DATABASE tscloud CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'tscloud'@'localhost' IDENTIFIED BY 'a-palavra-passe-do-ficheiro-env';
GRANT ALL PRIVILEGES ON tscloud.* TO 'tscloud'@'localhost';
```

Use em SQL a mesma `DB_PASSWORD` que ficou no `.env`.

```bash
npm install
npm run dev -- -H 127.0.0.1 -p 43127
```

O Next.js lê o `.env`. Variáveis úteis: `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DATA_DIR`, `MASTER_KEY_PATH`, `ONLYOFFICE_URL`, `ONLYOFFICE_JWT_SECRET`, `APP_INTERNAL_URL`. `DB_PASSWORD` e `ONLYOFFICE_JWT_SECRET` são obrigatórias. Cada envio fica limitado a 100 MiB.

Se o ONLYOFFICE correr em Docker e a aplicação no anfitrião, use `APP_INTERNAL_URL=http://host.docker.internal:43127`.

## Sincronização

O cliente usa Node.js e funciona no Windows e no Linux:

```bash
node desktop/client.mjs
```

Indique o endereço do servidor, a conta e a pasta local. O cliente volta a sincronizar de poucos em poucos segundos. Se o mesmo ficheiro mudou no servidor e no computador, ficam as duas versões.

## Cópia de segurança

Copie em conjunto:

- a base de dados MySQL
- a pasta de dados (`data/files` ou o volume `cloud-data`)
- a chave mestra (`keys/master.key` ou o volume `cloud-keys`)

Sem a chave mestra, os ficheiros não podem ser recuperados. Quem tiver as três peças consegue decifrar o conteúdo.

## Limites desta versão

Não há lixo, quotas, correio nem aplicação móvel. A palavra-passe de uma pasta controla o acesso na aplicação. Enquanto um documento Office está aberto, o ONLYOFFICE mantém uma cópia temporária; ao gravar, o ficheiro volta a ser cifrado.
