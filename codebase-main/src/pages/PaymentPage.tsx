import { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { Check, CreditCard } from 'lucide-react';
import { paymentAPI } from '../lib/api';

export default function PaymentPage() {
  const { profile, setProfile, setUser } = useAuth();
  const [selectedPlan, setSelectedPlan] = useState<'individual' | 'organization' | null>(null);
  const [processing, setProcessing] = useState(false);
  const [success, setSuccess] = useState(false);

  const handlePayment = async () => {
    if (!selectedPlan || !profile) return;

    setProcessing(true);

    try {
      const result = await paymentAPI.activateSubscription(selectedPlan);
      
      // Update the profile with the new subscription status
      const updatedProfile = {
        ...profile,
        subscription_status: result.subscription_status,
        subscription_plan: result.subscription_plan,
        subscription_renewal_date: result.subscription_renewal_date
      };
      
      setProfile(updatedProfile);
      setUser(updatedProfile);
      localStorage.setItem('codebase_user', JSON.stringify(updatedProfile));
      
      setProcessing(false);
      setSuccess(true);
    } catch (error) {
      console.error('Payment error:', error);
      setProcessing(false);
    }
  };

  if (success) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-lg p-8 max-w-md w-full text-center">
          <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <Check className="w-8 h-8 text-green-600" />
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mb-2">Payment Successful!</h2>
          <p className="text-slate-600 mb-6">Welcome to Codebase.AI. Your account is now active.</p>
          <button
            onClick={() => window.location.reload()}
            className="w-full py-3 bg-slate-900 text-white rounded-lg font-medium hover:bg-slate-800 transition-colors"
          >
            Go to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 py-12 px-4">
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-slate-900 mb-3">Choose Your Plan</h1>
          <p className="text-lg text-slate-600">Select a plan to activate your Codebase.AI account</p>
        </div>

        <div className="grid md:grid-cols-2 gap-8 mb-8">
          {/* Individual Plan - Selectable */}
          <div
            onClick={() => setSelectedPlan('individual')}
            className={`bg-white rounded-2xl shadow-lg p-8 cursor-pointer transition-all border-2 ${
              selectedPlan === 'individual' ? 'border-slate-900 scale-105' : 'border-transparent hover:shadow-xl'
            }`}
          >
            <div className="text-center mb-6">
              <h3 className="text-2xl font-bold text-slate-900 mb-2">Individual Plan</h3>
              <div className="flex items-baseline justify-center gap-1">
                <span className="text-5xl font-bold text-slate-900">$20</span>
                <span className="text-slate-600">/month</span>
              </div>
            </div>

            <ul className="space-y-3 mb-8">
              <li className="flex items-start gap-3">
                <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                <span className="text-slate-700">Upload unlimited personal projects</span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                <span className="text-slate-700">AI-powered code understanding</span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                <span className="text-slate-700">Smart code search and retrieval</span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                <span className="text-slate-700">Context-aware chat interface</span>
              </li>
            </ul>

            {selectedPlan === 'individual' && (
              <div className="absolute top-4 right-4">
                <div className="w-6 h-6 bg-slate-900 rounded-full flex items-center justify-center">
                  <Check className="w-4 h-4 text-white" />
                </div>
              </div>
            )}
          </div>

          {/* Organization Plan - Coming Soon */}
          <div className="bg-white rounded-2xl shadow-lg p-8 relative opacity-75">
            <div className="absolute -top-3 right-8 bg-blue-600 text-white text-xs font-bold px-3 py-1 rounded-full">
              COMING SOON
            </div>

            <div className="text-center mb-6">
              <h3 className="text-2xl font-bold text-slate-900 mb-2">Organization Plan</h3>
              <div className="flex items-baseline justify-center gap-1">
                <span className="text-5xl font-bold text-slate-900">$100</span>
                <span className="text-slate-600">/month</span>
              </div>
            </div>

            <ul className="space-y-3 mb-8">
              <li className="flex items-start gap-3">
                <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                <span className="text-slate-700">Everything in Individual</span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                <span className="text-slate-700">Team collaboration features</span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                <span className="text-slate-700">Role-based access control</span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                <span className="text-slate-700">Cross-project code discovery</span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                <span className="text-slate-700">Unlimited team members</span>
              </li>
            </ul>

            <button
              disabled
              className="w-full py-3 bg-slate-300 text-slate-500 rounded-lg font-medium cursor-not-allowed"
            >
              Coming Soon
            </button>
          </div>
        </div>

        {selectedPlan === 'individual' && (
          <div className="bg-white rounded-2xl shadow-lg p-6 max-w-md mx-auto">
            <button
              onClick={handlePayment}
              disabled={processing}
              className="w-full py-4 bg-slate-900 text-white rounded-lg font-medium hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <CreditCard className="w-5 h-5" />
              {processing ? 'Processing Payment...' : 'Pay Now'}
            </button>
            <p className="text-center text-xs text-slate-500 mt-3">
              Simulated payment for demo purposes
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
