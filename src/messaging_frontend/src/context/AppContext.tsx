import React, { createContext, useContext, useEffect, useState, FC } from "react";
import type { Identity, ActorSubclass } from "@dfinity/agent";
import type { _SERVICE } from "../../../declarations/messaging_backend/messaging_backend.did";
import { disablePushNotifications } from "../lib/push";
import {
  apiRequest,
  getMyProfile,
  getPublicProfile,
  getSearchSuggestions,
  searchUsers as searchUsersRequest,
  removeMyAvatar,
  updateMyProfile,
  uploadMyAvatar,
} from "../lib/api";
import type {
  AuthUser,
  ProfileUpdateInput,
  PublicProfile,
  UserSearchPage,
  UserSuggestion,
} from "../lib/api";

export type { AuthUser, ProfileUpdateInput, PublicProfile, UserSearchPage, UserSuggestion };

interface ContextType {
  isAuthenticated: boolean | null;
  backendActor: ActorSubclass<_SERVICE> | null;
  identity: Identity | null;
  currentUser: AuthUser | null;
  authError: string | null;
  login: () => void;
  loginWithPassword: (email: string, password: string) => Promise<AuthUser>;
  googleLogin: (credential: string) => Promise<AuthUser>;
  register: (email: string, password: string, username: string) => Promise<string>;
  requestPasswordReset: (email: string) => Promise<string>;
  confirmPasswordReset: (token: string, password: string) => Promise<string>;
  verifyEmail: (token: string) => Promise<string>;
  linkGoogle: (credential: string) => Promise<string>;
  updateProfile: (payload: ProfileUpdateInput) => Promise<AuthUser>;
  uploadAvatar: (file: File) => Promise<AuthUser>;
  removeAvatar: () => Promise<AuthUser>;
  refreshProfile: () => Promise<AuthUser>;
  fetchPublicProfile: (username: string) => Promise<PublicProfile>;
  searchUsers: (query: string, page?: number, pageSize?: number) => Promise<UserSearchPage>;
  searchSuggestions: (query: string) => Promise<UserSuggestion[]>;
  logout: () => Promise<void>;
  registerUser: (username: string) => Promise<any>;
  sendMessage: (receiver: any, text: string) => Promise<boolean>;
  getMessages: (other: any) => Promise<any[]>;
  getUser: (principal: any) => Promise<any>;
  getUserConversations: () => Promise<any[]>;
}

const AuthContext = createContext<ContextType>({
  isAuthenticated: null,
  backendActor: null,
  identity: null,
  currentUser: null,
  authError: null,
  login: () => {},
  loginWithPassword: async () => { throw new Error("Authentication is loading"); },
  googleLogin: async () => { throw new Error("Authentication is loading"); },
  register: async () => { throw new Error("Authentication is loading"); },
  requestPasswordReset: async () => { throw new Error("Authentication is loading"); },
  confirmPasswordReset: async () => { throw new Error("Authentication is loading"); },
  verifyEmail: async () => { throw new Error("Authentication is loading"); },
  linkGoogle: async () => { throw new Error("Authentication is loading"); },
  updateProfile: async () => { throw new Error("Authentication is loading"); },
  uploadAvatar: async () => { throw new Error("Authentication is loading"); },
  removeAvatar: async () => { throw new Error("Authentication is loading"); },
  refreshProfile: async () => { throw new Error("Authentication is loading"); },
  fetchPublicProfile: async () => { throw new Error("Authentication is loading"); },
  searchUsers: async () => { throw new Error("Authentication is loading"); },
  searchSuggestions: async () => { throw new Error("Authentication is loading"); },
  logout: async () => {},
  registerUser: async () => ({ err: "Messaging is not migrated yet" }),
  sendMessage: async () => false,
  getMessages: async () => [],
  getUser: async () => null,
  getUserConversations: async () => [],
});

export const AuthProvider: FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const refreshCurrentUser = async () => {
    try {
      const user = await apiRequest<AuthUser>("/api/auth/me");
      setCurrentUser(user);
      setIsAuthenticated(true);
      setAuthError(null);
      return user;
    } catch (error) {
      setCurrentUser(null);
      setIsAuthenticated(false);
      if (error instanceof Error && error.message !== "Authentication required" && error.message !== "Session expired") {
        setAuthError(error.message);
      }
      throw error;
    }
  };

  useEffect(() => {
    refreshCurrentUser().catch(() => undefined);
  }, []);

  useEffect(() => {
    const expire = () => {
      setCurrentUser(null);
      setIsAuthenticated(false);
      setAuthError("Your session expired. Please sign in again.");
    };
    window.addEventListener("engage:auth-expired", expire);
    return () => window.removeEventListener("engage:auth-expired", expire);
  }, []);

  const applyUser = (user: AuthUser) => {
    setCurrentUser(user);
    setIsAuthenticated(true);
    setAuthError(null);
    return user;
  };

  const loginWithPassword = async (email: string, password: string) => {
    return applyUser(
      await apiRequest<AuthUser>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      }),
    );
  };

  const googleLogin = async (credential: string) => {
    return applyUser(
      await apiRequest<AuthUser>("/api/auth/google", {
        method: "POST",
        body: JSON.stringify({ credential }),
      }),
    );
  };

  const register = async (email: string, password: string, username: string) => {
    const result = await apiRequest<{ message: string }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, username }),
    });
    return result.message;
  };

  const requestPasswordReset = async (email: string) => {
    const result = await apiRequest<{ message: string }>("/api/auth/password-reset/request", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
    return result.message;
  };

  const confirmPasswordReset = async (token: string, password: string) => {
    const result = await apiRequest<{ message: string }>("/api/auth/password-reset/confirm", {
      method: "POST",
      body: JSON.stringify({ token, password }),
    });
    return result.message;
  };

  const verifyEmail = async (token: string) => {
    const result = await apiRequest<{ message: string }>("/api/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ token }),
    });
    return result.message;
  };

  const linkGoogle = async (credential: string) => {
    const result = await apiRequest<{ message: string }>("/api/auth/link/google", {
      method: "POST",
      body: JSON.stringify({ credential }),
    });
    return result.message;
  };

  const updateProfile = async (payload: ProfileUpdateInput) => {
    return applyUser(await updateMyProfile(payload));
  };

  const uploadAvatar = async (file: File) => {
    return applyUser(await uploadMyAvatar(file));
  };

  const removeAvatar = async () => {
    return applyUser(await removeMyAvatar());
  };

  const refreshProfile = async () => {
    return applyUser(await getMyProfile());
  };

  const fetchPublicProfile = (username: string) => getPublicProfile(username);

  const searchUsers = (query: string, page = 1, pageSize = 10) =>
    searchUsersRequest(query, page, pageSize);

  const searchSuggestions = async (query: string) => {
    const result = await getSearchSuggestions(query);
    return result.items;
  };

  const logout = async () => {
    await disablePushNotifications().catch(() => undefined);
    try {
      await apiRequest<{ message: string }>("/api/auth/logout", { method: "POST" });
    } finally {
      setCurrentUser(null);
      setIsAuthenticated(false);
      setAuthError(null);
      localStorage.removeItem("selectedConversationId");
      localStorage.removeItem("messagingAppUser");
    }
  };

  const value: ContextType = {
    isAuthenticated,
    backendActor: null,
    identity: null,
    currentUser,
    authError,
    login: () => {},
    loginWithPassword,
    googleLogin,
    register,
    requestPasswordReset,
    confirmPasswordReset,
    verifyEmail,
    linkGoogle,
    updateProfile,
    uploadAvatar,
    removeAvatar,
    refreshProfile,
    fetchPublicProfile,
    searchUsers,
    searchSuggestions,
    logout,
    // Messaging stays on the legacy boundary until its separate migration phase.
    registerUser: async () => ({ err: "Messaging is not migrated yet" }),
    sendMessage: async () => false,
    getMessages: async () => [],
    getUser: async () => null,
    getUserConversations: async () => [],
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
