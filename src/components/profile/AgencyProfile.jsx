import React, { useState } from 'react';
import { Avatar, Badge, Button, Card, Modal } from '../shared';
import ReviewsSection from '../reviews/ReviewsSection';
import DocumentUpload from '../documents/DocumentUpload';
import AddCar from '../agency/AddCar';

const TABS = ['About','Fleet','Reviews','Documents','Actions'];
const CARS = [
  { id:1, name:'Toyota RAV4 2023', plate:'A-1234-CAS', status:'Available', rate:380, bookings:23, rating:4.9 },
  { id:2, name:'Dacia Duster 2022', plate:'B-5678-CAS', status:'Rented', rate:250, bookings:41, rating:4.7 },
  { id:3, name:'Hyundai Tucson 2023', plate:'C-9012-CAS', status:'Maintenance', rate:320, bookings:18, rating:4.8 },
  { id:4, name:'BMW X5 2023', plate:'A-3456-CAS', status:'Available', rate:900, bookings:12, rating:5.0 },
];
const STAT_CLR = { Available:'success', Rented:'warning', Maintenance:'danger' };

export default function AgencyProfile({ agency = { name:'Samicar Agency', city:'Casablanca', phone:'+212 522 345 678', email:'contact@samicar.ma', type:'Agence de location', since:'March 2023', fleet:4, bookings:247, responseRate:'98%', responseTime:'<1h', rating:4.8, reviews:127 } }) {
  const [tab, setTab] = useState('About');
  const [addCarOpen, setAddCarOpen] = useState(false);
  const [messageOpen, setMessageOpen] = useState(false);

  return (
    <div className="max-w-3xl mx-auto">
      {/* Hero */}
      <div className="bg-gradient-to-br from-amber-50 to-stone-100 rounded-2xl border border-amber-100 p-6 mb-4">
        <div className="flex items-start gap-4">
          <div className="w-16 h-16 rounded-2xl bg-[#FAEEDA] flex items-center justify-center text-2xl font-bold text-[#854F0B] flex-shrink-0">SA</div>
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between flex-wrap gap-3">
              <div>
                <h1 className="text-xl font-bold">{agency.name}</h1>
                <div className="text-sm text-gray-500 mt-0.5">📍 {agency.city} · {agency.type}</div>
              </div>
              <Badge variant="success">✅ Verified Agency</Badge>
            </div>
            <div className="flex flex-wrap gap-2 mt-3">
              <Badge variant="amber">⭐ {agency.rating} ({agency.reviews} reviews)</Badge>
              <Badge variant="info">🏆 Top Rated 2024</Badge>
              <Badge variant="gray">Since {agency.since}</Badge>
            </div>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-3 mb-4">
        {[[agency.fleet,'Vehicles','🚗'],[agency.bookings,'Bookings','📅'],[agency.responseRate,'Response rate','✅'],[agency.responseTime,'Avg response','⚡']].map(([v,l,ic])=>(
          <Card key={l} className="text-center p-3">
            <div className="text-lg mb-1">{ic}</div>
            <div className="text-lg font-bold text-[#BA7517]">{v}</div>
            <div className="text-xs text-gray-500">{l}</div>
          </Card>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-gray-100 rounded-xl p-1 mb-4 overflow-x-auto">
        {TABS.map(t=><button key={t} onClick={()=>setTab(t)} className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${tab===t?'bg-white text-[#BA7517] shadow-sm':'text-gray-500 hover:text-gray-700'}`}>{t}</button>)}
      </div>

      {tab==='About' && (
        <Card>
          <div className="font-semibold mb-4">Contact & Details</div>
          <div className="grid grid-cols-2 gap-y-3 text-sm mb-5">
            {[['📱 Phone',agency.phone],['✉️ Email',agency.email],['🏢 Type',agency.type],['🕐 Hours','Mon–Sat, 8am–7pm'],['🚚 Delivery','Offered (+150 MAD)'],['💬 WhatsApp','Available']].map(([l,v])=>(
              <div key={l}><div className="text-xs text-gray-500 mb-0.5">{l}</div><div className="font-medium">{v}</div></div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={()=>setMessageOpen(true)}>💬 Send Message</Button>
            <Button variant="default">💰 Make an Offer</Button>
            <Button variant="default">⭐ Leave a Review</Button>
            <Button variant="danger">🚩 Report Agency</Button>
          </div>
        </Card>
      )}

      {tab==='Fleet' && (
        <Card>
          <div className="flex items-center justify-between mb-4">
            <div className="font-semibold">Fleet ({agency.fleet} vehicles)</div>
            <Button variant="primary" size="sm" onClick={()=>setAddCarOpen(true)}>+ Add Car</Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-gray-500 border-b border-gray-100">{['Vehicle','Plate','Status','Rate/day','Bookings','Rating'].map(h=><th key={h} className="pb-2 pr-3 font-medium">{h}</th>)}</tr></thead>
              <tbody>{CARS.map(c=>(
                <tr key={c.id} className="border-b border-gray-50 last:border-0">
                  <td className="py-3 pr-3 font-medium">{c.name}</td>
                  <td className="py-3 pr-3"><code className="bg-gray-100 px-2 py-0.5 rounded text-xs">{c.plate}</code></td>
                  <td className="py-3 pr-3"><Badge variant={STAT_CLR[c.status]||'gray'}>{c.status}</Badge></td>
                  <td className="py-3 pr-3 font-semibold text-[#BA7517]">{c.rate} MAD</td>
                  <td className="py-3 pr-3 text-gray-600">{c.bookings}</td>
                  <td className="py-3 text-amber-500">★ {c.rating}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </Card>
      )}

      {tab==='Reviews' && (
        <Card>
          <div className="font-semibold mb-4">Customer Reviews</div>
          <ReviewsSection targetId="agency_1" targetType="agency" canReply canReview />
        </Card>
      )}

      {tab==='Documents' && (
        <Card>
          <div className="font-semibold mb-4">Agency Documents</div>
          <DocumentUpload type="agency" existingDocs={{ rc:'verified', ice:'verified', patente:'pending', cin:'verified' }} />
        </Card>
      )}

      {tab==='Actions' && (
        <div className="space-y-3">
          <Card>
            <div className="font-semibold mb-3">Quick Actions</div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="primary" fullWidth onClick={()=>setAddCarOpen(true)}>🚗 Add New Vehicle</Button>
              <Button variant="default" fullWidth>📅 Manage Availability</Button>
              <Button variant="default" fullWidth>📊 View Earnings</Button>
              <Button variant="default" fullWidth>⚙️ Edit Agency Info</Button>
            </div>
          </Card>
          <Card>
            <div className="font-semibold mb-3 text-red-600">Danger Zone</div>
            <div className="space-y-2">
              <Button variant="danger" fullWidth>⏸️ Pause Listings</Button>
              <Button variant="danger" fullWidth>🗑️ Deactivate Account</Button>
            </div>
          </Card>
        </div>
      )}

      <Modal open={addCarOpen} onClose={()=>setAddCarOpen(false)} title="Add New Vehicle" width="max-w-2xl">
        <AddCar onSuccess={()=>setAddCarOpen(false)} />
      </Modal>

      <Modal open={messageOpen} onClose={()=>setMessageOpen(false)} title={`Message ${agency.name}`}>
        <textarea rows={4} placeholder="Write your message..." className="w-full border border-gray-200 rounded-lg p-3 text-sm focus:outline-none focus:border-amber-400 resize-none mb-3" />
        <Button variant="primary" fullWidth onClick={()=>setMessageOpen(false)}>Send Message</Button>
      </Modal>
    </div>
  );
}
