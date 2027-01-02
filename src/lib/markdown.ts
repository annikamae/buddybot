import { marked } from 'marked';

// Replies can quote untrusted repositories. Anything that loads a remote file
// (images, video, backgrounds…) would leak chat data through its URL, so only
// the tags and attributes Markdown itself produces are kept.
export const SANITIZE_OPTIONS = {
  ALLOWED_TAGS: [
    'a', 'b', 'blockquote', 'br', 'code', 'del', 'div', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i',
    'input', 'kbd', 'li', 'ol', 'p', 'pre', 's', 'span', 'strong', 'sub', 'sup',
    'table', 'tbody', 'td', 'th', 'thead', 'tr', 'ul',
  ],
  // type, checked and disabled are for task-list checkboxes.
  ALLOWED_ATTR: ['href', 'title', 'align', 'start', 'type', 'checked', 'disabled', 'target', 'rel'],
  ALLOW_DATA_ATTR: false,
};

export function markdownToHtml(content: string): string {
  return marked.parse(content, { gfm: true, breaks: true, async: false }) as string;
}
