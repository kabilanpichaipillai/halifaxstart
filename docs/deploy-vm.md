# Deploying HfxStart on the course VM

Step-by-step runbook for `csci5308-vm2.research.cs.dal.ca`. Run the commands in order on the VM;
each step says what you should see. Everything needs the Dal network (on campus or the Dal VPN).

**What runs on the VM:** `docker-compose.vm.yml` builds two containers (`api`: FastAPI, `web`:
the React build served by nginx, which proxies `/api` to the API) plus an optional mail catcher.
There is no database container: the API uses the course MariaDB server `db-5308.cs.dal.ca`.

**Database for the demo:** DEVINT (`CSCI5308_2_DEVINT`). Move to PRODUCTION after the demo by
changing `DATABASE_URL` (step 3) and redeploying.

**Never** put the database password, `SECRET_KEY` or a GitLab token in the repo, an issue or a
chat. They only go in the VM's `.env` file.

## 1. Connect and check the VM

```bash
ssh student@csci5308-vm2.research.cs.dal.ca
docker --version
docker compose version          # Compose v2; if this fails, try: docker-compose --version
docker ps                       # "permission denied"? prefix every docker command with sudo
sudo ss -ltnp | grep -E ':(80|8025) ' || echo "ports 80 and 8025 are free"
curl -sI https://git.cs.dal.ca | head -1     # expect HTTP/2 200 (or 302): the VM can reach GitLab
```

If `ssh` times out, the VM is down or SSH is only open from campus: try on campus or ask course
staff. If Docker is missing, ask course staff to install Docker Engine with the Compose plugin.

## 2. Get the release

The repo is private. Create a token once: GitLab → your avatar → **Preferences → Access tokens**
→ name `vm-deploy`, scope **read_repository**, expiry after the course. When `git` asks for a
password, paste the token (your GitLab username as the user name).

```bash
cd ~
git clone https://git.cs.dal.ca/courses/2026-fall/csci-5308/group02.git
cd group02
git fetch --tags
git switch --detach v0.2.0      # deploy tagged releases only
git log --oneline -1            # shows the release merge on main
```

## 3. Create the `.env` file

```bash
cp .env.example .env
python3 -c "import secrets; print(secrets.token_urlsafe(48))"   # copy this value for SECRET_KEY
nano .env
```

Replace the contents of `.env` with the block below and fill in the two `<...>` values:

```bash
ENVIRONMENT=production
DATABASE_URL=mysql+aiomysql://CSCI5308_2_DEVINT_USER:<db password>@db-5308.cs.dal.ca:3306/CSCI5308_2_DEVINT?charset=utf8mb4
SECRET_KEY=<the value printed above>
FRONTEND_URL=http://csci5308-vm2.research.cs.dal.ca
CORS_ORIGINS=["http://csci5308-vm2.research.cs.dal.ca"]
COOKIE_SECURE=false
WEB_HOST_PORT=80
SEED_ON_START=true
VITE_USE_MOCK_API=false

# Demo mail catcher: activation and reset emails go to http://csci5308-vm2.research.cs.dal.ca:8025
SMTP_HOST=mailpit
SMTP_PORT=1025
SMTP_STARTTLS=false
```

- If the database password contains `@ : / ? # %` or spaces, URL-encode it inside
  `DATABASE_URL` (e.g. `@` → `%40`, `#` → `%23`):
  `python3 -c "import urllib.parse; print(urllib.parse.quote(input(), safe=''))"`.
- Save with Ctrl+O, Enter, Ctrl+X, then lock the file down: `chmod 600 .env`.
- Leave the Google variables unset: Google sign-in needs HTTPS (README, "Google sign-in in
  production"); email sign-in works without it.

## 4. Build and start

```bash
docker compose -f docker-compose.vm.yml --profile mail-catcher up -d --build
docker compose -f docker-compose.vm.yml logs -f api
```

The first build takes a few minutes. In the `api` log you should see the migrations
(`Running upgrade ... -> ...`), the seed counts (`schools: 5 rows`, `tasks: 19 rows`, ...), then
`Uvicorn running on http://0.0.0.0:8000`. Press Ctrl+C to stop following the log (the containers
keep running). `docker compose -f docker-compose.vm.yml ps` should show `api` as `healthy` and
`web`, `scheduler` and `mailpit` as `running`. `scheduler` sends the deadline reminder emails (#60)
every day at 08:00 Halifax time (`REMINDER_HOUR` in `.env`), and on Mondays the weekly summary
(#187) in the same run.

### Optional: AI answers on the Ask page (#47)

The VM calls a free [OpenRouter](https://openrouter.ai) model over HTTPS, so it needs outbound
internet access but no extra RAM or disk. Add to the root `.env` on the VM (never commit it):

```bash
OPENROUTER_API_KEY=sk-or-...        # from https://openrouter.ai/settings/keys
ASSISTANT_MODEL=<model-id>:free     # a current free model from https://openrouter.ai/models?max_price=0
```

then restart with the usual `up -d --build` command. Without both lines, Ask answers come from the
checklist by keyword.

## 5. Smoke test

```bash
curl -s http://localhost/api/v1/health      # {"status":"ok","version":"0.2.0"}
curl -s http://localhost/api/v1/schools     # the five schools
```

Then in a browser on the Dal network:

1. Open `http://csci5308-vm2.research.cs.dal.ca` and sign up with a test email.
2. Open the inbox at `http://csci5308-vm2.research.cs.dal.ca:8025` and click the activation link.
3. Answer the five onboarding questions (try Saint Mary's + international).
4. The checklist appears: the bus pass is there, SIN is in Do now, and Bank account is locked
   until SIN is done. Open a task, tick a document, mark SIN done, and the bank account unlocks.
5. The Emergency icon (header) opens the emergency numbers.
6. Add a personal task due 7 days from today, then run
   `docker compose -f docker-compose.vm.yml exec scheduler python -m app.jobs.reminders`: a
   "... is due in 7 days" reminder for it arrives in the Mailpit inbox. On a Monday the same
   command also sends "Your week: N tasks left" to students who joined at least 2 days ago.

## Updating to a new release

```bash
cd ~/group02
git fetch --tags
git switch --detach v0.2.1      # the new tag
docker compose -f docker-compose.vm.yml --profile mail-catcher up -d --build
```

Migrations run automatically on start. To go back, switch to the previous tag and run the same
`up -d --build` (migrations only go forward, so roll back the database separately if a release
added tables you need to remove).

## Stopping

```bash
docker compose -f docker-compose.vm.yml --profile mail-catcher down    # keeps the database data
```

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| `api` keeps restarting; log says `SECRET_KEY must be set outside local development` | `SECRET_KEY` missing from `.env`, or `ENVIRONMENT` isn't `production` |
| `Access denied for user` / `Can't connect to MySQL server` | Wrong password (URL-encode special characters), wrong database name, or the VM can't reach `db-5308.cs.dal.ca:3306` (check with `nc -zv db-5308.cs.dal.ca 3306`) |
| Migration error about a table that already exists | DEVINT already has that table from someone's local run. Check `docker compose -f docker-compose.vm.yml run --rm api alembic current`, then tell the team before changing anything in the shared database |
| `Bind for 0.0.0.0:80 failed: port is already allocated` | Something else uses port 80 (`sudo ss -ltnp \| grep ':80 '`). Stop it, or set `WEB_HOST_PORT=8080` and open `:8080` |
| The site loads but every screen says "Something went wrong" | The API isn't healthy: `docker compose -f docker-compose.vm.yml logs api` |
| No activation email in Mailpit | `.env` lacks the three `SMTP_` lines, or the stack was started without `--profile mail-catcher` |
| Ask answers quote the checklist instead of sounding written by the AI | `OPENROUTER_API_KEY` or `ASSISTANT_MODEL` missing from `.env` (the `api` log says so at the first question) |
| Ask keeps saying "try again in a moment" | The free model is rate limited or down: `docker compose -f docker-compose.vm.yml logs api \| grep OpenRouter` shows the status (429 = rate limited, 404 = the model id no longer exists, 401 = bad key). Pick another `:free` model, or wait |
| `docker: permission denied` | Use `sudo docker ...`, or ask course staff to add `student` to the `docker` group |
