# PRM Service API

Node 24+, только встроенные модули: `node:sqlite`, `node:crypto`, `node:http`, `node:fs`, `node:path`.
Сторонних зависимостей нет. TypeScript компилируется `tsc` из корня проекта.

## Запуск

```bash
npm run build     # node ../node_modules/typescript/bin/tsc -p tsconfig.json → dist/
npm test          # node --test (поднимает dist/index.js на свободном порту)
npm start         # node dist/index.js
```

Переменные окружения:

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `PORT` | 8080 | порт |
| `HOST` | 127.0.0.1 | интерфейс |
| `DB_FILE` | ./data/prm.db | файл SQLite |
| `COOKIE_SECURE` | — | `1` = флаг Secure у cookie (за HTTPS) |

## systemd

`/etc/systemd/system/prm-api.service`:

```ini
[Unit]
Description=PRM Service API
After=network.target

[Service]
WorkingDirectory=/opt/prm-service/server
Environment=PORT=8080
Environment=HOST=127.0.0.1
Environment=DB_FILE=/var/lib/prm-service/prm.db
Environment=COOKIE_SECURE=1
ExecStart=/usr/bin/node dist/index.js
Restart=always
User=prm

[Install]
WantedBy=multi-user.target
```

```bash
sudo mkdir -p /var/lib/prm-service && sudo chown prm:prm /var/lib/prm-service
sudo systemctl daemon-reload && sudo systemctl enable --now prm-api
```

## API

| Метод | Путь | Доступ | Действие |
|---|---|---|---|
| GET | `/api/health` | public | `{ ok: true }` |
| POST | `/api/auth/register` | public | регистрация; первый — админ; 201 + user + token + cookie |
| POST | `/api/auth/login` | public | вход; 401 «Неверный логин или пароль» |
| POST | `/api/auth/logout` | user | удалить сессию; 204 |
| GET | `/api/me` | user | текущий пользователь |
| GET | `/api/me/data` | user | `{ payload, revision, updatedAt }` |
| PUT | `/api/me/data` | user | `{ payload, baseRevision? }`; конфликт → 409 |
| POST | `/api/me/post/close` | user | закрыть свой пост |
| GET | `/api/posts/today` | user | `{ entries, onDuty }` |
| POST | `/api/posts` | user | `{ post }` → `{ entry, onDuty }` |
| GET | `/api/users` | staff | `{ users }` |
| POST | `/api/users/:id/role` | admin | `{ role }` |

Пароли — scrypt (N=16384, r=8, p=1, keylen 32, salt 16). Сессии — токен 32 байта base64url,
TTL 30 дней, cookie `prm_session` (HttpOnly, SameSite=Lax) или `Authorization: Bearer`.
Тело запроса — JSON до 8 МБ (иначе 413). Ответы — `Cache-Control: no-store`.
