# Codebase.AI - Chat with Your Code

An AI-powered platform where developers and organizations can upload their codebases and chat with them like intelligent teammates.

## Features

### Onboarding & Authentication
- Sign up as **Individual Developer** or **Organization**
- Role-based access control for teams
- Simulated payment flow with plan selection

### Plans
- **Individual Plan**: $20/month - Perfect for personal projects
- **Organization Plan**: $100/month - Built for teams with collaboration features

### Dashboard
- View all uploaded projects with file counts and metadata
- Organization accounts can manage team members with roles:
  - **Admin**: Full access and management capabilities
  - **Contributor**: Can upload projects and chat
  - **Viewer**: Can only view and chat
- Quick stats showing projects, indexed files, and team size

### Project Management
- Upload projects with custom aliases (e.g., `@myproject`)
- Each project tracks:
  - Project name and alias
  - Number of files indexed
  - Upload date
  - AI-generated summaries for each file
- Demo data loader to quickly test the platform

### Chat Interface
- Natural language queries about your codebase
- **@context switching**: Target specific projects with `@projectname`
- Cross-project search when no alias is specified
- Smart code retrieval based on:
  - File summaries
  - Component types (UI, API, Logic, Animation, Config, etc.)
  - Tags and keywords
- Syntax-highlighted code blocks in responses
- Copy-to-clipboard functionality

### Example Queries
- `"Show me all API integrations"`
- `"@posturely explain the login flow"`
- `"Find all BLE functions and what they do"`
- `"Give me the same UI as @skilter login page"`

## Getting Started

1. **Sign Up**: Create an account as Individual or Organization
2. **Choose Plan**: Select and activate your subscription
3. **Load Demo Data**: Click "Load Demo Projects" on the dashboard to see example projects
4. **Start Chatting**: Navigate to the Chat page and ask questions about your code

## Demo Projects Included

When you load demo data, you'll get 4 pre-indexed projects:

1. **@posturely** - Flutter posture tracking app
   - Login screen with animations
   - API service with Dio integration

2. **@skilter** - React skills management platform
   - React login form component
   - Axios-based API layer

3. **@sony** - Sony procurement system
   - BLE connectivity helper (Swift)
   - TypeScript procurement API

4. **@urseat** - Office desk finding app
   - BLE beacon triangulation for indoor positioning

## Technology Stack

- **Frontend**: React + TypeScript + Vite
- **Styling**: Tailwind CSS
- **Database**: Supabase (PostgreSQL with RLS)
- **Authentication**: Supabase Auth
- **Icons**: Lucide React

## Database Schema

The application uses a comprehensive schema with:
- User profiles with subscription management
- Organizations and membership management
- Projects and code file indexing
- Chat sessions and message history
- Row-Level Security (RLS) policies for data protection

## Architecture Highlights

- **Role-based Access**: Granular permissions for organization members
- **Smart Search**: AI-powered code summarization and tagging
- **Context-Aware Chat**: Project-scoped or organization-wide queries
- **Real-time Updates**: Instant sync of projects and chat messages
- **Responsive Design**: Works seamlessly on desktop and mobile

## Setup

### Frontend Setup
```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build
```

### Backend Setup (Google Cloud Run)
```bash
# Deploy to Google Cloud Run
gcloud run deploy codebase-service --source . --platform managed --region us-central1 --allow-unauthenticated
```

## Environment Variables

### Frontend (.env)
```bash
# Supabase Configuration
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key

# API Configuration
VITE_API_BASE_URL=https://your-backend-url.run.app
```

### Backend Environment Variables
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

# GitHub OAuth (Optional)
GITHUB_CLIENT_ID=your-github-client-id
GITHUB_CLIENT_SECRET=your-github-client-secret

# Firestore Configuration (Optional)
FIRESTORE_PROJECT_ID=your-firestore-project-id
```

## Development

```bash
# Type check
npm run typecheck

# Lint code
npm run lint
```

## Security

- All database tables protected with Row-Level Security
- Authentication required for all operations
- Organization members can only access their organization's data
- Users can only view/modify their own projects unless shared via organization

## Future Enhancements

- Real zip file upload and extraction
- Advanced AI-powered code generation
- Code similarity detection across projects
- Integration with GitHub/GitLab
- Real payment processing
- Team analytics and insights
