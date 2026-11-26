'use client';

import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  signInWithGoogleWorkspace,
  subscribeToAuth,
  testFirestoreConnection,
} from '@/lib/firebase-client';
import {
  ensureUserProfile,
  subscribeUserProfile,
  updateUserProfileFields,
} from '@/lib/firestore-service';
import type { UserProfile } from '@/lib/types';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { OfflineIndicator } from '@/components/PWAComponents';
import { AuthLanding } from '@/components/AuthLanding';
import { OnboardingWizard } from '@/components/OnboardingWizard';
import { JoboraWorkspace } from '@/components/JoboraWorkspace';

function JoboraAppRoot() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [hasWorkspaceToken, setHasWorkspaceToken] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    const saved = window.localStorage.getItem('jobora_theme');
    const raf =
      saved === 'dark' || saved === 'light'
        ? window.requestAnimationFrame(() => setTheme(saved))
        : null;
    testFirestoreConnection();

    const unsub = subscribeToAuth((user, workspaceConnected) => {
      setAuthUser(user);
      setHasWorkspaceToken(workspaceConnected);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
      }
    });
    return () => {
      if (raf !== null) window.cancelAnimationFrame(raf);
      unsub();
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    window.localStorage.setItem('jobora_theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!authUser || !authUser.email) return;
    let active = true;
    let unsubProfile: (() => void) | null = null;

    const init = async () => {
      try {
        await ensureUserProfile({
          uid: authUser.uid,
          email: authUser.email || '',
          displayName: authUser.displayName,
        });
        if (!active) return;
        unsubProfile = subscribeUserProfile(authUser.uid, (loaded) => {
          setProfile(loaded);
          if (loaded?.theme) {
            setTheme(loaded.theme);
          }
        });
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to load career workspace.');
      }
    };

    init();
    return () => {
      active = false;
      if (unsubProfile) unsubProfile();
    };
  }, [authUser]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const res = await signInWithGoogleWorkspace();
      setHasWorkspaceToken(Boolean(res.workspaceAccessToken));
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed or was cancelled.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleThemeChange = async (nextTheme: 'light' | 'dark') => {
    setTheme(nextTheme);
    if (profile) {
      try {
        await updateUserProfileFields(profile.uid, { theme: nextTheme });
      } catch {
        // non-blocking theme preference update
      }
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-[#0B1220] text-slate-600 dark:text-slate-300">
        <Loader2 className="w-7 h-7 animate-spin text-blue-600 mb-3" />
        <p className="text-xs font-medium">Loading JOBORA AI Workspace...</p>
      </div>
    );
  }

  if (!authUser) {
    return (
      <AuthLanding
        onSignIn={handleSignIn}
        loading={signingIn}
        error={authError}
        theme={theme}
        onToggleTheme={() => handleThemeChange(theme === 'dark' ? 'light' : 'dark')}
      />
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-[#0B1220] text-slate-600 dark:text-slate-300">
        <Loader2 className="w-7 h-7 animate-spin text-blue-600 mb-3" />
        <p className="text-xs font-medium">Preparing verified career repository...</p>
      </div>
    );
  }

  if (!profile.onboardingCompleted) {
    return (
      <OnboardingWizard
        profile={profile}
        hasWorkspaceToken={hasWorkspaceToken}
        onComplete={() => {
          // Real-time listener updates profile.onboardingCompleted automatically
        }}
      />
    );
  }

  return (
    <JoboraWorkspace
      profile={profile}
      hasWorkspaceToken={hasWorkspaceToken}
      onWorkspaceStatusChange={setHasWorkspaceToken}
      theme={theme}
      onThemeChange={handleThemeChange}
    />
  );
}

export default function HomePage() {
  return (
    <ErrorBoundary>
      <OfflineIndicator />
      <JoboraAppRoot />
    </ErrorBoundary>
  );
}
