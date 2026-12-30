import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { validateSketch } from '../public/littlelink/sketch.js';
import { prefix } from './rules.mjs';

const portal = 'https://claim.nyu.sh';
const loopback = 'http://127.0.0.1:8070';
const tool = {
  title: 'Preview a nyu.sh background',
  description: [
    'Design a subtle p5.js background and return a preview link. Send the complete link, including #p5=, to the user.',
    'This only validates a draft. The owner reviews and publishes it in their browser. Never request their email or verification code.',
    'Write global-mode JavaScript with function draw() and optional function setup(). The canvas fills the window automatically.',
    'For interaction use mouseX, mouseY, pmouseX, pmouseY and numeric mouseIsPressed (1 or 0). Touch is supported.',
    'For dark art start with a line containing // theme: dark to match the profile card.',
    'Use numeric let/const, arithmetic, width, height, frameCount, PI, TWO_PI, sin, cos, noise, random, map, lerp and fixed loops like for(let i=0;i<60;i++) (512 total iterations per frame).',
    'Use background, fill and stroke with numeric values or hex colors, noFill, noStroke, strokeWeight, circle, ellipse, rect, square, line, point, triangle, push, pop, translate and rotate.',
    'Keep the center readable. No external assets, DOM, network, imports or HTML.',
    "Example: function draw(){background('#fbf8ff');noStroke();fill(142,111,255,80);for(let i=0;i<60;i++){const x=width*i/60;circle(x,height*(0.5+0.3*sin(i*0.14+frameCount*0.02)),12);}}",
  ].join(' '),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  inputSchema: z.strictObject({
    name: z.string().min(1).max(63).optional().describe('Optional nyu.sh prefix such as lisa. Omit if unknown.'),
    code: z.string().min(1).max(4096).describe('Public p5.js source, up to 4096 UTF-8 bytes. Exclude private data and credentials.'),
  }),
  outputSchema: { previewUrl: z.string().url() },
};

function preview({ name, code }, base) {
  const url = new URL(base);
  if (name !== undefined) {
    const label = prefix(name);
    if (!label) throw new Error('Choose a valid, unreserved prefix such as lisa.');
    url.searchParams.set('name', label);
  }
  validateSketch(code);
  // The fragment goes to the editor without storing a draft or sending it in the page request.
  url.hash = 'p5=' + Buffer.from(code, 'utf8').toString('base64url');
  return {
    content: [{ type: 'text', text: `[Preview your background](${url.href})\nReview the page and verify your NYU email on the site to publish.` }],
    structuredContent: { previewUrl: url.href },
  };
}

export async function handleMcp(request, { local = false } = {}) {
  const base = local ? loopback : portal;
  const origin = request.headers.get('origin');
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  // The local preview adapter rewrites same-origin loopback requests to the portal.
  if (origin !== null && origin !== portal && origin !== base) {
    return new Response('Forbidden', { status: 403, headers });
  }
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST' } });
  }

  // Each stateless HTTP request owns its transport. No claim database or mailer is attached.
  const server = new McpServer({ name: 'nyu-sh-backgrounds', version: '1.0.0' }, { maxToolInputElements: 2 });
  server.registerTool('preview_background', tool, args => preview(args, base));
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, enableJsonResponse: true, maxRequestBodySize: 32 * 1024,
  });
  try {
    await server.connect(transport);
    const response = await transport.handleRequest(request);
    for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
    return response;
  } finally {
    await server.close();
  }
}
