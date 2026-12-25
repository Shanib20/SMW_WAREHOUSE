import { adminClient, json, serve, userClient, validPassword } from '../_shared/http.ts'

serve(async (request, body) => {
  const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return json({ error: 'Sign in as the owner.' }, 401)
  const caller = userClient(token)
  const { data: user, error: authError } = await caller.auth.getUser(token)
  if (authError || !user.user) return json({ error: 'Sign in as the owner.' }, 401)
  if (typeof body.target !== 'string' || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(body.target) ||
      !validPassword(body.password)) {
    return json({ error: 'Choose a staff member and a password of at least 8 characters (at most 72 bytes).' }, 400)
  }

  const { data: started, error: startError } = await caller.rpc('begin_staff_password_reset', { p_target: body.target })
  if (startError) {
    return json({ error: startError.message }, startError.code === '42501' ? 403 : 409)
  }
  const admin = adminClient()
  const { error: updateError } = await admin.auth.admin.updateUserById(body.target, { password: body.password })
  const { error: finishError } = await admin.rpc('finish_staff_password_reset', {
    p_target: body.target, p_started: started,
  })
  if (finishError) return json({ error: 'The reset could not be finalized. Wait two minutes and retry.' }, 503)
  if (updateError) return json({ error: 'The password could not be changed. Try a different password.' }, 400)
  return json({ ok: true })
})
