# Codebase.AI - Chat with Your Code

An AI-powered platform where developers and organizations can upload their codebases and chat with them like intelligent teammates.

## 🚀 Quick Start

### Prerequisites
- Node.js 18+
- Google Cloud SDK
- Elasticsearch cluster
- Vertex AI access

### Frontend Setup
```bash
# Navigate to frontend directory
cd codebase-main

# Install dependencies
npm install

# Start development server
npm run dev
```

### Backend Setup
```bash
# Navigate to backend directory
cd backend/codebase-service

# Install dependencies
npm install

# Deploy to Google Cloud Run
gcloud run deploy codebase-service --source . --platform managed --region us-central1 --allow-unauthenticated
```

## 📁 Project Structure

```
PreScreened/
├── codebase-main/           # Frontend React application
│   ├── src/
│   │   ├── components/     # Reusable UI components
│   │   ├── contexts/       # React contexts (Auth, etc.)
│   │   ├── lib/           # API clients and utilities
│   │   ├── pages/         # Main application pages
│   │   └── utils/         # Helper functions
│   ├── public/            # Static assets
│   └── dist/              # Production build
├── backend/
│   └── codebase-service/   # Backend Node.js service
│       ├── index.js       # Main server file
│       ├── package.json   # Backend dependencies
│       └── uploads/       # Temporary file storage
├── LICENSE                # MIT License
└── README.md              # This file
```

## 🔧 Environment Variables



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

## ✨ Features

### 🔐 Authentication & Onboarding
- **OTP-based Authentication**: Secure email-based login
- **Role Selection**: Individual Developer or Organization accounts
- **Plan Management**: Simulated payment flow with subscription plans

### 📊 Dashboard
- **Project Overview**: View all uploaded projects with metadata
- **Quick Stats**: File counts, team size, and project metrics
- **Team Management**: Invite members with role-based permissions (coming soon)

### 📁 Project Management
- **File Upload**: Upload ZIP files with custom project aliases
- **GitHub Integration**: Import repositories directly from GitHub
- **AI Analysis**: Automatic code summarization and tagging
- **Project Aliases**: Use `@projectname` for easy reference

### 💬 Chat Interface
- **Natural Language Queries**: Ask questions about your codebase
- **Context Switching**: Target specific projects with `@projectname`
- **Cross-Project Search**: Search across all projects when no alias specified
- **Smart Code Retrieval**: AI-powered semantic search
- **Syntax Highlighting**: Beautiful code blocks with copy functionality

### 🤖 AI-Powered Features
- **Code Summarization**: Automatic analysis of code files
- **Semantic Search**: Find relevant code using natural language
- **Component Classification**: Categorize files (UI, API, Logic, etc.)
- **Intelligent Tagging**: Extract relevant keywords and concepts

## 🛠️ Technology Stack

### Frontend
- **React 18** with TypeScript
- **Vite** for fast development and building
- **Tailwind CSS** for styling
- **Lucide React** for icons

### Backend
- **Node.js** with Express
- **Google Vertex AI** (Gemini models) for AI processing
- **Elasticsearch** for semantic search
- **Google Cloud Run** for deployment
- **GitHub API** for repository integration

### Infrastructure
- **Google Cloud Platform** for hosting and AI services
- **Elasticsearch** for search and indexing
- **GitHub** for OAuth integration

## 🚀 Deployment

### Frontend Deployment
```bash
cd codebase-main
npm run build
# Deploy dist/ folder to your hosting service
```

### Backend Deployment
```bash
cd backend/codebase-service
gcloud run deploy codebase-service --source . --platform managed --region us-central1 --allow-unauthenticated
```

## 📖 Usage Examples

### Chat Queries
```
"Show me all API integrations"
"@myproject explain the login flow"
"Find all BLE functions and what they do"
"Give me the same UI as @otherproject login page"
"How does authentication work in this codebase?"
```

### Project Management
- Upload projects with custom aliases like `@myapp`
- Import from GitHub with automatic analysis
- View project statistics and file counts
- Chat with specific projects using `@projectname`

## 🔒 Security

- **Row-Level Security**: All database operations protected
- **Authentication Required**: All API endpoints secured
- **Organization Isolation**: Users can only access their own data
- **Role-Based Access**: Granular permissions for team members

## 🧪 Development

### Frontend Development
```bash
cd codebase-main
npm run dev          # Start development server
npm run build        # Build for production
npm run typecheck    # TypeScript type checking
npm run lint         # Code linting
```

### Backend Development
```bash
cd backend/codebase-service
npm start            # Start production server
npx nodemon index.js # Start with auto-reload
```

## 📋 API Endpoints

### Authentication
- `POST /auth/request-otp` - Request OTP for email
- `POST /auth/verify-otp` - Verify OTP and authenticate
- `POST /auth/set-role` - Set user role

### Projects
- `GET /api/projects` - Get user's projects
- `POST /api/projects/upload` - Upload project files
- `DELETE /api/projects/:id` - Delete project

### GitHub Integration
- `GET /api/github/repos` - Get user's GitHub repositories
- `POST /api/github/import` - Import repository from GitHub
- `GET /api/github/auth` - GitHub OAuth authorization

### Chat
- `POST /api/chat` - Send chat message and get AI response

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🆘 Support

For questions or issues:
1. Check the documentation above
2. Review the API endpoints
3. Check environment variable configuration
4. Open an issue on GitHub

## 🔮 Future Enhancements

- Real payment processing integration
- Advanced AI-powered code generation
- Code similarity detection across projects
- Enhanced GitHub/GitLab integration
- Team analytics and insights
- Real-time collaboration features
- Mobile application
- VS Code extension
