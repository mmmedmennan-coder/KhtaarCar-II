import React, { useState } from 'react';
import AuthPage from './components/auth/AuthPage';
import CarBrowse from './components/browse/CarBrowse';
import Checkout from './components/checkout/Checkout';
import NotificationsPanel from './components/notifications/NotificationsPanel';
import ChatNegotiate from './components/chat/ChatNegotiate';
import AgencyDashboard from './components/agency/AgencyDashboard';
import AdminDashboard from './components/admin/AdminDashboard';
import RenterProfile from './components/profile/RenterProfile';
import AgencyProfile from './components/profile/AgencyProfile';
import ReviewsSection from './components/reviews/ReviewsSection';
import DocumentUpload from './components/documents/DocumentUpload';
import { ToastContainer } from './components/shared';
import { useToast } from './hooks/useToast';

const NAV = [
  { id:'home',    label:'🏠 Home',          roles:['all'] },
  { id:'browse',  label:'🔍 Browse',         roles:['all'] },
  { id:'checkout',label:'💳 Checkout',       roles:['all'] },
  { id:'notifs',  label:'🔔 Alerts',         roles:['all'] },
  { id:'chat',    label:'💬 Chat',           roles:['all'] },
  { id:'agency',  label:'🏢 Agency',         roles:['agency','admin'] },
  { id:'admin',   label:'🛡️ Admin',          roles:['admin'] },
  { id:'renter',  label:'👤 My Profile',     roles:['renter'] },
  { id:'agprofile',label:'🏢 Agency Profile',roles:['agency','admin'] },
  { id:'reviews', label:'⭐ Reviews',        roles:['all'] },
  { id:'docs',    label:'📄 Documents',      roles:['all'] },
  { id:'auth',    label:'🔐 Sign In',        roles:['all'] },
];

function HomePage({ onNavigate }) {
  const cards = [
    { id:'browse',   icon:'🔍', title:'Browse Cars',        desc:'Filter by city, category, price — list or map view' },
    { id:'checkout', icon:'💳', title:'Book & Pay',          desc:'4-step checkout with card, cash or bank transfer' },
    { id:'chat',     icon:'💬', title:'Chat & Negotiate',    desc:'inDrive-style offers with real-time counter-offers' },
    { id:'agency',   icon:'🏢', title:'Agency Dashboard',    desc:'Fleet, calendar, bookings, earnings — full management' },
    { id:'admin',    icon:'🛡️', title:'Admin Back-Office',   desc:'Platform KPIs, user management, flagged content' },
    { id:'docs',     icon:'📄', title:'Document Verification',desc:'Drag-drop upload with verified / pending / rejected status' },
  ];
  return (
    <div className="min-h-screen bg-stone-50">
      {/* Hero */}
      <div className="bg-white border-b border-gray-100 px-6 py-14 text-center">
        <div className="w-16 h-16 rounded-2xl bg-amber-50 flex items-center justify-center text-3xl mx-auto mb-5">🚗</div>
        <h1 className="text-3xl font-bold text-gray-900 mb-2">
          Morocco's Premier<br/>
          <span className="text-[#BA7517]">Car Rental Platform</span>
        </h1>
        <p className="text-gray-500 text-base max-w-md mx-auto mb-7 leading-relaxed">
          Connect with verified agencies across Morocco. Book instantly or negotiate your best price.
        </p>
        <div className="flex gap-3 justify-center flex-wrap mb-10">
          <button onClick={() => onNavigate('browse')} className="bg-[#BA7517] hover:bg-[#854F0B] text-amber-50 font-semibold px-6 py-2.5 rounded-xl transition-colors">Find a Car →</button>
          <button onClick={() => onNavigate('agency')} className="border border-gray-200 hover:bg-gray-50 text-gray-700 font-semibold px-6 py-2.5 rounded-xl transition-colors">Agency Portal</button>
          <button onClick={() => onNavigate('auth')}   className="border border-gray-200 hover:bg-gray-50 text-gray-700 font-semibold px-6 py-2.5 rounded-xl transition-colors">Sign In</button>
        </div>
        <div className="flex gap-8 justify-center flex-wrap">
          {[['500+','Vehicles'],['58','Agencies'],['4.8★','Rating'],['10K+','Bookings']].map(([v,l]) => (
            <div key={l} className="text-center">
              <div className="text-2xl font-bold text-[#BA7517]">{v}</div>
              <div className="text-xs text-gray-500 mt-0.5">{l}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Module Grid */}
      <div className="max-w-4xl mx-auto px-6 py-10">
        <h2 className="text-lg font-bold text-center mb-6 text-gray-800">Platform Modules</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {cards.map(c => (
            <div key={c.id} onClick={() => onNavigate(c.id)}
              className="bg-white border border-gray-100 rounded-2xl p-5 cursor-pointer hover:border-amber-300 hover:shadow-md transition-all group">
              <div className="text-3xl mb-3">{c.icon}</div>
              <div className="font-bold text-gray-900 mb-1 group-hover:text-[#BA7517] transition-colors">{c.title}</div>
              <div className="text-xs text-gray-500 leading-relaxed">{c.desc}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [page, setPage] = useState('home');
  const [role, setRole] = useState('renter');
  const { toasts, toast } = useToast();
  const [docType, setDocType] = useState('renter');

  const handleLogin = (selectedRole) => {
    setRole(selectedRole);
    setPage(selectedRole === 'admin' ? 'admin' : selectedRole === 'agency' ? 'agency' : 'browse');
    toast('Welcome back! 👋');
  };

  const visible = NAV.filter(t => t.roles.includes('all') || t.roles.includes(role));

  return (
    <div className="min-h-screen bg-stone-100">
      {/* Top Nav */}
      <nav className="sticky top-0 z-50 bg-white border-b border-gray-100 flex items-center gap-1 px-4 h-12 overflow-x-auto scrollbar-hide">
        <div
          className="text-base font-bold text-[#854F0B] mr-4 flex-shrink-0 cursor-pointer tracking-tight"
          onClick={() => setPage('home')}
        >
          KhtaarCar
        </div>

        {visible.map(t => (
          <button key={t.id} onClick={() => setPage(t.id)}
            className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
              page === t.id
                ? 'bg-[#FAEEDA] text-[#854F0B] border border-[#FAC775]'
                : 'text-gray-500 hover:bg-gray-100 hover:text-gray-800 border border-transparent'
            }`}>
            {t.label}
          </button>
        ))}

        {/* Role switcher — dev helper */}
        <div className="ml-auto flex-shrink-0">
          <select
            value={role}
            onChange={e => setRole(e.target.value)}
            className="text-xs border border-gray-200 rounded-lg px-2 py-1 bg-white focus:outline-none focus:border-amber-400 cursor-pointer"
            title="Switch role (dev)"
          >
            <option value="renter">👤 Renter</option>
            <option value="agency">🏢 Agency</option>
            <option value="admin">🛡️ Admin</option>
          </select>
        </div>
      </nav>

      {/* Page Content */}
      <div className={page === 'home' || page === 'agency' || page === 'admin' ? '' : 'p-4 md:p-6'}>

        {page === 'home'     && <HomePage onNavigate={setPage} />}
        {page === 'auth'     && <AuthPage onLogin={handleLogin} />}
        {page === 'browse'   && <CarBrowse onBook={() => setPage('checkout')} />}
        {page === 'checkout' && <div className="max-w-xl mx-auto"><Checkout /></div>}
        {page === 'notifs'   && <NotificationsPanel />}
        {page === 'chat'     && <div className="max-w-5xl mx-auto"><ChatNegotiate /></div>}
        {page === 'agency'   && <AgencyDashboard />}
        {page === 'admin'    && <AdminDashboard />}
        {page === 'renter'   && <RenterProfile />}
        {page === 'agprofile'&& <AgencyProfile />}

        {page === 'reviews'  && (
          <div className="max-w-2xl mx-auto">
            <h1 className="text-xl font-bold mb-5">Reviews System</h1>
            <ReviewsSection canReply canReview targetId="demo" targetType="agency" />
          </div>
        )}

        {page === 'docs' && (
          <div className="max-w-2xl mx-auto">
            <h1 className="text-xl font-bold mb-2">Document Upload & Verification</h1>
            <p className="text-sm text-gray-500 mb-4">Drag & drop — verified / pending / rejected status per document</p>
            <div className="flex gap-2 mb-5">
              {['renter','agency','vehicle'].map(t => (
                <button key={t} onClick={() => setDocType(t)}
                  className={`px-4 py-1.5 rounded-lg border text-xs font-semibold capitalize transition-all ${docType===t ? 'bg-[#FAEEDA] text-[#854F0B] border-[#FAC775]' : 'border-gray-200 text-gray-600 hover:border-amber-300'}`}>
                  {t === 'renter' ? '👤 Renter' : t === 'agency' ? '🏢 Agency' : '🚗 Vehicle'}
                </button>
              ))}
            </div>
            <DocumentUpload type={docType} />
          </div>
        )}
      </div>

      <ToastContainer toasts={toasts} />
    </div>
  );
}
