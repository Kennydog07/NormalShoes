import { APP_FULL_NAME } from '@/lib/app-name';
import { LoginForm } from './login-form';

export const metadata = { title: 'Sign in' };

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card w-full max-w-sm p-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="Normal Shoes" width={480} height={296} className="mx-auto mb-5 h-auto w-48" />
        <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">{APP_FULL_NAME}</p>
        <h1 className="mb-6 text-2xl font-bold">Sign in</h1>
        <LoginForm />
      </div>
    </main>
  );
}
