require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const express = require('express');
const { Client: ElasticClient } = require('@elastic/elasticsearch');
const { Firestore } = require('@google-cloud/firestore');
const { GoogleGenAI } = require('@google/genai');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { Octokit } = require('@octokit/rest');
const multer = require('multer');
const AdmZip = require('adm-zip');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const app = express();
const port = process.env.PORT || 8081;

// Initialize services with error handling
let elasticClient;

// Hardcoded fallbacks (same as question-service)
const FALLBACK_KEYS = {
  ELASTIC_CLOUD_ID: 'my-elasticsearch-project-d81db1',
  ELASTIC_ENDPOINT: 'https://my-elasticsearch-project-d81db1.es.us-central1.gcp.elastic.cloud:443',
  ELASTIC_API_KEY: 'd3I2RDRaa0JYMmNzNEVydlNod2Q6dUt4Z1RJVm5rOUIzWE56NFlSRVg1Zw=='
};

const JWT_SECRET = process.env.JWT_SECRET || 'codebase-ai-super-secret-key';

// GitHub OAuth configuration
const GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID || '';
const GITHUB_CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET || '';
const GITHUB_REDIRECT_URI = process.env.GITHUB_REDIRECT_URI || 'https://codebase-service-183563003013.us-central1.run.app/api/github/callback';
const FRONTEND_URL = process.env.FRONTEND_URL || 'https://storage.googleapis.com/codebase-ai-frontend-intervwd/index.html';

async function ensureElastic() {
  if (elasticClient) return elasticClient;
  // Force use of hardcoded fallback keys, ignoring environment variables
  const apiKey = FALLBACK_KEYS.ELASTIC_API_KEY;
  const endpoint = FALLBACK_KEYS.ELASTIC_ENDPOINT;
  try {
    if (endpoint && apiKey) {
      elasticClient = new ElasticClient({ node: endpoint, auth: { apiKey } });
      console.log('[ES] initialized via endpoint (forced hardcoded)', endpoint);
    } else {
      console.error('[ES] missing hardcoded keys', { hasEndpoint: !!endpoint, hasApiKey: !!apiKey });
      throw new Error('Missing hardcoded ELASTIC_ENDPOINT and ELASTIC_API_KEY');
    }
    const info = await elasticClient.info();
    console.log('[ES] info ok', info?.name || 'ok');
    return elasticClient;
  } catch (e) {
    elasticClient = undefined;
    console.error('[ES] init failed:', e?.message || e);
    throw e;
  }
}

// Simple in-memory database for now (fallback)
const users = new Map();
const organizations = new Map();
const organizationMembers = new Map();
const organizationInvitations = new Map();
const codeFiles = new Map();
const chatSessions = new Map();
const chatMessages = new Map();

// Projects will be stored in memory for now
const projects = new Map();

// Helper functions for project operations
async function saveProject(projectData) {
  try {
    // Store in memory
    projects.set(projectData.id, projectData);
    console.log(`[Memory] Saved project: ${projectData.name} (${projectData.alias})`);
  } catch (error) {
    console.error('Error saving project:', error);
  }
}

async function getUserProjects(userEmail, userOrganizationId = null) {
  try {
    // Always use individual user email for search
    const searchOwnerId = getEffectiveOwnerId(userEmail, userOrganizationId);
    
    // Get projects from memory
    const userProjects = [];
    for (const [projectId, project] of projects.entries()) {
      if (project.owner_id === searchOwnerId) {
        userProjects.push(project);
      }
    }
    
    // Sort by uploaded_at descending
    userProjects.sort((a, b) => new Date(b.uploaded_at) - new Date(a.uploaded_at));
    
    console.log(`[Memory] Loaded ${userProjects.length} projects for user ${searchOwnerId}`);
    return userProjects;
  } catch (error) {
    console.error('Error loading user projects:', error);
    return [];
  }
}

async function deleteProject(projectId) {
  try {
    // Delete from memory
    const project = projects.get(projectId);
    if (project) {
      projects.delete(projectId);
      console.log(`[Memory] Deleted project: ${project.name} (${projectId})`);
    } else {
      console.log(`[Memory] Project not found: ${projectId}`);
    }
  } catch (error) {
    console.error('Error deleting project:', error);
  }
}

// Initialize Firestore (optional for now)
let firestore = null;
try {
  firestore = new Firestore({
    projectId: 'intervwd'
  });
  console.log('[Firestore] initialized');
} catch (fsInitErr) {
  console.error('Firestore init failed, using in-memory storage:', fsInitErr?.message || fsInitErr);
}

// Hybrid AI setup: Vertex AI for text generation, Gemini API for embeddings

// Initialize Gemini API for embeddings (higher quota)
let geminiClient = null;
try {
  // Use a dummy API key for now - we'll set this via environment variable
  geminiClient = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || 'dummy-key');
  console.log('[GEMINI] Initialized for embeddings');
} catch (error) {
  console.error('[GEMINI] Failed to initialize:', error);
}

// Helper function to generate embedding using Gemini API (higher quota)
async function generateEmbeddingGemini(text) {
  try {
    if (!geminiClient) {
      throw new Error('Gemini client not initialized');
    }
    
    const model = geminiClient.getGenerativeModel({ model: "text-embedding-004" });
    const result = await model.embedContent(text.substring(0, 2000));
    
    return result.embedding.values;
  } catch (error) {
    console.error('Error generating embedding with Gemini:', error);
    return null;
  }
}

// Initialize Vertex AI for text generation (better quality)
let genAIClient = null;

try {
  const projectId = process.env.VERTEX_AI_PROJECT_ID || 'intervwd';
  const location = process.env.VERTEX_AI_LOCATION || 'us-central1';
  
  // Initialize with Vertex AI configuration
  genAIClient = new GoogleGenAI({
    vertexai: true,
    project: projectId,
    location: location,
  });
  
  console.log(`Vertex AI initialized for project: ${projectId}, location: ${location}`);
} catch (aiInitErr) {
  console.error('Vertex AI init failed:', aiInitErr?.message || aiInitErr);
  process.exit(1); // Exit if Vertex AI fails to initialize
}

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors());

// Configure multer for file uploads
const upload = multer({
  dest: 'uploads/',
  limits: {
    fileSize: 50 * 1024 * 1024 // 50MB limit
  }
});

// OTP Token Middleware (following PreScreened pattern)
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  try {
    // Decode the base64 token (same as PreScreened)
    const decoded = Buffer.from(token, 'base64').toString('utf-8');
    const [prefix, email, timestamp] = decoded.split(':');
    
    if (prefix !== 'token') {
      return res.status(401).json({ error: 'Invalid token format' });
    }

    // Find user by email, or create if doesn't exist (for server restarts)
    let user = users.get(email);
    if (!user) {
      // Recreate user if they don't exist (server restart scenario)
      const userId = uuidv4();
      user = {
        id: userId,
        email,
        full_name: email.split('@')[0], // Use email prefix as name
        account_type: 'individual',
        organization_id: null, // Will be set when user joins an organization
        subscription_plan: '',
        subscription_status: 'inactive',
        subscription_renewal_date: null,
        created_at: new Date().toISOString()
      };
      users.set(email, user);
      console.log(`[AUTH] Recreated user for ${email} after server restart`);
    }

    // Add user info to request
    req.user = { userId: user.id, email: user.email };
    next();
  } catch (error) {
    console.error('Token verification error:', error);
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// Helper function to check organization member permissions
function checkOrganizationPermission(userEmail, organizationId, requiredRole = 'viewer') {
  const user = users.get(userEmail);
  if (!user) return false;

  // If user is not in an organization, they can only access their own data
  if (!user.organization_id || user.organization_id !== organizationId) {
    return false;
  }

  // Check if organization exists
  const org = organizations.get(organizationId);
  if (!org) return false;

  // Owner has all permissions
  if (org.owner_id === user.id) return true;

  // Check member role
  const member = Array.from(organizationMembers.values()).find(
    m => m.organization_id === organizationId && m.user_id === user.id
  );

  if (!member) return false;

  // Define role hierarchy (higher number = more permissions)
  const roleHierarchy = {
    'viewer': 1,
    'contributor': 2,
    'admin': 3
  };

  const userRoleLevel = roleHierarchy[member.role] || 0;
  const requiredRoleLevel = roleHierarchy[requiredRole] || 0;

  return userRoleLevel >= requiredRoleLevel;
}

// Helper function to get user role in organization
function getUserRole(userEmail, organizationId) {
  const user = users.get(userEmail);
  if (!user) return null;
  if (!user.organization_id || user.organization_id !== organizationId) {
    return null;
  }
  const org = organizations.get(organizationId);
  if (!org) return null;
  if (org.owner_id === user.id) return 'owner';
  const member = Array.from(organizationMembers.values()).find(
    m => m.organization_id === organizationId && m.user_id === user.id
  );
  return member ? member.role : null;
}

// Helper function to get the effective owner ID for search (always use individual user email)
function getEffectiveOwnerId(userEmail, userOrganizationId) {
  // Always use the individual user's email, not organization owner's email
  return userEmail;
}

// Helper function to generate code summary
async function generateCodeSummary(content, filename) {
  try {
    const prompt = `Analyze this code file and provide a concise summary (2-3 sentences):

File: ${filename}
Code:
\`\`\`
${content.substring(0, 2000)}
\`\`\`

Summary:`;

    const response = await genAIClient.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt
    });

    const summary = response.text;
    console.log(`[SUMMARY] Generated summary for ${filename}: ${summary.substring(0, 100)}...`);
    return summary;
  } catch (error) {
    console.error(`[SUMMARY] Error generating summary for ${filename}:`, error.message);
    throw new Error(`Summary generation failed: ${error.message}`);
  }
}

// Helper function to classify code component
async function classifyCodeComponent(content, filename) {
  try {
    const prompt = `Classify this code file into one of these categories: component, service, utility, model, test, config, style, or other.

File: ${filename}
Code:
\`\`\`
${content.substring(0, 1000)}
\`\`\`

Category:`;

    const response = await genAIClient.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt
    });

    return response.text.trim().toLowerCase();
  } catch (error) {
    console.error('Error classifying component:', error);
    return 'unknown';
  }
}

// Helper function to extract code tags
async function extractCodeTags(content, filename) {
  try {
    const prompt = `Extract relevant tags/keywords from this code file. Return only a comma-separated list of tags (no explanations):

File: ${filename}
Code:
\`\`\`
${content.substring(0, 1500)}
\`\`\`

Tags:`;

    const response = await genAIClient.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt
    });

    const tagsText = response.text.trim();
    return tagsText.split(',').map(tag => tag.trim().toLowerCase()).filter(tag => tag.length > 0);
  } catch (error) {
    console.error('Error extracting tags:', error);
    return [];
  }
}

// Helper function with retry logic for AI calls
async function retryAICall(aiFunction, maxRetries = 3) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await aiFunction();
    } catch (error) {
      if (error.message.includes('429') && attempt < maxRetries) {
        const delay = Math.pow(2, attempt) * 1000; // Exponential backoff: 2s, 4s, 8s
        console.log(`[AI] Rate limited, retrying in ${delay}ms (attempt ${attempt}/${maxRetries})`);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      throw error;
    }
  }
}

// Combined AI analysis function
async function analyzeCodeFile(content, filename) {
  try {
    const prompt = `Analyze this code file and provide a JSON response with the following structure:

File: ${filename}
Code:
\`\`\`
${content.substring(0, 2000)}
\`\`\`

Please provide a JSON response with:
{
  "summary": "2-3 sentence summary of what this file does",
  "tags": ["tag1", "tag2", "tag3"],
  "component_type": "widget|service|model|screen|utility|other",
  "embedding_text": "Concise description for semantic search"
}

Response:`;

    const response = await retryAICall(() => genAIClient.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt
    }));

    // Parse the JSON response
    const jsonMatch = response.text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('No JSON found in response');
    }
    
    const analysis = JSON.parse(jsonMatch[0]);
    
    // Generate embedding using Gemini API (higher quota)
    let embedding = null;
    try {
      console.log(`[AI] Generating embedding for ${filename} using Gemini API`);
      embedding = await retryAICall(() => generateEmbeddingGemini(analysis.embedding_text));
      if (embedding) {
        console.log(`[AI] Successfully generated embedding for ${filename}`);
      } else {
        console.log(`[AI] Failed to generate embedding for ${filename}`);
      }
    } catch (error) {
      console.log(`[AI] Embedding failed for ${filename}:`, error.message);
      embedding = null;
    }
    
    return {
      summary: analysis.summary,
      tags: analysis.tags,
      componentType: analysis.component_type,
      embedding: embedding
    };
  } catch (error) {
    console.error(`Error analyzing file ${filename}:`, error);
    throw error;
  }
}

// Helper function to generate embedding
async function generateEmbedding(text) {
  try {
    const response = await genAIClient.models.embedContent({
      model: "text-embedding-004",
      contents: text.substring(0, 2000)
    });

    // The response structure is response.embedding.values
    if (response.embedding && response.embedding.values) {
      console.log('[EMBEDDING] Successfully generated embedding, length:', response.embedding.values.length);
      return response.embedding.values;
    } else {
      console.error('[EMBEDDING] Unexpected response structure:', JSON.stringify(response, null, 2));
      return null;
    }
  } catch (error) {
    console.error('Error generating embedding:', error);
    return null;
  }
}

// Initialize Elasticsearch index
// Helper function to get user-specific index name
function getUserIndex(userId) {
  return `codebase_files_${userId.replace(/-/g, '_')}`;
}

// Helper function to ensure user index exists
async function ensureUserIndex(userId) {
  const indexName = getUserIndex(userId);
  
  try {
    const client = await ensureElastic();
    if (!client) return null;
    
    const exists = await client.indices.exists({ index: indexName });
    if (!exists) {
      await client.indices.create({
        index: indexName,
        body: {
          mappings: {
            properties: {
              project_id: { type: 'keyword' },
              project_alias: { type: 'keyword' },
              file_path: { type: 'text' },
              language: { type: 'keyword' },
              code_content: { type: 'text' },
              summary: { type: 'text' },
              component_type: { type: 'keyword' },
              tags: { type: 'keyword' },
              uploaded_at: { type: 'date' },
              embedding: { 
                type: 'dense_vector',
                dims: 768,
                index: true,
                similarity: 'cosine'
              }
            }
          }
        }
      });
      console.log(`[ES] Created user index: ${indexName}`);
    }
    return client;
  } catch (error) {
    console.error(`[ES] Error ensuring user index ${indexName}:`, error);
    return null;
  }
}

async function initializeElasticIndex() {
  try {
    const client = await ensureElastic();
    
    const indexExists = await client.indices.exists({ index: 'codebase_files' });
    if (indexExists) {
      console.log('[ES] Index codebase_files already exists');
      return;
    }

    await client.indices.create({
      index: 'codebase_files',
      body: {
        mappings: {
          properties: {
            project_id: { type: 'keyword' },
            project_alias: { type: 'keyword' },
            file_path: { type: 'text' },
            language: { type: 'keyword' },
            code_content: { type: 'text' },
            summary: { type: 'text' },
            component_type: { type: 'keyword' },
            tags: { type: 'keyword' },
            embedding: { 
              type: 'dense_vector',
              dims: 768,
              index: true,
              similarity: 'cosine'
            },
            uploaded_at: { type: 'date' }
          }
        }
      }
    });
    
    console.log('[ES] Index codebase_files created');
  } catch (error) {
    console.error('[ES] Failed to create index:', error);
  }
}

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'healthy', service: 'codebase-service', timestamp: new Date().toISOString() });
});

// Simple OTP auth (fixed OTP: 123456) for rapid prototyping - following PreScreened pattern
app.post('/auth/request-otp', async (req, res) => {
  try {
    const email = req.body?.email || '';
    if (!email) return res.status(400).json({ error: 'email is required' });
    console.log(`[AUTH] OTP requested for ${email}. Use OTP: 123456`);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'failed to request otp' });
  }
});

app.post('/auth/verify-otp', async (req, res) => {
  try {
    const { email, otp } = req.body || {};
    if (!email || !otp) return res.status(400).json({ error: 'email and otp are required' });
    if (otp !== '123456') return res.status(401).json({ error: 'invalid otp' });
    
    // Check if user exists in memory, if not create one
    let user = users.get(email);
    if (!user) {
      const userId = uuidv4();
      user = {
        id: userId,
        email,
        full_name: email.split('@')[0], // Use email prefix as name
        account_type: 'individual',
        organization_id: null, // Will be set when user joins an organization
        subscription_plan: '',
        subscription_status: 'inactive',
        subscription_renewal_date: null,
        created_at: new Date().toISOString()
      };
      users.set(email, user);
    }

    // Check if user already has an organization_id (they were directly added as a member)
    if (user.organization_id) {
      console.log(`[AUTH] User ${email} already belongs to organization ${user.organization_id}`);
    } else {
      // Check if user has any pending invitations (fallback for old invitation system)
      console.log(`[AUTH] Checking for pending invitations for ${email}`);
      console.log(`[AUTH] Total invitations in memory: ${organizationInvitations.size}`);
      
      const pendingInvitation = Array.from(organizationInvitations.values()).find(
        invitation => invitation.email === email && invitation.status === 'pending'
      );
      
      console.log(`[AUTH] Found pending invitation:`, pendingInvitation);

      if (pendingInvitation) {
        // User has a pending invitation, automatically accept it
        const memberId = uuidv4();
        const memberData = {
          id: memberId,
          organization_id: pendingInvitation.organization_id,
          user_id: user.id,
          role: pendingInvitation.role,
          invited_by: pendingInvitation.invited_by,
          joined_at: new Date().toISOString()
        };

        organizationMembers.set(memberId, memberData);

        // Update user's organization_id and account_type
        user.organization_id = pendingInvitation.organization_id;
        user.account_type = 'organization';
        users.set(email, user);

        // Mark invitation as accepted
        pendingInvitation.status = 'accepted';
        pendingInvitation.accepted_at = new Date().toISOString();
        organizationInvitations.set(pendingInvitation.id, pendingInvitation);

        console.log(`[AUTH] User ${email} automatically joined organization ${pendingInvitation.organization_id} via invitation`);
      }
    }
    
    // Return a mock opaque token (same as PreScreened)
    const token = Buffer.from(`token:${email}:${Date.now()}`).toString('base64');
    res.json({ 
      token, 
      email, 
      needsRole: false, // Always false now, as invitations handle role or user chooses
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        account_type: user.account_type,
        subscription_status: user.subscription_status,
        subscription_plan: user.subscription_plan,
        organization_id: user.organization_id // Include organization_id
      }
    });
  } catch (err) {
    console.error('OTP verification error:', err);
    res.status(500).json({ error: 'failed to verify otp' });
  }
});

app.post('/auth/set-role', async (req, res) => {
  try {
    const { email, role } = req.body || {};
    if (!email || !role) return res.status(400).json({ error: 'email and role are required' });
    
    const user = users.get(email);
    if (user) {
      user.account_type = role;
      users.set(email, user);
    }
    
    res.json({ ok: true });
  } catch (err) {
    console.error('Set role error:', err);
    res.status(500).json({ error: 'failed to set role' });
  }
});

// Payment activation (dummy)
app.post('/api/payment/activate', authenticateToken, async (req, res) => {
  try {
    const { plan } = req.body;
    const userId = req.user.userId;
    const userEmail = req.user.email;
    const email = req.user.email;

    const planDetails = {
      'individual': { plan: 'Individual Plan', price: '$20/month' },
      'organization': { plan: 'Organization Plan', price: '$100/month' }
    };

    const selectedPlan = planDetails[plan] || planDetails['individual'];
    const renewalDate = new Date();
    renewalDate.setDate(renewalDate.getDate() + 30);

    // Update user in memory
    const user = users.get(email);
    if (user) {
      user.subscription_status = 'active';
      user.subscription_plan = selectedPlan.plan;
      user.subscription_renewal_date = renewalDate.toISOString();
      users.set(email, user);
    }

    res.json({ 
      message: 'Payment successful! Account activated.',
      subscription_status: 'active',
      subscription_plan: selectedPlan.plan,
      subscription_renewal_date: renewalDate.toISOString()
    });
  } catch (error) {
    console.error('Payment activation error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Organization management
app.post('/api/organizations', authenticateToken, async (req, res) => {
  try {
    const { name } = req.body;
    const userId = req.user.userId;
    const userEmail = req.user.email;

    const orgId = uuidv4();
    const orgData = {
      id: orgId,
      name,
      owner_id: userId,
      created_at: new Date().toISOString()
    };

    organizations.set(orgId, orgData);

    res.json(orgData);
  } catch (error) {
    console.error('Create organization error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/organizations/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const org = organizations.get(id);
    
    if (!org) {
      return res.status(404).json({ error: 'Organization not found' });
    }

    res.json(org);
  } catch (error) {
    console.error('Get organization error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Organization member management endpoints
app.post('/api/organizations/:id/members', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { email, role } = req.body;
    const userId = req.user.userId;
    const userEmail = req.user.email;

    console.log(`[INVITE] Inviting ${email} with role ${role} to organization ${id}`);
    console.log(`[INVITE] User making request: ${userEmail} (${userId})`);
    console.log(`[INVITE] Total organizations in memory: ${organizations.size}`);
    console.log(`[INVITE] Total users in memory: ${users.size}`);

    if (!email || !role) {
      return res.status(400).json({ error: 'Email and role are required' });
    }

    // Check if organization exists and user is owner
    const org = organizations.get(id);
    console.log(`[INVITE] Organization found:`, org);
    
    if (!org) {
      console.log(`[INVITE] Organization ${id} not found`);
      return res.status(404).json({ error: 'Organization not found' });
    }

    if (org.owner_id !== userId) {
      return res.status(403).json({ error: 'Only organization owners can invite members' });
    }

    // Check if user already exists, if not create them
    let invitedUser = users.get(email);
    if (!invitedUser) {
      const invitedUserId = uuidv4();
      invitedUser = {
        id: invitedUserId,
        email,
        full_name: email.split('@')[0],
        account_type: 'individual',
        subscription_plan: '',
        subscription_status: 'inactive',
        subscription_renewal_date: null,
        created_at: new Date().toISOString()
      };
      users.set(email, invitedUser);
    }

    // Check if user is already a member
    const existingMember = Array.from(organizationMembers.values()).find(
      member => member.organization_id === id && member.user_id === invitedUser.id
    );

    if (existingMember) {
      return res.status(400).json({ error: 'User is already a member of this organization' });
    }

    // Add member directly to organization (no invitation system)
    const memberId = uuidv4();
    const memberData = {
      id: memberId,
      organization_id: id,
      user_id: invitedUser.id,
      role,
      invited_by: userId,
      joined_at: new Date().toISOString()
    };

    organizationMembers.set(memberId, memberData);

    // Update the invited user's organization_id and account_type
    invitedUser.organization_id = id;
    invitedUser.account_type = 'organization';
    users.set(email, invitedUser);

    console.log(`[INVITE] Added ${email} directly to organization ${id} with role ${role}`);

    res.json({
      id: memberId,
      organization_id: id,
      email,
      role,
      invited_by: userId,
      joined_at: memberData.joined_at,
      message: 'Member added successfully'
    });
  } catch (error) {
    console.error('Invite member error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/organizations/:id/members', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.userId;

    // Check if organization exists
    const org = organizations.get(id);
    if (!org) {
      return res.status(404).json({ error: 'Organization not found' });
    }

    // Check if user is owner or member
    const isOwner = org.owner_id === userId;
    const isMember = Array.from(organizationMembers.values()).some(
      member => member.organization_id === id && member.user_id === userId
    );

    if (!isOwner && !isMember) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Get all members
    const members = Array.from(organizationMembers.values())
      .filter(member => member.organization_id === id)
      .map(member => {
        const user = Array.from(users.values()).find(u => u.id === member.user_id);
        return {
          id: member.id,
          user_id: member.user_id,
          role: member.role,
          invited_by: member.invited_by,
          joined_at: member.joined_at,
          profiles: {
            full_name: user ? user.full_name : 'Unknown',
            email: user ? user.email : 'Unknown'
          }
        };
      });

    res.json(members);
  } catch (error) {
    console.error('Get members error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.delete('/api/organizations/:id/members/:userId', authenticateToken, async (req, res) => {
  try {
    const { id, userId: memberUserId } = req.params;
    const currentUserId = req.user.userId;

    // Check if organization exists
    const org = organizations.get(id);
    if (!org) {
      return res.status(404).json({ error: 'Organization not found' });
    }

    // Only owner can remove members
    if (org.owner_id !== currentUserId) {
      return res.status(403).json({ error: 'Only organization owners can remove members' });
    }

    // Find and remove member
    const memberToRemove = Array.from(organizationMembers.values()).find(
      member => member.organization_id === id && member.user_id === memberUserId
    );

    if (!memberToRemove) {
      return res.status(404).json({ error: 'Member not found' });
    }

    // Remove member
    organizationMembers.delete(memberToRemove.id);

    // Update user's organization_id to null
    const user = Array.from(users.values()).find(u => u.id === memberUserId);
    if (user) {
      user.organization_id = null;
      users.set(user.email, user);
    }

    res.json({ message: 'Member removed successfully' });
  } catch (error) {
    console.error('Remove member error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get user role in organization
app.get('/api/user/role/:organizationId', authenticateToken, async (req, res) => {
  try {
    const { organizationId } = req.params;
    const userEmail = req.user.email;
    
    const userRole = getUserRole(userEmail, organizationId);
    
    res.json({
      role: userRole,
      canInviteMembers: userRole === 'owner' || userRole === 'admin',
      canUploadProjects: userRole === 'owner' || userRole === 'admin' || userRole === 'contributor',
      canImportGitHub: userRole === 'owner' || userRole === 'admin' || userRole === 'contributor',
      canViewBilling: userRole === 'owner' || userRole === 'admin'
    });
  } catch (error) {
    console.error('Get user role error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Invitation management endpoints
app.get('/api/organizations/:id/invitations', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.userId;

    // Check if organization exists and user is owner
    const org = organizations.get(id);
    if (!org) {
      return res.status(404).json({ error: 'Organization not found' });
    }

    if (org.owner_id !== userId) {
      return res.status(403).json({ error: 'Only organization owners can view invitations' });
    }

    // Get all pending invitations for this organization
    const invitations = Array.from(organizationInvitations.values())
      .filter(invitation => invitation.organization_id === id && invitation.status === 'pending')
      .map(invitation => ({
        id: invitation.id,
        email: invitation.email,
        role: invitation.role,
        invited_by: invitation.invited_by,
        invited_by_email: invitation.invited_by_email,
        status: invitation.status,
        created_at: invitation.created_at,
        expires_at: invitation.expires_at
      }));

    res.json(invitations);
  } catch (error) {
    console.error('Get invitations error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/invitations/:invitationId/accept', authenticateToken, async (req, res) => {
  try {
    const { invitationId } = req.params;
    const userEmail = req.user.email;
    const userId = req.user.userId;

    // Find the invitation
    const invitation = organizationInvitations.get(invitationId);
    if (!invitation) {
      return res.status(404).json({ error: 'Invitation not found' });
    }

    // Check if invitation is for this user
    if (invitation.email !== userEmail) {
      return res.status(403).json({ error: 'This invitation is not for you' });
    }

    // Check if invitation is still pending
    if (invitation.status !== 'pending') {
      return res.status(400).json({ error: 'Invitation has already been processed' });
    }

    // Check if invitation has expired
    if (new Date(invitation.expires_at) < new Date()) {
      return res.status(400).json({ error: 'Invitation has expired' });
    }

    // Check if user is already a member
    const existingMember = Array.from(organizationMembers.values()).find(
      member => member.organization_id === invitation.organization_id && member.user_id === userId
    );

    if (existingMember) {
      return res.status(400).json({ error: 'You are already a member of this organization' });
    }

    // Add member to organization
    const memberId = uuidv4();
    const memberData = {
      id: memberId,
      organization_id: invitation.organization_id,
      user_id: userId,
      role: invitation.role,
      invited_by: invitation.invited_by,
      joined_at: new Date().toISOString()
    };

    organizationMembers.set(memberId, memberData);

    // Update user's organization_id
    const user = users.get(userEmail);
    if (user) {
      user.organization_id = invitation.organization_id;
      users.set(userEmail, user);
    }

    // Mark invitation as accepted
    invitation.status = 'accepted';
    invitation.accepted_at = new Date().toISOString();
    organizationInvitations.set(invitationId, invitation);

    res.json({
      message: 'Invitation accepted successfully',
      organization_id: invitation.organization_id,
      role: invitation.role
    });
  } catch (error) {
    console.error('Accept invitation error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/invitations/:invitationId/decline', authenticateToken, async (req, res) => {
  try {
    const { invitationId } = req.params;
    const userEmail = req.user.email;

    // Find the invitation
    const invitation = organizationInvitations.get(invitationId);
    if (!invitation) {
      return res.status(404).json({ error: 'Invitation not found' });
    }

    // Check if invitation is for this user
    if (invitation.email !== userEmail) {
      return res.status(403).json({ error: 'This invitation is not for you' });
    }

    // Check if invitation is still pending
    if (invitation.status !== 'pending') {
      return res.status(400).json({ error: 'Invitation has already been processed' });
    }

    // Mark invitation as declined
    invitation.status = 'declined';
    invitation.declined_at = new Date().toISOString();
    organizationInvitations.set(invitationId, invitation);

    res.json({ message: 'Invitation declined successfully' });
  } catch (error) {
    console.error('Decline invitation error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Project upload endpoint - handle multiple files
app.post('/api/projects/upload', authenticateToken, upload.single('zipFile'), async (req, res) => {
  try {
    const { name, alias, organizationId } = req.body;
    const userId = req.user.userId;
    const userEmail = req.user.email;
    const zipFile = req.file;

    // Check permissions if uploading to organization
    if (organizationId) {
      const userRole = getUserRole(userEmail, organizationId);
      if (!userRole || (userRole !== 'owner' && userRole !== 'admin' && userRole !== 'contributor')) {
        return res.status(403).json({ error: 'Only owners, admins, and contributors can upload projects to organizations' });
      }
    }

    if (!zipFile || !name || !alias) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Check permissions for organization projects
    if (organizationId) {
      const user = users.get(userEmail);
      if (!user || !checkOrganizationPermission(userEmail, organizationId, 'contributor')) {
        return res.status(403).json({ error: 'Insufficient permissions to upload projects to this organization' });
      }
    }

    // Check if project with same alias already exists for this user
    const projectAlias = alias.startsWith('@') ? alias : `@${alias}`;
    let existingProject = null;
    
    // Find existing project with same alias from Firestore
    if (firestore) {
      try {
        const snapshot = await firestore.collection('projects')
          .where('alias', '==', projectAlias)
          .where('owner_id', '==', userId)
          .limit(1)
          .get();
        
        if (!snapshot.empty) {
          existingProject = snapshot.docs[0].data();
        }
      } catch (error) {
        console.error('Error checking for existing project:', error);
      }
    }
    
    // Use existing project ID or create new one
    const projectId = existingProject ? existingProject.id : uuidv4();
    
    const projectData = {
      id: projectId,
      name,
      alias: projectAlias,
      owner_id: userId,
      organization_id: organizationId || null,
      uploaded_at: new Date().toISOString(),
      file_count: 0
    };

    // Store/update in memory
    await saveProject(projectData);
    
    // If replacing existing project, delete old files from Elasticsearch
    if (existingProject) {
      try {
        await client.deleteByQuery({
          index: 'codebase_files',
          body: {
            query: {
              term: {
                project_id: projectId
              }
            }
          }
        });
        console.log(`[Upload] Deleted existing files for project ${projectAlias}`);
      } catch (error) {
        console.error('Error deleting existing files:', error);
      }
    }

    // Extract zip file
    const zip = new AdmZip(zipFile.path);
    const tempDir = path.join(__dirname, 'temp', projectId);
    fs.mkdirSync(tempDir, { recursive: true });
    zip.extractAllTo(tempDir, true);
    
    console.log(`[Upload] Extracted zip to: ${tempDir}`);
    console.log(`[Upload] Temp dir contents:`, fs.readdirSync(tempDir));

    // Process files
    const supportedExtensions = ['.js', '.ts', '.tsx', '.py', '.dart', '.swift', '.kt', '.java', '.html', '.css', '.go', '.rs', '.php', '.rb', '.cpp', '.c', '.h', '.vue', '.svelte', '.astro'];
    
    let fileCount = 0;
    const processedFiles = [];

    // Recursively find all supported files
    function findFiles(dir) {
      const items = fs.readdirSync(dir);
      for (const item of items) {
        // Skip macOS metadata files and directories
        if (item.startsWith('__MACOSX') || item.startsWith('._')) {
          continue;
        }
        
        const fullPath = path.join(dir, item);
        const stat = fs.statSync(fullPath);
        
        if (stat.isDirectory()) {
          findFiles(fullPath);
        } else if (stat.isFile()) {
          const ext = path.extname(item).toLowerCase();
          if (supportedExtensions.includes(ext)) {
            processedFiles.push(fullPath);
          }
        }
      }
    }

    findFiles(tempDir);
    
    console.log(`[Upload] Found ${processedFiles.length} files to process:`, processedFiles);

    // Process files in smaller batches to avoid rate limiting
    const batchSize = 5; // Process 5 files at a time
    const batches = [];
    for (let i = 0; i < processedFiles.length; i += batchSize) {
      batches.push(processedFiles.slice(i, i + batchSize));
    }
    
    console.log(`[Upload] Processing ${processedFiles.length} files in ${batches.length} batches of ${batchSize}`);
    
    for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
      const batch = batches[batchIndex];
      console.log(`[Upload] Processing batch ${batchIndex + 1}/${batches.length} (${batch.length} files)`);
      
      for (const filePath of batch) {
      try {
        console.log(`[Upload] Processing file: ${filePath}`);
        console.log(`[Upload] File exists: ${fs.existsSync(filePath)}`);
        const content = fs.readFileSync(filePath, 'utf8');
        const relativePath = path.relative(tempDir, filePath);
        
        // Skip very large files
        if (content.length > 100000) {
          console.log(`Skipping large file: ${relativePath}`);
          continue;
        }
        
        // Skip empty files
        if (content.trim().length === 0) {
          console.log(`Skipping empty file: ${relativePath}`);
          continue;
        }
        
        // Generate summary and tags with error handling
        let summary, tags, componentType, embedding;
        
        try {
          const analysis = await analyzeCodeFile(content, relativePath);
          summary = analysis.summary;
          tags = analysis.tags;
          componentType = analysis.componentType;
          embedding = analysis.embedding;
          
          console.log(`[Upload] Successfully analyzed file ${relativePath}`);
        } catch (error) {
          console.log(`[Upload] Skipping file ${relativePath} due to analysis error:`, error.message);
          continue;
        }
        
        const fileData = {
          id: uuidv4(),
          project_id: projectId,
          project_alias: projectAlias,
          owner_id: getEffectiveOwnerId(userEmail, organizationId), // Always use individual user email
          file_path: relativePath,
          language: path.extname(relativePath).substring(1),
          code_content: content,
          summary,
          component_type: componentType,
          tags,
          uploaded_at: new Date().toISOString()
        };

        // Store in memory
        codeFiles.set(fileData.id, fileData);
        
        // Index in Elasticsearch if available
        if (elasticClient && embedding) {
          try {
            await elasticClient.index({
              index: 'codebase_files',
              id: fileData.id,
              body: {
                ...fileData,
                embedding
              }
            });
            console.log(`[Upload] Indexed file: ${relativePath} in main index`);
          } catch (esError) {
            console.error('Elasticsearch indexing error:', esError);
          }
        }

        fileCount++;
      } catch (error) {
        console.error(`Error processing file ${filePath}:`, error);
      }
    }
    
    // Add delay between batches to avoid rate limiting
    if (batchIndex < batches.length - 1) {
      console.log(`[Upload] Waiting 3 seconds before next batch...`);
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }

    // Update project with file count
    projectData.file_count = fileCount;
    await saveProject(projectData);

    // Clean up temp files
    fs.rmSync(tempDir, { recursive: true, force: true });
    fs.unlinkSync(zipFile.path);

    res.json({
      message: 'Project uploaded successfully',
      project: projectData,
      files_processed: fileCount
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ error: 'Failed to upload project' });
  }
});

// ============================================================================
// GITHUB OAUTH ENDPOINTS
// ============================================================================

// GitHub OAuth - Initiate OAuth flow
app.get('/api/github/auth', (req, res) => {
  try {
    if (!GITHUB_CLIENT_ID) {
      return res.status(500).json({ error: 'GitHub OAuth not configured' });
    }

    // Get token from query parameter or Authorization header
    const token = req.query.token || (req.headers['authorization'] && req.headers['authorization'].split(' ')[1]);
    
    if (!token) {
      return res.status(401).json({ error: 'Access token required' });
    }

    // Decode token to get user info
    let userEmail;
    try {
      const decoded = Buffer.from(token, 'base64').toString('utf-8');
      const [prefix, email, timestamp] = decoded.split(':');
      if (prefix !== 'token') {
        return res.status(401).json({ error: 'Invalid token format' });
      }
      userEmail = email;
    } catch (error) {
      return res.status(401).json({ error: 'Invalid token' });
    }

    const state = Buffer.from(JSON.stringify({
      userId: userEmail, // Using email as userId for now
      email: userEmail,
      timestamp: Date.now()
    })).toString('base64');

    // Check if this is a popup request
    const isPopup = req.query.popup === 'true';
    const redirectUri = isPopup ? `${GITHUB_REDIRECT_URI}?popup=true` : GITHUB_REDIRECT_URI;
    
    const githubAuthUrl = `https://github.com/login/oauth/authorize?client_id=${GITHUB_CLIENT_ID}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=repo&state=${state}`;
    
    res.redirect(githubAuthUrl);
  } catch (error) {
    console.error('GitHub auth initiation error:', error);
    res.status(500).json({ error: 'Failed to initiate GitHub authentication' });
  }
});

// GitHub OAuth - Handle callback
app.get('/api/github/callback', async (req, res) => {
  try {
    const { code, state } = req.query;

    if (!code || !state) {
      return res.redirect(`${FRONTEND_URL}?error=github_auth_failed`);
    }

    // Decode state to get user info
    const stateData = JSON.parse(Buffer.from(state, 'base64').toString('utf-8'));
    const { email } = stateData;

    // Exchange code for access token
    const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({
        client_id: GITHUB_CLIENT_ID,
        client_secret: GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: GITHUB_REDIRECT_URI
      })
    });

    const tokenData = await tokenResponse.json();

    if (tokenData.error || !tokenData.access_token) {
      console.error('GitHub token exchange error:', tokenData);
      return res.redirect(`${FRONTEND_URL}?error=github_token_failed`);
    }

    // Get GitHub user info
    const octokit = new Octokit({ auth: tokenData.access_token });
    const { data: githubUser } = await octokit.users.getAuthenticated();

    // Store GitHub token in user data
    const user = users.get(email);
    if (user) {
      user.github_token = tokenData.access_token;
      user.github_username = githubUser.login;
      users.set(email, user);
    }

    console.log(`[GitHub] User ${email} connected GitHub account: ${githubUser.login}`);

    // Redirect back to frontend with success - check if this is a popup
    const isPopup = req.query.popup === 'true';
    if (isPopup) {
      // For popup flow, redirect to a special callback page
      res.redirect(`${FRONTEND_URL.replace('/index.html', '')}/github-callback.html?github_connected=true&popup=true`);
    } else {
      // For regular flow, redirect normally
      res.redirect(`${FRONTEND_URL}?github_connected=true`);
    }
  } catch (error) {
    console.error('GitHub callback error:', error);
    const isPopup = req.query.popup === 'true';
    if (isPopup) {
      res.redirect(`${FRONTEND_URL.replace('/index.html', '')}/github-callback.html?error=github_callback_failed&popup=true`);
    } else {
      res.redirect(`${FRONTEND_URL}?error=github_callback_failed`);
    }
  }
});

// GitHub - List user's repositories
app.get('/api/github/repos', authenticateToken, async (req, res) => {
  try {
    const email = req.user.email;
    const user = users.get(email);

    if (!user || !user.github_token) {
      return res.status(401).json({ error: 'GitHub not connected. Please connect your GitHub account first.' });
    }

    const octokit = new Octokit({ auth: user.github_token });
    
    // Fetch user's repositories (both owned and accessible)
    const { data: repos } = await octokit.repos.listForAuthenticatedUser({
      sort: 'updated',
      per_page: 100,
      affiliation: 'owner,collaborator,organization_member'
    });

    // Format repository data for frontend
    const formattedRepos = repos.map(repo => ({
      id: repo.id,
      name: repo.name,
      full_name: repo.full_name,
      description: repo.description,
      language: repo.language,
      updated_at: repo.updated_at,
      private: repo.private,
      default_branch: repo.default_branch
    }));

    res.json({ repositories: formattedRepos });
  } catch (error) {
    console.error('GitHub repos list error:', error);
    if (error.status === 401) {
      return res.status(401).json({ error: 'GitHub token expired. Please reconnect your GitHub account.' });
    }
    res.status(500).json({ error: 'Failed to fetch repositories' });
  }
});

// GitHub - Import repository
app.post('/api/github/import', authenticateToken, async (req, res) => {
  try {
    const { repoFullName, projectName, projectAlias } = req.body;
    const userId = req.user.userId;
    const userEmail = req.user.email;
    const email = req.user.email;

    // Check if user is in an organization and has permission to import
    const currentUser = users.get(email);
    if (currentUser && currentUser.organization_id) {
      const userRole = getUserRole(email, currentUser.organization_id);
      if (!userRole || (userRole !== 'owner' && userRole !== 'admin' && userRole !== 'contributor')) {
        return res.status(403).json({ error: 'Only owners, admins, and contributors can import GitHub repositories' });
      }
    }

    if (!repoFullName || !projectName || !projectAlias) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const user = users.get(email);
    if (!user || !user.github_token) {
      return res.status(401).json({ error: 'GitHub not connected' });
    }

    // Check permissions for organization projects
    if (user.organization_id) {
      if (!checkOrganizationPermission(userEmail, user.organization_id, 'contributor')) {
        return res.status(403).json({ error: 'Insufficient permissions to import projects to this organization' });
      }
    }

    const octokit = new Octokit({ auth: user.github_token });
    const [owner, repo] = repoFullName.split('/');

    // Check if project with same alias already exists for this user
    const projectAliasFormatted = projectAlias.startsWith('@') ? projectAlias : `@${projectAlias}`;
    let existingProject = null;
    
    // Find existing project with same alias from memory
    const searchOwnerId = getEffectiveOwnerId(userEmail, null); // Use null like file upload
    for (const [projectId, project] of projects.entries()) {
      if (project.alias === projectAliasFormatted && project.owner_id === searchOwnerId) {
        existingProject = project;
        break;
      }
    }
    
    // Use existing project ID or create new one
    const projectId = existingProject ? existingProject.id : uuidv4();
    
    const projectData = {
      id: projectId,
      name: projectName,
      alias: projectAliasFormatted,
      owner_id: getEffectiveOwnerId(userEmail, null), // Use null like file upload for individual accounts
      source: 'github',
      github_repo: repoFullName,
      uploaded_at: new Date().toISOString(),
      file_count: 0
    };

    // Store/update in memory
    await saveProject(projectData);
    
    // If replacing existing project, delete old files from Elasticsearch
    if (existingProject) {
      try {
        await client.deleteByQuery({
          index: 'codebase_files',
          body: {
            query: {
              term: {
                project_id: projectId
              }
            }
          }
        });
        console.log(`[GitHub] Deleted existing files for project ${projectAliasFormatted}`);
      } catch (error) {
        console.error('Error deleting existing files:', error);
      }
    }

    // Fetch repository contents to detect tech stack
    const { data: rootContents } = await octokit.repos.getContent({
      owner,
      repo,
      path: ''
    });

    // Detect tech stack and get appropriate source directories
    const sourceDirectories = getSourceDirectoriesForTech(rootContents);
    console.log(`[GitHub] Detected source directories for ${repoFullName}:`, sourceDirectories);

    // Fetch and process files from detected source directories
    let fileCount = 0;
    const supportedExtensions = ['.js', '.ts', '.tsx', '.jsx', '.py', '.dart', '.swift', '.kt', '.java', '.html', '.css', '.go', '.rs', '.php', '.rb', '.cpp', '.c', '.h', '.vue', '.svelte', '.astro'];

    console.log(`[GitHub] Starting to process ${sourceDirectories.length} source directories...`);

    for (const dir of sourceDirectories) {
      try {
        console.log(`[GitHub] Fetching files from directory: ${dir}`);
        const files = await fetchDirectoryContentsRecursive(octokit, owner, repo, dir);
        console.log(`[GitHub] Found ${files.length} files in ${dir}`);
        
        for (const file of files) {
          const ext = path.extname(file.path).toLowerCase();
          if (!supportedExtensions.includes(ext)) {
            console.log(`[GitHub] Skipping unsupported file: ${file.path} (${ext})`);
            continue;
          }

          console.log(`[GitHub] Processing file: ${file.path}`);

          try {
            // Fetch file content
            const { data: fileData } = await octokit.repos.getContent({
              owner,
              repo,
              path: file.path
            });

            if (fileData.type !== 'file' || !fileData.content) continue;

            // Decode base64 content
            const content = Buffer.from(fileData.content, 'base64').toString('utf-8');
            
            // Skip very large files
            if (content.length > 100000) {
              console.log(`[GitHub] Skipping large file: ${file.path}`);
              continue;
            }

            // Generate summary and tags using the same approach as file upload
            let summary = 'Code file';
            let tags = ['code'];
            let componentType = 'file';
            let embedding = null;
            
            try {
              const analysis = await analyzeCodeFile(content, file.path);
              summary = analysis.summary;
              tags = analysis.tags;
              componentType = analysis.componentType;
              embedding = analysis.embedding;
              console.log(`[GitHub] Successfully analyzed file ${file.path}`);
            } catch (error) {
              console.log(`[GitHub] Using fallback values for ${file.path} due to analysis error:`, error.message);
            }
            
            const effectiveOwnerId = getEffectiveOwnerId(userEmail, null); // Use null like file upload for individual accounts
            console.log(`[GitHub] Debug - userEmail: ${userEmail}, effectiveOwnerId: ${effectiveOwnerId}`);
            
            const codeFileData = {
              id: uuidv4(),
              project_id: projectId,
              project_alias: projectAliasFormatted,
              owner_id: effectiveOwnerId, // Always use individual user email
              file_path: file.path,
              language: ext.substring(1),
              code_content: content,
              summary,
              component_type: componentType,
              tags,
              uploaded_at: new Date().toISOString()
            };

            // Store in memory
            codeFiles.set(codeFileData.id, codeFileData);
            
            // Index in Elasticsearch if available
            if (elasticClient && embedding) {
              try {
                await elasticClient.index({
                  index: 'codebase_files',
                  id: codeFileData.id,
                  body: {
                    ...codeFileData,
                    embedding
                  }
                });
                console.log(`[GitHub] Indexed file: ${file.path} in main index`);
              } catch (esError) {
                console.error('[GitHub] Elasticsearch indexing error:', esError);
              }
            }

            fileCount++;
          } catch (fileError) {
            console.error(`[GitHub] Error processing file ${file.path}:`, fileError);
          }
        }
      } catch (dirError) {
        console.error(`[GitHub] Error fetching directory ${dir}:`, dirError);
      }
    }

    // If no files were found in detected directories, try scanning the entire repository
    if (fileCount === 0) {
      console.log(`[GitHub] No files found in detected directories, scanning entire repository...`);
      try {
        const allFiles = await fetchDirectoryContentsRecursive(octokit, owner, repo, '');
        console.log(`[GitHub] Found ${allFiles.length} total files in repository`);
        
        for (const file of allFiles) {
          const ext = path.extname(file.path).toLowerCase();
          if (!supportedExtensions.includes(ext)) continue;

          try {
            const { data: fileData } = await octokit.repos.getContent({
              owner,
              repo,
              path: file.path
            });

            if (fileData.type !== 'file' || !fileData.content) continue;

            const content = Buffer.from(fileData.content, 'base64').toString('utf-8');
            
            if (content.length > 100000) continue;

            // Generate summary and tags using the same approach as file upload
            let summary = 'Code file';
            let tags = ['code'];
            let componentType = 'file';
            let embedding = null;
            
            try {
              const analysis = await analyzeCodeFile(content, file.path);
              summary = analysis.summary;
              tags = analysis.tags;
              componentType = analysis.componentType;
              embedding = analysis.embedding;
              console.log(`[GitHub] Successfully analyzed file ${file.path}`);
            } catch (error) {
              console.log(`[GitHub] Using fallback values for ${file.path} due to analysis error:`, error.message);
            }
            
            const codeFileData = {
              id: uuidv4(),
              project_id: projectId,
              project_alias: projectAliasFormatted,
              owner_id: getEffectiveOwnerId(userEmail, null), // Use null like file upload for individual accounts
              file_path: file.path,
              language: ext.substring(1),
              code_content: content,
              summary,
              component_type: componentType,
              tags,
              uploaded_at: new Date().toISOString()
            };

            codeFiles.set(codeFileData.id, codeFileData);
            
            if (elasticClient && embedding) {
              try {
                await elasticClient.index({
                  index: 'codebase_files',
                  id: codeFileData.id,
                  body: {
                    ...codeFileData,
                    embedding
                  }
                });
                console.log(`[GitHub] Indexed file: ${file.path} in main index (fallback)`);
              } catch (esError) {
                console.error('[GitHub] Elasticsearch indexing error:', esError);
              }
            }

            fileCount++;
          } catch (fileError) {
            console.error(`[GitHub] Error processing file ${file.path}:`, fileError);
          }
        }
      } catch (scanError) {
        console.error(`[GitHub] Error scanning entire repository:`, scanError);
      }
    }

    // Update project with file count
    projectData.file_count = fileCount;
    await saveProject(projectData);

    console.log(`[GitHub] Import completed for ${repoFullName}: ${fileCount} files processed`);

    res.json({
      message: 'Repository imported successfully',
      project: projectData,
      files_processed: fileCount
    });
  } catch (error) {
    console.error('[GitHub] Import error:', error);
    res.status(500).json({ error: 'Failed to import repository' });
  }
});

// Helper function to detect source directories based on tech stack
function getSourceDirectoriesForTech(repoContents) {
  const hasFile = (fileName) => repoContents.some(f => f.name === fileName);
  
  if (hasFile('pubspec.yaml')) return ['lib']; // Flutter
  if (hasFile('package.json')) {
    if (hasFile('tsconfig.json')) return ['src', 'lib', 'app', 'components', 'pages', 'utils']; // React/TypeScript
    return ['src', 'lib', 'app'];
  }
  if (hasFile('requirements.txt') || hasFile('setup.py')) return ['src', 'app']; // Python
  if (hasFile('Cargo.toml')) return ['src']; // Rust
  if (hasFile('go.mod')) return ['.']; // Go (all .go files)
  
  // Default: common source directories
  return ['src', 'lib', 'app', 'components', 'pages', 'utils'];
}

// Helper function to recursively fetch directory contents
async function fetchDirectoryContentsRecursive(octokit, owner, repo, dirPath) {
  const files = [];
  
  try {
    const { data: contents } = await octokit.repos.getContent({
      owner,
      repo,
      path: dirPath === '.' ? '' : dirPath
    });

    if (!Array.isArray(contents)) {
      // Single file
      if (contents.type === 'file') {
        files.push(contents);
      }
      return files;
    }

    for (const item of contents) {
      if (item.type === 'file') {
        files.push(item);
      } else if (item.type === 'dir') {
        // Recursively fetch subdirectory contents
        const subFiles = await fetchDirectoryContentsRecursive(octokit, owner, repo, item.path);
        files.push(...subFiles);
      }
    }
  } catch (error) {
    console.error(`[GitHub] Error fetching directory ${dirPath}:`, error.message);
  }

  return files;
}

// ============================================================================
// END GITHUB OAUTH ENDPOINTS
// ============================================================================

// Get user's projects
app.get('/api/projects', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;
    const userEmail = req.user.email;
    
    // Get user's organization information
    const user = users.get(userEmail);
    const userOrganizationId = user?.organization_id || null;
    
    // Get projects from Elasticsearch instead of Firestore
    const projects = await getProjectsFromElasticsearch(userEmail, userOrganizationId);

    res.json(projects);
  } catch (error) {
    console.error('Get projects error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Helper function to get projects from Elasticsearch
async function getProjectsFromElasticsearch(userEmail, userOrganizationId = null) {
  try {
    if (!elasticClient) {
      console.log('[ES] Elasticsearch not available, returning empty projects');
      return [];
    }

        // Always use individual user email for search
    const searchOwnerId = getEffectiveOwnerId(userEmail, userOrganizationId);
    
    // Get all files for the user and group by project
    const searchQuery = {
      index: 'codebase_files',
      body: {
        query: {
          bool: {
            filter: [
              {
                term: {
                  "owner_id.keyword": searchOwnerId
                }
              }
            ]
          }
        },
        size: 1000, // Get all files
        _source: ['project_id', 'project_alias', 'uploaded_at', 'file_path']
      }
    };

    const response = await elasticClient.search(searchQuery);
    
    // Group files by project_alias
    const projectMap = new Map();
    
    if (response.hits && response.hits.hits) {
      response.hits.hits.forEach(hit => {
        const source = hit._source;
        const alias = source.project_alias;
        
        if (!projectMap.has(alias)) {
          projectMap.set(alias, {
            id: source.project_id,
            name: alias.replace('@', ''),
            alias: alias,
            owner_id: searchOwnerId,
            organization_id: userOrganizationId,
            uploaded_at: source.uploaded_at,
            file_count: 0,
            source: 'upload' // Default to upload, could be enhanced to detect GitHub
          });
        }
        
        // Increment file count
        projectMap.get(alias).file_count++;
        
        // Update to latest upload date
        if (new Date(source.uploaded_at) > new Date(projectMap.get(alias).uploaded_at)) {
          projectMap.get(alias).uploaded_at = source.uploaded_at;
        }
      });
    }

    const projects = Array.from(projectMap.values());
    
    // Sort by upload date (newest first)
    projects.sort((a, b) => new Date(b.uploaded_at) - new Date(a.uploaded_at));
    
    console.log(`[ES] Loaded ${projects.length} projects for ${userOrganizationId ? 'organization' : 'user'} ${searchOwnerId}`);
    return projects;
  } catch (error) {
    console.error('Error loading projects from Elasticsearch:', error);
    return [];
  }
}

// Chat search endpoint
app.post('/api/chat/search', authenticateToken, async (req, res) => {
  try {
    const { query } = req.body;
    const userId = req.user.userId;
    const userEmail = req.user.email;

    if (!query) {
      return res.status(400).json({ error: 'Query required' });
    }

    // Parse @project mentions
    const projectAliasMatch = query.match(/@(\w+)/);
    const projectAlias = projectAliasMatch ? `@${projectAliasMatch[1]}` : null;

    // Get accessible projects
    const accessibleProjects = [];
    for (const [projectId, project] of projects.entries()) {
      if (project.owner_id === userId) {
        accessibleProjects.push(project);
      }
    }

    if (accessibleProjects.length === 0) {
      return res.json([]);
    }

    // Search in Elasticsearch if available
    if (elasticClient) {
      try {
        const searchQuery = {
          index: 'codebase_files',
          body: {
            query: {
              bool: {
                must: [
                  {
                    multi_match: {
                      query: query,
                      fields: ['code_content', 'summary', 'tags'],
                      type: 'best_fields',
                      fuzziness: 'AUTO'
                    }
                  }
                ],
                filter: projectAlias ? [
                  { term: { project_alias: projectAlias } }
                ] : [
                  { terms: { project_id: accessibleProjects.map(p => p.id) } }
                ]
              }
            },
            size: 10,
            _source: ['project_id', 'project_alias', 'file_path', 'summary', 'component_type', 'tags']
          }
        };

        const response = await elasticClient.search(searchQuery);
        const results = response.body.hits.hits.map(hit => ({
          id: hit._id,
          project_id: hit._source.project_id,
          project_alias: hit._source.project_alias,
          file_path: hit._source.file_path,
          summary: hit._source.summary,
          component_type: hit._source.component_type,
          tags: hit._source.tags,
          score: hit._score
        }));

        res.json(results);
        return;
      } catch (esError) {
        console.error('Elasticsearch search error:', esError);
      }
    }

    // Fallback to in-memory search
    const results = [];
    for (const [fileId, file] of codeFiles.entries()) {
      const project = accessibleProjects.find(p => p.id === file.project_id);
      if (project && (!projectAlias || file.project_alias === projectAlias)) {
        const content = file.code_content.toLowerCase();
        const queryLower = query.toLowerCase();
        
        if (content.includes(queryLower) || 
            file.summary.toLowerCase().includes(queryLower) ||
            file.tags.some(tag => tag.includes(queryLower))) {
          results.push({
            id: fileId,
            project_id: file.project_id,
            project_alias: file.project_alias,
            file_path: file.file_path,
            summary: file.summary,
            component_type: file.component_type,
            tags: file.tags,
            score: 1.0
          });
        }
      }
    }

    res.json(results.slice(0, 10));
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({ error: 'Search failed' });
  }
});

// Chat message endpoint
app.post('/api/chat/message', authenticateToken, async (req, res) => {
  try {
    const { message, sessionId } = req.body;
    const userId = req.user.userId;
    const userEmail = req.user.email;
    
    // Get user's organization information
    const user = users.get(userEmail);
    const userOrganizationId = user?.organization_id || null;

    if (!message) {
      return res.status(400).json({ error: 'Message required' });
    }

    // Create or get session
    let currentSessionId = sessionId;
    if (!currentSessionId || currentSessionId === 'new-session') {
      currentSessionId = uuidv4();
      chatSessions.set(currentSessionId, {
        id: currentSessionId,
        user_id: userId,
        created_at: new Date().toISOString()
      });
    }

    // Search for relevant code
    let searchResults = [];
    try {
      searchResults = await searchCodebase(message, userEmail, userOrganizationId);
    } catch (searchError) {
      console.error('Search error:', searchError);
      searchResults = [];
    }
    
    // Generate response
    let response = '';
    
    if (searchResults.length > 0) {
      // Determine if this is a specific query (should show 1 result) or general query (should analyze multiple)
      const isSpecificQuery = isSpecificFileQuery(message);
      
      if (isSpecificQuery) {
        // Show only the best match for specific queries
        const bestResult = searchResults[0];
        response = `Here's the code for **${bestResult.file_path}** (${bestResult.project_alias}):\n\n`;
        
        if (bestResult.code_content) {
          response += `\`\`\`${bestResult.language || 'dart'}\n`;
          response += bestResult.code_content;
          response += '\n```\n\n';
          response += '💡 **Tip**: You can copy this code by selecting it and using Ctrl+C (Cmd+C on Mac)\n\n';
        }
      } else {
        // For general queries, analyze multiple results with AI
        response = await generateAIResponse(message, searchResults.slice(0, 3));
      }
    } else {
      response = "I couldn't find any relevant code in your project for that query. Make sure you have uploaded a project first, or try asking about specific functions, classes, or features.";
    }

    // Store messages
    const userMessageId = uuidv4();
    const assistantMessageId = uuidv4();
    
    chatMessages.set(userMessageId, {
      id: userMessageId,
      session_id: currentSessionId,
      role: 'user',
      content: message,
      created_at: new Date().toISOString()
    });
    
    chatMessages.set(assistantMessageId, {
      id: assistantMessageId,
      session_id: currentSessionId,
      role: 'assistant',
      content: response,
      created_at: new Date().toISOString()
    });

    res.json({
      response,
      sessionId: currentSessionId,
      searchResults: searchResults.slice(0, 5)
    });
  } catch (error) {
    console.error('Chat error:', error);
    res.status(500).json({ error: 'Chat failed' });
  }
});

// Helper function to determine if query is asking for a specific file
function isSpecificFileQuery(message) {
  const specificPatterns = [
    /show me the (.+) (?:file|code|screen|page)/i,
    /give me the (.+) (?:file|code|screen|page)/i,
    /what is the (.+) (?:file|code|screen|page)/i,
    /code for (.+) (?:file|screen|page)/i,
    /(.+) (?:file|code|screen|page) code/i,
    /show (.+) (?:file|code|screen|page)/i,
    /give (.+) (?:file|code|screen|page)/i
  ];
  
  // Exclude general questions that should get AI analysis
  const generalPatterns = [
    /what (?:services|methods|technologies|patterns)/i,
    /how (?:are|is|do|does)/i,
    /what (?:are|is)/i,
    /explain/i,
    /describe/i,
    /tell me about/i
  ];
  
  const isSpecific = specificPatterns.some(pattern => pattern.test(message));
  const isGeneral = generalPatterns.some(pattern => pattern.test(message));
  
  // Only return true if it's specific AND not general
  return isSpecific && !isGeneral;
}

// Helper function to generate AI response for complex queries
async function generateAIResponse(query, searchResults) {
  try {
    // Prepare context from search results (limit to 3 results and shorter code snippets)
    let context = '';
    searchResults.slice(0, 3).forEach((result, index) => {
      context += `\n${index + 1}. File: ${result.file_path}\n`;
      context += `Summary: ${result.summary}\n`;
      context += `Component Type: ${result.component_type}\n`;
      context += `Tags: ${result.tags.join(', ')}\n`;
      
      // Only include relevant code snippets (first 500 characters)
      if (result.code_content) {
        const codeSnippet = result.code_content.substring(0, 500);
        context += `Code Preview:\n\`\`\`${result.language || 'dart'}\n${codeSnippet}\n\`\`\`\n`;
      }
    });
    
    const prompt = `Based on the following code files from a Flutter/Dart project, provide a focused, practical answer to the user's question.

IMPORTANT GUIDELINES:
- Give a concise, actionable answer (2-3 sentences max)
- Focus on the key patterns and approaches used
- Only show the most relevant code snippets (max 10-15 lines)
- If asked about services, list the main services and their purposes
- If asked about data storage, explain the storage approach briefly
- If asked about authentication, explain the auth method used
- Don't show full file contents unless specifically requested

User Question: ${query}

Relevant Code Files:
${context}

Provide a focused, practical answer:`;

    const response = await genAIClient.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt
    });

    return response.text;
  } catch (error) {
    console.error('AI response generation error:', error);
    throw new Error(`AI response generation failed: ${error.message}`);
  }
}

// Helper function for codebase search
async function searchCodebase(query, userEmail, userOrganizationId = null) {
  try {
    // Search in Elasticsearch if available (primary method)
    if (elasticClient) {
      try {
        // Always use individual user email for search
        const searchOwnerId = getEffectiveOwnerId(userEmail, userOrganizationId);
        
        const searchQuery = {
          index: 'codebase_files',
          body: {
            query: {
              bool: {
                must: [
                  {
                    multi_match: {
                      query: query,
                      fields: ['code_content^2', 'summary^3', 'tags^2', 'file_path^4'],
                      type: 'best_fields',
                      fuzziness: 'AUTO'
                    }
                  }
                ],
                filter: [
                  {
                    term: {
                      "owner_id.keyword": searchOwnerId
                    }
                  }
                ],
                should: [
                  // Boost files with relevant names
                  {
                    wildcard: {
                      'file_path': {
                        value: '*auth*',
                        boost: 5
                      }
                    }
                  },
                  {
                    wildcard: {
                      'file_path': {
                        value: '*login*',
                        boost: 5
                      }
                    }
                  },
                  {
                    wildcard: {
                      'file_path': {
                        value: '*otp*',
                        boost: 5
                      }
                    }
                  },
                  {
                    wildcard: {
                      'file_path': {
                        value: '*signin*',
                        boost: 5
                      }
                    }
                  },
                  {
                    wildcard: {
                      'file_path': {
                        value: '*service*',
                        boost: 2
                      }
                    }
                  }
                ]
              }
            },
            size: 10,
            _source: ['project_id', 'project_alias', 'file_path', 'summary', 'component_type', 'tags', 'code_content', 'language']
          }
        };

        const response = await elasticClient.search(searchQuery);
        console.log('[ES] Search response:', JSON.stringify(response, null, 2));
        
        const results = response.hits.hits.map(hit => ({
          id: hit._id,
          project_id: hit._source.project_id,
          project_alias: hit._source.project_alias,
          file_path: hit._source.file_path,
          summary: hit._source.summary,
          component_type: hit._source.component_type,
          tags: hit._source.tags,
          code_content: hit._source.code_content,
          language: hit._source.language,
          score: hit._score
        }));

        console.log(`[SEARCH] Found ${results.length} results for query: "${query}" for ${userOrganizationId ? 'organization' : 'user'}: ${searchOwnerId}`);
        return results;
      } catch (esError) {
        console.error('Elasticsearch search error:', esError);
      }
    }

    // Fallback to in-memory search (if Elasticsearch is not available)
    console.log(`[SEARCH] Elasticsearch not available, returning empty results for query: "${query}"`);
    return [];

  } catch (error) {
    console.error('Search error:', error);
    return [];
  }
}

// Get chat session messages
app.get('/api/chat/sessions/:sessionId/messages', authenticateToken, async (req, res) => {
  try {
    const { sessionId } = req.params;
    const userId = req.user.userId;
    const userEmail = req.user.email;

    // Verify session belongs to user
    const session = chatSessions.get(sessionId);
    if (!session || session.user_id !== userId) {
      return res.status(404).json({ error: 'Session not found' });
    }

    // Get messages for session
    const messages = [];
    for (const [messageId, message] of chatMessages.entries()) {
      if (message.session_id === sessionId) {
        messages.push(message);
      }
    }

    // Sort by created_at
    messages.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

    res.json(messages);
  } catch (error) {
    console.error('Get messages error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Initialize and start server
async function startServer() {
  try {
    await initializeElasticIndex();

    app.listen(port, '0.0.0.0', () => {
      console.log(`Codebase.AI service running on port ${port}`);
      console.log(`Health check: http://localhost:${port}/health`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();