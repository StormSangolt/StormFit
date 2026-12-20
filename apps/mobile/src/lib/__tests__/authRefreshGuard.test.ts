import { guardTokenRefresh } from '@/lib/authRefreshGuard';

const REFRESH = 'https://x.supabase.co/auth/v1/token?grant_type=refresh_token';
const answer = (status: number, type: string) => () => Promise.resolve(new Response('x', { status, headers: { 'content-type': type } }));

describe('#245 token renewal that never reached Supabase Auth counts as no network', () => {
  it('Given gym Wi-Fi answers the renewal with an HTML page, then it is a network error (session kept)', async () => {
    await expect(guardTokenRefresh(answer(200, 'text/html'))(REFRESH)).rejects.toThrow(TypeError);
    await expect(guardTokenRefresh(answer(403, 'text/html'))(REFRESH)).rejects.toThrow(TypeError);
  });

  it('Given Auth asks to wait (429/408), then it is a network error, not a sign-out', async () => {
    await expect(guardTokenRefresh(answer(429, 'application/json'))(REFRESH)).rejects.toThrow(TypeError);
    await expect(guardTokenRefresh(answer(408, 'application/json'))(REFRESH)).rejects.toThrow(TypeError);
  });

  it('Given a real Auth answer (also a revoked token) or any other request, then it passes unchanged', async () => {
    expect((await guardTokenRefresh(answer(400, 'application/json'))(REFRESH)).status).toBe(400);
    expect((await guardTokenRefresh(answer(200, 'application/json;charset=utf-8'))(REFRESH)).status).toBe(200);
    expect((await guardTokenRefresh(answer(200, 'text/html'))('https://x.supabase.co/rest/v1/workouts')).status).toBe(200);
  });
});
