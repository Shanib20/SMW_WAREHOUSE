import { createClient } from '@supabase/supabase-js'

const { SUPABASE_URL, OWNER_NAME, OWNER_PHONE, OWNER_PASSWORD } = process.env
const adminKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
if (!SUPABASE_URL || !adminKey || adminKey.startsWith('sb_publishable_') ||
    !OWNER_NAME?.trim() || OWNER_NAME.trim().length > 80 ||
    !/^[0-9]{10}$/.test(OWNER_PHONE ?? '') || !OWNER_PASSWORD || OWNER_PASSWORD.length < 8 ||
    Buffer.byteLength(OWNER_PASSWORD) > 72) {
  console.error('Fill in the project URL, server-only key, owner name, 10-digit phone and a strong password in .env.owner.')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, adminKey, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const { error } = await supabase.auth.admin.createUser({
  email: `${OWNER_PHONE}@smw.local`,
  email_confirm: true,
  password: OWNER_PASSWORD,
  user_metadata: { name: OWNER_NAME.trim() },
  app_metadata: { smw_role: 'owner' },
})
if (error) {
  console.error('Owner creation failed. Check the project, applied migrations and whether an owner already exists.', error.code ?? '')
  process.exit(1)
}
console.log('Owner created. Sign in and set the staff registration code under Manage.')
