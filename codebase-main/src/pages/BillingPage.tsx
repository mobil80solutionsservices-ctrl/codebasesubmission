import { useAuth } from '../contexts/AuthContext';
import { CreditCard, Calendar, Check } from 'lucide-react';

export default function BillingPage() {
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
        <h1 className="text-3xl font-bold text-slate-900 mb-2">Billing & Subscription</h1>
        <p className="text-slate-600">Manage your subscription and billing information</p>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
        <h2 className="text-xl font-bold text-slate-900 mb-6">Current Plan</h2>

        {profile?.subscription_status === 'active' ? (
          <div className="space-y-6">
            <div className="flex items-start justify-between p-6 bg-slate-50 rounded-xl">
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-2">
                  <CreditCard className="w-6 h-6 text-slate-700" />
                  <h3 className="text-xl font-bold text-slate-900">{profile.subscription_plan}</h3>
                </div>
                <p className="text-slate-600 mb-4">
                  {profile.account_type === 'individual'
                    ? 'Perfect for personal projects and individual developers'
                    : 'Built for teams with collaboration and role-based access'}
                </p>
                <div className="flex items-center gap-2 text-sm text-slate-700">
                  <Calendar className="w-4 h-4" />
                  <span>
                    Renews on {formatDate(profile.subscription_renewal_date)}
                  </span>
                </div>
              </div>
              <div className="text-right">
                <div className="text-3xl font-bold text-slate-900 mb-1">
                  ${profile.subscription_plan.includes('Individual') ? '20' : '100'}
                </div>
                <div className="text-sm text-slate-600">per month</div>
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="font-semibold text-slate-900">Plan Features</h4>
              <ul className="space-y-2">
                <li className="flex items-start gap-2">
                  <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                  <span className="text-slate-700">Unlimited project uploads</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                  <span className="text-slate-700">AI-powered code understanding</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                  <span className="text-slate-700">Smart code search and retrieval</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                  <span className="text-slate-700">Context-aware chat interface</span>
                </li>
                {profile.account_type === 'organization' && (
                  <>
                    <li className="flex items-start gap-2">
                      <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                      <span className="text-slate-700">Team collaboration</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                      <span className="text-slate-700">Role-based access control</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                      <span className="text-slate-700">Cross-project discovery</span>
                    </li>
                  </>
                )}
              </ul>
            </div>
          </div>
        ) : (
          <div className="text-center py-12">
            <CreditCard className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-600 mb-4">No active subscription</p>
            <p className="text-sm text-slate-500">Contact support to reactivate your subscription</p>
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
        <h2 className="text-xl font-bold text-slate-900 mb-4">Payment Method</h2>
        <div className="flex items-center gap-4 p-4 bg-slate-50 rounded-lg">
          <div className="w-12 h-12 bg-slate-200 rounded-lg flex items-center justify-center">
            <CreditCard className="w-6 h-6 text-slate-600" />
          </div>
          <div className="flex-1">
            <div className="font-medium text-slate-900">Simulated Payment Method</div>
            <div className="text-sm text-slate-600">Demo account - no actual charges</div>
          </div>
        </div>
      </div>
    </div>
  );
}
