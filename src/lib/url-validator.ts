import { URL } from 'url';
import { SECURITY_HEADERS } from './security';

export async function validatePublicUrl(url: string): Promise<{
  requestUrl: string;
  safeDisplayUrl: string;
  addresses: string[];
  port: number;
  host: string;
}> {
  let preparedUrl: string;
  try {
    const testUrl = new URL(url);
    preparedUrl = testUrl.href;
  } catch {
    throw new Error('The URL is malformed.');
  }

  const parsed = new URL(preparedUrl);

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Use a complete http:// or https:// URL.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs containing username or password credentials are not allowed.');
  }
  if (parsed.hostname.includes('%')) {
    throw new Error('Scoped IP addresses are not allowed.');
  }

  let host: string;
  try {
    host = parsed.hostname.replace(/\.$/, '').toLowerCase();
  } catch {
    throw new Error('The URL host is invalid.');
  }

  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
    throw new Error('Local and private network hosts cannot be scanned.');
  }

  const port = parsed.port
    ? parseInt(parsed.port, 10)
    : parsed.protocol === 'https:'
      ? 443
      : 80;

  if (port !== 80 && port !== 443) {
    throw new Error('Only standard HTTP and HTTPS ports (80 and 443) are allowed.');
  }

  const addresses = await resolveToPublicIps(host);

  const safeDisplayUrl = getSafeUrlOrigin(preparedUrl);

  return {
    requestUrl: preparedUrl,
    safeDisplayUrl,
    addresses,
    port,
    host,
  };
}

async function resolveToPublicIps(hostname: string): Promise<string[]> {
  try {
    const { promises: dns } = await import('dns');
    // Check if it's already an IP
    const isIp = /^\d+\.\d+\.\d+\.\d+$/.test(hostname);
    if (isIp) {
      if (isGlobalIp(hostname)) return [hostname];
      throw new Error('Private IP addresses are not allowed.');
    }

    // lookup() uses the system resolver; resolve4() needs a DNS server Node can
    // reach directly, which fails on some machines and networks.
    const addresses = (await dns.lookup(hostname, { all: true, family: 4 })).map((a) => a.address);
    // Filter to only global (public) IPs
    const publicIps = addresses.filter((ip) => isGlobalIp(ip));
    if (publicIps.length === 0) {
      throw new Error('The host must resolve only to public IP addresses.');
    }
    return publicIps;
  } catch (e: any) {
    if (/(public|private) ip addresses/i.test(e.message)) {
      throw e;
    }
    throw new Error(`The host could not be resolved: ${hostname}`);
  }
}

export function isGlobalIp(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4) return false;

  const [a, b, c] = parts;

  // Private ranges: 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16
  if (a === 10) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;

  // Loopback: 127.0.0.0/8
  if (a === 127) return false;

  // Link-local: 169.254.0.0/16
  if (a === 169 && b === 254) return false;

  // Carrier-grade NAT 100.64.0.0/10, IETF 192.0.0.0/24, benchmarking 198.18.0.0/15
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 192 && b === 0 && c === 0) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;

  // Reserved: 0.0.0.0/8, multicast 224.0.0.0/4, 240.0.0.0/4
  if (a === 0) return false;
  if (a >= 224) return false;

  return true;
}

function getSafeUrlOrigin(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.includes(':') ? `[${parsed.hostname}]` : parsed.hostname;
    const port = parsed.port ? `:${parsed.port}` : '';
    return `${parsed.protocol}//${host}${port}`;
  } catch {
    return 'the submitted URL';
  }
}

export async function checkHeaders(url: string): Promise<{
  url: string;
  safeDisplayUrl: string;
  https: boolean;
  statusCode: number;
  missingHeaders: string[];
  headerDetails: Record<string, string>;
  redirectNote: string;
  error?: string;
}> {
  try {
    const { requestUrl, safeDisplayUrl, addresses, port, host } = await validatePublicUrl(url);

    // Try each resolved IP until one works
    let lastError: Error | null = null;
    for (const address of addresses) {
      try {
        const result = await makeHeadRequest(address, port, host, requestUrl, safeDisplayUrl);
        return result;
      } catch (error) {
        lastError = error as Error;
        continue;
      }
    }

    throw lastError || new Error('Could not connect to any resolved address');
  } catch (error) {
    return {
      url,
      safeDisplayUrl: getSafeUrlOrigin(url),
      https: false,
      statusCode: 0,
      missingHeaders: [],
      headerDetails: {},
      redirectNote: '',
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

async function makeHeadRequest(
  address: string,
  port: number,
  host: string,
  requestUrl: string,
  safeDisplayUrl: string
) {
  const { createConnection } = await import('net');
  const { connect: connectTls } = await import('tls');

  return new Promise<{
    url: string;
    safeDisplayUrl: string;
    https: boolean;
    statusCode: number;
    missingHeaders: string[];
    headerDetails: Record<string, string>;
    redirectNote: string;
  }>((resolve, reject) => {
    const parsedUrl = new URL(requestUrl);
    const isHttps = parsedUrl.protocol === 'https:';
    const hostHeader = host;
    const requestTarget = parsedUrl.pathname + (parsedUrl.search || '');

    const requestBytes = [
      `HEAD ${requestTarget} HTTP/1.1`,
      `Host: ${hostHeader}`,
      'User-Agent: BuddySecurityCheck/1.0',
      'Accept: */*',
      'Connection: close',
      '',
      '',
    ].join('\r\n');

    let socket: any;

    const onConnect = () => {
      socket.write(requestBytes);
    };

    try {
      if (isHttps) {
        socket = connectTls({
          host: address,
          port,
          servername: host,
          rejectUnauthorized: false, // For passive check we might want to see headers even if cert is bad
        }, onConnect);
      } else {
        socket = createConnection({ host: address, port }, onConnect);
      }

      socket.setTimeout(8000);

      let buffer = '';
      socket.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        if (buffer.includes('\r\n\r\n')) {
          const headerEnd = buffer.indexOf('\r\n\r\n');
          const headerBlock = buffer.slice(0, headerEnd);
          const lines = headerBlock.split('\r\n');
          const statusLine = lines[0];
          const statusCode = parseInt(statusLine.split(' ')[1] || '0', 10);

          const headers: Record<string, string> = {};
          for (let i = 1; i < lines.length; i++) {
            const idx = lines[i].indexOf(':');
            if (idx > 0) {
              const name = lines[i].slice(0, idx).toLowerCase().trim();
              const value = lines[i].slice(idx + 1).trim();
              headers[name] = value;
            }
          }

          const missing = SECURITY_HEADERS.filter((h) => !headers[h.toLowerCase()]);
          const checked: Record<string, string> = {};
          for (const h of SECURITY_HEADERS) {
            checked[h] = headers[h.toLowerCase()] || 'missing';
          }

          const redirectNote =
            statusCode >= 300 && statusCode < 400
              ? '\nRedirect not followed (scan the destination separately if authorized).'
              : '';

          socket.destroy();
          resolve({
            url: requestUrl,
            safeDisplayUrl,
            https: isHttps,
            statusCode,
            missingHeaders: missing,
            headerDetails: checked,
            redirectNote,
          });
        }
      });

      socket.on('error', (error: Error) => {
        socket.destroy();
        reject(error);
      });

      // Without this, a server that hangs up before sending headers never settles the promise.
      socket.on('close', () => reject(new Error('The server closed the connection without sending headers')));

      socket.on('timeout', () => {
        socket.destroy();
        reject(new Error('Connection timeout'));
      });
    } catch (error) {
      reject(error);
    }
  });
}
