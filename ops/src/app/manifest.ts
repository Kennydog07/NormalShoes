import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Normal Shoes Ops',
    short_name: 'NS Ops',
    start_url: '/',
    display: 'standalone',
    background_color: '#fafaf9',
    theme_color: '#17655c',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
