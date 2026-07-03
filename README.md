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

Any Node host works (Render, Fly.io, Railway, a VPS, etc.). Steps are the same everywhere:

1. Push this project to its own git repo.
2. On your host: set `GEMINI_API_KEY` and `ALLOWED_ORIGINS` (your website's real origin,
   e.g. `https://yourdomain.com`) as environment variables.
3. Build command: `npm install`. Start command: `npm start`.
4. Run `npm run ingest` once against production (or commit `data/embeddings.json` if you're
   comfortable checking in the generated index — it's gitignored by default).
5. Point the widget's `data-api-url` on your site at the deployed backend's `/api/chat`.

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
