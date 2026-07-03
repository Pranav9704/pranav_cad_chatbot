import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { GoogleGenAI } from "@google/genai";
import { retrieve, hasIndex } from "./rag.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

if (!process.env.GEMINI_API_KEY) {
  console.error("Missing GEMINI_API_KEY. Copy .env.example to .env and fill it in.");
  process.exit(1);
}

const CHAT_MODEL = process.env.CHAT_MODEL || "gemini-2.5-flash";
const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || "gemini-embedding-2";
const TOP_K = Number(process.env.RETRIEVAL_TOP_K || 5);
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const SYSTEM_PROMPT = `You are the support assistant embedded on the JSCAD website (openjscad.xyz).
JSCAD is an open-source JavaScript library/toolset for writing parametric 2D and 3D CAD designs as code.
Answer questions about JSCAD's API, syntax, tutorials, and usage.
Ground your answers in the provided documentation context below whenever it's relevant.
If the context doesn't cover the question, say so plainly instead of guessing, and suggest checking the official docs or the JSCAD community.
Keep answers concise and include short code examples when helpful.`;

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(
  cors({
    origin: ALLOWED_ORIGINS.length ? ALLOWED_ORIGINS : true,
  })
);
app.use(
  "/api/chat",
  rateLimit({
    windowMs: 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests, please slow down." },
  })
);

app.use("/widget", express.static(path.join(__dirname, "..", "widget")));
app.use("/", express.static(path.join(__dirname, "..", "public")));

app.get("/api/health", async (_req, res) => {
  res.json({ ok: true, indexed: await hasIndex() });
});

app.post("/api/chat", async (req, res) => {
  try {
    const { messages } = req.body;
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: "messages array is required" });
    }

    const lastUserMessage = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUserMessage?.content) {
      return res.status(400).json({ error: "no user message found" });
    }

    let contextBlock = "";
    if (await hasIndex()) {
      const queryEmbedding = (
        await ai.models.embedContent({ model: EMBEDDING_MODEL, contents: lastUserMessage.content })
      ).embeddings[0].values;

      const matches = await retrieve(queryEmbedding, TOP_K);
      if (matches.length > 0) {
        contextBlock =
          "\n\nRelevant JSCAD documentation excerpts:\n" +
          matches.map((m, i) => `[${i + 1}] (${m.url})\n${m.text}`).join("\n\n");
      }
    }

    const contents = messages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

    const response = await ai.models.generateContent({
      model: CHAT_MODEL,
      contents,
      config: {
        systemInstruction: SYSTEM_PROMPT + contextBlock,
      },
    });

    res.json({ reply: response.text });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Something went wrong generating a reply." });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`jscad-chatbot server listening on http://localhost:${PORT}`);
});
