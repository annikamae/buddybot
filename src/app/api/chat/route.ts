import { NextRequest, NextResponse } from 'next/server';
import { streamChatWithFallback } from '@/lib/providers';
import { getKnowledgeContext } from '@/lib/rag';
import { checkHeaders } from '@/lib/url-validator';
import { fetchGitHubRepository } from '@/lib/github';
import { verifyAuth } from '@/lib/auth';

export const runtime = 'nodejs';
export const maxDuration = 60;

const SYSTEM_PROMPT = `You are Buddy, a cybersecurity and security-focused AI assistant. You help users with:

1. **Security questions** - Answer questions about vulnerabilities, secure coding, threat modeling, etc.
2. **Code review** - Review code for security issues
3. **Website security checks** - Analyze HTTP security headers
4. **GitHub repository review** - Review public repos for security concerns
5. **Knowledge base** - Reference OWASP cheat sheets and security best practices
6. **Contribution patches** - Generate patches for security improvements

You have access to tools for website security header checks, GitHub repository analysis, and a knowledge base of 24 OWASP cheat sheets.

Be concise, practical, and security-focused. Use markdown for formatting. When referencing knowledge base content, cite the source cheat sheet.`;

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
    const headerCheckUrl = websiteUrl || inferWebsiteHeaderTarget(messages);

    // Validate model - use requested model or default
    const chatModel = model || 'llama-3.3-70b-versatile';
    const chosenVisionModel = visionModel || 'llama-3.2-11b-vision-preview';

    // Build context from tools
    let context = '';
    const toolResults: string[] = [];

    // Knowledge base RAG
    if (useKnowledgeBase && messages.length > 0) {
      const lastUserMessage = messages.filter((m: any) => m.role === 'user').pop();
      if (lastUserMessage) {
        const kbContext = getKnowledgeContext(lastUserMessage.content);
        if (kbContext) {
          context += `\n\n--- KNOWLEDGE BASE CONTEXT ---\n${kbContext}`;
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
        context += githubContext;
        toolResults.push(`Reviewed ${result.files.length} files from ${result.owner}/${result.repository}`);
      } catch (error) {
        toolResults.push(`GitHub review failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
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
        context += websiteContext;
        toolResults.push(`Checked security headers for ${result.safeDisplayUrl}`);
      } catch (error) {
        toolResults.push(`Website check failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }

    // Determine if any user message has images
    let hasImages = false;
    const formattedMessages: any[] = [
      { role: 'system', content: SYSTEM_PROMPT + context },
    ];

    for (const m of messages) {
      if (m.images && m.images.length > 0) {
        hasImages = true;
        const contentParts: any[] = [{ type: 'text', text: m.content || 'Attached images:' }];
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
        formattedMessages.push({ role: m.role, content: m.content });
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
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, toolResults })}\n\n`));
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