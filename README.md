# Buddy

**Buddy is a local-first cybersecurity chat sidekick** built with Next.js and TypeScript. Ask secure-coding questions, review code and documents, inspect images, or request a read-only sample review of a public GitHub repository.

*Note: The original Streamlit implementation is legacy and no longer maintained.*

## What Buddy can do

- **Chat**: Persistent conversations.
- **Code Review**: Analyze code or attached files for security issues.
- **Image Review**: Analyze images using a detected vision model.
- **Documents**: Process text from various file formats.
- **GitHub**: Read-only repository reviews.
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

## Deployment

Buddy is designed for deployment on Vercel.

## Troubleshooting

If you encounter issues, check your configuration, ensure environment variables are correctly set, and verify your model provider is accessible.

## Development

Run linting and build checks:

```bash
npm run lint
npm run build
```
