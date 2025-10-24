// API service layer for Codebase.AI backend integration
const API_BASE_URL = import.meta.env.VITE_CODEBASE_API_URL || 'https://codebase-service-183563003013.us-central1.run.app';

// Helper function to get auth token
function getAuthToken() {
  return localStorage.getItem('codebase_token');
}

// Helper function to set auth token and user profile
function setAuthToken(token: string, user?: any) {
  localStorage.setItem('codebase_token', token);
  if (user) {
    localStorage.setItem('codebase_user', JSON.stringify(user));
  }
}

// Helper function to get user profile
function getUserProfile() {
  const userStr = localStorage.getItem('codebase_user');
  return userStr ? JSON.parse(userStr) : null;
}

// Helper function to remove auth token and user profile
function removeAuthToken() {
  localStorage.removeItem('codebase_token');
  localStorage.removeItem('codebase_user');
}

// Helper function for API requests
async function apiRequest(endpoint: string, options: RequestInit = {}) {
  const token = getAuthToken();
  const url = `${API_BASE_URL}${endpoint}`;
  
  const config: RequestInit = {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
      ...options.headers,
    },
  };

  const response = await fetch(url, config);
  
  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Network error' }));
    throw new Error(error.error || `HTTP ${response.status}`);
  }
  
  return response.json();
}

// Authentication API - following PreScreened OTP pattern
export const authAPI = {
  requestOtp: async (email: string) => {
    const response = await fetch(`${API_BASE_URL}/auth/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    return response.json();
  },

  verifyOtp: async (email: string, otp: string) => {
    const response = await fetch(`${API_BASE_URL}/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, otp })
    });
    
    const result = await response.json();
    if (result.token) {
      setAuthToken(result.token, result.user);
    }
    
    return result;
  },

  setRole: async (email: string, role: 'individual' | 'organization') => {
    const response = await fetch(`${API_BASE_URL}/auth/set-role`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, role })
    });
    return response.json();
  },

  signOut: () => {
    removeAuthToken();
  },

  isAuthenticated: () => {
    return !!getAuthToken();
  },
};

// Payment API
export const paymentAPI = {
  activateSubscription: async (plan: 'individual' | 'organization') => {
    return apiRequest('/api/payment/activate', {
      method: 'POST',
      body: JSON.stringify({ plan }),
    });
  },
};

// Organization API
export const organizationAPI = {
  create: async (name: string) => {
    return apiRequest('/api/organizations', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },

  get: async (id: string) => {
    return apiRequest(`/api/organizations/${id}`);
  },

  inviteMember: async (organizationId: string, email: string, role: 'admin' | 'contributor' | 'viewer') => {
    return apiRequest(`/api/organizations/${organizationId}/members`, {
      method: 'POST',
      body: JSON.stringify({ email, role }),
    });
  },

  getMembers: async (organizationId: string) => {
    return apiRequest(`/api/organizations/${organizationId}/members`);
  },

  removeMember: async (organizationId: string, userId: string) => {
    return apiRequest(`/api/organizations/${organizationId}/members/${userId}`, {
      method: 'DELETE',
    });
  },

  getInvitations: async (organizationId: string) => {
    return apiRequest(`/api/organizations/${organizationId}/invitations`);
  },
};

// Invitation API
export const invitationAPI = {
  accept: async (invitationId: string) => {
    return apiRequest(`/api/invitations/${invitationId}/accept`, {
      method: 'POST',
    });
  },

  decline: async (invitationId: string) => {
    return apiRequest(`/api/invitations/${invitationId}/decline`, {
      method: 'POST',
    });
  },
};

// Project API
export const projectAPI = {
  list: async () => {
    return apiRequest('/api/projects');
  },

  upload: async (zipFile: File, name: string, alias: string, organizationId?: string) => {
    const token = getAuthToken();
    const formData = new FormData();
    formData.append('zipFile', zipFile);
    formData.append('name', name);
    formData.append('alias', alias);
    if (organizationId) {
      formData.append('organizationId', organizationId);
    }

    const response = await fetch(`${API_BASE_URL}/api/projects/upload`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Upload failed' }));
      throw new Error(error.error || `HTTP ${response.status}`);
    }

    return response.json();
  },

  get: async (id: string) => {
    return apiRequest(`/api/projects/${id}`);
  },

  delete: async (id: string) => {
    return apiRequest(`/api/projects/${id}`, {
      method: 'DELETE',
    });
  },
};

// Chat API
export const chatAPI = {
  search: async (query: string) => {
    return apiRequest('/api/chat/search', {
      method: 'POST',
      body: JSON.stringify({ query }),
    });
  },

  sendMessage: async (query: string, sessionId?: string) => {
    return apiRequest('/api/chat/message', {
      method: 'POST',
      body: JSON.stringify({ message: query, sessionId }),
    });
  },

  getMessages: async (sessionId: string) => {
    return apiRequest(`/api/chat/sessions/${sessionId}/messages`);
  },
};

// GitHub API
export const githubAPI = {
  connectGitHub: async (): Promise<void> => {
    return new Promise((resolve, reject) => {
      const token = getAuthToken();
      if (!token) {
        reject(new Error('Please log in first'));
        return;
      }

      // Open GitHub OAuth in a popup window
      const popup = window.open(
        `${API_BASE_URL}/api/github/auth?token=${encodeURIComponent(token)}&popup=true`,
        'github-oauth',
        'width=600,height=700,scrollbars=yes,resizable=yes'
      );

      if (!popup) {
        reject(new Error('Popup blocked. Please allow popups for this site.'));
        return;
      }

      // Listen for the popup to close or redirect
      const checkClosed = setInterval(() => {
        if (popup.closed) {
          clearInterval(checkClosed);
          // Don't reject immediately - wait a bit for the message to arrive
          setTimeout(() => {
            reject(new Error('GitHub authorization was cancelled'));
          }, 1000);
        }
      }, 1000);

      // Listen for messages from the popup
      const messageListener = (event: MessageEvent) => {
        console.log('GitHub API received message:', event.data, 'from origin:', event.origin);
        
        if (event.origin !== window.location.origin) {
          console.log('GitHub API ignoring message from different origin');
          return;
        }
        
        if (event.data.type === 'GITHUB_OAUTH_SUCCESS') {
          console.log('GitHub API: OAuth success, resolving promise');
          clearInterval(checkClosed);
          window.removeEventListener('message', messageListener);
          // Close popup after a short delay to ensure message was processed
          setTimeout(() => {
            popup.close();
          }, 500);
          resolve();
        } else if (event.data.type === 'GITHUB_OAUTH_ERROR') {
          console.log('GitHub API: OAuth error, rejecting promise');
          clearInterval(checkClosed);
          window.removeEventListener('message', messageListener);
          popup.close();
          reject(new Error(event.data.error || 'GitHub authorization failed'));
        } else {
          console.log('GitHub API: Unknown message type:', event.data.type);
        }
      };

      window.addEventListener('message', messageListener);
    });
  },
  
  listRepos: async () => {
    return apiRequest('/api/github/repos');
  },
  
  importRepo: async (repoFullName: string, projectName: string, projectAlias: string) => {
    return apiRequest('/api/github/import', {
      method: 'POST',
      body: JSON.stringify({ repoFullName, projectName, projectAlias }),
    });
  },
};

// Health check
export const healthCheck = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/health`);
    return { status: response.ok ? 'healthy' : 'unhealthy' };
  } catch {
    return { status: 'error' };
  }
};
