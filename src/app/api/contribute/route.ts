import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth';
import { proposeChange, publishChange } from '@/lib/contributor';
import { ContributorError } from '@/lib/edits';
import { getAppStatus, isGitHubAppConfigured } from '@/lib/github-app';
import { sanitizeModelId } from '@/lib/model-policy';

export const runtime = 'nodejs';
export const maxDuration = 60;

async function handle(request: NextRequest, work: () => Promise<unknown>) {
  const auth = await verifyAuth(request);
  if (!auth.authenticated) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    return NextResponse.json(await work());
  } catch (error) {
    if (error instanceof ContributorError) return NextResponse.json({ error: error.message }, { status: 422 });
    console.error('Contribute API error:', error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  return handle(request, async () =>
    isGitHubAppConfigured() ? { configured: true, ...(await getAppStatus()) } : { configured: false }
  );
}

export async function POST(request: NextRequest) {
  return handle(request, async () => {
    const body = await request.json().catch(() => null);
    if (body?.action === 'propose') return proposeChange(body.repo, body.task, sanitizeModelId(body.model));
    if (body?.action === 'publish') return publishChange(body);
    throw new ContributorError('Unknown action.');
  });
}
