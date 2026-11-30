import { loginBody, registerBody } from '@houseful/shared';
import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import type { z } from 'zod';
import { EventImage } from '../components/events';
import { Logo } from '../layouts/SiteLayout';
import { Button, Field } from '../components/ui/primitives';
import { useToast } from '../components/ui/overlays';
import { useAuthMutations, useMe } from '../hooks/queries';
import { ApiError } from '../lib/api';

/** Only same-site paths are accepted, so ?next= can never send a signed-in user to another website. */
export function safeNext(raw: string | null): string {
  return raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\') ? raw : '/';
}

type Errors = Partial<Record<'name' | 'email' | 'password' | 'form', string | undefined>>;

function fieldErrors(error: z.ZodError): Errors {
  const out: Errors = {};
  for (const issue of error.issues) {
    const key = issue.path[0] as keyof Errors;
    out[key] ??= issue.message;
  }
  return out;
}

function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const navigate = useNavigate();
  const toast = useToast();
  const { data: me } = useMe();
  const { login, register } = useAuthMutations();
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState<Errors>({});
  const [show, setShow] = useState(false);
  const mutation = mode === 'login' ? login : register;

  if (me) return <Navigate to={next} replace />;

  const set = (k: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setValues((v) => ({ ...v, [k]: e.target.value }));
    setErrors((er) => ({ ...er, [k]: undefined, form: undefined }));
  };

  const onSuccess = (user: { name: string }) => {
    toast({
      tone: 'success',
      title: mode === 'login' ? `Welcome back, ${user.name.split(' ')[0] ?? ''}` : 'Account created',
    });
    void navigate(next, { replace: true });
  };
  const onError = (err: Error) => {
    if (err instanceof ApiError && err.code === 'EMAIL_TAKEN') setErrors({ email: err.message });
    else setErrors({ form: err.message });
  };

  const submit = () => {
    if (mode === 'login') {
      const parsed = loginBody.safeParse(values);
      if (parsed.success) login.mutate(parsed.data, { onSuccess, onError });
      else setErrors(fieldErrors(parsed.error));
    } else {
      const parsed = registerBody.safeParse(values);
      if (parsed.success) register.mutate(parsed.data, { onSuccess, onError });
      else setErrors(fieldErrors(parsed.error));
    }
  };

  const other = mode === 'login' ? 'register' : 'login';
  const otherHref = `/${other}${params.get('next') ? `?next=${encodeURIComponent(next)}` : ''}`;

  return (
    <div className="grid min-h-[calc(100dvh-4rem)] lg:grid-cols-2">
      <div className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-md">
          <h1 className="text-4xl font-extrabold">{mode === 'login' ? 'Sign in' : 'Create your account'}</h1>
          <p className="mt-2 text-[15px] text-ink-2">
            {mode === 'login'
              ? 'Book seats and find your tickets in one place.'
              : 'It takes a minute. You need an account to hold seats.'}
          </p>
          <form
            noValidate
            className="mt-8 flex flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            {mode === 'register' && (
              <Field
                label="Full name"
                autoComplete="name"
                value={values.name}
                onChange={set('name')}
                error={errors.name}
              />
            )}
            <Field
              label="Email"
              type="email"
              autoComplete="email"
              inputMode="email"
              value={values.email}
              onChange={set('email')}
              error={errors.email}
            />
            <Field
              label="Password"
              type={show ? 'text' : 'password'}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={values.password}
              onChange={set('password')}
              error={errors.password}
              hint={mode === 'register' ? 'At least 10 characters.' : undefined}
              trailing={
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  aria-label={show ? 'Hide password' : 'Show password'}
                  className="rounded-sm p-2 text-ink-2 hover:text-ink"
                >
                  {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                </button>
              }
            />
            {errors.form && (
              <p
                role="alert"
                className="rounded-md border border-danger/40 bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger"
              >
                {errors.form}
              </p>
            )}
            <Button type="submit" size="lg" block loading={mutation.isPending}>
              {mode === 'login' ? 'Sign in' : 'Create account'}
            </Button>
          </form>
          <p className="mt-6 text-[15px] text-ink-2">
            {mode === 'login' ? 'New to Houseful?' : 'Already have an account?'}{' '}
            <Link to={otherHref} className="font-semibold text-accent hover:underline">
              {mode === 'login' ? 'Create an account' : 'Sign in'}
            </Link>
          </p>
          {import.meta.env.DEV && mode === 'login' && (
            <p className="mt-8 rounded-md border border-dashed border-line-strong p-3 font-mono text-xs text-ink-2">
              Local demo: asha@houseful.example or admin@houseful.example / houseful-demo-2026
            </p>
          )}
        </div>
      </div>
      <div className="relative hidden overflow-hidden bg-ink lg:block">
        <EventImage imageKey="neon-monsoon" alt="" sizes="50vw" className="opacity-70" />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-12 text-white">
          <div className="[&_span]:!text-white">
            <Logo />
          </div>
          <p className="mt-4 max-w-md font-display text-3xl leading-tight font-bold">
            The best seats go first. Be there when they do.
          </p>
        </div>
      </div>
    </div>
  );
}

export const LoginPage = () => <AuthPage mode="login" />;
export const RegisterPage = () => <AuthPage mode="register" />;
