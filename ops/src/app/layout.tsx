import { APP_FULL_NAME, APP_NAME } from '@/lib/app-name';
import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: APP_FULL_NAME, template: `%s · ${APP_NAME}` },
  robots: { index: false, follow: false },
  manifest: '/manifest.webmanifest',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#17655c' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body>{children}</body>
    </html>
  );
}
