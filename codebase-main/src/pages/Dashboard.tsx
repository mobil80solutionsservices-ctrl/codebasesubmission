import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { projectAPI, githubAPI } from '../lib/api';
import { Upload, Folder, Calendar, FileText, Sparkles, Github } from 'lucide-react';

interface Project {
  id: string;
  name: string;
  alias: string;
  uploaded_at: string;
  file_count: number;
}

// Organization interfaces temporarily disabled (coming soon)
// interface Organization { ... }
// interface Member { ... }

export default function Dashboard() {
  const { profile } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showGitHubModal, setShowGitHubModal] = useState(false);
  const [githubRepos, setGitHubRepos] = useState<any[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [importingProjects, setImportingProjects] = useState<Map<string, { name: string; status: string; progress?: number }>>(new Map());
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    loadData();
    checkGitHubConnection();
  }, [profile]);

  const checkGitHubConnection = () => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('github_connected') === 'true') {
      // Remove the query parameter
      window.history.replaceState({}, '', window.location.pathname);
      // Show GitHub modal to select repos
      handleShowGitHubRepos();
    }
  };

  // Listen for messages from popup windows
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      console.log('Received message:', event.data, 'from origin:', event.origin);
      
      if (event.origin !== window.location.origin) {
        console.log('Ignoring message from different origin');
        return;
      }
      
      if (event.data.type === 'GITHUB_OAUTH_SUCCESS') {
        console.log('GitHub OAuth successful, loading repositories...');
        handleShowGitHubRepos();
      } else if (event.data.type === 'GITHUB_OAUTH_ERROR') {
        console.error('GitHub OAuth error:', event.data.error);
        alert(`GitHub connection failed: ${event.data.error}`);
      } else {
        console.log('Unknown message type:', event.data.type);
      }
    };

    console.log('Setting up message listener for GitHub OAuth popup');
    window.addEventListener('message', handleMessage);
    return () => {
      console.log('Cleaning up message listener');
      window.removeEventListener('message', handleMessage);
    };
  }, []);

  const handleShowGitHubRepos = async () => {
    setShowGitHubModal(true);
    setLoadingRepos(true);
    try {
      const data = await githubAPI.listRepos();
      setGitHubRepos(data.repositories);
    } catch (error) {
      console.error('Error loading repositories:', error);
      alert('Failed to load repositories. Please try reconnecting your GitHub account.');
    }
    setLoadingRepos(false);
  };

  const handleGitHubConnect = async () => {
    try {
      // First check if user already has GitHub connected by trying to list repos
      try {
        const data = await githubAPI.listRepos();
        // If we get here, GitHub is already connected
        console.log('GitHub already connected, showing repositories');
        setGitHubRepos(data.repositories);
        setShowGitHubModal(true);
        return;
      } catch (error) {
        // GitHub not connected, proceed with OAuth flow
        console.log('GitHub not connected, initiating OAuth flow');
        await githubAPI.connectGitHub();
        // The popup will send a message when successful, which will trigger handleShowGitHubRepos
      }
    } catch (error: any) {
      console.error('Error connecting GitHub:', error);
      if (error.message.includes('Popup blocked')) {
        alert('Please allow popups for this site to connect GitHub.');
      } else if (error.message.includes('cancelled')) {
        // User cancelled, don't show error
        return;
      } else {
        alert(`GitHub connection failed: ${error.message}`);
      }
    }
  };

  const loadData = async () => {
    if (!profile) return;

    try {
      const projectsData = await projectAPI.list();
      setProjects(projectsData);

      // Organization features temporarily disabled (coming soon)
      // if (profile.account_type === 'organization') {
      //   // Organization logic here
      // }
    } catch (error) {
      console.error('Error loading data:', error);
    }

    setLoading(false);
  };

  // Organization functions temporarily disabled (coming soon)
  // const createOrganization = async (name: string) => { ... }

  const handleSeedMockData = async () => {
    if (!profile) return;
    setSeeding(true);
    // For now, we'll skip seeding mock data since we don't have the utility
    // In a real implementation, you'd create some sample projects
    console.log('Mock data seeding not implemented yet');
    setSeeding(false);
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-slate-600">Loading...</div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
        <div className="flex items-start justify-between mb-6">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 mb-2">Welcome back, {profile?.full_name}!</h2>
            <p className="text-slate-600">Manage your projects and explore your codebase</p>
          </div>
          {profile?.subscription_status === 'active' && (
            <div className="text-right">
              <div className="text-sm font-medium text-slate-900">{profile.subscription_plan}</div>
              <div className="text-xs text-slate-600">
                Renews {profile.subscription_renewal_date ? formatDate(profile.subscription_renewal_date) : 'N/A'}
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-6">
          <div className="bg-slate-50 rounded-xl p-4">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 bg-slate-900 rounded-lg flex items-center justify-center">
                <Folder className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="text-2xl font-bold text-slate-900">{projects.length}</div>
                <div className="text-sm text-slate-600">Projects</div>
              </div>
            </div>
          </div>

          <div className="bg-slate-50 rounded-xl p-4">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 bg-slate-900 rounded-lg flex items-center justify-center">
                <FileText className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="text-2xl font-bold text-slate-900">
                  {projects.reduce((sum, p) => sum + p.file_count, 0)}
                </div>
                <div className="text-sm text-slate-600">Files Indexed</div>
              </div>
            </div>
          </div>

          {/* Organization features temporarily disabled (coming soon) */}
          {/* {profile?.account_type === 'organization' && (
            <div className="bg-slate-50 rounded-xl p-4">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 bg-slate-900 rounded-lg flex items-center justify-center">
                  <Users className="w-5 h-5 text-white" />
                </div>
                <div>
                  <div className="text-2xl font-bold text-slate-900">{members.length}</div>
                  <div className="text-sm text-slate-600">Team Members</div>
                </div>
              </div>
            </div>
          )} */}
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-xl font-bold text-slate-900">Your Projects</h3>
          <div className="flex gap-2">
            {projects.length === 0 && (
              <button
                onClick={handleSeedMockData}
                disabled={seeding}
                className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors flex items-center gap-2 disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                {seeding ? 'Loading...' : 'Load Demo Projects'}
              </button>
            )}
            <button
              onClick={handleGitHubConnect}
              className="px-4 py-2 bg-slate-700 text-white rounded-lg hover:bg-slate-600 transition-colors flex items-center gap-2"
            >
              <Github className="w-4 h-4" />
              Import from GitHub
            </button>
            <button
              onClick={() => setShowUploadModal(true)}
              className="px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors flex items-center gap-2"
            >
              <Upload className="w-4 h-4" />
              Upload Project
            </button>
          </div>
        </div>

        {projects.length === 0 && importingProjects.size === 0 ? (
          <div className="text-center py-12">
            <Folder className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-600 mb-4">No projects yet. Upload your first codebase to get started!</p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Show importing projects first */}
            {Array.from(importingProjects.entries()).map(([alias, importData]) => (
              <div
                key={`importing-${alias}`}
                className="flex items-center justify-between p-4 border border-blue-200 rounded-lg bg-blue-50"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center">
                    <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                  </div>
                  <div>
                    <div className="font-semibold text-slate-900">{importData.name}</div>
                    <div className="text-sm text-blue-600">{importData.status}</div>
                  </div>
                </div>
                <div className="flex items-center gap-6 text-sm text-blue-600">
                  <div className="flex items-center gap-2">
                    <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                    {importData.status === 'uploading' ? 'Uploading ZIP file...' : 'Importing from GitHub...'}
                  </div>
                </div>
              </div>
            ))}
            
            {/* Show existing projects */}
            {projects.map((project) => (
              <div
                key={project.id}
                className="flex items-center justify-between p-4 border border-slate-200 rounded-lg hover:border-slate-300 transition-colors"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-slate-100 rounded-lg flex items-center justify-center">
                    <Folder className="w-6 h-6 text-slate-600" />
                  </div>
                  <div>
                    <div className="font-semibold text-slate-900">{project.name}</div>
                    <div className="text-sm text-slate-600">{project.alias}</div>
                  </div>
                </div>
                <div className="flex items-center gap-6 text-sm text-slate-600">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4" />
                    {project.file_count} files
                  </div>
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4" />
                    {formatDate(project.uploaded_at)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>


      {/* Organization features temporarily disabled (coming soon) */}
      {/* {profile?.account_type === 'organization' ? (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-xl font-bold text-slate-900">Team Members</h3>
            <div className="flex gap-2">
              {!organization && (
                <button
                  onClick={() => setShowOrgModal(true)}
                  className="px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  Create Organization
                </button>
              )}
              {organization && (
                <button
                  onClick={() => setShowMemberModal(true)}
                  className="px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  Invite Member
                </button>
              )}
            </div>
          </div>

          {!organization ? (
            <div className="text-center py-12">
              <Users className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <p className="text-slate-600 mb-4">Create an organization to start inviting team members</p>
            </div>
          ) : members.length === 0 ? (
            <div className="text-center py-12">
              <Users className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <p className="text-slate-600 mb-4">No team members yet. Invite your first team member!</p>
            </div>
          ) : (
            <div className="space-y-3">
              {members.map((member) => (
                <div
                  key={member.id}
                  className="flex items-center justify-between p-4 border border-slate-200 rounded-lg"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 bg-slate-100 rounded-full flex items-center justify-center">
                      <User className="w-5 h-5 text-slate-600" />
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900">{member.profiles.full_name}</div>
                      <div className="text-sm text-slate-600">{member.profiles.email}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`px-3 py-1 rounded-full text-sm font-medium capitalize ${
                      member.role === 'admin' ? 'bg-purple-100 text-purple-700' :
                      member.role === 'contributor' ? 'bg-blue-100 text-blue-700' :
                      'bg-green-100 text-green-700'
                    }`}>
                      {member.role === 'admin' && <Crown className="w-3 h-3 inline mr-1" />}
                      {member.role === 'contributor' && <Shield className="w-3 h-3 inline mr-1" />}
                      {member.role === 'viewer' && <Eye className="w-3 h-3 inline mr-1" />}
                      {member.role}
                    </span>
                    <button
                      onClick={async () => {
                        if (!organization) return;
                        if (confirm(`Are you sure you want to remove ${member.profiles.full_name} from the organization?`)) {
                          try {
                            await organizationAPI.removeMember(organization.id, member.user_id);
                            // Refresh members list immediately
                            const membersData = await organizationAPI.getMembers(organization.id);
                            setMembers(membersData);
                            alert('Member removed successfully!');
                          } catch (error) {
                            console.error('Error removing member:', error);
                            alert('Failed to remove member. Please try again.');
                          }
                        }
                      }}
                      className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      title="Remove member"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="text-center py-12">
            <Users className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <h3 className="text-xl font-bold text-slate-900 mb-2">Team Collaboration</h3>
            <p className="text-slate-600 mb-4">
              Switch to an Organization account to invite team members and collaborate on projects
            </p>
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 max-w-md mx-auto">
              <p className="text-sm text-blue-900 font-medium mb-2">Organization Features:</p>
              <ul className="text-xs text-blue-700 text-left space-y-1">
                <li>• Invite team members with different roles</li>
                <li>• Share projects across your organization</li>
                <li>• Role-based permissions (Admin, Contributor, Viewer)</li>
                <li>• Centralized project management</li>
              </ul>
            </div>
            <button
              onClick={async () => {
                if (!profile) return;
                try {
                  await setRole(profile.email, 'organization');
                  // Create a default organization for the user
                  const org = await organizationAPI.create(`${profile.full_name}'s Organization`);
                  setOrganization(org);
                  // Store organization ID in localStorage for persistence
                  localStorage.setItem('user_organization_id', org.id);
                  // Refresh the page to show the organization features
                  window.location.reload();
                } catch (error) {
                  console.error('Error upgrading account:', error);
                  alert('Failed to upgrade account. Please try again.');
                }
              }}
              className="mt-4 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
            >
              Upgrade to Organization Account
            </button>
          </div>
        </div>
      )} */}

      {/* Organization modals temporarily disabled (coming soon) */}
      {/* {showOrgModal && (
        <OrgModal
          onClose={() => setShowOrgModal(false)}
          onCreate={createOrganization}
        />
      )} */}

      {showUploadModal && (
        <UploadModal
          onClose={() => setShowUploadModal(false)}
          onUpload={(projectName: string, projectAlias: string) => {
            // Close modal immediately and show progress in projects section
            setShowUploadModal(false);
            // Add to importing projects
            setImportingProjects(prev => new Map(prev).set(projectAlias, {
              name: projectName,
              status: 'uploading',
              progress: 0
            }));
            // Load data after a delay to show the new project
            setTimeout(() => {
              loadData();
              // Remove from importing projects
              setImportingProjects(prev => {
                const newMap = new Map(prev);
                newMap.delete(projectAlias);
                return newMap;
              });
            }, 2000);
          }}
          organizationId={undefined}
        />
      )}

      {showGitHubModal && (
        <GitHubImportModal
          onClose={() => setShowGitHubModal(false)}
          onImport={(projectName: string, projectAlias: string) => {
            // Close modal immediately and show progress in projects section
            setShowGitHubModal(false);
            // Add to importing projects
            setImportingProjects(prev => new Map(prev).set(projectAlias, {
              name: projectName,
              status: 'importing',
              progress: 0
            }));
            // Load data after a delay to show the new project
            setTimeout(() => {
              loadData();
              // Remove from importing projects
              setImportingProjects(prev => {
                const newMap = new Map(prev);
                newMap.delete(projectAlias);
                return newMap;
              });
            }, 2000);
          }}
          repositories={githubRepos}
          loading={loadingRepos}
        />
      )}

      {/* {showMemberModal && (
        <InviteMemberModal
          onClose={() => setShowMemberModal(false)}
          onInvite={async (email: string, role: string) => {
            if (!organization) return;
            try {
              await organizationAPI.inviteMember(organization.id, email, role);
              // Refresh members list immediately
              const membersData = await organizationAPI.getMembers(organization.id);
              setMembers(membersData);
              setShowMemberModal(false);
              alert('Invitation sent successfully!');
            } catch (error) {
              console.error('Error inviting member:', error);
              alert('Failed to invite member. Please try again.');
            }
          }}
        />
      )} */}
    </div>
  );
}

// UploadModal and GitHubImportModal (moved outside comment)
function UploadModal({
  onClose,
  onUpload,
  organizationId,
}: {
  onClose: () => void;
  onUpload: (projectName: string, projectAlias: string) => void;
  organizationId?: string;
}) {
  const [projectName, setProjectName] = useState('');
  const [projectAlias, setProjectAlias] = useState('');
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zipFile || !projectName || !projectAlias) return;

    setUploading(true);
    try {
      await projectAPI.upload(zipFile, projectName, projectAlias, organizationId);
      onUpload(projectName, projectAlias);
    } catch (error) {
      console.error('Upload failed:', error);
      alert('Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl p-6 max-w-md w-full">
        <h3 className="text-xl font-bold text-slate-900 mb-4">Upload Project</h3>
        
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Project Name
            </label>
            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="My Project"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Project Alias
            </label>
            <input
              type="text"
              value={projectAlias}
              onChange={(e) => setProjectAlias(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="my-project"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              ZIP File
            </label>
            <input
              type="file"
              accept=".zip"
              onChange={(e) => setZipFile(e.target.files?.[0] || null)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              required
            />
          </div>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="flex-1 px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
              {uploading ? 'Uploading...' : 'Upload Project'}
            </button>
          </div>
          {uploading && (
            <p className="text-center text-sm text-slate-500 mt-2">
              Please keep this dialog open. This may take a few minutes.
            </p>
          )}
        </form>
      </div>
    </div>
  );
}

function GitHubImportModal({
  onClose,
  onImport,
  repositories,
  loading
}: {
  onClose: () => void;
  onImport: (projectName: string, projectAlias: string) => void;
  repositories: any[];
  loading: boolean;
}) {
  const [selectedRepo, setSelectedRepo] = useState<string>('');
  const [projectName, setProjectName] = useState('');
  const [projectAlias, setProjectAlias] = useState('');
  const [importing, setImporting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRepo || !projectName || !projectAlias) return;

    setImporting(true);
    try {
      await githubAPI.importRepo(selectedRepo, projectName, projectAlias);
      onImport(projectName, projectAlias);
    } catch (error) {
      console.error('Import failed:', error);
      alert('Import failed. Please try again.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl p-6 max-w-md w-full">
        <h3 className="text-xl font-bold text-slate-900 mb-4">Import from GitHub</h3>
        
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Repository
            </label>
            <select
              value={selectedRepo}
              onChange={(e) => setSelectedRepo(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              required
            >
              <option value="">Select a repository</option>
              {repositories.map((repo) => (
                <option key={repo.full_name} value={repo.full_name}>
                  {repo.full_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Project Name
            </label>
            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="My Project"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Project Alias
            </label>
            <input
              type="text"
              value={projectAlias}
              onChange={(e) => setProjectAlias(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="my-project"
              required
            />
          </div>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={importing || loading}
              className="flex-1 px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
              {importing ? 'Importing...' : 'Import Project'}
            </button>
          </div>
          {importing && (
            <p className="text-center text-sm text-slate-500 mt-2">
              Please keep this dialog open. This may take a few minutes.
            </p>
          )}
        </form>
      </div>
    </div>
  );
}

// Organization modals temporarily disabled (coming soon)
/* 
function OrgModal({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string) => void }) {
  const [name, setName] = useState('');

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl p-6 max-w-md w-full">
        <h3 className="text-xl font-bold text-slate-900 mb-4">Create Organization</h3>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Organization name"
          className="w-full px-4 py-2 border border-slate-300 rounded-lg mb-4 focus:ring-2 focus:ring-slate-900 focus:border-transparent outline-none"
        />
        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => name && onCreate(name)}
            className="flex-1 px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors"
          >
            Create
          </button>
        </div>
      </div>
    </div>
  );
}

function UploadModal({
  onClose,
  onUpload,
  organizationId,
}: {
  onClose: () => void;
  onUpload: (projectName: string, projectAlias: string) => void;
  organizationId?: string;
}) {
  const { profile } = useAuth();
  const [name, setName] = useState('');
  const [alias, setAlias] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
    }
  };

  const handleUpload = async () => {
    if (!profile || !name || !alias || !selectedFile) return;

    setUploading(true);

    try {
      await projectAPI.upload(selectedFile, name, alias, organizationId);
      onUpload(name, alias);
    } catch (error) {
      console.error('Upload error:', error);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl p-6 max-w-md w-full">
        <h3 className="text-xl font-bold text-slate-900 mb-4">Upload Project</h3>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Project Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My Awesome Project"
              className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900 focus:border-transparent outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Project Alias</label>
            <input
              type="text"
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              placeholder="myproject"
              className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900 focus:border-transparent outline-none"
            />
            <p className="text-xs text-slate-500 mt-1">Use this as @myproject in chat</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Project Zip File</label>
            <input
              type="file"
              onChange={handleFileSelect}
              className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900 focus:border-transparent outline-none"
              accept=".zip"
            />
            <p className="text-xs text-slate-500 mt-1">
              Upload a zip file containing your project source code
            </p>
            <div className="mt-2 text-xs text-slate-500">
              <p><strong>For Flutter:</strong> Zip your <code>lib/</code> folder</p>
              <p><strong>For React:</strong> Zip your <code>src/</code> folder</p>
              <p><strong>For other projects:</strong> Zip your main source code files</p>
            </div>
            {selectedFile && (
              <div className="mt-3 p-3 bg-green-50 rounded-lg">
                <p className="text-sm text-green-700 font-medium">
                  Selected: {selectedFile.name}
                </p>
                <p className="text-xs text-green-600">
                  Size: {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
                </p>
              </div>
            )}
          </div>
        </div>
        <div className="flex gap-3 mt-6">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleUpload}
            disabled={uploading || !name || !alias || !selectedFile}
            className="flex-1 px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            {uploading ? 'Uploading...' : 'Upload Project'}
          </button>
        </div>
      </div>
    </div>
  );
}

function GitHubImportModal({
  onClose,
  onImport,
  repositories,
  loading
}: {
  onClose: () => void;
  onImport: (projectName: string, projectAlias: string) => void;
  repositories: any[];
  loading: boolean;
}) {
  const [selectedRepo, setSelectedRepo] = useState<any>(null);
  const [projectName, setProjectName] = useState('');
  const [projectAlias, setProjectAlias] = useState('');
  const [importing, setImporting] = useState(false);

  const handleSelectRepo = (repo: any) => {
    setSelectedRepo(repo);
    setProjectName(repo.name);
    setProjectAlias(repo.name.toLowerCase().replace(/[^a-z0-9-]/g, '-'));
  };

  const handleImport = async () => {
    if (!selectedRepo || !projectName || !projectAlias) return;

    setImporting(true);
    try {
      await githubAPI.importRepo(selectedRepo.full_name, projectName, projectAlias);
      onImport(projectName, projectAlias);
    } catch (error) {
      console.error('Import error:', error);
      alert('Failed to import repository. Please try again.');
    } finally {
      setImporting(false);
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl p-6 max-w-4xl w-full max-h-[90vh] overflow-y-auto">
        <h3 className="text-xl font-bold text-slate-900 mb-4">Import from GitHub</h3>

        {loading ? (
          <div className="text-center py-12">
            <div className="w-12 h-12 border-4 border-slate-300 border-t-slate-900 rounded-full animate-spin mx-auto mb-3" />
            <p className="text-slate-600">Loading your repositories...</p>
          </div>
        ) : repositories.length === 0 ? (
          <div className="text-center py-12">
            <Github className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-600 mb-4">No repositories found. Make sure you have access to at least one repository.</p>
            <button
              onClick={onClose}
              className="px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors"
            >
              Close
            </button>
          </div>
        ) : !selectedRepo ? (
          <div>
            <p className="text-slate-600 mb-4">Select a repository to import:</p>
            <div className="space-y-2 max-h-[500px] overflow-y-auto">
              {repositories.map((repo) => (
                <button
                  key={repo.id}
                  onClick={() => handleSelectRepo(repo)}
                  className="w-full text-left p-4 border border-slate-200 rounded-lg hover:border-slate-900 hover:bg-slate-50 transition-all"
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="font-semibold text-slate-900">{repo.full_name}</div>
                    {repo.private && (
                      <span className="px-2 py-1 bg-slate-100 text-slate-600 text-xs rounded">Private</span>
                    )}
                  </div>
                  {repo.description && (
                    <p className="text-sm text-slate-600 mb-2">{repo.description}</p>
                  )}
                  <div className="flex items-center gap-4 text-xs text-slate-500">
                    {repo.language && (
                      <span className="flex items-center gap-1">
                        <div className="w-3 h-3 rounded-full bg-blue-500" />
                        {repo.language}
                      </span>
                    )}
                    <span>Updated {formatDate(repo.updated_at)}</span>
                  </div>
                </button>
              ))}
            </div>
            <div className="flex justify-end mt-4">
              <button
                onClick={onClose}
                className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="mb-4 p-4 bg-slate-50 rounded-lg">
              <div className="font-semibold text-slate-900 mb-1">{selectedRepo.full_name}</div>
              {selectedRepo.description && (
                <p className="text-sm text-slate-600">{selectedRepo.description}</p>
              )}
              <button
                onClick={() => setSelectedRepo(null)}
                className="text-sm text-blue-600 hover:text-blue-700 mt-2"
              >
                ← Choose different repository
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Project Name</label>
                <input
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="My Awesome Project"
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900 focus:border-transparent outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Project Alias</label>
                <input
                  type="text"
                  value={projectAlias}
                  onChange={(e) => setProjectAlias(e.target.value)}
                  placeholder="myproject"
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900 focus:border-transparent outline-none"
                />
                <p className="text-xs text-slate-500 mt-1">Use this as @{projectAlias} in chat</p>
              </div>
              
              <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                <p className="text-sm text-blue-900 font-medium mb-1">Automatic Source Detection</p>
                <p className="text-xs text-blue-700">
                  We'll automatically detect your tech stack and import only the relevant source code directories
                  (e.g., <code className="bg-blue-100 px-1 rounded">lib/</code> for Flutter, 
                  <code className="bg-blue-100 px-1 rounded ml-1">src/</code> for React/TypeScript).
                </p>
              </div>
            </div>

            <div className="flex gap-3 mt-6">
              <button
                onClick={onClose}
                className="flex-1 px-4 py-2 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleImport}
                disabled={importing || !projectName || !projectAlias}
                className="flex-1 px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {importing ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    Importing...
                  </>
                ) : (
                  <>
                    <Github className="w-4 h-4" />
                    Import Repository
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function InviteMemberModal({
  onClose,
  onInvite,
}: {
  onClose: () => void;
  onInvite: (email: string, role: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'contributor' | 'viewer'>('viewer');
  const [inviting, setInviting] = useState(false);

  const handleInvite = async () => {
    if (!email || !role) return;

    setInviting(true);
    try {
      await onInvite(email, role);
    } catch (error) {
      console.error('Invite error:', error);
    } finally {
      setInviting(false);
    }
  };

  const roleOptions = [
    {
      value: 'admin' as const,
      label: 'Admin',
      description: 'Full access to all projects and organization settings',
      icon: Crown,
      color: 'text-purple-600'
    },
    {
      value: 'contributor' as const,
      label: 'Contributor',
      description: 'Can upload projects and chat with all organization projects',
      icon: Shield,
      color: 'text-blue-600'
    },
    {
      value: 'viewer' as const,
      label: 'Viewer',
      description: 'Can only chat with organization projects (read-only)',
      icon: Eye,
      color: 'text-green-600'
    }
  ];

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl p-6 max-w-md w-full">
        <h3 className="text-xl font-bold text-slate-900 mb-4">Invite Team Member</h3>
        
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Email Address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="colleague@company.com"
              className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900 focus:border-transparent outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Role</label>
            <div className="space-y-2">
              {roleOptions.map((option) => {
                const Icon = option.icon;
                return (
                  <label
                    key={option.value}
                    className={`flex items-start gap-3 p-3 border rounded-lg cursor-pointer transition-colors ${
                      role === option.value
                        ? 'border-slate-900 bg-slate-50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="role"
                      value={option.value}
                      checked={role === option.value}
                      onChange={(e) => setRole(e.target.value as any)}
                      className="mt-1"
                    />
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <Icon className={`w-4 h-4 ${option.color}`} />
                        <span className="font-medium text-slate-900">{option.label}</span>
                      </div>
                      <p className="text-xs text-slate-600">{option.description}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
            <div className="flex items-start gap-3">
              <Mail className="w-5 h-5 text-blue-600 mt-0.5" />
              <div>
                <p className="text-sm text-blue-900 font-medium mb-1">Invitation Process</p>
                <p className="text-xs text-blue-700">
                  An invitation email will be sent to {email || 'the user'}. They'll need to accept the invitation to join your organization.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex gap-3 mt-6">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleInvite}
            disabled={inviting || !email || !role}
            className="flex-1 px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {inviting ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Sending Invite...
              </>
            ) : (
              <>
                <Mail className="w-4 h-4" />
                Send Invitation
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// Move UploadModal and GitHubImportModal outside the comment
function UploadModal({
  onClose,
  onUpload,
  organizationId,
}: {
  onClose: () => void;
  onUpload: (projectName: string, projectAlias: string) => void;
  organizationId?: string;
}) {
  const [projectName, setProjectName] = useState('');
  const [projectAlias, setProjectAlias] = useState('');
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zipFile || !projectName || !projectAlias) return;

    setUploading(true);
    try {
      await projectAPI.upload(zipFile, projectName, projectAlias, organizationId);
      onUpload(projectName, projectAlias);
    } catch (error) {
      console.error('Upload failed:', error);
      alert('Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl p-6 max-w-md w-full">
        <h3 className="text-xl font-bold text-slate-900 mb-4">Upload Project</h3>
        
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Project Name
            </label>
            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="My Project"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Project Alias
            </label>
            <input
              type="text"
              value={projectAlias}
              onChange={(e) => setProjectAlias(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="my-project"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              ZIP File
            </label>
            <input
              type="file"
              accept=".zip"
              onChange={(e) => setZipFile(e.target.files?.[0] || null)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              required
            />
          </div>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="flex-1 px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
              {uploading ? 'Uploading...' : 'Upload Project'}
            </button>
          </div>
          {uploading && (
            <p className="text-center text-sm text-slate-500 mt-2">
              Please keep this dialog open
            </p>
          )}
        </form>
      </div>
    </div>
  );
}

function GitHubImportModal({
  onClose,
  onImport,
  repositories,
  loading
}: {
  onClose: () => void;
  onImport: (projectName: string, projectAlias: string) => void;
  repositories: any[];
  loading: boolean;
}) {
  const [selectedRepo, setSelectedRepo] = useState<string>('');
  const [projectName, setProjectName] = useState('');
  const [projectAlias, setProjectAlias] = useState('');
  const [importing, setImporting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRepo || !projectName || !projectAlias) return;

    setImporting(true);
    try {
      await githubAPI.importRepo(selectedRepo, projectName, projectAlias);
      onImport(projectName, projectAlias);
    } catch (error) {
      console.error('Import failed:', error);
      alert('Import failed. Please try again.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl p-6 max-w-md w-full">
        <h3 className="text-xl font-bold text-slate-900 mb-4">Import from GitHub</h3>
        
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Repository
            </label>
            <select
              value={selectedRepo}
              onChange={(e) => setSelectedRepo(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              required
            >
              <option value="">Select a repository</option>
              {repositories.map((repo) => (
                <option key={repo.full_name} value={repo.full_name}>
                  {repo.full_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Project Name
            </label>
            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="My Project"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Project Alias
            </label>
            <input
              type="text"
              value={projectAlias}
              onChange={(e) => setProjectAlias(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="my-project"
              required
            />
          </div>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={importing || loading}
              className="flex-1 px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
              {importing ? 'Importing...' : 'Import Project'}
            </button>
          </div>
          {uploading && (
            <p className="text-center text-sm text-slate-500 mt-2">
              Please keep this dialog open
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
*/
