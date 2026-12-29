// The browser only talks to claim.nyu.sh. Neon handles code delivery, expiry,
// retry limits and one-time use. No Neon session, cookie or OTP leaves this adapter.
export function neonAuth(authUrl, send = fetch) {
  const base = new URL(authUrl);
  if (base.protocol !== 'https:') throw new Error('HTTPS required for authentication');
  async function post(path, data) {
    const response = await send(base.href.replace(/\/$/, '') + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base.origin },
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify(data),
    });
    if (response.status === 429) throw new RateLimitError();
    if (!response.ok) {
      const { code } = await response.json().catch(() => ({}));
      if (path === '/sign-in/email-otp' && ['INVALID_OTP', 'OTP_EXPIRED', 'TOO_MANY_ATTEMPTS'].includes(code)) return null;
      throw new Error('Email service unavailable');
    }
    return response.json();
  }
  return {
    async send(email) {
      const result = await post('/email-otp/send-verification-otp', { email, type: 'sign-in' });
      if (!result?.success) throw new Error('Email service unavailable');
    },
    async verify(email, otp) {
      const result = await post('/sign-in/email-otp', { email, otp });
      const user = result?.user;
      return user?.emailVerified === true && user.email === email ? email : null;
    },
  };
}

export class RateLimitError extends Error {}
