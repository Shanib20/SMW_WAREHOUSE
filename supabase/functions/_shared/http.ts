import { createClient } from 'npm:@supabase/supabase-js@2'

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}

export function json(body: object, status = 200) {
  return Response.json(body, { status, headers })
}

export function serve(handler: (request: Request, body: Record<string, unknown>) => Promise<Response>) {
  Deno.serve(async (request) => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405)
    let body: Record<string, unknown>
    try {
      const input = await request.text()
      if (input.length > 2048) return json({ error: 'Request is too large.' }, 413)
      const parsed = JSON.parse(input)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error()
      body = parsed
    } catch {
      return json({ error: 'Invalid request.' }, 400)
    }
    try {
      return await handler(request, body)
    } catch {
      return json({ error: 'The service is unavailable. Try again.' }, 503)
    }
  })
}

const auth = { persistSession: false, autoRefreshToken: false }
const url = () => Deno.env.get('SUPABASE_URL')!
function projectKey(keyMap: string, singleKey: string, legacyKey: string): string {
  const namedKeys = Deno.env.get(keyMap)
  const key = (namedKeys ? JSON.parse(namedKeys).default : undefined) || Deno.env.get(singleKey) || Deno.env.get(legacyKey)
  if (typeof key !== 'string') throw new Error('Supabase project key is missing.')
  return key
}

export const adminClient = () => createClient(url(), projectKey(
  'SUPABASE_SECRET_KEYS', 'SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY',
), { auth })
export const userClient = (token: string) => createClient(url(), projectKey(
  'SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY',
), {
  auth, global: { headers: { Authorization: `Bearer ${token}` } },
})

export function validPassword(password: unknown): password is string {
  return typeof password === 'string' && password.length >= 8 && new TextEncoder().encode(password).length <= 72
}
