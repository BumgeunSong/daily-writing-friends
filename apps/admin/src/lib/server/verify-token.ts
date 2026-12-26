import 'server-only';

import { createClient } from '@supabase/supabase-js';

export type VerifiedUser = {
  id: string;
  email: string | undefined;
  emailVerified: boolean;
};

export type Verifier = (token: string) => Promise<VerifiedUser>;

export function createVerifier(options: { url: string; anonKey: string }): Verifier {
  const { url, anonKey } = options;
  if (!url || !anonKey) {
    throw new Error('createVerifier requires a non-empty Supabase url and anonKey.');
  }

  const client = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  return async (token: string) => {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) {
      throw new Error(error?.message ?? 'No user for token.');
    }
    const { user } = data;
    // user_metadata is editable by the user, so email_confirmed_at is the only trustworthy signal.
    return { id: user.id, email: user.email, emailVerified: Boolean(user.email_confirmed_at) };
  };
}

let defaultVerifierCache: Verifier | null = null;

export function getDefaultVerifier(): Verifier {
  if (defaultVerifierCache) return defaultVerifierCache;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      'NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are required to verify Supabase tokens.',
    );
  }
  defaultVerifierCache = createVerifier({ url, anonKey });
  return defaultVerifierCache;
}
