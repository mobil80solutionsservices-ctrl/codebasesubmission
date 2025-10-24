import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { authAPI } from '../lib/api';

type User = {
  id: string;
  email: string;
  full_name: string;
  account_type: 'individual' | 'organization';
  subscription_status: string;
  subscription_plan: string;
  subscription_renewal_date?: string;
  organization_id?: string;
};

type Profile = User;

interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  requestOtp: (email: string) => Promise<void>;
  verifyOtp: (email: string, otp: string) => Promise<{ user?: User; needsRole?: boolean }>;
  setRole: (email: string, role: 'individual' | 'organization') => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setProfile: (profile: Profile | null) => void;
  setUser: (user: User | null) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = async () => {
    // For OTP-based auth, we don't need to fetch profile separately
    // The profile is already stored in state after verifyOtp
    return;
  };

  useEffect(() => {
    const initializeAuth = async () => {
      if (authAPI.isAuthenticated()) {
        try {
          // Restore user profile from localStorage
          const storedUser = localStorage.getItem('codebase_user');
          if (storedUser) {
            const userProfile = JSON.parse(storedUser);
            setUser(userProfile);
            setProfile(userProfile);
          }
        } catch (error) {
          console.error('Auth initialization failed:', error);
          authAPI.signOut();
        }
      }
      setLoading(false);
    };

    initializeAuth();
  }, []);

  const requestOtp = async (email: string) => {
    await authAPI.requestOtp(email);
  };

  const verifyOtp = async (email: string, otp: string) => {
    const response = await authAPI.verifyOtp(email, otp);
    if (response.user) {
      setUser(response.user);
      setProfile(response.user);
      localStorage.setItem('codebase_user', JSON.stringify(response.user));
    }
    return response; // Return the full response so components can check needsRole
  };

  const setRole = async (email: string, role: 'individual' | 'organization') => {
    const response = await authAPI.setRole(email, role);
    // Update local state and localStorage with the response from backend
    if (response.user) {
      setProfile(response.user);
      setUser(response.user);
      localStorage.setItem('codebase_user', JSON.stringify(response.user));
    } else if (profile) {
      // Fallback to updating existing profile
      const updatedProfile = { ...profile, account_type: role };
      setProfile(updatedProfile);
      setUser(updatedProfile);
      localStorage.setItem('codebase_user', JSON.stringify(updatedProfile));
    }
  };

  const signOut = async () => {
    authAPI.signOut();
    setUser(null);
    setProfile(null);
  };

  const refreshProfile = async () => {
    await fetchProfile();
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      profile, 
      loading, 
      requestOtp, 
      verifyOtp, 
      setRole, 
      signOut, 
      refreshProfile,
      setProfile,
      setUser
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
