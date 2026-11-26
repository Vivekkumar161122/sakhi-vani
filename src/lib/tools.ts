/**
 * SakhiVani – Tool Executor
 *
 * Maps Gemini Live API function calls to actual Next.js API routes.
 * Runs client-side (browser) so all calls go to /api/* endpoints.
 */

export type ToolResult = Record<string, unknown>;

export async function executeTool(name: string, args: Record<string, unknown>): Promise<ToolResult> {
  switch (name) {
    case 'upsert_listing':
      return callApi('/api/listings', 'POST', args);

    case 'search_and_book': {
      if (args.listing_id) {
        // Direct book
        return callApi('/api/book', 'POST', {
          listing_id: args.listing_id,
          quantity: args.quantity ?? 1,
          buyer_name: args.buyer_name ?? 'Guest',
        });
      } else {
        // Search
        const listings = await callApi<Array<Record<string, unknown>>>('/api/listings', 'GET');
        const query = String(args.query ?? '').toLowerCase();
        const results = listings.filter(
          (l) =>
            String(l.title).toLowerCase().includes(query) ||
            String(l.category).toLowerCase().includes(query) ||
            String(l.description ?? '').toLowerCase().includes(query)
        );
        return { results, count: results.length };
      }
    }

    case 'log_wellness':
      return callApi('/api/wellness', 'POST', args);

    case 'book_counselor':
      return callApi('/api/book-counselor', 'POST', args);

    case 'trigger_safety':
      return callApi('/api/safety', 'POST', args);

    case 'capture_story':
      return callApi('/api/stories', 'POST', args);

    default:
      return { error: `Unknown tool: ${name}` };
  }
}

async function callApi<T = ToolResult>(path: string, method: 'GET' | 'POST', body?: Record<string, unknown>): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  });
  return res.json() as Promise<T>;
}
