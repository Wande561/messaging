import { useState, useEffect, useRef } from "react";
import { ConversationSidebar, ConversationSidebarRef } from "../components/ConversationSidebar";
import { ChatArea } from "../components/ChatArea";
import { AddUserPage } from "./AddUser";
import Wallet from "./Wallet";
import { useAuth } from "../context/AppContext";
import { Button } from "../components/ui/button";
import { useNavigate } from "react-router-dom";
import { Principal } from "@dfinity/principal";
import { useIsMobile } from "../hooks/use-mobile";
import { EngageMark } from "../components/EngageMark";

const Index = () => {
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [currentView, setCurrentView] = useState<'chat' | 'addUser' | 'settings' | 'wallet'>('chat');
  const [conversationsLoaded, setConversationsLoaded] = useState(false);
  const [manuallySelected, setManuallySelected] = useState(false);
  const [showMobileSidebar, setShowMobileSidebar] = useState(true);
  const { isAuthenticated, getUser, currentUser } = useAuth();
  const navigate = useNavigate();
  const conversationSidebarRef = useRef<ConversationSidebarRef>(null);
  const isMobile = useIsMobile();
  
  useEffect(() => {
    if (currentUser && conversationsLoaded && !selectedConversationId && !manuallySelected) {
      const stored = localStorage.getItem('selectedConversationId');
      if (stored) {
        console.log("🔄 Restoring conversation from localStorage:", stored, "manuallySelected:", manuallySelected);
        setSelectedConversationId(stored);
      }
    } else {
      console.log("❌ Skipping localStorage restoration:", {
        currentUser: !!currentUser,
        conversationsLoaded,
        selectedConversationId,
        manuallySelected
      });
    }
  }, [currentUser, conversationsLoaded, selectedConversationId, manuallySelected]);

  useEffect(() => {
    if (isAuthenticated === false) {
      navigate('/');
    }
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    const loadUserInfo = async () => {
      if (selectedConversationId && getUser && currentUser) {
        console.log("🔄 loadUserInfo triggered for:", selectedConversationId, "manuallySelected:", manuallySelected);
        try {
          const userPrincipal = Principal.fromText(selectedConversationId);
          const userData = await getUser(userPrincipal);
          if (userData) {
            console.log("✅ Loaded user data for:", userData.username, "from conversation:", selectedConversationId);
            setSelectedUser(userData);
          } else {
            console.warn("⚠️ Selected user not found");
            setSelectedUser(null);
          }
        } catch (error) {
          console.error("❌ Error loading user info:", error);
          if (error instanceof Error && error.message.includes('Invalid character')) {
            console.warn("⚠️ Invalid principal format, clearing stored conversation");
            setSelectedConversationId(null);
            localStorage.removeItem('selectedConversationId');
          }
          setSelectedUser(null);
        }
      } else {
        setSelectedUser(null);
      }
    };

    if (selectedConversationId && currentUser) {
      loadUserInfo();
    }
  }, [selectedConversationId, getUser, currentUser, manuallySelected]);

  const handleAddUserClick = () => {
    setCurrentView('addUser');
  };

  const handleSettingsClick = () => {
    navigate('/settings');
  };

  const handleWalletClick = () => {
    setCurrentView('wallet');
  };

  const handleBackToChat = () => {
    setCurrentView('chat');
  };

  const handleStartConversation = (userId: string) => {
    setManuallySelected(true); 
    setSelectedConversationId(userId);
    localStorage.setItem('selectedConversationId', userId);
    console.log("🚀 Starting conversation with:", userId);
    setCurrentView('chat');

    if (conversationSidebarRef.current) {
      setTimeout(() => {
        conversationSidebarRef.current?.refreshConversations();
      }, 500); 
    }
  };

  const handleConversationSelect = (conversationId: string) => {
    console.log("💬 Manually selecting conversation:", conversationId);
    setManuallySelected(true); 
    setSelectedConversationId(conversationId);
    localStorage.setItem('selectedConversationId', conversationId);
    
    // On mobile, switch to chat view when conversation is selected
    if (isMobile) {
      setShowMobileSidebar(false);
    }
  };

  const handleBackToSidebar = () => {
    setShowMobileSidebar(true);
  };

  const handleConversationsLoaded = (conversations: any[]) => {
    console.log("📋 handleConversationsLoaded called, manuallySelected:", manuallySelected);
    setConversationsLoaded(true);
    
    if (manuallySelected) {
      console.log("🚫 Skipping conversation auto-selection due to manual selection");
      return;
    }

    const storedConversationId = localStorage.getItem('selectedConversationId');
    
    if (storedConversationId && conversations.length > 0) {
      const storedConversationExists = conversations.some(conv => conv.id === storedConversationId);
      
      if (storedConversationExists) {
        console.log("✅ Restoring stored conversation from conversations list:", storedConversationId);
        setSelectedConversationId(storedConversationId);
      } else {
        console.log("⚠️ Stored conversation not found, selecting first available");
        localStorage.removeItem('selectedConversationId');
        const firstConversationId = conversations[0].id;
        setSelectedConversationId(firstConversationId);
        localStorage.setItem('selectedConversationId', firstConversationId);
      }
    } else if (!storedConversationId && conversations.length > 0) {
      console.log("🔄 No stored conversation, selecting first available");
      const firstConversationId = conversations[0].id;
      setSelectedConversationId(firstConversationId);
      localStorage.setItem('selectedConversationId', firstConversationId);
    }
  };

  const handleMessageSent = () => {
    if (conversationSidebarRef.current) {
      conversationSidebarRef.current.refreshConversations();
    }
  };
  
  if (isAuthenticated === null) {
    return (
      <div className="h-screen bg-white flex items-center justify-center">
        <div className="text-blue-900">Loading...</div>
      </div>
    );
  }

  if (isAuthenticated && currentUser) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-white">
        <header className="container mx-auto flex items-center justify-between px-4 py-8">
          <div className="flex items-center gap-3"><EngageMark className="h-8 w-8 rounded-lg" /><h1 className="text-3xl font-bold text-blue-900">Engage</h1></div>
          <Button variant="outline" onClick={() => navigate("/settings")}>Account settings</Button>
        </header>
        <main className="mx-auto mt-12 max-w-xl rounded-xl bg-white p-8 text-center shadow-lg">
          <h2 className="text-2xl font-bold text-blue-900">Welcome, {currentUser.display_name}</h2>
          <p className="mt-1 text-blue-600">@{currentUser.username}</p>
          <p className="mt-3 text-gray-600">Your profile is ready. Open your conversations to start chatting.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button className="bg-blue-500 text-white hover:bg-blue-600" onClick={() => navigate("/discover")}>
              Discover people
            </Button>
            <Button variant="outline" className="border-blue-300 text-blue-700" onClick={() => navigate(`/u/${encodeURIComponent(currentUser.username)}`)}>
              View public profile
            </Button>
          </div>
        </main>
      </div>
    );
  }

  if (currentView === 'addUser') {
    return (
      <AddUserPage 
        onBack={handleBackToChat}
        onStartConversation={handleStartConversation}
      />
    );
  }

  if (currentView === 'wallet') {
    return (
      <Wallet />
    );
  }

  return (
    <div className="h-screen bg-white flex overflow-hidden">
      {/* Mobile layout - toggle between sidebar and chat */}
      {isMobile ? (
        <>
          {showMobileSidebar ? (
            <ConversationSidebar 
              ref={conversationSidebarRef}
              selectedConversationId={selectedConversationId}
              onConversationSelect={handleConversationSelect}
              onConversationsLoaded={handleConversationsLoaded}
              onAddUserClick={handleAddUserClick}
              onSettingsClick={handleSettingsClick}
              onWalletClick={handleWalletClick}
              isMobile={isMobile}
            />
          ) : (
            <ChatArea 
              conversationId={selectedConversationId || undefined}
              conversationName={selectedUser?.username || "Select Conversation"}
              conversationAvatar={selectedUser?.profilePicture || "/placeholder.svg"}
              isOnline={selectedUser?.online || false}
              onMessageSent={handleMessageSent}
              onBackClick={handleBackToSidebar}
              isMobile={isMobile}
            />
          )}
        </>
      ) : (
        /* Desktop layout - show both sidebar and chat */
        <>
          <ConversationSidebar 
            ref={conversationSidebarRef}
            selectedConversationId={selectedConversationId}
            onConversationSelect={handleConversationSelect}
            onConversationsLoaded={handleConversationsLoaded}
            onAddUserClick={handleAddUserClick}
            onSettingsClick={handleSettingsClick}
            onWalletClick={handleWalletClick}
            isMobile={isMobile}
          />
          <ChatArea 
            conversationId={selectedConversationId || undefined}
            conversationName={selectedUser?.username || "Select Conversation"}
            conversationAvatar={selectedUser?.profilePicture || "/placeholder.svg"}
            isOnline={selectedUser?.online || false}
            onMessageSent={handleMessageSent}
            isMobile={isMobile}
          />
        </>
      )}
    </div>
  );
};

export default Index;
