// Crawls the JSCAD docs site, chunks the text, embeds each chunk with Gemini,
// and writes the result to data/embeddings.json for the server to search at query time.
import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as cheerio from "cheerio";
import { GoogleGenAI } from "@google/genai";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const START_URL = process.env.CRAWL_START_URL || "https://openjscad.xyz/docs/index.html";
const MAX_PAGES = Number(process.env.CRAWL_MAX_PAGES || 150);
const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || "gemini-embedding-2";
const OUTPUT_FILE = path.join(__dirname, "..", "data", "embeddings.json");

if (!process.env.GEMINI_API_KEY) {
  console.error("Missing GEMINI_API_KEY. Copy .env.example to .env and fill it in.");
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

function sameSite(url, base) {
  try {
    const u = new URL(url, base);
    const b = new URL(base);
    return u.origin === b.origin && u.pathname.startsWith("/docs/");
  } catch {
    return false;
  }
}

function normalize(url) {
  const u = new URL(url);
  u.hash = "";
  return u.toString();
}

async function fetchPage(url) {
  const res = await fetch(url, { headers: { "User-Agent": "jscad-chatbot-ingest/1.0" } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

function extractContent(html, url) {
  const $ = cheerio.load(html);

  // Collect links from the *unmodified* DOM first — JSDoc-style sites (like JSCAD's docs)
  // put their full page index inside <nav>, which would otherwise get stripped below.
  const links = [];
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href");
    if (!href || href.startsWith("#") || href.startsWith("mailto:")) return;
    try {
      const abs = normalize(new URL(href, url).toString());
      if (sameSite(abs, START_URL)) links.push(abs);
    } catch {
      // ignore malformed links
    }
  });

  $("script, style, nav, footer, header, .navbar, .footer").remove();

  const title = $("title").first().text().trim() || url;
  const main = $("main, #main, .main, article, body").first();
  const text = main
    .text()
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");

  return { title, text, links };
}

// Greedily groups paragraphs into ~1200 char chunks so each chunk stays
// small enough for a single embedding call while preserving local context.
function chunkText(text, { maxChars = 1200 } = {}) {
  const paragraphs = text.split("\n").filter((p) => p.trim().length > 0);
  const chunks = [];
  let current = "";

  for (const para of paragraphs) {
    if ((current + "\n" + para).length > maxChars && current.length > 0) {
      chunks.push(current.trim());
      current = para;
    } else {
      current = current ? `${current}\n${para}` : para;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.filter((c) => c.length > 40); // drop near-empty fragments
}

async function embed(text) {
  const response = await ai.models.embedContent({
    model: EMBEDDING_MODEL,
    contents: text,
  });
  return response.embeddings[0].values;
}

async function crawl() {
  const visited = new Set();
  const queue = [normalize(START_URL)];
  const pages = [];

  while (queue.length && visited.size < MAX_PAGES) {
    const url = queue.shift();
    if (visited.has(url)) continue;
    visited.add(url);

    try {
      const html = await fetchPage(url);
      const { title, text, links } = extractContent(html, url);
      if (text.length > 100) pages.push({ url, title, text });
      for (const link of links) {
        if (!visited.has(link)) queue.push(link);
      }
      console.log(`fetched (${visited.size}/${MAX_PAGES}): ${url}`);
    } catch (err) {
      console.warn(`skip ${url}: ${err.message}`);
    }
  }

  return pages;
}

async function main() {
  console.log(`Crawling from ${START_URL} (max ${MAX_PAGES} pages)...`);
  const pages = await crawl();
  console.log(`Fetched ${pages.length} pages. Chunking + embedding...`);

  const records = [];
  for (const page of pages) {
    const chunks = chunkText(page.text);
    for (const [i, chunk] of chunks.entries()) {
      // Small delay avoids tripping embedding-API rate limits on large sites.
      await new Promise((r) => setTimeout(r, 50));
      const values = await embed(chunk);
      records.push({
        id: `${page.url}#${i}`,
        url: page.url,
        title: page.title,
        text: chunk,
        embedding: values,
      });
      process.stdout.write(`\rEmbedded ${records.length} chunks`);
    }
  }
  console.log(`\nDone. Writing ${records.length} chunks to ${OUTPUT_FILE}`);

  await fs.mkdir(path.dirname(OUTPUT_FILE), { recursive: true });
  await fs.writeFile(OUTPUT_FILE, JSON.stringify({ model: EMBEDDING_MODEL, records }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
