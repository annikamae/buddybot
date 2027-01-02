// Simplified RAG using keyword search over knowledge_base files
// In production, consider Vercel KV, Upstash Vector, or Pinecone for true vector search

import fs from 'fs';
import path from 'path';

interface KnowledgeChunk {
  source: string;
  content: string;
}

let knowledgeCache: KnowledgeChunk[] | null = null;

function loadKnowledgeBase(): KnowledgeChunk[] {
  if (knowledgeCache) return knowledgeCache;

  const knowledgeDir = path.join(process.cwd(), 'knowledge_base');
  const chunks: KnowledgeChunk[] = [];

  if (!fs.existsSync(knowledgeDir)) {
    console.warn('knowledge_base directory not found');
    knowledgeCache = chunks;
    return chunks;
  }

  const files = fs
    .readdirSync(knowledgeDir)
    .filter((f) => f.endsWith('.md') || f.endsWith('.txt'));

  for (const file of files) {
    const filePath = path.join(knowledgeDir, file);
    const content = fs.readFileSync(filePath, 'utf-8');

    // Split by headers for better chunking
    const sections = content.split(/^#{1,3}\s+/m);
    for (const section of sections) {
      const trimmed = section.trim();
      if (trimmed.length > 100) {
        chunks.push({
          source: file.replace(/\.(md|txt)$/, ''),
          content: trimmed,
        });
      }
    }
  }

  knowledgeCache = chunks;
  return chunks;
}

// Words that appear in every document; matching on them buries the real topic.
const STOP_WORDS = new Set(
  ('the and for are was were you your how what when where why who which can could should would will ' +
    'this that these those with from have has had not but about into does did tell give make please ' +
    'hello hey thanks thank use using any all some there their them they our out its it\'s').split(' ')
);

function scoreChunk(chunk: KnowledgeChunk, query: string): number {
  const queryTerms = query
    .toLowerCase()
    .split(/[^a-z0-9_.+#'-]+/)
    .map((t) => t.replace(/^[.'-]+|[.'-]+$/g, ''))
    .filter((t) => t.length > 2 && !STOP_WORDS.has(t));
  const contentLower = chunk.content.toLowerCase();
  let score = 0;

  for (const term of queryTerms) {
    // Count occurrences
    const matches = contentLower.split(term).length - 1;
    score += matches * 2;

    // Bonus for term in source filename
    if (chunk.source.toLowerCase().includes(term)) {
      score += 5;
    }
  }

  return score;
}

export function searchKnowledgeBase(query: string, topK = 5): KnowledgeChunk[] {
  const chunks = loadKnowledgeBase();
  if (chunks.length === 0) return [];

  const scored = chunks
    .map((chunk) => ({ chunk, score: scoreChunk(chunk, query) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map((item) => item.chunk);

  return scored;
}

export function getKnowledgeContext(query: string): string {
  const results = searchKnowledgeBase(query);
  if (results.length === 0) return '';

  return results
    .map((r) => `[Source: ${r.source}]\n${r.content}`)
    .join('\n\n---\n\n');
}