
import React, { useState } from 'react';
import { UserRole } from '../types';
import { ArrowRight, Lock, Phone, Eye, EyeOff } from 'lucide-react';
import { apiFetch } from '../services/apiClient';

interface LoginPageProps {
  onLogin: (user: { name: string; role: UserRole; agentCategory?: string }) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLogin }) => {
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedRole, setSelectedRole] = useState<UserRole>(UserRole.ADMIN);
  const [logoSrc, setLogoSrc] = useState('/images/logo.png');
  const [showPassword, setShowPassword] = useState(false);

  const webRoles = [UserRole.ADMIN, UserRole.MANAGER, UserRole.CALLING_TEAM, UserRole.ACCOUNTS];

  const normalizeMobile = (v: string) => v.replace(/\D/g, '').slice(0, 10);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const mobile10 = normalizeMobile(mobile);
    if (mobile10.length !== 10) {
      setError('Please enter a valid 10 digit mobile number.');
      return;
    }

    try {
      setLoading(true);
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Platform': 'web' // Identify as web request
        },
        body: JSON.stringify({
          mobile: mobile10,
          password,
          role: selectedRole,
          platform: 'web'
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ? String(data.error) : 'Login failed');
        return;
      }

      localStorage.setItem('auth_token', String(data.token || ''));
      onLogin({
        name: data.user?.name,
        role: data.user?.role,
        agentCategory: data.user?.agentCategory
      });
    } catch (err) {
      setError('Login failed. Check backend and DB connection.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen relative">
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{ backgroundImage: "url('/loginimg.jpg')" }}
      />
      <div className="absolute inset-0 bg-slate-950/45" />

      <div className="relative min-h-screen flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[380px] rounded-2xl bg-white/95 backdrop-blur-xl border border-white/30 shadow-2xl p-4">
          <div className="flex flex-col items-center text-center">
            <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden">
              <img
                src={logoSrc}
                alt="Bhumika Solar"
                className="w-full h-full object-contain"
                onError={() => {
                  if (logoSrc !== '/logo.png') setLogoSrc('/logo.png');
                }}
              />
            </div>
            <div className="mt-2 font-black text-slate-900 text-lg">Bhumi ka Solar</div>
            <div className="mt-2 text-xl font-black tracking-tight text-slate-900">Login</div>
            <div className="mt-1 text-xs text-slate-500 leading-relaxed">
              Powering the future, one panel at a time.
            </div>
          </div>

          <form onSubmit={handleLogin} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-black uppercase tracking-widest text-slate-500 mb-2">Mobile Number</label>
              <div className="relative">
                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(normalizeMobile(e.target.value))}
                  className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-primary/15 focus:border-primary/30 transition-all"
                  placeholder="9876543210"
                  inputMode="numeric"
                  pattern="\d{10}"
                  maxLength={10}
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-black uppercase tracking-widest text-slate-500 mb-2">Login As (Role)</label>
              <select
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value as UserRole)}
                className="w-full px-4 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-primary/15 focus:border-primary/30 transition-all font-semibold text-slate-700"
              >
                {webRoles.map(r => (
                  <option key={r} value={r}>{r.replace('_', ' ')}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-black uppercase tracking-widest text-slate-500 mb-2">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-primary/15 focus:border-primary/30 transition-all"
                  placeholder="••••••••"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(v => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary/15"
                />
                Remember me for 30 days
              </label>
            </div>

            {error && <div className="text-red-600 text-xs font-bold leading-tight">{error}</div>}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 primary-btn rounded-xl flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Signing In...' : 'Sign In'}
              <ArrowRight size={18} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
