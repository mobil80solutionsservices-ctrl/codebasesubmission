import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { chatAPI, projectAPI } from '../lib/api';
import { Send, Code2, Loader2, ChevronDown } from 'lucide-react';
import CodeBlock from '../components/CodeBlock';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  context_projects?: string[];
}

interface SearchResult {
  project_alias: string;
  project_name: string;
  file_path: string;
  summary: string;
  code_content: string;
  component_type: string;
  tags: string[];
}

interface Project {
  id: string;
  name: string;
  alias: string;
  file_count: number;
  uploaded_at: string;
}

export default function ChatPage() {
  const { profile } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [showMentions, setShowMentions] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionPosition, setMentionPosition] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    initializeSession();
    loadProjects();
  }, [profile]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const loadProjects = async () => {
    if (!profile) return;
    try {
      const data = await projectAPI.list();
      setProjects(data.projects || []);
    } catch (error) {
      console.error('Error loading projects:', error);
    }
  };

  const initializeSession = async () => {
    if (!profile) return;
    // Session will be created automatically when first message is sent
    setSessionId('new-session');
  };

  const searchCodebase = async (query: string): Promise<SearchResult[]> => {
    try {
      return await chatAPI.search(query);
    } catch (error) {
      console.error('Search error:', error);
      return [];
    }
  };

  const generateResponse = async (query: string, results: SearchResult[]): Promise<string> => {
    if (results.length === 0) {
      return "I couldn't find any relevant code in your projects. Try uploading more projects or refining your query with specific keywords or @project aliases.";
    }

    const projectGroups = results.reduce((acc, result) => {
      if (!acc[result.project_alias]) {
        acc[result.project_alias] = [];
      }
      acc[result.project_alias].push(result);
      return acc;
    }, {} as Record<string, SearchResult[]>);

    let response = `I found ${results.length} relevant ${results.length === 1 ? 'file' : 'files'} across ${Object.keys(projectGroups).length} ${Object.keys(projectGroups).length === 1 ? 'project' : 'projects'}:\n\n`;

    for (const [alias, files] of Object.entries(projectGroups)) {
      response += `**${alias}** (${files[0].project_name})\n\n`;

      for (const file of files) {
        response += `**${file.file_path}**\n`;
        response += `*${file.summary}*\n\n`;
        response += `\`\`\`${file.language || 'text'}\n${file.code_content.slice(0, 500)}${file.code_content.length > 500 ? '\n...' : ''}\n\`\`\`\n\n`;
      }
    }

    return response.trim();
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setInput(value);
    
    // Check for @ mention
    const cursorPosition = e.target.selectionStart || 0;
    const textBeforeCursor = value.substring(0, cursorPosition);
    const lastAtIndex = textBeforeCursor.lastIndexOf('@');
    
    if (lastAtIndex !== -1) {
      // Check if there's a space after @ (which would end the mention)
      const textAfterAt = textBeforeCursor.substring(lastAtIndex + 1);
      if (!textAfterAt.includes(' ')) {
        // Show mention dropdown
        setShowMentions(true);
        setMentionQuery(textAfterAt);
        setMentionPosition(lastAtIndex);
      } else {
        setShowMentions(false);
      }
    } else {
      setShowMentions(false);
    }
  };

  const handleMentionSelect = (project: Project) => {
    const beforeMention = input.substring(0, mentionPosition);
    const afterMention = input.substring(mentionPosition + mentionQuery.length + 1);
    const newInput = `${beforeMention}@${project.alias} ${afterMention}`;
    
    setInput(newInput);
    setShowMentions(false);
    setMentionQuery('');
    
    // Focus back to input
    setTimeout(() => {
      inputRef.current?.focus();
      const newCursorPosition = beforeMention.length + project.alias.length + 2;
      inputRef.current?.setSelectionRange(newCursorPosition, newCursorPosition);
    }, 0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (showMentions) {
      if (e.key === 'Escape') {
        setShowMentions(false);
        e.preventDefault();
      }
    }
  };

  const filteredProjects = projects.filter(project => 
    project.alias.toLowerCase().includes(mentionQuery.toLowerCase()) ||
    project.name.toLowerCase().includes(mentionQuery.toLowerCase())
  );

  const handleSend = async () => {
    if (!input.trim() || !profile) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: input,
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setLoading(true);

    try {
      const response = await chatAPI.sendMessage(input, sessionId === 'new-session' ? undefined : sessionId);
      
      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: response.response,
      };

      setMessages(prev => [...prev, assistantMessage]);
      setSessionId(response.sessionId);
    } catch (error) {
      console.error('Chat error:', error);
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: 'Sorry, I encountered an error while searching your codebase. Please try again.',
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-[calc(100vh-8rem)] flex flex-col bg-white rounded-2xl shadow-sm border border-slate-200">
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center mb-4">
              <Code2 className="w-8 h-8 text-slate-600" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-2">Chat with Your Codebase</h3>
            <p className="text-slate-600 max-w-md mb-6">
              Ask questions about your code, search for implementations, or discover patterns across your projects.
            </p>
            <div className="space-y-2 text-sm text-slate-600">
              <div className="bg-slate-50 px-4 py-2 rounded-lg">
                Try: "Show me all API integrations"
              </div>
              <div className="bg-slate-50 px-4 py-2 rounded-lg">
                Try: "@myproject explain the login flow"
              </div>
              <div className="bg-slate-50 px-4 py-2 rounded-lg">
                Try: "Find all BLE functions and what they do"
              </div>
            </div>
          </div>
        ) : (
          <>
            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-3xl ${
                    message.role === 'user'
                      ? 'bg-slate-900 text-white rounded-2xl rounded-tr-sm'
                      : 'bg-slate-50 text-slate-900 rounded-2xl rounded-tl-sm'
                  } px-4 py-3`}
                >
                  <MessageContent content={message.content} />
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="bg-slate-50 text-slate-900 rounded-2xl rounded-tl-sm px-4 py-3 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Searching your codebase...
                </div>
              </div>
            )}
          </>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="border-t border-slate-200 p-4 relative">
        <div className="flex gap-3">
          <div className="flex-1 relative">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              onKeyPress={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
              placeholder="Ask about your code... (use @project to target specific projects)"
              className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-slate-900 focus:border-transparent outline-none"
              disabled={loading}
            />
            
            {/* Mention Dropdown */}
            {showMentions && filteredProjects.length > 0 && (
              <div className="absolute bottom-full left-0 right-0 mb-2 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto z-10">
                {filteredProjects.map((project) => (
                  <button
                    key={project.id}
                    onClick={() => handleMentionSelect(project)}
                    className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-center justify-between border-b border-slate-100 last:border-b-0"
                  >
                    <div>
                      <div className="font-medium text-slate-900">@{project.alias}</div>
                      <div className="text-sm text-slate-600">{project.name}</div>
                    </div>
                    <div className="text-xs text-slate-500">
                      {project.file_count} files
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            onClick={handleSend}
            disabled={loading || !input.trim()}
            className="px-6 py-3 bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function MessageContent({ content }: { content: string }) {
  const parts = content.split(/```(\w+)?\n([\s\S]*?)```/g);

  return (
    <div className="space-y-3">
      {parts.map((part, index) => {
        if (index % 3 === 0) {
          return part.split('\n').map((line, i) => {
            if (line.startsWith('**') && line.endsWith('**')) {
              return (
                <div key={`${index}-${i}`} className="font-semibold mt-2">
                  {line.replace(/\*\*/g, '')}
                </div>
              );
            }
            if (line.startsWith('*') && line.endsWith('*')) {
              return (
                <div key={`${index}-${i}`} className="text-sm opacity-80 italic">
                  {line.replace(/\*/g, '')}
                </div>
              );
            }
            return line ? <div key={`${index}-${i}`}>{line}</div> : <br key={`${index}-${i}`} />;
          });
        }
        if (index % 3 === 2) {
          const language = parts[index - 1] || 'text';
          return <CodeBlock key={index} code={part.trim()} language={language} />;
        }
        return null;
      })}
    </div>
  );
}
