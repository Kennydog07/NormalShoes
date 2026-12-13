import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

// Every page requires sign-in except /login. Refreshes the Supabase session cookie.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  // Checks the session's signed token locally (refreshing it when it has expired), without a round trip to Supabase.
  const { data: claims } = await supabase.auth.getClaims();
  const data = { user: claims?.claims?.sub ? claims.claims : null };
  const isLogin = request.nextUrl.pathname.startsWith('/login');
  if (!data.user && request.nextUrl.pathname.startsWith('/api/')) {
    return NextResponse.json({ ok: false, error: 'You are signed out. Sign in again; nothing has been lost.' }, { status: 401 });
  }
  if (!data.user && !isLogin) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    return NextResponse.redirect(url);
  }
  if (data.user && isLogin) {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt|manifest.webmanifest|icon.svg|logo.png|apple-touch-icon.png|icon-192.png|icon-512.png|icon-maskable-512.png).*)'],
};
