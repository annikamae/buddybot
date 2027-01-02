# Buddy

**Buddy is a local-first cybersecurity chat sidekick** built with Next.js and TypeScript. Ask secure-coding questions, review code and documents, inspect images, or request a read-only sample review of a public GitHub repository.

*Note: The original Streamlit implementation is legacy and no longer maintained.*

## What Buddy can do

- **Chat**: Your conversation is saved in this browser only. **New chat** or signing out clears it, and images are not kept.
- **Code Review**: Analyze code or attached files for security issues.
- **Image Review**: Analyze images using a detected vision model.
- **Attachments**: Add text or code files and up to 3 images (8MB per file, 20MB in total). Up to 12,000 characters of each text file are sent; when several files don't fit together, each is shortened and the reply says which.
- **GitHub**: Read-only sample reviews of public repositories, on any branch or folder.
- **Knowledge Base**: Retrieve relevant excerpts from local `.txt` and `.md` files.

## Getting Started

### Prerequisites

- Node.js 20+
- npm

### Installation and Run

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

Copy `.env.example` to `.env.local` and configure at least one model provider: `GROQ_API_KEY`, or both `FREELLM_BASE_URL` and `FREELLM_API_KEY`. A self-hosted FreeLLM gateway also needs provider keys of its own; without them every chat fails with "No provider key is set up".

## Design

The interface uses the same design system as [ProDo](https://github.com/annikamae/prodo.sec): navy gradient, glass panels, violet and lime accents, Manrope, and the BuddyBot robot. Colours are CSS variables in `src/app/globals.css`. Dark is the default; a light variant is available from the header.

## Deployment

Buddy is designed for deployment on Vercel.

## Troubleshooting

If you encounter issues, check your configuration, ensure environment variables are correctly set, and verify your model provider is accessible.

## Development

Run linting and build checks:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```
