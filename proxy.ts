
// proxy.ts

import NextAuth from 'next-auth';
import createMiddleware from 'next-intl/middleware';
import { NextResponse } from 'next/server';

import { authConfig } from '@/auth.config';
import { routing } from '@/lib/i18n/routing';

const { auth } = NextAuth(authConfig);

const handleI18nRouting = createMiddleware(routing);

export default auth((req) => {
  const pathname = req.nextUrl.pathname;

  // Skip API routes and static assets.
  if (
    pathname.startsWith('/api') ||
    pathname.startsWith('/_next') ||
    pathname.includes('.')
  ) {
    return NextResponse.next();
  }

  // Handle internationalization.
  const i18nResponse = handleI18nRouting(req);

  // Preserve locale redirects and rewrites.
  if (i18nResponse.status !== 200) {
    return i18nResponse;
  }

  // Identify current locale.
  const locale = routing.locales.find(
    (item) =>
      pathname === `/${item}` ||
      pathname.startsWith(`/${item}/`)
  );

  const pathnameWithoutLocale = locale
    ? pathname.slice(locale.length + 1) || '/'
    : pathname;

  const currentLocale = locale || routing.defaultLocale;

  // Authentication information.
  const isLoggedIn = Boolean(req.auth?.user);
  const userRole = req.auth?.user?.role;

  // Public admin pages.
  const isAdminLogin =
    pathnameWithoutLocale === '/admin/login';

  const isAdminRegister =
    pathnameWithoutLocale === '/admin/register';

  const isPublicAdminRoute =
    isAdminLogin || isAdminRegister;

  // Protected admin pages.
  const isAdminRoute =
    pathnameWithoutLocale === '/admin' ||
    pathnameWithoutLocale.startsWith('/admin/');

  // Protected customer dashboard.
  const isDashboardRoute =
    pathnameWithoutLocale === '/dashboard' ||
    pathnameWithoutLocale.startsWith('/dashboard/');

  // Allow admin login and registration without authentication.
  if (isPublicAdminRoute) {
    return i18nResponse;
  }

  // Protect all other admin pages.
  if (isAdminRoute) {
    if (!isLoggedIn || userRole !== 'admin') {
      return NextResponse.redirect(
        new URL(`/${currentLocale}/admin/login`, req.url)
      );
    }
  }

  // Protect customer dashboard.
  if (isDashboardRoute && !isLoggedIn) {
    return NextResponse.redirect(
      new URL(`/${currentLocale}/login`, req.url)
    );
  }

  return i18nResponse;
});

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)',
  ],
};
