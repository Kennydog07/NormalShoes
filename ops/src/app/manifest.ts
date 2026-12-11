import { APP_FULL_NAME, APP_SHORT_NAME } from '@/lib/app-name';
import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_FULL_NAME,
    short_name: APP_SHORT_NAME,
    start_url: '/',
    display: 'standalone',
    background_color: '#fafaf9',
    theme_color: '#17655c',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
