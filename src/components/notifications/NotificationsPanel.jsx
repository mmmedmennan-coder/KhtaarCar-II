import React, { useState } from 'react';
import { Badge, Button, EmptyState } from '../shared';

const NOTIFS = [
  { id:1, type:'booking', icon:'📅', title:'Booking Confirmed', body:'Toyota RAV4 #CC-4821 confirmed for 28–30 May.', time:'2 min ago', read:false, color:'success' },
  { id:2, type:'message', icon:'💬', title:'New Message', body:'Samicar: "Votre voiture est prête à 9h."', time:'15 min ago', read:false, color:'info' },
  { id:3, type:'offer', icon:'🤝', title:'Counter-Offer Received', body:'AutoLux countered BMW X5 offer — 3,200 MAD for 4 days.', time:'1 hr ago', read:false, color:'warning' },
  { id:4, type:'pay', icon:'💳', title:'Payment Processed', body:'380 MAD confirmed for booking #CC-4821.', time:'2 hrs ago', read:true, color:'success' },
  { id:5, type:'booking', icon:'📬', title:'New Booking Request', body:'Yassine Benali requested RAV4 for 3 days.', time:'3 hrs ago', read:true, color:'info' },
  { id:6, type:'review', icon:'⭐', title:'New Review', body:'Amal Khoury left you 5 stars: "Excellent service!"', time:'1 day ago', read:true, color:'warning' },
  { id:7, type:'system', icon:'🔔', title:'Profile Verified', body:'Your driver\'s license has been verified successfully.', time:'2 days ago', read:true, color:'success' },
];

const FILTERS = ['All','Unread','booking','message','offer','pay','review'];
const BG = { success:'bg-green-50', info:'bg-blue-50', warning:'bg-amber-50', danger:'bg-red-50' };
const TC = { success:'text-green-600', info:'text-blue-600', warning:'text-amber-700', danger:'text-red-600' };

export default function NotificationsPanel({ compact = false }) {
  const [notifs, setNotifs] = useState(NOTIFS);
  const [filter, setFilter] = useState('All');

  const filtered = notifs.filter(n => {
    if (filter === 'All') return true;
    if (filter === 'Unread') return !n.read;
    return n.type === filter;
  });
  const unreadCount = notifs.filter(n => !n.read).length;

  const markRead = (id) => setNotifs(ns => ns.map(n => n.id === id ? { ...n, read: true } : n));
  const markAllRead = () => setNotifs(ns => ns.map(n => ({ ...n, read: true })));
  const remove = (id) => setNotifs(ns => ns.filter(n => n.id !== id));

  return (
    <div className={compact ? '' : 'max-w-2xl mx-auto'}>
      {!compact && (
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-xl font-bold">Notifications</h1>
            <p className="text-sm text-gray-500 mt-0.5">{unreadCount} unread</p>
          </div>
          <Button variant="default" size="sm" onClick={markAllRead}>✓ Mark all read</Button>
        </div>
      )}

      {/* Filter tabs */}
      <div className="flex gap-1.5 flex-wrap mb-4">
        {FILTERS.map(f => (
          <button key={f} onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${filter === f ? 'bg-[#BA7517] text-amber-50 border-[#BA7517]' : 'border-gray-200 text-gray-600 hover:border-amber-300'}`}>
            {f === 'All' ? `All (${notifs.length})` : f === 'Unread' ? `Unread (${unreadCount})` : f}
          </button>
        ))}
      </div>

      <div className="bg-white border border-gray-100 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState icon="🔕" title="No notifications" body="You're all caught up!" />
        ) : (
          filtered.map(n => (
            <div
              key={n.id}
              onClick={() => markRead(n.id)}
              className={`flex items-start gap-3 p-4 border-b border-gray-50 last:border-0 cursor-pointer transition-colors hover:bg-gray-50 ${n.read ? '' : 'bg-amber-50'}`}
            >
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0 ${BG[n.color] || 'bg-gray-100'}`}>
                {n.icon}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <span className={`text-sm ${n.read ? 'font-medium text-gray-700' : 'font-semibold text-gray-900'}`}>{n.title}</span>
                  <span className="text-xs text-gray-400 whitespace-nowrap flex-shrink-0">{n.time}</span>
                </div>
                <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">{n.body}</p>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                {!n.read && <div className="w-2 h-2 rounded-full bg-[#BA7517]" />}
                <button onClick={(e) => { e.stopPropagation(); remove(n.id); }} className="text-gray-300 hover:text-red-400 transition-colors text-sm ml-1">✕</button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
