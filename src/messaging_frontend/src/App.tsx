import { Toaster } from "./components/ui/toaster";
import { Toaster as Sonner } from "./components/ui/sonner";
import { TooltipProvider } from "./components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Messages from "./pages/Messages";
import Dashboard from "./pages/Dashboard";
import Discover from "./pages/Discover";
import Crews from "./pages/Crews";
import StatusPage from "./pages/StatusPage";
import CrewDetail from "./pages/CrewDetail";
import NotFound from "./pages/NotFound";
import Landing from "./pages/Landing";
import Settings from "./pages/Settings";
import VerifyEmail from "./pages/VerifyEmail";
import PasswordReset from "./pages/PasswordReset";
import PublicProfile from "./pages/PublicProfile";
import Wallet from "./pages/Wallet";
import { AddUserPage } from "./pages/AddUser";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AuthProvider } from "./context/AppContext";
import { ThemeProvider } from "./context/ThemeContext";

const queryClient = new QueryClient();

const App = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <ThemeProvider>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/login" element={<Landing initialAuth="login" />} />
              <Route path="/verify-email" element={<VerifyEmail />} />
              <Route path="/reset-password" element={<PasswordReset />} />
              <Route
                path="/crews"
                element={
                  <ProtectedRoute>
                    <Crews />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/crews/:crewId"
                element={
                  <ProtectedRoute>
                    <CrewDetail />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/status"
                element={
                  <ProtectedRoute>
                    <StatusPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/chat"
                element={
                  <ProtectedRoute>
                    <Messages />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <Dashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/discover"
                element={
                  <ProtectedRoute>
                    <Discover />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/wallet"
                element={
                  <ProtectedRoute>
                    <Wallet />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/people"
                element={
                  <ProtectedRoute>
                    <AddUserPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/u/:username" element={<PublicProfile />} />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute>
                    <Settings />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<NotFound />} />
            </Routes>
            </ThemeProvider>
          </BrowserRouter>
        </TooltipProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
};

export default App;
