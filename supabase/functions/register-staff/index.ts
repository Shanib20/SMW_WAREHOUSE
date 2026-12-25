import { adminClient, json, serve, validPassword } from '../_shared/http.ts'

serve(async (_request, body) => {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const phone = typeof body.phone === 'string' ? body.phone.trim() : ''
  const code = typeof body.code === 'string' ? body.code.trim() : ''
  if (!name || name.length > 80 || !/^[0-9]{10}$/.test(phone) || !validPassword(body.password)) {
    return json({ error: 'Enter a name, a 10-digit phone number and a password of at least 8 characters (at most 72 bytes).' }, 400)
  }
  const admin = adminClient()
  const { data: result, error } = await admin.rpc('check_staff_registration', { p_phone: phone, p_code: code })
  if (error) return json({ error: 'Registration is temporarily unavailable.' }, 503)
  if (result === 'limited') return json({ error: 'Too many attempts. Try again in 15 minutes.' }, 429)
  if (result !== 'allowed') return json({ error: 'The shop registration code is incorrect.' }, 403)

  const { error: createError } = await admin.auth.admin.createUser({
    email: `${phone}@smw.local`,
    email_confirm: true,
    password: body.password,
    user_metadata: { name },
    app_metadata: { smw_role: 'staff' },
  })
  if (createError) {
    if (['email_exists', 'user_already_exists'].includes(createError.code ?? '')) {
      return json({ error: 'This phone already has an account. Sign in or ask the owner to reset the password.' }, 409)
    }
    return json({ error: 'Registration could not be completed. Check with the owner.' }, 400)
  }
  return json({ ok: true }, 201)
})
