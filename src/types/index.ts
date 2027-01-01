export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  display?: string;
  isError?: boolean;
  images?: ImageData[];
  files?: TextAttachment[];
  timestamp: number;
}

export interface ImageData {
  name: string;
  mime: string;
  data: string; // base64
}

export interface TextAttachment {
  name: string;
  text: string;
}

export interface Conversation {
  id: string;
  title: string;
  model: string;
  visionModel: string;
  provider: string;
  createdAt: number;
  updatedAt: number;
}

export interface StreamChunk {
  content: string;
  done: boolean;
}

export interface GitHubReviewResult {
  owner: string;
  repository: string;
  branch: string;
  files: string[];
  notes: string[];
}

export interface WebsiteCheckResult {
  url: string;
  safeDisplayUrl: string;
  https: boolean;
  statusCode: number;
  missingHeaders: string[];
  headerDetails: Record<string, string>;
  redirectNote: string;
  error?: string;
}

export interface ContributionTask {
  title: string;
  description: string;
}

export interface ContributionWorkspace {
  owner: string;
  repository: string;
  branch: string;
  workspace: string;
  task: string;
  taskKey?: string;
}

export interface User {
  username: string;
  authenticated: boolean;
}

