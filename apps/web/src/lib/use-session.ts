'use client';

import { AuthUserProfile, WorkspaceSummary } from '@ledgerflow/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { apiRequest, clearTokens, getAccessToken } from './api-client';

export function useWorkspaceSession() {
  const router = useRouter();
  const [profile, setProfile] = useState<AuthUserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getAccessToken()) {
      router.replace('/login');
      return;
    }

    apiRequest<AuthUserProfile>('/auth/me')
      .then((user) => {
        setProfile(user);
        setLoading(false);
      })
      .catch(() => {
        clearTokens();
        router.replace('/login');
      });
  }, [router]);

  const workspace: WorkspaceSummary | undefined = profile?.workspaces[0];
  return { profile, workspace, loading };
}
