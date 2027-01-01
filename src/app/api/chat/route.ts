import { NextRequest, NextResponse } from 'next/server';
import { streamChatWithFallback } from '@/lib/providers';
import { getKnowledgeContext } from '@/lib/rag';
import { checkHeaders } from '@/lib/url-validator';
import { fetchGitHubRepository } from '@/lib/github';
import { verifyAuth } from '@/lib/auth';
import { sanitizeModelId } from '@/lib/model-policy';
import { capText } from '@/lib/context-budget';

export const runtime = 'nodejs';
export const maxDuration = 60;

const SYSTEM_PROMPT = `You are Buddy, a friendly and intelligent cybersecurity assistant.

Guidelines:
1. Respond naturally to casual greetings (like "hi", "hello", "how are you") without unnecessarily spewing random security facts. Be helpful, concise, and friendly.
2. When asked a direct question or requested to perform a task (e.g., security analysis, code review, GitHub repo audit, website check), provide targeted, accurate, and practical information.
3. Use Markdown formatting for readability.
4. If knowledge base context is present, cite the relevant OWASP cheat sheet source when applicable.`;

function inferWebsiteHeaderTarget(messages: Array<{ role: string; content?: unknown }>): string | null {
  const latestUserMessage = [...messages].reverse().find((message) => message.role === 'user');
  if (typeof latestUserMessage?.content !== 'string') return null;

  const content = latestUserMessage.content;
  const requestsHeaderCheck =
    /\b(?:check|inspect|analy[sz]e|audit|review|test)\b[\s\S]{0,100}\b(?:security\s+)?headers?\b/i.test(content);
  if (!requestsHeaderCheck) return null;

  const target = content.match(
    /(?:https?:\/\/)?(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d{1,5})?(?:\/[^\s]*)?/i
  )?.[0]?.replace(/[),.!?;]+$/, '');
  if (!target) return null;

  return /^https?:\/\//i.test(target) ? target : `https://${target}`;
}

export async function POST(request: NextRequest) {
  try {
    // Verify authentication
    const auth = await verifyAuth(request);
    if (!auth.authenticated) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { messages, model, visionModel, useKnowledgeBase, githubUrl, websiteUrl } = body;
    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: 'At least one message is required' }, { status: 400 });
    }
    const headerCheckUrl = websiteUrl || inferWebsiteHeaderTarget(messages);

    // Validate model - use requested model or default
    const chatModel = sanitizeModelId(model);
    const chosenVisionModel = sanitizeModelId(visionModel, undefined, { vision: true });

    // Build context from tools
    let context = '';
    const toolResults: string[] = [];

    // Knowledge base RAG
    if (useKnowledgeBase && messages.length > 0) {
      const lastUserMessage = messages.filter((m: any) => m.role === 'user').pop();
      if (lastUserMessage) {
        const kbContext = getKnowledgeContext(lastUserMessage.content);
        if (kbContext) {
          context += `\n\n--- KNOWLEDGE BASE CONTEXT ---\n${capText(kbContext, 5000)}`;
        }
      }
    }

    // GitHub repository review
    if (githubUrl) {
      try {
        const result = await fetchGitHubRepository(githubUrl);
        let githubContext = `\n\n--- GITHUB REPOSITORY: ${result.owner}/${result.repository} (${result.branch}) ---\n`;
        githubContext += result.notes.join('\n');
        githubContext += '\n\nFiles:\n' + result.files.join('\n');
        context += capText(githubContext, 18000);
        toolResults.push(`Reviewed ${result.files.length} ${result.files.length === 1 ? 'file' : 'files'} from ${result.owner}/${result.repository}`);
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'Unknown error';
        context += `\n\n--- GITHUB REPOSITORY ---\nThe repository could not be read: ${reason}. Tell the user; do not invent findings.`;
        toolResults.push(`GitHub review failed: ${reason}`);
      }
    }

    // Website security check
    if (headerCheckUrl) {
      try {
        const result = await checkHeaders(headerCheckUrl);
        let websiteContext = `\n\n--- WEBSITE SECURITY CHECK: ${result.safeDisplayUrl} ---\n`;
        websiteContext += `HTTPS: ${result.https}\n`;
        websiteContext += `Status: ${result.statusCode}\n`;
        if (result.error) {
          websiteContext += `Error: ${result.error}\n`;
        } else {
          websiteContext += `Missing headers: ${result.missingHeaders.join(', ') || 'none'}\n`;
          websiteContext += `Details: ${JSON.stringify(result.headerDetails, null, 2)}\n`;
          if (result.redirectNote) websiteContext += result.redirectNote;
        }
        context += capText(websiteContext, 4000);
        toolResults.push(
          result.error
            ? `Website check failed: ${result.error}`
            : `Checked security headers for ${result.safeDisplayUrl}`
        );
      } catch (error) {
        toolResults.push(`Website check failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }

    // Only the newest message keeps its images (see budgetMessages), so only it
    // decides whether a vision model is needed.
    const hasImages = (messages[messages.length - 1].images?.length ?? 0) > 0;
    const formattedMessages: any[] = [
      { role: 'system', content: SYSTEM_PROMPT + capText(context, 24000) },
    ];

    for (const m of messages) {
      // Attached files travel separately so their text can't trigger a header check.
      const text = [m.content, ...(Array.isArray(m.files) ? m.files : []).map(
        (f: { name: string; text: string }) => `--- Attached file: ${f.name} ---\n${f.text}`
      )].filter(Boolean).join('\n\n');
      if (m.images && m.images.length > 0) {
        const contentParts: any[] = [{ type: 'text', text: text || 'Attached images:' }];
        for (const img of m.images) {
          contentParts.push({
            type: 'image_url',
            image_url: {
              url: `data:${img.mime};base64,${img.data}`,
            },
          });
        }
        formattedMessages.push({ role: m.role, content: contentParts });
      } else {
        formattedMessages.push({ role: m.role, content: text });
      }
    }

    const finalModel = hasImages ? chosenVisionModel : chatModel;

    // Stream response using multi-provider with fallback
    const encoder = new TextEncoder();
    const readable = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of streamChatWithFallback(formattedMessages, finalModel, {
            temperature: 0.2,
            requiresVision: hasImages,
          })) {
            if (chunk.error) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: chunk.error })}\n\n`));
              controller.close();
              return;
            }
            if (chunk.content) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ content: chunk.content })}\n\n`));
            }
            if (chunk.done) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, toolResults, meta: chunk.meta })}\n\n`));
              controller.close();
              return;
            }
          }
        } catch (error) {
          console.error('Chat streaming error:', error);
          controller.error(error);
        }
      },
    });

    return new NextResponse(readable, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    });
  } catch (error) {
    console.error('Chat API error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
