import React, { useState } from 'react';
import { Avatar, Badge, Button, Card, Input, Modal } from '../shared';
import ReviewsSection from '../reviews/ReviewsSection';
import DocumentUpload from '../documents/DocumentUpload';

const TABS = ['Overview','Bookings','Reviews','Documents','Settings'];

const BOOKINGS = [
  { id: 1, car: 'Toyota RAV4 2023', agency: 'Samicar', dates: '12–15 May 2025', total: 1140, status: 'completed' },
  { id: 2, car: 'Dacia Logan 2022', agency: 'Medloc', dates: '2–4 Apr 2025', total: 300, status: 'completed' },
  { id: 3, car: 'BMW X5 2023', agency: 'AutoLux', dates: '1–3 Jun 2025', total: 2700, status: 'upcoming' },
  { id: 4, car: 'Hyundai Tucson', agency: 'Yacout Cars', dates: '20–22 Jun 2025', total: 640, status: 'pending' },
];
const SC = { completed: 'success', upcoming: 'warning', pending: 'info', cancelled: 'danger' };

export default function RenterProfile({ user = { name: 'Yassine Benali', initials: 'YB', email: 'yassine@gmail.com', phone: '+212 661 234 567', city: 'Casablanca', age: 27, joinDate: 'January 2024' } }) {
  const [tab, setTab] = useState('Overview');
  const [editOpen, setEditOpen] = useState(false);

  return (
    <div className="max-w-3xl mx-auto">
      {/* Hero */}
      <div className="bg-gradient-to-br from-amber-50 to-stone-100 rounded-2xl border border-amber-100 p-6 mb-4 flex items-end gap-4">
        <Avatar initials={user.initials} size="xl" />
        <div className="flex-1">
          <h1 className="text-xl font-bold">{user.name}</h1>
          <div className="flex flex-wrap gap-2 mt-2">
            <Badge variant="success">✅ ID Verified</Badge>
            <Badge variant="success">✅ License Verified</Badge>
            <Badge variant="amber">⭐ 4.9 (28 reviews)</Badge>
            <Badge variant="gray">Member since {user.joinDate}</Badge>
          </div>
        </div>
        <Button variant="default" size="sm" onClick={() => setEditOpen(true)}>✏️ Edit Profile</Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3 mb-4">
        {[['14', 'Total rentals', '🚗'], ['0', 'Disputes', '✅'], ['100%', 'On-time returns', '⏱️']].map(([v, l, ic]) => (
          <Card key={l} className="text-center">
            <div className="text-2xl mb-1">{ic}</div>
            <div className="text-xl font-bold text-[#BA7517]">{v}</div>
            <div className="text-xs text-gray-500">{l}</div>
          </Card>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-gray-100 rounded-xl p-1 mb-4 overflow-x-auto">
        {TABS.map(t => <button key={t} onClick={() => setTab(t)} className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${tab === t ? 'bg-white text-[#BA7517] shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>{t}</button>)}
      </div>

      {/* Tab Content */}
      {tab === 'Overview' && (
        <Card>
          <div className="font-semibold mb-4">Personal Information</div>
          <div className="grid grid-cols-2 gap-y-3 text-sm">
            {[['📧 Email', user.email], ['📱 Phone', user.phone], ['📍 City', user.city], ['🎂 Age', user.age + ' years']].map(([l, v]) => (
              <div key={l}><div className="text-xs text-gray-500 mb-0.5">{l}</div><div className="font-medium">{v}</div></div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'Bookings' && (
        <Card>
          <div className="font-semibold mb-4">Rental History</div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-gray-500 border-b border-gray-100">{['Vehicle','Agency','Dates','Total','Status'].map(h => <th key={h} className="pb-2 pr-3 font-medium">{h}</th>)}</tr></thead>
              <tbody>{BOOKINGS.map(b => (
                <tr key={b.id} className="border-b border-gray-50 last:border-0">
                  <td className="py-3 pr-3 font-medium">{b.car}</td>
                  <td className="py-3 pr-3 text-gray-600">{b.agency}</td>
                  <td className="py-3 pr-3 text-gray-600">{b.dates}</td>
                  <td className="py-3 pr-3 font-semibold text-[#BA7517]">{b.total.toLocaleString()} MAD</td>
                  <td className="py-3"><Badge variant={SC[b.status] || 'gray'}>{b.status}</Badge></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'Reviews' && (
        <Card>
          <div className="font-semibold mb-4">Reviews about me</div>
          <ReviewsSection targetType="renter" canReview={false} />
        </Card>
      )}

      {tab === 'Documents' && (
        <Card>
          <div className="font-semibold mb-4">My Documents</div>
          <DocumentUpload type="renter" />
        </Card>
      )}

      {tab === 'Settings' && (
        <Card>
          <div className="font-semibold mb-4">Account Settings</div>
          <div className="space-y-4">
            <Input label="Display Name" defaultValue={user.name} />
            <Input label="Phone" type="tel" defaultValue={user.phone} />
            <Input label="Email" type="email" defaultValue={user.email} />
            <div className="pt-2 border-t border-gray-100">
              <div className="font-medium text-sm mb-3">Notification Preferences</div>
              {['Email notifications','SMS alerts','Push notifications','Newsletter'].map(p => (
                <label key={p} className="flex items-center gap-2 text-sm cursor-pointer mb-2"><input type="checkbox" defaultChecked className="accent-amber-500" /> {p}</label>
              ))}
            </div>
            <div className="pt-2 border-t border-gray-100">
              <Button variant="primary" fullWidth>Save Changes</Button>
            </div>
            <div className="pt-2 border-t border-gray-100">
              <Button variant="danger" fullWidth>🗑️ Delete Account</Button>
            </div>
          </div>
        </Card>
      )}

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Profile">
        <Input label="First Name" defaultValue="Yassine" />
        <Input label="Last Name" defaultValue="Benali" />
        <Input label="Phone" type="tel" defaultValue={user.phone} />
        <Input label="City" defaultValue={user.city} />
        <div className="flex gap-2 pt-2">
          <Button variant="primary" fullWidth onClick={() => setEditOpen(false)}>Save Changes</Button>
          <Button variant="default" onClick={() => setEditOpen(false)}>Cancel</Button>
        </div>
      </Modal>
    </div>
  );
}
