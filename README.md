# JSCAD Chatbot

A RAG-grounded support chatbot for the JSCAD website (openjscad.xyz), powered by Gemini.
It crawls JSCAD's docs, embeds them, and answers visitor questions using that content as
context — then ships as a single `<script>` tag you can drop into any website.

## How it works

```
Your website (widget.js) → this backend (/api/chat) → Gemini API
                                     ↑
                        data/embeddings.json (JSCAD docs, pre-indexed)
```

- `ingest/crawl.js` — crawls https://openjscad.xyz/docs, chunks the text, embeds each
  chunk with Gemini, and saves everything to `data/embeddings.json`. Run this once, and
  again whenever you want to refresh the docs index.
- `server/index.js` — Express API. On each chat message it embeds the question, finds the
  most relevant doc chunks (cosine similarity, no external vector DB needed), and asks
  Gemini to answer using those chunks as grounding.
- `widget/widget.js` — a dependency-free script that injects a floating chat bubble into
  any page it's included on, using Shadow DOM so it can't clash with the host site's CSS.

## Setup

1. **Get a Gemini API key** from [Google AI Studio](https://aistudio.google.com/).
2. Install dependencies:
   ```
   npm install
   ```
3. Configure environment:
   ```
   copy .env.example .env
   ```
   Then edit `.env` and set `GEMINI_API_KEY`. Later, set `ALLOWED_ORIGINS` to your real
   website's domain before going live.
4. **Build the docs index** (crawls openjscad.xyz/docs — takes a few minutes):
   ```
   npm run ingest
   ```
   This writes `data/embeddings.json`. Re-run it any time the docs change.
5. **Start the server**:
   ```
   npm start
   ```
6. Open http://localhost:3000/demo.html to try it locally.

## Embedding it on your actual website

Once the backend is deployed (see below), add one line before `</body>` on your site:

```html
<script src="https://YOUR-BACKEND-DOMAIN/widget/widget.js"
        data-api-url="https://YOUR-BACKEND-DOMAIN/api/chat"></script>
```

That's it — works on any site regardless of what it's built with (WordPress, static HTML,
React, whatever), since it's just a script tag.

## Deploying the backend

The repo is already git-initialized locally with an initial commit, includes a `Dockerfile`,
and `data/embeddings.json` (the pre-built JSCAD index) is committed — so no host needs to
run the ingest job or hold `GEMINI_API_KEY` at build time, only at runtime.

### Option A: Render

1. Push this repo to GitHub (`gh repo create` or create one manually on github.com, then
   `git remote add origin <url> && git push -u origin master`).
2. In the Render dashboard: New → Blueprint → connect the repo. It will pick up
   `render.yaml` automatically (Docker runtime, free plan).
3. When prompted, set the env vars marked `sync: false` in `render.yaml`:
   `GEMINI_API_KEY` (your key) and `ALLOWED_ORIGINS` (your real site's origin,
   e.g. `https://yourdomain.com`).
4. Deploy. Render gives you a `https://jscad-chatbot.onrender.com`-style URL — that's your
   `YOUR-BACKEND-DOMAIN` for the widget script tag below.

### Option B: Fly.io

1. Install the CLI and log in: `iwr https://fly.io/install.ps1 -useb | iex`, then `fly auth login`
   (opens a browser).
2. From this directory: `fly launch --no-deploy` (it will detect `fly.toml` — keep the
   existing app name or rename it).
3. Set secrets: `fly secrets set GEMINI_API_KEY=... ALLOWED_ORIGINS=https://yourdomain.com`.
4. Deploy: `fly deploy`.
5. Your backend is at `https://<app-name>.fly.dev`.

### Option C: any other Node/Docker host (Railway, a VPS, etc.)

1. Build command: `npm ci`. Start command: `npm start` (or just build/run the included
   `Dockerfile` — it's self-contained).
2. Set `GEMINI_API_KEY` and `ALLOWED_ORIGINS` as environment variables.
3. Point the widget at whatever domain the host gives you.

Either way, once deployed: hit `https://YOUR-BACKEND-DOMAIN/api/health` — it should return
`{"ok":true,"indexed":true}`. If `indexed` is `false`, `data/embeddings.json` didn't make it
into the deploy (check it wasn't excluded by the host's own ignore rules).

## Notes / things to tune

- **Rate limiting**: `/api/chat` is capped at 20 requests/min per IP by default
  (`server/index.js`) — adjust for your traffic.
- **Model choice**: `CHAT_MODEL` and `EMBEDDING_MODEL` are set in `.env`. Defaults
  (`gemini-2.5-flash`, `gemini-embedding-2`) balance cost and quality; swap in a more
  powerful model if answer quality matters more than latency/cost.
- **Retrieval size**: `RETRIEVAL_TOP_K` controls how many doc chunks get injected as
  context per question. Higher = more grounded but more tokens/cost per request.
- **Re-indexing**: JSCAD's docs will change over time; re-run `npm run ingest`
  periodically (e.g. via a scheduled job) to keep answers current.
