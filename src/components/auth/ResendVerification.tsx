import { useEffect, useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { Button } from '@/components/ui/button';

const WAIT_SECONDS = 60;

/**
 * "Send a new link" for an account whose email isn't confirmed yet. After each send the button waits a
 * minute, so a tap that seems to do nothing isn't repeated while the email is still on its way.
 */
export function ResendVerification({ email, startWaiting = false }: { email: string; startWaiting?: boolean }) {
  const { resendVerification } = useAuth();
  const [wait, setWait] = useState(startWaiting ? WAIT_SECONDS : 0);
  const [status, setStatus] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const send = async () => {
    setSending(true);
    setStatus(null);
    try {
      await resendVerification(email);
      setStatus('A new link is on its way. Check your inbox and spam folder.');
      setWait(WAIT_SECONDS);
    } catch (err) {
      setStatus(
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : "Couldn't send the email. Please try again in a few minutes.",
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" className="w-full" disabled={sending || wait > 0} onClick={() => void send()}>
        {sending ? 'Sending…' : wait > 0 ? `Send a new link (${wait}s)` : 'Send a new link'}
      </Button>
      {status && (
        <p className="mt-0 text-sm text-muted-foreground" role="status">
          {status}
        </p>
      )}
    </div>
  );
}
