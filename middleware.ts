import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const token = request.cookies.get('session_token')?.value;
  const { pathname } = request.nextUrl;

  // Allow login page and API auth routes without session
  if (pathname === '/login' || pathname.startsWith('/api/auth')) {
    return NextResponse.next();
  }

  // The CRC Control Board exchanges the annual exams, necropsies and WRMD birds with a sync token (checked in each route)
  const controlBoard = pathname.startsWith('/api/annual-exams') || pathname === '/api/necropsies/sync' || pathname === '/api/wrmd/sync';
  if (controlBoard && request.headers.get('authorization')) {
    return NextResponse.next();
  }

  // Redirect to login if no session cookie
  if (!token) {
    const loginUrl = new URL('/login', request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization)
     * - favicon.ico, public files
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
