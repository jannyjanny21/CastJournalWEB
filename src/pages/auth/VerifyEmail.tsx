import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import { CastDivider } from '../../components/CastDivider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { ResendVerification } from '@/components/auth/ResendVerification';

type State =
  | { kind: 'checking' }
  | { kind: 'signedIn'; message: string }
  | { kind: 'done'; message: string }
  | { kind: 'failed'; message: string };

/** Where the link in the confirmation email lands: /verify-email?email=…&token=… */
export function VerifyEmail() {
  const { verifyEmail } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const email = searchParams.get('email') ?? '';
  const token = searchParams.get('token') ?? '';
  const complete = !!email && !!token;
  const [state, setState] = useState<State>(
    complete ? { kind: 'checking' } : { kind: 'failed', message: 'This confirmation link is incomplete.' },
  );
  // The link is used once; React's development double-run must not send it twice.
  const sent = useRef(false);

  useEffect(() => {
    if (!complete || sent.current) return;
    sent.current = true;
    verifyEmail(email, token)
      .then((res) => {
        if (res.session) {
          setState({ kind: 'signedIn', message: res.message });
          setTimeout(() => navigate('/feed', { replace: true }), 1500);
        } else {
          setState({ kind: 'done', message: res.message });
        }
      })
      .catch((err) =>
        setState({
          kind: 'failed',
          message:
            err && typeof err === 'object' && 'message' in err
              ? String((err as { message: unknown }).message)
              : 'This confirmation link is invalid or has expired.',
        }),
      );
  }, [complete, email, token, verifyEmail, navigate]);

  const title =
    state.kind === 'checking' ? 'Confirming your email…'
      : state.kind === 'failed' ? "Couldn't confirm your email"
        : 'Email confirmed';

  return (
    <AuthLayout>
      <Card
        className="border-white/40 backdrop-blur-xl"
        style={{ backgroundColor: 'color-mix(in oklab, var(--color-surface) 70%, transparent)' }}
      >
        <CardHeader>
          <CardTitle>{title}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <CastDivider />
          {state.kind === 'checking' && <p className="mt-0 text-sm text-muted-foreground">One moment…</p>}

          {state.kind === 'signedIn' && (
            <>
              <p className="mt-0 text-sm">{state.message}</p>
              <Button className="w-full" onClick={() => navigate('/feed', { replace: true })}>Go to CastJournal</Button>
            </>
          )}

          {state.kind === 'done' && (
            <>
              <p className="mt-0 text-sm">{state.message}</p>
              <Button className="w-full" onClick={() => navigate('/login')}>Log in</Button>
            </>
          )}

          {state.kind === 'failed' && (
            <>
              <p className="mt-0 text-sm text-destructive" role="alert">{state.message}</p>
              {email && <ResendVerification email={email} />}
              <p className="mt-0 text-sm text-muted-foreground">
                <Link to="/login" className="text-foreground underline underline-offset-4">Back to login</Link>
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </AuthLayout>
  );
}
