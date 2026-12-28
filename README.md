# NetTopo

Web app for drawing network topologies. React + TypeScript + Vite frontend, plus a small Node HTTP server that serves the built app, stores projects as plain `.nettopo` files on disk, and keeps user accounts in a single JSON file (no database). Sign-in is required; all signed-in users share the same projects, and every project records who created it and who last edited it.

## Requirements

- Node.js `^20.19.0` or `>=22.12.0` (required by Vite 8)

## Local development

```bash
npm ci
npm run server   # API + project storage on http://localhost:8787
npm run dev      # Vite dev server on http://localhost:5173, proxies /api to 8787
```

`src/serverApi.ts` calls `api/projects` relative to the page. In production the Node server serves both `dist/` and `/api/projects`. In development Vite proxies `/api` to `http://127.0.0.1:8787`.

## Verify

```bash
npm test         # Vitest unit tests + node:test backend API tests
npm run build    # TypeScript check + production build to dist/
```

## Deploy on a local office server

```bash
npm ci
npm run build
npm start        # node server.mjs, listens on 0.0.0.0:8787
```

Existing deploy pipelines still work: `npm run build` produces the static `dist/` folder, which the Node server serves. `base: './'` keeps the build usable from a subpath.

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8787` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |
| `NETTOPO_DATA_DIR` | `data/projects` | Folder for saved `.nettopo` files |
| `NETTOPO_ADMIN_USER` | `admin` | Initial admin username (only used when `users.json` is empty/missing) |
| `NETTOPO_ADMIN_PASSWORD` | `admin1234` | Initial admin password (same) |

`server.mjs` loads `.env` from the project root if it exists. The repo ships a local `.env` with `NETTOPO_ADMIN_USER=admin` and `NETTOPO_ADMIN_PASSWORD=admin1234`; `.env` is git-ignored, so change the password before deploying to the office LAN. The bootstrap credentials only create the first admin in `data/users.json`; changing `.env` later does not reset an existing account.

Projects are stored as `data/projects/<slug>-<8hex>.nettopo`, users as `data/users.json` (next to the projects folder, which is `NETTOPO_DATA_DIR/../users.json`). Each project file also stores `createdBy` and `updatedBy`. `data/` is git-ignored and is not served statically; admins can inspect or clean files directly in that folder. Deleting or editing project files by hand does not require restarting the server.

### Authentication and users

- Passwords are stored as salted `scrypt` hashes, never in plaintext.
- Sessions live in server memory (7 days, `HttpOnly; SameSite=Lax` cookie `nettopo_session`). Restarting the server signs everyone out.
- Failed sign-ins are rate limited per client/username (5 failures per 5 minutes).
- Only admins see **User management** in the account menu: add users, reset passwords, switch roles (`admin`/`user`), and delete users. An admin cannot delete their own account or change their own role, and at least one admin must remain. Resetting a password or deleting a user revokes that user's sessions immediately.
- Every signed-in user can open, edit, and delete any project. The server stamps `createdBy` on create and `updatedBy` on every save; the project list shows `Created by … · Edited by …`.

### API

All `/api/projects*` routes require a signed-in session.

| Method | Path | Action |
| --- | --- | --- |
| `POST` | `/api/auth/login` | Sign in (`{ username, password }`), sets session cookie |
| `POST` | `/api/auth/logout` | Sign out and clear session |
| `GET` | `/api/auth/me` | Current signed-in user |
| `GET` | `/api/users` | List users (admin only) |
| `POST` | `/api/users` | Create user (admin only) |
| `PUT` | `/api/users/:username` | Change role and/or reset password (admin only) |
| `DELETE` | `/api/users/:username` | Delete user (admin only) |
| `GET` | `/api/projects` | List saved projects (name, size, updatedAt, createdBy, updatedBy) |
| `GET` | `/api/projects/:id` | Read one project |
| `POST` | `/api/projects` | Create a new project file (sets createdBy/updatedBy) |
| `PUT` | `/api/projects/:id` | Overwrite an existing project file (keeps createdBy, sets updatedBy) |
| `DELETE` | `/api/projects/:id` | Delete a project file |

Server-side limits: project body ≤ 5 MB, auth/user body ≤ 16 KB, `format: "nettopo"`, `version: 1`, name ≤ 200 characters, ≤ 3000 nodes, ≤ 8000 edges. Usernames are 3–32 characters (`a-z`, `0-9`, `.`, `_`, `-`); passwords are 8–200 characters. Writes are atomic (temp file + rename). Invalid files are skipped when listing. Cross-origin mutating requests are rejected.

Run the server only on a trusted office LAN or behind TLS; the session cookie is not marked `Secure` because the local server is plain HTTP.

## Notes

Only publish `dist/` for static hosting, but Save/Save As/Open from server/Delete need the Node server. The root also contains local workspace artifacts (`attachments/`, `checks/`, `inbox/`, `investigation.cany/`, `*.log`, temp `.mjs` scripts) that are not needed by the app; internal workspace artifacts are listed in `.gitignore`. `cisco-network-icons-16/` is required when building from source because `src/icons.tsx` imports its `svg/` files.
