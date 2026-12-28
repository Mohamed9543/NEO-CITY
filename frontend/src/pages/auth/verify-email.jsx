import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button.jsx';
import { api } from '@/lib/api.js';
import { useSend } from '@/lib/query.js';
import { AuthLayout } from './layout.jsx';
import { useLinkToken } from './link-token.js';

// Asks for a click, because mail scanners open links and would spend the single-use token.
export default function VerifyEmail() {
  const token = useLinkToken();
  const verify = useSend(() => api.post('/auth/verify-email', { token }), { onError: () => {} });
  const signIn = <Button asChild variant="primary" size="lg"><Link to="/login">Sign in</Link></Button>;
  if (verify.isSuccess) return <AuthLayout title="Your email is verified" description="Your account is ready.">{signIn}</AuthLayout>;
  if (!token || verify.isError) return <AuthLayout title="This link does not work" description={verify.error?.message ?? 'Open the link from your email again. Signing in sends you a new one.'}>{signIn}</AuthLayout>;
  return <AuthLayout title="Verify your email" description="Confirm that this address is yours."><Button variant="primary" size="lg" busy={verify.isPending} onClick={() => verify.mutate()}>Verify my email</Button></AuthLayout>;
}
