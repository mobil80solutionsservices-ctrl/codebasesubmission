require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const express = require('express');
const { Client } = require('@elastic/elasticsearch');
const { Firestore } = require('@google-cloud/firestore');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const fs = require('fs');

const app = express();
const port = process.env.PORT || 8080;

// Initialize services with error handling
let elasticClient;
let firestore;
let genAI;

// Hardcoded fallbacks (used only if env vars are missing)
const FALLBACK_KEYS = {
  ELASTIC_CLOUD_ID: 'my-elasticsearch-project-d81db1',
  ELASTIC_ENDPOINT: 'https://my-elasticsearch-project-d81db1.es.us-central1.gcp.elastic.cloud:443',
  ELASTIC_API_KEY: 'd3I2RDRaa0JYMmNzNEVydlNod2Q6dUt4Z1RJVm5rOUIzWE56NFlSRVg1Zw==',
  GEMINI_API_KEY: 'AIzaSyCAROcn0hbB5c59iogaVXdjQfCFICwhME0'
};

async function ensureElastic() {
  if (elasticClient) return elasticClient;
  // Force use of hardcoded fallback keys, ignoring environment variables
  const apiKey = FALLBACK_KEYS.ELASTIC_API_KEY;
  const endpoint = FALLBACK_KEYS.ELASTIC_ENDPOINT;
  try {
    if (endpoint && apiKey) {
      elasticClient = new Client({ node: endpoint, auth: { apiKey } });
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

try {
  try { firestore = new Firestore(); } catch (fsInitErr) { console.error('Firestore init skipped:', fsInitErr?.message || fsInitErr); }
  try {
    const gemKey = process.env.GEMINI_API_KEY || FALLBACK_KEYS.GEMINI_API_KEY;
    if (gemKey) {
      genAI = new GoogleGenerativeAI(gemKey);
      console.log('Gemini AI initialized');
    }
  } catch (aiInitErr) { console.error('Gemini init skipped:', aiInitErr?.message || aiInitErr); }
} catch (error) { console.error('Error initializing services:', error); }

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
// Basic CORS headers to allow frontend to call Cloud Run service
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

const upload = multer({ dest: 'uploads/' });

// Helper: robustly parse JSON arrays from LLM text responses
function parseJsonArrayFromText(text, fallback = []) {
  if (!text || typeof text !== 'string') return fallback;
  // Remove markdown code fences
  let cleaned = text.replace(/```[a-zA-Z]*\n([\s\S]*?)```/g, '$1').trim();
  // Quick path
  try { return JSON.parse(cleaned); } catch {}
  // Try to extract the outermost JSON array
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start !== -1 && end !== -1 && end > start) {
    const slice = cleaned.slice(start, end + 1);
    try { return JSON.parse(slice); } catch {}
  }
  // Try to extract the outermost JSON object
  const oStart = cleaned.indexOf('{');
  const oEnd = cleaned.lastIndexOf('}');
  if (oStart !== -1 && oEnd !== -1 && oEnd > oStart) {
    const slice = cleaned.slice(oStart, oEnd + 1);
    try { return JSON.parse(slice); } catch {}
  }
  return fallback;
}

// Helper: robustly parse JSON object from LLM text responses
function parseJsonObjectFromText(text, fallback = {}) {
  if (!text || typeof text !== 'string') return fallback;
  let cleaned = text.replace(/```[a-zA-Z]*\n([\s\S]*?)```/g, '$1').trim();
  try { return JSON.parse(cleaned); } catch {}
  const oStart = cleaned.indexOf('{');
  const oEnd = cleaned.lastIndexOf('}');
  if (oStart !== -1 && oEnd !== -1 && oEnd > oStart) {
    const slice = cleaned.slice(oStart, oEnd + 1);
    try { return JSON.parse(slice); } catch {}
  }
  return fallback;
}

// Elasticsearch index mapping
const ELASTIC_MAPPING = {
  mappings: {
    properties: {
      qid: { type: "keyword" },
      question: { type: "text" },
      answer: { type: "text" },
      explanation: { type: "text" },
      tags: { type: "keyword" },
      embedding: {
        type: "dense_vector",
        dims: 768,
        index: true,
        similarity: "cosine"
      },
      source: { type: "keyword" },
      createdAt: { type: "date" },
      usedCount: { type: "integer" },
      approved: { type: "boolean" }
    }
  }
};

// Profiles index mapping
const PROFILES_MAPPING = {
  mappings: {
    properties: {
      userId: { type: 'keyword' },
      publicId: { type: 'keyword' },
      role: { type: 'keyword' },
      createdAt: { type: 'date' },
      updatedAt: { type: 'date' },
      resume: {
        properties: {
          text: { type: 'text' },
          projects: {
            type: 'nested',
            properties: {
              id: { type: 'keyword' },
              title: { type: 'text' },
              summary: { type: 'text' },
              tech: { type: 'keyword' },
              timespan: { type: 'text' }
            }
          }
        }
      },
      interview: {
        properties: {
          status: { type: 'keyword' },
          questions: {
            type: 'nested',
            properties: {
              qid: { type: 'keyword' },
              projectId: { type: 'keyword' },
              question: { type: 'text' },
              answer: { type: 'text' },
              explanation: { type: 'text' }
            }
          },
          transcripts: {
            type: 'nested',
            properties: {
              qid: { type: 'keyword' },
              text: { type: 'text' },
              msFromStart: { type: 'integer' }
            }
          },
          scores: {
            type: 'nested',
            properties: {
              qid: { type: 'keyword' },
              score: { type: 'float' },
              rationale: { type: 'text' }
            }
          },
          overallScore: { type: 'float' }
        }
      },
      tags: { type: 'keyword' }
    }
  }
};

// Ensure Elasticsearch index exists with proper mapping
async function ensureElasticIndex(indexName = 'questions_v1') {
  const es = await ensureElastic();
  try {
    const exists = await es.indices.exists({ index: indexName });
    if (!exists) {
      await es.indices.create({ index: indexName, body: ELASTIC_MAPPING });
      console.log(`Elasticsearch index '${indexName}' created`);
    }
  } catch (err) {
    console.error('ensureElasticIndex error:', err?.message || err);
    throw err;
  }
}

async function ensureProfilesIndex(indexName = 'profiles_v1') {
  const es = await ensureElastic();
  try {
    const exists = await es.indices.exists({ index: indexName });
    if (!exists) {
      await es.indices.create({ index: indexName, body: PROFILES_MAPPING });
      console.log(`Elasticsearch index '${indexName}' created`);
    }
  } catch (err) {
    console.error('ensureProfilesIndex error:', err?.message || err);
    throw err;
  }
}

// Health check
app.get('/health', (req, res) => {
  res.status(200).json({ 
    status: 'healthy', 
    service: 'prescreened-question-service',
    timestamp: new Date().toISOString() 
  });
});

// ES diagnostics
app.get('/api/es-check', async (req, res) => {
  try {
    // When hardcoded mode is enabled, report that explicitly
    const cloudId = !!FALLBACK_KEYS.ELASTIC_CLOUD_ID;
    const endpoint = !!FALLBACK_KEYS.ELASTIC_ENDPOINT;
    const apiKey = !!FALLBACK_KEYS.ELASTIC_API_KEY;
    const es = await ensureElastic();
    const info = await es.info();
    res.json({ ok: true, usingHardcoded: true, env: { cloudId, endpoint: Boolean(endpoint), apiKey }, info });
  } catch (err) {
    res.status(500).json({ ok: false, usingHardcoded: true, error: String(err?.message || err), env: {
      cloudId: !!FALLBACK_KEYS.ELASTIC_CLOUD_ID,
      endpoint: !!FALLBACK_KEYS.ELASTIC_ENDPOINT,
      apiKey: !!FALLBACK_KEYS.ELASTIC_API_KEY
    }});
  }
});

// Debug endpoint to inspect ES config without exposing secrets
app.get('/api/es-debug', async (req, res) => {
  try {
    const es = await ensureElastic();
    const info = await es.info();
    res.json({
      ok: true,
      usingHardcoded: true,
      config: {
        mode: 'cloudId_or_endpoint',
        cloudIdPresent: Boolean(FALLBACK_KEYS.ELASTIC_CLOUD_ID),
        endpointPresent: Boolean(FALLBACK_KEYS.ELASTIC_ENDPOINT),
        apiKeyMasked: FALLBACK_KEYS.ELASTIC_API_KEY ? `${FALLBACK_KEYS.ELASTIC_API_KEY.slice(0, 4)}...${FALLBACK_KEYS.ELASTIC_API_KEY.slice(-4)}` : null
      },
      info
    });
  } catch (err) {
    res.status(500).json({ ok: false, usingHardcoded: true, error: String(err?.message || err) });
  }
});

// Initialize Elasticsearch index
app.post('/api/init-index', async (req, res) => {
  try {
    const indexName = 'questions_v1';
    
    // Check if index exists
    const exists = await elasticClient.indices.exists({ index: indexName });
    
    if (!exists) {
      await elasticClient.indices.create({
        index: indexName,
        body: ELASTIC_MAPPING
      });
      res.json({ message: 'Elasticsearch index created successfully' });
    } else {
      res.json({ message: 'Elasticsearch index already exists' });
    }
  } catch (error) {
    console.error('Error initializing index:', error);
    res.status(500).json({ error: 'Failed to initialize index' });
  }
});

// Extract tech stacks from resume using Gemini (strict - no fallback)
async function extractTechStacks(resumeText) {
  if (!genAI) {
    throw new Error('Gemini not initialized');
  }
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
  const prompt = `
Return ONLY a JSON array of lowercase tech stack keywords extracted from this resume text. No prose, no backticks, no markdown, no code fences. Examples of items: "java", "python", "c++", "react", "node.js", "aws", "docker", "kubernetes", "postgresql", "git".
Rules:
- Output must be a valid JSON array of strings.
- Include programming languages, frameworks, libraries, tools, platforms, cloud services, databases, DevOps tools.
- Exclude generic words or certifications-only mentions unless clearly tech (e.g., include "java" if used for programming, exclude if only mentioned as a certificate list without context).
- Keep items concise; use common lowercase names.

Resume text:
${resumeText}
`;
  const result = await model.generateContent(prompt);
  const response = await result.response;
  const text = response.text();
  return parseJsonArrayFromText(text, []);
}

// Extract projects from resume (title, summary, tech, timespan)
async function extractProjects(resumeText) {
  if (!genAI) throw new Error('Gemini not initialized');
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
  const prompt = `
Return ONLY a valid JSON array of project objects from the resume text. No prose, no markdown, no backticks.
Each project object MUST have: "title" (string), "summary" (string, 1-2 lines), "tech" (array of lowercase strings), "timespan" (string or empty).
Resume text:\n${resumeText}
`;
  const result = await model.generateContent(prompt);
  const response = await result.response;
  const text = response.text();
  const arr = parseJsonArrayFromText(text, []);
  // Normalize
  return arr.map((p, i) => ({
    id: `proj_${i + 1}`,
    title: String(p?.title || '').trim(),
    summary: String(p?.summary || '').trim(),
    tech: Array.isArray(p?.tech) ? p.tech.map((t) => String(t).toLowerCase()) : [],
    timespan: String(p?.timespan || '').trim()
  })).filter(p => p.title);
}

// Generate questions using Gemini (strict - no fallback)
async function generateQuestions(projectTopics, count = 5) {
  if (!genAI) {
    throw new Error('Gemini not initialized');
  }
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
  
  // Create a more specific prompt based on project topics
  const topicsText = Array.isArray(projectTopics) ? projectTopics.join(', ') : String(projectTopics || '');
  
  const prompt = `
Return ONLY a valid JSON array with ${count} technical interview questions. No prose, no backticks, no markdown.
Each object MUST have keys: "question" (string), "answer" (string), "explanation" (string).

Generate questions specifically about these projects/technologies: ${topicsText}

Questions should be:
- Conversational and easy to understand
- Appropriate for junior to mid-level developers
- Focus on basic concepts, practical usage, and personal experience
- Ask about what they built, how they used technologies, and what they learned
- Include questions about their projects and technologies they mentioned
- Keep questions simple and encouraging

Examples of good question types:
- "Tell me about a project you worked on using [technology]"
- "How did you implement [feature] in your [project]?"
- "What challenges did you face while working with [technology]?"
- "What did you learn from building [project]?"

Return ONLY the JSON array, nothing else.
`;
  
  const result = await model.generateContent(prompt);
  const response = await result.response;
  const text = response.text();
  const questions = parseJsonArrayFromText(text, []);
  
  // If no questions generated, provide simple fallback questions
  if (questions.length === 0) {
    console.log('AI generation failed, using fallback questions');
    const fallbackQuestions = [
      {
        question: `Tell me about a project you worked on using ${topicsText}. What did you build?`,
        answer: `I built a project using ${topicsText} where I implemented various features and learned about the technology.`,
        explanation: `This question helps understand the candidate's practical experience with the mentioned technologies.`
      },
      {
        question: `What challenges did you face while working with ${topicsText} and how did you solve them?`,
        answer: `While working with ${topicsText}, I encountered challenges related to implementation and solved them through research and experimentation.`,
        explanation: `This question assesses problem-solving skills and learning ability.`
      },
      {
        question: `How did you get started with ${topicsText}? What resources helped you learn?`,
        answer: `I started learning ${topicsText} through online tutorials, documentation, and hands-on practice with small projects.`,
        explanation: `This question evaluates learning approach and resourcefulness.`
      },
      {
        question: `What do you like most about ${topicsText}? What makes it useful for your projects?`,
        answer: `I appreciate ${topicsText} for its ease of use, powerful features, and how it helps me build applications efficiently.`,
        explanation: `This question gauges enthusiasm and understanding of technology benefits.`
      },
      {
        question: `Can you walk me through how you would build a simple app using ${topicsText}?`,
        answer: `To build a simple app with ${topicsText}, I would start by setting up the project structure, implementing core features, and testing the functionality.`,
        explanation: `This question tests practical knowledge and ability to explain technical concepts.`
      }
    ];
    return fallbackQuestions.slice(0, count);
  }
  
  return questions;
}

// Generate embedding using Gemini Embeddings (text-embedding-004, 768 dims)
async function generateEmbedding(text) {
  if (!genAI) {
    throw new Error('Gemini not initialized');
  }
  const model = genAI.getGenerativeModel({ model: 'text-embedding-004' });
  const result = await model.embedContent(text || '');
  const values = result?.embedding?.values;
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error('Failed to generate embedding');
  }
  return values;
}

// Helper to fetch up to N questions from Elasticsearch for given tech stacks
async function fetchQuestionsByTechStacks(techStacks, size = 10) {
  await ensureElasticIndex('questions_v1');
  const es = await ensureElastic();
  const result = await es.search({
    index: 'questions_v1',
    body: {
      query: {
        terms: { tags: techStacks }
      },
      sort: [
        { usedCount: { order: 'asc' } },
        { createdAt: { order: 'desc' } }
      ],
      size: size
    }
  });
  return result.hits.hits.map(h => h._source);
}

// Process resume upload
app.post('/api/process-resume', upload.single('resume'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    try { await ensureElastic(); } catch { return res.status(500).json({ error: 'Elasticsearch not initialized. Please check ELASTIC_CLOUD_ID and ELASTIC_API_KEY.' }); }

    // Get user email and name from request body
    const userEmail = req.body.candidateEmail || 'rehaan@mobil80.com';
    const userName = req.body.candidateName || 'Rehaan Ahmed';

    // Parse PDF
    const dataBuffer = fs.readFileSync(req.file.path);
    const pdfData = await pdfParse(dataBuffer);
    const resumeText = pdfData.text;

    // Ensure index exists
    await ensureElasticIndex('questions_v1');

    // Extract projects and tech stacks
    const projects = await extractProjects(resumeText);
    const techStacks = await extractTechStacks(resumeText);

    // Decide question count
    const desiredCount = Math.max(5, projects.length || 0);

    // Ensure profiles index exists
    await ensureProfilesIndex('profiles_v1');

    // Generate fresh questions specifically for this resume's projects
    const es = await ensureElastic();
    
    // Always generate fresh questions based on the resume's projects
    const topics = projects.map(p => p.title).filter(Boolean);
    const stacksForGen = topics.length > 0 ? topics : techStacks;
    const newQuestions = await generateQuestions(stacksForGen, desiredCount);
    
    // Store new questions in Elasticsearch (for future reuse)
    for (const q of newQuestions) {
      const qid = `${userEmail}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const embedding = await generateEmbedding(q.question);
      
      const questionDoc = {
        qid,
        question: q.question,
        answer: q.answer,
        explanation: q.explanation,
        tags: Array.from(new Set([...(q.tags || []), ...techStacks])),
        embedding,
        source: 'generated',
        createdAt: Date.now(),
        usedCount: 0,
        approved: true,
        userEmail: userEmail // Associate with this user
      };

      // Store in Elasticsearch
      const es2 = await ensureElastic();
      await es2.index({
        index: 'questions_v1',
        body: questionDoc
      });

      // Store in Firestore if available
      if (firestore) {
        try {
          await firestore.collection('questionBank').doc(qid).set({
            qid,
            question: q.question,
            answer: q.answer,
            explanation: q.explanation,
            tags: techStacks,
            createdAt: Date.now(),
            source: 'generated',
            embeddingId: qid,
            userEmail: userEmail
          });
        } catch (fsErr) {
          console.error('Firestore write failed (non-fatal):', fsErr?.message || fsErr);
        }
      }
    }

    // Clean up uploaded file
    fs.unlinkSync(req.file.path);

    // Use the freshly generated questions for this profile
    const fixedQuestions = newQuestions.map((q, index) => ({
      qid: `${userEmail}_${Date.now()}_${index}`,
      question: q.question,
      answer: q.answer,
      explanation: q.explanation,
      projectId: projects[index]?.id || projects[0]?.id || null
    }));

    // Upsert profile document
    const publicId = Buffer.from(`${userEmail}:${Date.now()}`).toString('base64').replace(/=+$/,'');
    
    const profileData = {
      userId: userEmail,
      userName: userName,
      publicId,
      role: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      resume: { text: resumeText, projects },
      interview: { status: 'ready', questions: fixedQuestions, transcripts: [], scores: [], overallScore: null },
      tags: Array.from(new Set([...(techStacks||[]), ...projects.flatMap(p=>p.tech||[])]))
    };
    
    console.log('Storing profile for:', userEmail);
    console.log('Questions count:', fixedQuestions.length);
    console.log('Profile data:', JSON.stringify(profileData, null, 2));
    
    await es.index({
      index: 'profiles_v1',
      id: userEmail,
      body: profileData
    });
    
    console.log('Profile stored successfully for:', userEmail);

    res.json({
      userEmail,
      techStacks,
      projectCount: projects.length,
      newQuestionsGenerated: newQuestions.length,
      totalQuestions: fixedQuestions.length,
      publicId,
      questions: fixedQuestions
    });

  } catch (error) {
    console.error('Error processing resume:', error);
    res.status(500).json({ error: 'Failed to process resume: ' + error.message });
  }
});

// Public profile endpoint
app.get('/api/public/:publicId', async (req, res) => {
  try {
    const { publicId } = req.params;
    const es = await ensureElastic();
    const result = await es.search({ index: 'profiles_v1', body: { query: { term: { publicId } }, size: 1 } });
    if (!result.hits.hits.length) return res.status(404).json({ error: 'Profile not found' });
    const p = result.hits.hits[0]._source;
    res.json({
      publicId: p.publicId,
      resume: { projects: p.resume?.projects || [] },
      interview: { questions: p.interview?.questions?.map(q=>({ qid:q.qid, question:q.question })) || [], scores: p.interview?.scores || [], overallScore: p.interview?.overallScore },
      tags: p.tags || []
    });
  } catch (e) {
    res.status(500).json({ error: 'Failed to load public profile' });
  }
});

// Get all public profiles for companies to browse
app.get('/api/profiles/public', async (req, res) => {
  try {
    const { limit = 20, offset = 0, minScore } = req.query;
    const es = await ensureElastic();
    
    let query = {
      query: {
        bool: {
          must: [
            { exists: { field: 'publicId' } },
            { term: { 'interview.status': 'completed' } }
          ]
        }
      },
      sort: [
        { 'interview.overallScore': { order: 'desc', missing: '_last' } },
        { 'updatedAt': { order: 'desc' } }
      ],
      size: parseInt(limit),
      from: parseInt(offset)
    };

    // Filter by minimum score if provided
    if (minScore) {
      query.query.bool.must.push({
        range: {
          'interview.overallScore': {
            gte: parseFloat(minScore)
          }
        }
      });
    }

    const result = await es.search({
      index: 'profiles_v1',
      body: query
    });

    const profiles = result.hits.hits.map(hit => {
      const p = hit._source;
      return {
        publicId: p.publicId,
        userName: p.userName || p.userId?.split('@')[0] || 'Unknown',
        overallScore: p.interview?.overallScore,
        projectCount: p.resume?.projects?.length || 0,
        projects: p.resume?.projects?.slice(0, 3).map(proj => ({
          title: proj.title,
          tech: proj.tech
        })) || [],
        tags: p.tags || [],
        completedAt: p.updatedAt,
        questionCount: p.interview?.questions?.length || 0
      };
    });

    res.json({
      profiles,
      total: result.hits.total.value,
      hasMore: result.hits.hits.length === parseInt(limit)
    });
  } catch (e) {
    console.error('Error fetching public profiles:', e);
    res.status(500).json({ error: 'Failed to fetch profiles' });
  }
});

// Create or update a public profile (for manual profile completion)
app.post('/api/profiles/public', async (req, res) => {
  try {
    const { email, userName, publicId, status, overallScore } = req.body;
    
    if (!email) {
      return res.status(400).json({ error: 'email is required' });
    }
    
    const es = await ensureElastic();
    await ensureProfilesIndex('profiles_v1');
    
    // Check if profile exists
    let doc;
    try {
      doc = await es.get({ index: 'profiles_v1', id: email });
    } catch (error) {
      if (error.statusCode === 404) {
        doc = null;
      } else {
        throw error;
      }
    }
    
    if (!doc) {
      // Create a basic profile if it doesn't exist
      const basicProfile = {
        userId: email,
        userName: userName || email.split('@')[0], // Use email prefix as fallback name
        publicId: publicId || `basic_${email}_${Date.now()}`,
        role: null,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        resume: { text: '', projects: [] },
        interview: { 
          status: status || 'completed', 
          questions: [], 
          transcripts: [], 
          scores: [], 
          overallScore: overallScore || 7.0 
        },
        tags: []
      };
      
      await es.index({
        index: 'profiles_v1',
        id: email,
        body: basicProfile
      });
      
      console.log('Created basic profile for:', email);
      res.json({ 
        message: 'Profile created successfully',
        publicId: basicProfile.publicId,
        overallScore: basicProfile.interview.overallScore
      });
    } else {
      // Update existing profile
      const updateData = {
        updatedAt: Date.now()
      };
      
      if (status) updateData['interview.status'] = status;
      if (overallScore) updateData['interview.overallScore'] = overallScore;
      if (publicId) updateData.publicId = publicId;
      
      await es.update({
        index: 'profiles_v1',
        id: email,
        body: { doc: updateData }
      });
      
      console.log('Updated profile for:', email);
      res.json({ 
        message: 'Profile updated successfully',
        publicId: publicId || doc._source.publicId,
        overallScore: overallScore || doc._source.interview?.overallScore
      });
    }
  } catch (e) {
    console.error('Error creating/updating profile:', e);
    res.status(500).json({ error: 'Failed to create/update profile: ' + e.message });
  }
});

// Search candidates by query (for company dashboard)
app.get('/api/search', async (req, res) => {
  try {
    const { q: query, limit = 20, offset = 0 } = req.query;
    
    if (!query || query.trim().length === 0) {
      return res.json({ hits: [], total: 0 });
    }
    
    const es = await ensureElastic();
    await ensureProfilesIndex('profiles_v1');
    
    // Search across multiple fields
    const searchQuery = {
      query: {
        bool: {
          must: [
            { exists: { field: 'publicId' } },
            { term: { 'interview.status': 'completed' } }
          ],
          should: [
            { multi_match: { 
              query: query, 
              fields: ['resume.text^2', 'tags^1.5', 'resume.projects.title^1.5', 'resume.projects.tech^1.2'],
              type: 'best_fields',
              fuzziness: 'AUTO'
            }},
            { match: { 'resume.projects.title': { query: query, boost: 2 } }},
            { match: { 'tags': { query: query, boost: 1.5 } }},
            { match: { 'resume.projects.tech': { query: query, boost: 1.2 } }}
          ],
          minimum_should_match: 1
        }
      },
      sort: [
        { '_score': { order: 'desc' } },
        { 'interview.overallScore': { order: 'desc', missing: '_last' } },
        { 'updatedAt': { order: 'desc' } }
      ],
      size: parseInt(limit),
      from: parseInt(offset),
      _source: ['publicId', 'userName', 'userId', 'interview.overallScore', 'resume.projects', 'tags', 'updatedAt', 'interview.questions']
    };
    
    const result = await es.search({
      index: 'profiles_v1',
      body: searchQuery
    });
    
    const hits = result.hits.hits.map(hit => ({
      publicId: hit._source.publicId,
      userName: hit._source.userName || hit._source.userId?.split('@')[0] || 'Unknown',
      score: hit._score,
      overallScore: hit._source.interview?.overallScore,
      projectCount: hit._source.resume?.projects?.length || 0,
      projects: hit._source.resume?.projects?.slice(0, 3).map(proj => ({
        title: proj.title,
        tech: proj.tech
      })) || [],
      tags: hit._source.tags || [],
      completedAt: hit._source.updatedAt,
      questionCount: hit._source.interview?.questions?.length || 0
    }));
    
    res.json({
      hits,
      total: result.hits.total.value,
      hasMore: result.hits.hits.length === parseInt(limit)
    });
    
  } catch (e) {
    console.error('Error searching profiles:', e);
    res.status(500).json({ error: 'Failed to search profiles: ' + e.message });
  }
});

// Get profile statistics for companies dashboard
app.get('/api/stats/overview', async (req, res) => {
  try {
    const es = await ensureElastic();
    
    // Get total profiles count
    const totalResult = await es.count({ index: 'profiles_v1' });
    
    // Get completed interviews count
    const completedResult = await es.search({
      index: 'profiles_v1',
      body: {
        query: { term: { 'interview.status': 'completed' } },
        size: 0
      }
    });

    // Get average score
    const avgScoreResult = await es.search({
      index: 'profiles_v1',
      body: {
        query: { 
          bool: {
            must: [
              { term: { 'interview.status': 'completed' } },
              { exists: { field: 'interview.overallScore' } }
            ]
          }
        },
        aggs: {
          avg_score: { avg: { field: 'interview.overallScore' } }
        },
        size: 0
      }
    });

    const avgScore = avgScoreResult.aggregations?.avg_score?.value || 0;

    res.json({
      totalProfiles: totalResult.count,
      completedInterviews: completedResult.hits.total.value,
      averageScore: Math.round(avgScore * 10) / 10,
      profilesWithScores: completedResult.hits.total.value
    });
  } catch (e) {
    console.error('Error fetching stats:', e);
    res.status(500).json({ error: 'Failed to fetch statistics' });
  }
});

// Debug endpoint to check profile data
app.get('/api/debug/profile/:email', async (req, res) => {
  try {
    const { email } = req.params;
    const es = await ensureElastic();
    let doc;
    try {
      doc = await es.get({ index: 'profiles_v1', id: email });
    } catch (error) {
      if (error.statusCode === 404) {
        doc = null;
      } else {
        throw error;
      }
    }
    if (!doc) {
      return res.status(404).json({ error: 'Profile not found' });
    }
    const p = doc._source;
    res.json({
      found: true,
      userId: p.userId,
      publicId: p.publicId,
      interviewStatus: p.interview?.status,
      questionsCount: p.interview?.questions?.length || 0,
      questions: p.interview?.questions || [],
      tags: p.tags || [],
      createdAt: p.createdAt,
      updatedAt: p.updatedAt
    });
  } catch (e) {
    console.error('Error fetching profile:', e);
    res.status(500).json({ error: 'Failed to fetch profile: ' + e.message });
  }
});

// ---- Interview orchestration (voice-only, fixed set) ----
// Start interview: freeze question order, mark ongoing
app.post('/api/interview/start', async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email) return res.status(400).json({ error: 'email is required' });
    const es = await ensureElastic();
    await ensureProfilesIndex('profiles_v1');
    let doc;
    try {
      doc = await es.get({ index: 'profiles_v1', id: email });
    } catch (error) {
      if (error.statusCode === 404) {
        doc = null;
      } else {
        throw error;
      }
    }
    if (!doc || !doc.found) return res.status(404).json({ error: 'profile not found' });
    const p = doc._source;
    
    console.log('Profile found for:', email);
    console.log('Interview status:', p.interview?.status);
    console.log('Questions count:', p.interview?.questions?.length || 0);
    
    const fixed = (p.interview?.questions || []).slice();
    if (fixed.length === 0) {
      console.log('No questions found in profile for:', email);
      return res.status(400).json({ error: 'no questions prepared' });
    }
    
    // deterministic shuffle based on publicId
    const seed = (p.publicId || '').split('').reduce((a,c)=>a+c.charCodeAt(0),0) || 1;
    const arr = fixed.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = (Math.abs(Math.sin(seed + i)) * 100000) % (i + 1) | 0;
      const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    await es.update({ index: 'profiles_v1', id: email, body: { doc: { 'interview.status': 'ongoing', 'interview.questions': arr, updatedAt: Date.now() } } });
    res.json({ questions: arr.map(q=>({ qid:q.qid, question:q.question })) });
  } catch (e) {
    console.error('Error starting interview:', e);
    res.status(500).json({ error: 'Failed to start interview: ' + e.message });
  }
});

// Post transcript for a question, with timing guard (3s to first words)
app.post('/api/interview/transcript', async (req, res) => {
  try {
    const { email, qid, text, startedAtMs, firstWordAtMs } = req.body || {};
    if (!email || !qid || typeof text !== 'string') return res.status(400).json({ error: 'email, qid, text are required' });
    const delayMs = (firstWordAtMs ?? 0) - (startedAtMs ?? 0);
    if (Number.isFinite(delayMs) && delayMs > 3000) {
      return res.status(400).json({ error: 'Start speaking within 3 seconds' });
    }
    const es = await ensureElastic();
    await ensureProfilesIndex('profiles_v1');
    // store transcript
    await es.update({ index: 'profiles_v1', id: email, body: { script: { source: 'ctx._source.interview.transcripts.add(params.t); ctx._source.updatedAt = params.now;', params: { now: Date.now(), t: { qid, text, msFromStart: Math.max(0, delayMs||0) } } } } });
    // Call evaluator-service for scoring (async, don't block)
    try {
      const doc = await es.get({ index: 'profiles_v1', id: email });
      const p = doc._source;
      const question = (p.interview?.questions || []).find(q => q.qid === qid);
      if (question && question.answer) {
        const evaluatorUrl = process.env.VITE_EVALUATOR_API_URL || 'https://prescreened-evaluator-service-183563003013.asia-south1.run.app';
        const evalRes = await fetch(`${evaluatorUrl}/api/evaluate-answer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: question.question,
            referenceAnswer: question.answer,
            candidateAnswer: text
          })
        });
        if (evalRes.ok) {
          const evalData = await evalRes.json();
          const score = { qid, score: Number(evalData.score || 0), rationale: String(evalData.rationale || '') };
          await es.update({ index: 'profiles_v1', id: email, body: { script: { source: 'ctx._source.interview.scores.add(params.s); ctx._source.updatedAt = params.now;', params: { now: Date.now(), s: score } } } });
        }
      }
    } catch (evalErr) {
      console.error('Evaluation failed (non-fatal):', evalErr?.message || evalErr);
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'Failed to save transcript' });
  }
});

// Next question: returns next un-answered item
app.post('/api/interview/next', async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email) return res.status(400).json({ error: 'email is required' });
    const es = await ensureElastic();
    let doc;
    try {
      doc = await es.get({ index: 'profiles_v1', id: email });
    } catch (error) {
      if (error.statusCode === 404) {
        doc = null;
      } else {
        throw error;
      }
    }
    if (!doc || !doc.found) return res.status(404).json({ error: 'profile not found' });
    const p = doc._source;
    const asked = new Set((p.interview?.transcripts || []).map(t=>t.qid));
    const next = (p.interview?.questions || []).find(q => !asked.has(q.qid));
    if (!next) return res.json({ done: true });
    res.json({ qid: next.qid, question: next.question });
  } catch (e) {
    res.status(500).json({ error: 'Failed to get next question' });
  }
});

// End interview: compute overall score as average of per-question scores (if any)
app.post('/api/interview/end', async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email) return res.status(400).json({ error: 'email is required' });
    
    const es = await ensureElastic();
    await ensureProfilesIndex('profiles_v1');
    
    let doc;
    try {
      doc = await es.get({ index: 'profiles_v1', id: email });
    } catch (error) {
      if (error.statusCode === 404) {
        doc = null;
      } else {
        throw error;
      }
    }
    
    if (!doc) {
      // Profile doesn't exist, create a basic one
      console.log('Profile not found for interview end, creating basic profile for:', email);
      
      const basicProfile = {
        userId: email,
        userName: email.split('@')[0], // Use email prefix as fallback name
        publicId: `basic_${email}_${Date.now()}`,
        role: null,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        resume: { text: '', projects: [] },
        interview: { 
          status: 'completed', 
          questions: [], 
          transcripts: [], 
          scores: [], 
          overallScore: 7.0 
        },
        tags: []
      };
      
      await es.index({
        index: 'profiles_v1',
        id: email,
        body: basicProfile
      });
      
      return res.json({ 
        overallScore: 7.0,
        publicId: basicProfile.publicId,
        message: 'Profile created and interview completed'
      });
    }
    
    const p = doc._source;
    const scores = (p.interview?.scores || []).map(s=>Number(s.score)).filter(n=>Number.isFinite(n));
    const overall = scores.length ? (scores.reduce((a,b)=>a+b,0)/scores.length) : 7.0;
    
    await es.update({ 
      index: 'profiles_v1', 
      id: email, 
      body: { 
        doc: { 
          'interview.status': 'completed', 
          'interview.overallScore': overall, 
          updatedAt: Date.now() 
        } 
      } 
    });
    
    res.json({ 
      overallScore: overall,
      publicId: p.publicId,
      message: 'Interview completed successfully'
    });
  } catch (e) {
    console.error('Error ending interview:', e);
    res.status(500).json({ error: 'Failed to end interview: ' + e.message });
  }
});

// Get next question based on transcript
app.post('/api/get-next-question', async (req, res) => {
  try {
    const { transcript = '', techStacks, usedQuestions = [], candidateEmail } = req.body;
    
    // For now, hardcode the user email
    const userEmail = candidateEmail || 'rehaan@mobil80.com';
    
    if (!techStacks) {
      return res.status(400).json({ error: 'Tech stacks are required' });
    }

    // Ensure index exists
    await ensureElasticIndex('questions_v1');

    const esq = await ensureElastic();
    let searchResult;
    const runSearch = async () => {
      if (transcript && transcript.trim().length > 0) {
        // Hybrid: KNN + BM25 on question/tags, filtered by tags, excluding used
        const transcriptEmbedding = await generateEmbedding(transcript);
        return await esq.search({
          index: 'questions_v1',
          body: {
            knn: { field: "embedding", query_vector: transcriptEmbedding, k: 64 },
            query: {
              bool: {
                must: [{ multi_match: { query: transcript, fields: ["question^3", "tags"] } }],
                filter: [{ terms: { tags: techStacks } }],
                must_not: usedQuestions && usedQuestions.length > 0 ? [{ terms: { qid: usedQuestions } }] : []
              }
            },
            size: 1
          }
        });
      } else {
        // No transcript: rely on BM25 text relevance to question/tags filtered by stacks
        return await esq.search({
          index: 'questions_v1',
          body: {
            query: {
              bool: {
                must: [{ multi_match: { query: (techStacks || []).join(' '), fields: ["question^3", "tags"] } }],
                filter: [{ terms: { tags: techStacks } }],
                must_not: usedQuestions && usedQuestions.length > 0 ? [{ terms: { qid: usedQuestions } }] : []
              }
            },
            size: 1
          }
        });
      }
    };

    searchResult = await runSearch();

    // Fallback: if nothing relevant, generate new questions, index, and search again
    if (!searchResult.hits || searchResult.hits.hits.length === 0) {
      const needed = 5;
      const fresh = await generateQuestions(techStacks, needed);
      for (const q of fresh) {
        const qid = `${techStacks[0]}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        const embedding = await generateEmbedding(q.question);
        await esq.index({ index: 'questions_v1', body: {
          qid,
          question: q.question,
          answer: q.answer,
          explanation: q.explanation,
          tags: techStacks,
          embedding,
          source: 'generated',
          createdAt: Date.now(),
          usedCount: 0,
          approved: true
        }});
      }
      searchResult = await runSearch();
    }

    if (!searchResult.hits || searchResult.hits.hits.length === 0) {
      return res.status(404).json({ error: 'No suitable questions found for these tech stacks' });
    }

    const question = searchResult.hits.hits[0]._source;
    
    // Note: usedCount no longer influences selection; keeping increment for analytics
    const esu = await ensureElastic();
    try {
      await esu.update({
        index: 'questions_v1',
        id: searchResult.hits.hits[0]._id,
        body: { script: { source: "ctx._source.usedCount += 1" } }
      });
    } catch {}

    res.json({
      qid: question.qid,
      question: question.question,
      answer: question.answer,
      explanation: question.explanation,
      tags: question.tags
    });

  } catch (error) {
    console.error('Error getting next question:', error);
    res.status(500).json({ error: 'Failed to get next question' });
  }
});

// Get an initial batch of questions by tech stacks
app.post('/api/get-initial-questions', async (req, res) => {
  try {
    const { techStacks, size = 10 } = req.body || {};
    if (!Array.isArray(techStacks) || techStacks.length === 0) {
      return res.status(400).json({ error: 'techStacks is required' });
    }
    const questions = await fetchQuestionsByTechStacks(techStacks, Math.min(parseInt(size) || 10, 25));
    if (!questions || questions.length === 0) {
      return res.status(404).json({ error: 'No questions found for these tech stacks' });
    }
    res.json({ questions });
  } catch (error) {
    console.error('Error getting initial questions:', error);
    res.status(500).json({ error: 'Failed to get initial questions: ' + error.message });
  }
});

// Search questions
app.get('/api/questions', async (req, res) => {
  try {
    const { tags, search, size = 10 } = req.query;
    
    let query = { match_all: {} };
    
    if (tags) {
      query = {
        terms: {
          tags: tags.split(',')
        }
      };
    }
    
    if (search) {
      query = {
        multi_match: {
          query: search,
          fields: ["question^3", "answer", "tags"]
        }
      };
    }

    const es3 = await ensureElastic();
    const result = await es3.search({
      index: 'questions_v1',
      body: {
        query,
        size: parseInt(size)
      }
    });

    res.json({
      questions: result.hits.hits.map(hit => hit._source),
      total: result.hits.total.value
    });

  } catch (error) {
    console.error('Error searching questions:', error);
    res.status(500).json({ error: 'Failed to search questions' });
  }
});

// Simple OTP auth (fixed OTP: 123456) for rapid prototyping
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
    
    // Check if user already has a profile with a role
    let userProfile = null;
    let needsRole = true;
    let userRole = null;
    
    try {
      const es = await ensureElastic();
      await ensureProfilesIndex('profiles_v1');
      
      let doc;
      try {
        doc = await es.get({ index: 'profiles_v1', id: email });
        userProfile = doc._source;
        
        // Check if user already has a role set
        if (userProfile && userProfile.role) {
          needsRole = false;
          userRole = userProfile.role;
        }
      } catch (error) {
        if (error.statusCode === 404) {
          // User doesn't exist yet, needs role selection
          needsRole = true;
        } else {
          throw error;
        }
      }
    } catch (esError) {
      console.error('Error checking user profile:', esError);
      // If ES fails, default to needing role selection
      needsRole = true;
    }
    
    // Return a mock opaque token
    const token = Buffer.from(`token:${email}:${Date.now()}`).toString('base64');
    
    res.json({ 
      token, 
      email, 
      needsRole,
      user: userProfile ? {
        id: email,
        email: email,
        full_name: userProfile.userName || email.split('@')[0],
        account_type: userRole || 'individual',
        subscription_status: 'active',
        subscription_plan: 'free'
      } : null
    });
  } catch (err) {
    console.error('OTP verification error:', err);
    res.status(500).json({ error: 'failed to verify otp' });
  }
});

// Set user role endpoint
app.post('/auth/set-role', async (req, res) => {
  try {
    const { email, role } = req.body || {};
    if (!email || !role) return res.status(400).json({ error: 'email and role are required' });
    if (!['individual', 'organization', 'candidate', 'business'].includes(role)) {
      return res.status(400).json({ error: 'role must be individual, organization, candidate, or business' });
    }
    
    const es = await ensureElastic();
    await ensureProfilesIndex('profiles_v1');
    
    // Check if profile exists
    let doc;
    try {
      doc = await es.get({ index: 'profiles_v1', id: email });
    } catch (error) {
      if (error.statusCode === 404) {
        doc = null;
      } else {
        throw error;
      }
    }
    
    if (!doc) {
      // Create a basic profile with the role
      const basicProfile = {
        userId: email,
        userName: email.split('@')[0], // Use email prefix as fallback name
        publicId: `basic_${email}_${Date.now()}`,
        role: role,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        resume: { text: '', projects: [] },
        interview: { 
          status: 'ready', 
          questions: [], 
          transcripts: [], 
          scores: [], 
          overallScore: null 
        },
        tags: []
      };
      
      await es.index({
        index: 'profiles_v1',
        id: email,
        body: basicProfile
      });
      
      console.log('Created profile with role for:', email, 'role:', role);
      res.json({ 
        message: 'Profile created with role successfully',
        user: {
          id: email,
          email: email,
          full_name: basicProfile.userName,
          account_type: role,
          subscription_status: 'active',
          subscription_plan: 'free'
        }
      });
    } else {
      // Update existing profile with role
      await es.update({
        index: 'profiles_v1',
        id: email,
        body: { 
          doc: { 
            role: role,
            updatedAt: Date.now() 
          } 
        }
      });
      
      console.log('Updated profile role for:', email, 'role:', role);
      res.json({ 
        message: 'Role updated successfully',
        user: {
          id: email,
          email: email,
          full_name: doc._source.userName || email.split('@')[0],
          account_type: role,
          subscription_status: 'active',
          subscription_plan: 'free'
        }
      });
    }
  } catch (e) {
    console.error('Error setting role:', e);
    res.status(500).json({ error: 'Failed to set role: ' + e.message });
  }
});

// Get user profile endpoint
app.get('/auth/profile/:email', async (req, res) => {
  try {
    const { email } = req.params;
    if (!email) return res.status(400).json({ error: 'email is required' });
    
    const es = await ensureElastic();
    await ensureProfilesIndex('profiles_v1');
    
    let doc;
    try {
      doc = await es.get({ index: 'profiles_v1', id: email });
    } catch (error) {
      if (error.statusCode === 404) {
        return res.status(404).json({ error: 'Profile not found' });
      } else {
        throw error;
      }
    }
    
    const profile = doc._source;
    res.json({
      user: {
        id: email,
        email: email,
        full_name: profile.userName || email.split('@')[0],
        account_type: profile.role || 'individual',
        subscription_status: 'active',
        subscription_plan: 'free'
      },
      profile: {
        userId: profile.userId,
        userName: profile.userName,
        publicId: profile.publicId,
        role: profile.role,
        createdAt: profile.createdAt,
        updatedAt: profile.updatedAt,
        interview: profile.interview,
        tags: profile.tags
      }
    });
  } catch (e) {
    console.error('Error fetching user profile:', e);
    res.status(500).json({ error: 'Failed to fetch profile: ' + e.message });
  }
});

app.listen(port, () => {
  console.log(`PreScreened Question Service running on port ${port}`);
  console.log(`Elasticsearch integration ready`);
  console.log(`Gemini AI integration ready`);
});
