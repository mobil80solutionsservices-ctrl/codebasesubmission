import { useAuth } from '../contexts/AuthContext';
import { User, Mail, Building, Calendar } from 'lucide-react';

export default function ProfilePage() {
  const { profile } = useAuth();

  const formatDate = (dateString: string | null | undefined) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-slate-900 mb-2">Profile</h1>
        <p className="text-slate-600">Manage your account information</p>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
        <div className="flex items-center gap-6 mb-8">
          <div className="w-20 h-20 bg-slate-900 rounded-full flex items-center justify-center text-white text-3xl font-bold">
            {profile?.full_name.charAt(0).toUpperCase()}
          </div>
          <div>
            <h2 className="text-2xl font-bold text-slate-900">{profile?.full_name}</h2>
            <p className="text-slate-600 capitalize">{profile?.account_type} Account</p>
          </div>
        </div>

        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <User className="w-4 h-4" />
                Full Name
              </label>
              <div className="px-4 py-3 bg-slate-50 rounded-lg text-slate-900">
                {profile?.full_name}
              </div>
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <Mail className="w-4 h-4" />
                Email Address
              </label>
              <div className="px-4 py-3 bg-slate-50 rounded-lg text-slate-900">
                {profile?.email}
              </div>
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <Building className="w-4 h-4" />
                Account Type
              </label>
              <div className="px-4 py-3 bg-slate-50 rounded-lg text-slate-900 capitalize">
                {profile?.account_type}
              </div>
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <Calendar className="w-4 h-4" />
                Member Since
              </label>
              <div className="px-4 py-3 bg-slate-50 rounded-lg text-slate-900">
                {formatDate(profile?.created_at)}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
        <h3 className="text-xl font-bold text-slate-900 mb-4">Account Status</h3>
        <div className="space-y-4">
          <div className="flex items-center justify-between p-4 bg-slate-50 rounded-lg">
            <div>
              <div className="font-medium text-slate-900">Subscription Status</div>
              <div className="text-sm text-slate-600 capitalize">{profile?.subscription_status}</div>
            </div>
            <div
              className={`px-3 py-1 rounded-full text-sm font-medium ${
                profile?.subscription_status === 'active'
                  ? 'bg-green-100 text-green-700'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {profile?.subscription_status === 'active' ? 'Active' : 'Inactive'}
            </div>
          </div>

          {profile?.subscription_plan && (
            <div className="flex items-center justify-between p-4 bg-slate-50 rounded-lg">
              <div>
                <div className="font-medium text-slate-900">Current Plan</div>
                <div className="text-sm text-slate-600">{profile.subscription_plan}</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
