import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { clampString } from '../lib/validation';
import type { UserProfile } from '../types/qspot';

interface AuthContextValue {
  authReady: boolean;
  user: User | null;
  userProfile: UserProfile | null;
  profileLoading: boolean;
  signInWithGoogle: () => Promise<User>;
  signUpWithEmail: (email: string, password: string, fullName: string) => Promise<User>;
  signInWithEmail: (email: string, password: string) => Promise<User>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<User | null>;
  refreshUserProfile: () => Promise<UserProfile | null>;
  logout: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function ensureUserDoc(firebaseUser: User): Promise<UserProfile> {
  const userRef = doc(db, 'users', firebaseUser.uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const newProfile: UserProfile = {
      uid: firebaseUser.uid,
      email: clampString(firebaseUser.email || 'owner@qspot.local', 160),
      displayName: clampString(
        firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Qspot Owner',
        100
      ),
      subscriptionTier: 'none',
      subscriptionStatus: 'inactive',
      businessIds: [],
    };
    await setDoc(userRef, {
      ...newProfile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`);
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        setProfileLoading(true);
        try {
          const profile = await ensureUserDoc(firebaseUser);
          setUserProfile(profile);
        } catch (err) {
          console.error('Failed to load user profile:', err);
        } finally {
          setProfileLoading(false);
        }
      } else {
        setUserProfile(null);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = async () => {
    const cred = await signInWithPopup(auth, googleProvider);
    const profile = await ensureUserDoc(cred.user);
    setUserProfile(profile);
    return cred.user;
  };

  const signUpWithEmail = async (email: string, password: string, fullName: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (fullName.trim()) {
      await updateProfile(cred.user, { displayName: clampString(fullName, 100) });
    }
    try {
      await sendEmailVerification(cred.user);
    } catch {
      // Verification email send may fail if rate-limited; user can retry
    }
    const profile = await ensureUserDoc(cred.user);
    setUserProfile(profile);
    return cred.user;
  };

  const signInWithEmail = async (email: string, password: string) => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    const profile = await ensureUserDoc(cred.user);
    setUserProfile(profile);
    return cred.user;
  };

  const resendVerificationEmail = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const refreshAuthUser = async () => {
    if (!auth.currentUser) return null;
    await reload(auth.currentUser);
    await auth.currentUser.getIdToken(true);
    setUser({ ...auth.currentUser } as User);
    return auth.currentUser;
  };

  const refreshUserProfile = async () => {
    if (!auth.currentUser) return null;
    const profile = await ensureUserDoc(auth.currentUser);
    setUserProfile(profile);
    return profile;
  };

  const logout = async () => {
    await signOut(auth);
    setUserProfile(null);
  };

  const getIdToken = async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        user,
        userProfile,
        profileLoading,
        signInWithGoogle,
        signUpWithEmail,
        signInWithEmail,
        resendVerificationEmail,
        refreshAuthUser,
        refreshUserProfile,
        logout,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
