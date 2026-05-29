import React, { useState } from 'react';
import { Button, Input, Select, UploadZone, StepTracker } from '../shared';

const ROLES = [
  { id: 'renter', label: 'Renter', icon: '👤', desc: 'I want to rent cars' },
  { id: 'agency', label: 'Agency', icon: '🏢', desc: 'I rent out cars' },
  { id: 'admin', label: 'Admin', icon: '🛡️', desc: 'Platform management' },
];

export default function AuthPage({ onLogin }) {
  const [tab, setTab] = useState('login');
  const [role, setRole] = useState('renter');
  const [regStep, setRegStep] = useState(1);
  const [form, setForm] = useState({ email: '', password: '', firstName: '', lastName: '', phone: '', accountType: 'renter' });

  const handleLogin = (e) => { e.preventDefault(); onLogin?.(role); };
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  return (
    <div className="min-h-screen bg-stone-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-gray-100 p-6 shadow-sm">

        {/* Tab Toggle */}
        <div className="flex bg-gray-100 rounded-xl p-1 mb-5">
          {['login','register'].map(t => (
            <button key={t} onClick={() => setTab(t)} className={`flex-1 py-2 rounded-lg text-sm font-semibold transition-all ${tab === t ? 'bg-[#BA7517] text-amber-50 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
              {t === 'login' ? 'Sign in' : 'Register'}
            </button>
          ))}
        </div>

        {/* LOGIN */}
        {tab === 'login' && (
          <form onSubmit={handleLogin}>
            <div className="text-center mb-5">
              <h1 className="text-xl font-bold mb-1">Welcome back</h1>
              <p className="text-sm text-gray-500">Sign in to your KhtaarCar account</p>
            </div>

            {/* Role Selector */}
            <div className="mb-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">I am a</div>
              <div className="flex gap-2">
                {ROLES.map(r => (
                  <button type="button" key={r.id} onClick={() => setRole(r.id)}
                    className={`flex-1 flex flex-col items-center p-3 rounded-xl border-2 transition-all text-center ${role === r.id ? 'border-[#BA7517] bg-[#FAEEDA]' : 'border-gray-200 hover:border-amber-200'}`}>
                    <span className="text-lg mb-1">{r.icon}</span>
                    <span className={`text-xs font-semibold ${role === r.id ? 'text-[#854F0B]' : 'text-gray-600'}`}>{r.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <Input label="Phone or Email" placeholder="+212 6XX XXX XXX" value={form.email} onChange={e => set('email', e.target.value)} required />
            <Input label="Password" type="password" placeholder="••••••••" value={form.password} onChange={e => set('password', e.target.value)} required />

            <div className="flex justify-between items-center mb-4 text-sm">
              <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" className="accent-amber-500" /> Remember me</label>
              <span className="text-[#BA7517] cursor-pointer hover:text-[#854F0B]">Forgot password?</span>
            </div>

            <Button type="submit" variant="primary" fullWidth size="lg">Sign in</Button>

            <div className="flex items-center gap-3 my-4"><hr className="flex-1 border-gray-200" /><span className="text-xs text-gray-400">or</span><hr className="flex-1 border-gray-200" /></div>
            <Button variant="default" fullWidth className="mb-2">🌐 Continue with Google</Button>
            <Button variant="default" fullWidth>🍎 Continue with Apple</Button>
          </form>
        )}

        {/* REGISTER */}
        {tab === 'register' && (
          <div>
            <StepTracker steps={['Personal','Identity','Security']} current={regStep} />
            {regStep === 1 && (
              <div>
                <h2 className="text-lg font-bold mb-1">Create account</h2>
                <p className="text-xs text-gray-500 mb-4">Step 1 of 3 — Personal information</p>
                <div className="grid grid-cols-2 gap-3">
                  <Input label="First name" placeholder="Ahmed" required />
                  <Input label="Last name" placeholder="Benali" required />
                </div>
                <Input label="Phone" type="tel" placeholder="+212 6XX XXX XXX" required />
                <Input label="Email" type="email" placeholder="ahmed@gmail.com" required />
                <Select label="Account type" required>
                  <option value="renter">Renter — I want to rent cars</option>
                  <option value="agency">Agency — I rent out cars</option>
                </Select>
                <Button variant="primary" fullWidth onClick={() => setRegStep(2)}>Continue →</Button>
              </div>
            )}
            {regStep === 2 && (
              <div>
                <h2 className="text-lg font-bold mb-1">Verify identity</h2>
                <p className="text-xs text-gray-500 mb-4">Step 2 of 3 — Upload your documents</p>
                <div className="mb-4">
                  <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">National ID (CIN) or Passport <span className="text-amber-600">*</span></div>
                  <UploadZone label="Upload front & back" hint="JPG, PNG or PDF · Max 5MB" icon="🪪" />
                </div>
                <div className="mb-4">
                  <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">Driver's License <span className="text-amber-600">*</span></div>
                  <UploadZone label="Upload license photo" hint="JPG, PNG or PDF · Max 5MB" icon="🪪" />
                </div>
                <div className="flex gap-2">
                  <Button variant="default" onClick={() => setRegStep(1)} className="flex-1">← Back</Button>
                  <Button variant="primary" onClick={() => setRegStep(3)} className="flex-1">Continue →</Button>
                </div>
              </div>
            )}
            {regStep === 3 && (
              <div>
                <h2 className="text-lg font-bold mb-1">Set your password</h2>
                <p className="text-xs text-gray-500 mb-4">Step 3 of 3 — Secure your account</p>
                <Input label="Password" type="password" placeholder="Min 8 characters" required />
                <Input label="Confirm password" type="password" placeholder="Repeat password" required />
                <div className="mb-3">
                  <div className="text-xs font-semibold text-gray-500 mb-1.5">Password strength</div>
                  <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden"><div className="h-full w-3/4 bg-[#BA7517] rounded-full" /></div>
                  <div className="text-xs text-[#BA7517] mt-1">Strong</div>
                </div>
                <label className="flex items-start gap-2 text-sm cursor-pointer mb-4"><input type="checkbox" className="accent-amber-500 mt-0.5" /><span>I agree to KhtaarCar's <span className="text-[#BA7517]">Terms of Service</span> and <span className="text-[#BA7517]">Privacy Policy</span></span></label>
                <div className="flex gap-2">
                  <Button variant="default" onClick={() => setRegStep(2)} className="flex-1">← Back</Button>
                  <Button variant="primary" onClick={() => { setTab('login'); setRegStep(1); }} className="flex-1">✓ Create Account</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
