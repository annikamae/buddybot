import { ImageData, TextAttachment } from '@/types';

const MAX_FILE_SIZE = 8 * 1024 * 1024; // 8MB
const MAX_TOTAL_SIZE = 20 * 1024 * 1024; // 20MB
const MAX_TEXT_CHARS = 12000;
export const MAX_IMAGES = 3;
const MAX_IMAGE_PIXELS = 4_000_000;
const MAX_IMAGE_SIDE = 8000;
// Three images at this size stay under Groq's 4MB and Vercel's 4.5MB request limits.
const MAX_ENCODED_IMAGE_CHARS = 1_200_000;

const TEXT_MIME_TYPES = [
  'text/',
  'application/json',
  'application/xml',
  'application/x-yaml',
  'application/yaml',
];

const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

const CODE_EXTENSIONS = [
  '.js', '.ts', '.jsx', '.tsx', '.py', '.java', '.cpp', '.c', '.h', '.hpp',
  '.cs', '.go', '.rs', '.rb', '.php', '.swift', '.kt', '.scala', '.r',
  '.m', '.pl', '.sh', '.bash', '.zsh', '.fish', '.ps1', '.bat', '.cmd',
  '.sql', '.html', '.htm', '.css', '.scss', '.sass', '.less', '.vue',
  '.svelte', '.json', '.yaml', '.yml', '.toml', '.ini', '.cfg', '.conf',
  '.md', '.mdx', '.txt', '.rst', '.tex', '.dockerfile', '.gitignore', '.svg', '.xml', '.csv', '.log',
];

function isTextFile(file: File): boolean {
  if (TEXT_MIME_TYPES.some((t) => file.type.startsWith(t))) return true;
  if (CODE_EXTENSIONS.some((ext) => file.name.toLowerCase().endsWith(ext))) return true;
  return false;
}

function isImageFile(file: File): boolean {
  return IMAGE_MIME_TYPES.includes(file.type);
}

async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// Limits total pixels rather than the longest side, so tall full-page
// screenshots keep a readable width.
export function fitImage(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, Math.sqrt(MAX_IMAGE_PIXELS / (width * height)), MAX_IMAGE_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

async function resizeImage(base64: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let { width, height } = fitImage(img.width, img.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not get canvas context'));
        return;
      }
      // Shrink only as far as needed for all attached images to fit in one request.
      for (;;) {
        canvas.width = width;
        canvas.height = height;
        // JPEG has no transparency; without this, see-through areas turn black.
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        for (const quality of [0.85, 0.7]) {
          const encoded = canvas.toDataURL('image/jpeg', quality);
          if (encoded.length <= MAX_ENCODED_IMAGE_CHARS) {
            resolve(encoded);
            return;
          }
        }
        width = Math.max(1, Math.round(width * 0.8));
        height = Math.max(1, Math.round(height * 0.8));
      }
    };
    img.onerror = reject;
    img.src = base64;
  });
}

export async function processUploads(files: File[], imageSlots = MAX_IMAGES): Promise<{
  files: TextAttachment[];
  images: ImageData[];
  errors: string[];
}> {
  const errors: string[] = [];
  let totalSize = 0;
  const textFiles: TextAttachment[] = [];
  const images: ImageData[] = [];

  for (const file of files) {
    if (file.size > MAX_FILE_SIZE) {
      errors.push(`${file.name}: File exceeds 8MB limit`);
      continue;
    }
    if (totalSize + file.size > MAX_TOTAL_SIZE) {
      errors.push(`${file.name}: Total upload would exceed 20MB limit`);
      continue;
    }
    totalSize += file.size;

    if (isImageFile(file)) {
      if (images.length >= imageSlots) {
        errors.push(`${file.name}: Only ${MAX_IMAGES} images can be attached`);
        continue;
      }
      try {
        const base64 = await fileToBase64(file);
        const resized = await resizeImage(base64);
        images.push({
          name: file.name,
          mime: 'image/jpeg',
          data: resized.split(',')[1] || '',
        });
      } catch {
        errors.push(`${file.name}: Failed to process image`);
      }
    } else if (isTextFile(file)) {
      try {
        const text = await file.text();
        const truncated = text.slice(0, MAX_TEXT_CHARS);
        textFiles.push({ name: file.name, text: truncated });
        if (text.length > MAX_TEXT_CHARS) {
          errors.push(`${file.name}: Only the first ${MAX_TEXT_CHARS.toLocaleString('en-US')} characters will be sent`);
        }
      } catch {
        errors.push(`${file.name}: Failed to read text file`);
      }
    } else {
      errors.push(`${file.name}: Unsupported file type (only text/code/images allowed)`);
    }
  }

  return {
    files: textFiles,
    images,
    errors,
  };
}