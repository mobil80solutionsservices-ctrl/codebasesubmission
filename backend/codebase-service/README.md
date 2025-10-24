# Codebase.AI Backend Service

AI-powered backend service for code analysis and chat functionality.

## Setup

### Prerequisites
- Node.js 18+
- Google Cloud SDK
- Elasticsearch cluster
- Vertex AI access

### Installation
```bash
# Install dependencies
npm install

# Deploy to Google Cloud Run
gcloud run deploy codebase-service --source . --platform managed --region us-central1 --allow-unauthenticated
```

## Environment Variables

### Required Environment Variables
```bash
# Google Cloud Configuration
GOOGLE_APPLICATION_CREDENTIALS=path/to/service-account.json
GOOGLE_CLOUD_PROJECT=your-gcp-project-id

# Elasticsearch Configuration
ELASTICSEARCH_URL=https://your-elasticsearch-cluster.es.region.gcp.elastic.cloud:443
ELASTICSEARCH_API_KEY=your-elasticsearch-api-key

# Vertex AI Configuration
VERTEX_AI_PROJECT_ID=your-gcp-project-id
VERTEX_AI_LOCATION=us-central1
```

### Optional Environment Variables
```bash
# GitHub OAuth Integration
GITHUB_CLIENT_ID=your-github-client-id
GITHUB_CLIENT_SECRET=your-github-client-secret

# Firestore Configuration (for persistence)
FIRESTORE_PROJECT_ID=your-firestore-project-id
```

## API Endpoints

### Authentication
- `POST /auth/request-otp` - Request OTP for email
- `POST /auth/verify-otp` - Verify OTP and authenticate
- `POST /auth/set-role` - Set user role (individual/organization)

### Projects
- `GET /api/projects` - Get user's projects
- `POST /api/projects/upload` - Upload project files
- `DELETE /api/projects/:id` - Delete project

### GitHub Integration
- `GET /api/github/repos` - Get user's GitHub repositories
- `POST /api/github/import` - Import repository from GitHub
- `GET /api/github/auth` - GitHub OAuth authorization
- `GET /api/github/callback` - GitHub OAuth callback

### Chat
- `POST /api/chat` - Send chat message and get AI response

### Organizations (Coming Soon)
- `GET /api/organizations` - Get user's organizations
- `POST /api/organizations` - Create organization
- `GET /api/organizations/:id/members` - Get organization members
- `POST /api/organizations/:id/members` - Add organization member

## Features

- **AI-Powered Code Analysis**: Uses Vertex AI for code summarization and tagging
- **Elasticsearch Integration**: Fast semantic search across codebases
- **GitHub Integration**: Import repositories directly from GitHub
- **File Upload**: Support for ZIP file uploads and processing
- **Chat Interface**: Natural language queries about codebases
- **Organization Management**: Role-based access control (coming soon)

## Technology Stack

- **Runtime**: Node.js with Express
- **AI**: Google Vertex AI (Gemini models)
- **Search**: Elasticsearch
- **Storage**: In-memory (with optional Firestore)
- **Authentication**: Custom OTP-based system
- **Deployment**: Google Cloud Run

## Development

```bash
# Start development server
npm start

# Run with nodemon for development
npx nodemon index.js
```

## License

MIT License - see LICENSE file for details.
