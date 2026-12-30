type MekoContentBlock = { type?: string; text?: string };
type MekoToolResult = { content?: MekoContentBlock[]; structuredContent?: unknown; isError?: boolean };

const MEKO_URL = 'https://mcp.mekodata.ai/mcp';

function parseMcpPayload(raw: string): any {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return JSON.parse(trimmed);
  const dataLines = trimmed
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim())
    .filter(Boolean);
  for (const line of dataLines.reverse()) {
    try {
      const parsed = JSON.parse(line);
      if (parsed && typeof parsed === 'object' && 'result' in parsed) return parsed;
    } catch {
      // Ignore non-JSON SSE messages such as keep-alives.
    }
  }
  throw new Error('Meko returned an unreadable MCP response');
}

async function postMcp(
  body: Record<string, unknown>,
  sessionId?: string,
): Promise<{ payload: any; sessionId?: string }> {
  const apiKey = process.env.MEKO_API_KEY;
  if (!apiKey) throw new Error('MEKO_API_KEY is not configured');

  const response = await fetch(MEKO_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'User-Agent': 'meko-mcp-installer/1.0',
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}),
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  });

  const nextSessionId = response.headers.get('mcp-session-id') || sessionId;
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Meko request failed (${response.status}): ${detail.slice(0, 400)}`);
  }

  if (response.status === 202) return { payload: null, sessionId: nextSessionId };
  const raw = await response.text();
  return { payload: parseMcpPayload(raw), sessionId: nextSessionId };
}

async function callMekoTool(
  name: string,
  args: Record<string, unknown>,
): Promise<MekoToolResult> {
  const initialized = await postMcp({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'saasquatchleads', version: '1.0.0' },
    },
  });

  if (initialized.payload?.error) {
    throw new Error(initialized.payload.error.message || 'Meko initialization failed');
  }

  const sessionId = initialized.sessionId;
  await postMcp(
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    sessionId,
  );

  const called = await postMcp(
    {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name, arguments: args },
    },
    sessionId,
  );

  if (called.payload?.error) {
    throw new Error(called.payload.error.message || `Meko tool ${name} failed`);
  }
  const result = called.payload?.result as MekoToolResult | undefined;
  if (!result || result.isError) {
    const message = result?.content?.map((part) => part.text).filter(Boolean).join('\n');
    throw new Error(message || `Meko tool ${name} returned an error`);
  }
  return result;
}

function resultText(result: MekoToolResult): string {
  if (result.structuredContent) return JSON.stringify(result.structuredContent);
  return (result.content || [])
    .map((part) => part.text || '')
    .filter(Boolean)
    .join('\n');
}

export function isMekoConfigured(): boolean {
  return Boolean(process.env.MEKO_API_KEY && process.env.MEKO_DATAPACK_ID);
}

export async function searchMekoContext(query: string): Promise<string> {
  if (!isMekoConfigured()) return '';
  const result = await callMekoTool('context_search', {
    query,
    agent_id: 'saasquatchleads',
    datapack_id: process.env.MEKO_DATAPACK_ID,
    limit: 5,
  });
  return resultText(result).slice(0, 6000);
}

export async function saveMekoMemory(text: string): Promise<void> {
  if (!isMekoConfigured()) return;
  await callMekoTool('memory_add', {
    text,
    agent_id: 'saasquatchleads',
    datapack_id: process.env.MEKO_DATAPACK_ID,
    metadata: { application: 'SaaSquatchLeads', source: 'lead-scoring' },
  });
}
