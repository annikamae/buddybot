import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Buddy — Security Assistant',
  description: 'Your cybersecurity AI assistant for code review, vulnerability analysis, and security best practices',
  viewport: 'width=device-width, initial-scale=1',
  themeColor: '#0a0a0f',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <meta name="color-scheme" content="dark" />
      </head>
      <body className="min-h-screen bg-gray-950 text-gray-100 antialiased">
        {children}
      </body>
    </html>
  );
}