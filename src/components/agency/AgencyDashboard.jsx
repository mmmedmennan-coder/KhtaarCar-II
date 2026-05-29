import React, { useState } from 'react';
import { Badge, Button, Card, Avatar, ProgressBar } from '../shared';
import AddCar from './AddCar';
import AddCompany from './AddCompany';

// ── Mock Data ──────────────────────────────────────
const FLEET = [
  { id:1, brand:'Toyota', model:'RAV4', year:2023, plate:'A-1234-CAS', status:'Disponible', rate:380, trips:23 },
  { id:2, brand:'Dacia',  model:'Duster', year:2022, plate:'B-5678-CAS', status:'Loué',       rate:250, trips:41 },
  { id:3, brand:'Hyundai',model:'Tucson', year:2023, plate:'C-9012-CAS', status:'Maintenance',rate:320, trips:18 },
  { id:4, brand:'BMW',    model:'X5',    year:2023, plate:'A-3456-CAS', status:'Disponible', rate:900, trips:12 },
];

const REQUESTS = [
  { id:1, name:'Yassine Benali', init:'YB', car:'Toyota RAV4', dates:'28–30 Mai', days:2, offer:700,  rating:4.8, reviews:14 },
  { id:2, name:'Amal Khoury',   init:'AK', car:'BMW X5',      dates:'1–5 Jun',  days:4, offer:3200, rating:4.9, reviews:27 },
  { id:3, name:'Hassan Tazi',   init:'HT', car:'Dacia Duster', dates:'3–7 Jun',  days:4, offer:900,  rating:4.6, reviews:8  },
];

const MONTHS = ['Jan','Fév','Mar','Avr','Mai','Jun'];
const REV_DATA = [42000,38000,55000,61000,78000,52000];

const STATUS_BADGE = { Disponible:'success', Loué:'warning', Maintenance:'danger' };

// ── Sub-components ─────────────────────────────────
function StatCard({ icon, label, value, sub, subColor }) {
  return (
    <div className="bg-stone-50 border border-gray-100 rounded-xl p-4">
      <div className="text-xl mb-2">{icon}</div>
      <div className="text-2xl font-bold text-gray-900">{value}</div>
      <div className="text-xs text-gray-500 mt-0.5 uppercase tracking-wide font-medium">{label}</div>
      {sub && <div className={`text-xs mt-1 font-medium ${subColor || 'text-gray-400'}`}>{sub}</div>}
    </div>
  );
}

function MiniBar({ data, labels, color = '#BA7517' }) {
  const max = Math.max(...data);
  return (
    <div className="flex items-end gap-1 h-28">
      {data.map((v, i) => (
        <div key={i} className="flex-1 flex flex-col items-center gap-1">
          <div className="w-full rounded-t-sm transition-all" style={{ height: `${(v / max) * 100}%`, background: color, opacity: 0.75 + (i / data.length) * 0.25 }} />
          <div className="text-xs text-gray-400">{labels[i]}</div>
        </div>
      ))}
    </div>
  );
}

function RequestCard({ req, onAccept, onDecline }) {
  return (
    <div className="flex items-center gap-3 p-3 bg-stone-50 rounded-xl border border-gray-100">
      <Avatar initials={req.init} size="md" />
      <div className="flex-1 min-w-0">
        <div className="font-semibold text-sm">{req.name}</div>
        <div className="text-xs text-gray-500">{req.car} · {req.dates} · {req.days} days</div>
        <div className="text-xs text-amber-600 mt-0.5">★ {req.rating} ({req.reviews} reviews)</div>
      </div>
      <div className="text-center mx-2">
        <div className="font-bold text-[#BA7517]">{req.offer.toLocaleString()}</div>
        <div className="text-xs text-gray-400">MAD</div>
      </div>
      <div className="flex gap-1.5">
        <button onClick={() => onAccept(req.id)} className="bg-green-50 text-green-700 hover:bg-green-100 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors">✓ Accept</button>
        <button onClick={() => onDecline(req.id)} className="bg-red-50 text-red-600 hover:bg-red-100 px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors">✕</button>
      </div>
    </div>
  );
}

// ── Calendar ───────────────────────────────────────
function AvailabilityCalendar() {
  const [month, setMonth] = useState(new Date().getMonth());
  const [year, setYear] = useState(new Date().getFullYear());
  const [states, setStates] = useState({ '3':1,'4':1,'5':1,'12':1,'13':1,'14':1,'22':1,'8':2,'9':2,'29':2,'30':2 });
  const MONTHS_AR = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const today = new Date();

  const toggle = (d) => {
    if (states[d] === 1) return;
    setStates(s => ({ ...s, [d]: s[d] === 2 ? 0 : 2 }));
  };
  const prev = () => { if (month === 0) { setMonth(11); setYear(y => y-1); } else setMonth(m => m-1); };
  const next = () => { if (month === 11) { setMonth(0); setYear(y => y+1); } else setMonth(m => m+1); };

  const booked = Object.values(states).filter(v => v===1).length;
  const blocked = Object.values(states).filter(v => v===2).length;
  const avail = days - booked - blocked;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_220px] gap-4">
      <div className="bg-white border border-gray-100 rounded-xl p-4">
        <div className="flex items-center justify-between mb-4">
          <button onClick={prev} className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors text-gray-500">‹</button>
          <div className="font-semibold">{MONTHS_AR[month]} {year}</div>
          <button onClick={next} className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors text-gray-500">›</button>
        </div>
        <div className="grid grid-cols-7 gap-1 mb-1">
          {['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => <div key={d} className="text-center text-xs font-semibold text-gray-400 py-1">{d}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {Array(first).fill(null).map((_,i) => <div key={'e'+i} />)}
          {Array.from({length:days},(_,i)=>i+1).map(d => {
            const s = states[d] || 0;
            const isToday = d===today.getDate()&&month===today.getMonth()&&year===today.getFullYear();
            const cls = s===1 ? 'bg-amber-100 text-amber-800 font-semibold cursor-default'
              : s===2 ? 'bg-red-100 text-red-700 font-semibold hover:bg-red-200'
              : 'bg-gray-50 hover:bg-amber-50 hover:border-amber-300';
            return (
              <div key={d} onClick={() => toggle(d)} title={['Available','Booked','Blocked'][s]}
                className={`aspect-square flex items-center justify-center rounded-lg text-sm cursor-pointer border transition-all ${cls} ${isToday ? 'ring-2 ring-amber-500 ring-offset-1' : 'border-transparent'}`}>
                {d}
              </div>
            );
          })}
        </div>
        <div className="flex gap-4 mt-4 pt-3 border-t border-gray-100 text-xs">
          {[['bg-gray-100','Available'],['bg-amber-100','Booked'],['bg-red-100','Blocked (click to toggle)']].map(([bg,l])=>(
            <div key={l} className="flex items-center gap-1.5"><div className={`w-3 h-3 rounded ${bg}`}/><span className="text-gray-500">{l}</span></div>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <div className="bg-white border border-gray-100 rounded-xl p-4">
          <div className="font-semibold text-sm mb-3">This Month</div>
          {[['✅','Available',avail,'text-green-600'],['📅','Booked',booked,'text-amber-600'],['🔴','Blocked',blocked,'text-red-600'],['📊','Occupancy',Math.round(booked/days*100)+'%','text-gray-700']].map(([ic,l,v,c])=>(
            <div key={l} className="flex justify-between items-center py-1.5 border-b border-gray-50 last:border-0">
              <span className="text-xs text-gray-500">{ic} {l}</span>
              <span className={`text-sm font-bold ${c}`}>{v}</span>
            </div>
          ))}
        </div>
        <div className="bg-white border border-gray-100 rounded-xl p-4">
          <div className="font-semibold text-sm mb-3">Vehicle</div>
          {['Toyota RAV4 2023','Dacia Duster 2022','Hyundai Tucson 2023','BMW X5 2023'].map(v=>(
            <label key={v} className="flex items-center gap-2 text-xs cursor-pointer py-1">
              <input type="radio" name="calcar" defaultChecked={v.includes('RAV4')} className="accent-amber-500 w-3 h-3" />
              <span className="text-gray-700">{v}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Main Dashboard ─────────────────────────────────
const TABS = ['Overview','Fleet','Availability','Requests','Earnings','Add Car','Add Company'];

export default function AgencyDashboard() {
  const [tab, setTab] = useState('Overview');
  const [requests, setRequests] = useState(REQUESTS);
  const [fleet, setFleet] = useState(FLEET);

  const accept = (id) => setRequests(r => r.filter(x => x.id !== id));
  const decline = (id) => setRequests(r => r.filter(x => x.id !== id));
  const removeVehicle = (id) => setFleet(f => f.filter(x => x.id !== id));

  return (
    <div className="flex min-h-screen">
      {/* Sidebar */}
      <aside className="w-52 flex-shrink-0 bg-stone-50 border-r border-gray-100 p-3 flex flex-col gap-1 sticky top-12 h-[calc(100vh-3rem)] overflow-y-auto">
        <div className="flex items-center gap-2.5 p-2 mb-2">
          <div className="w-9 h-9 rounded-xl bg-amber-50 flex items-center justify-center font-bold text-[#854F0B]">SA</div>
          <div>
            <div className="text-xs font-bold text-gray-800">Samicar Agency</div>
            <Badge variant="success" className="text-xs">✅ Verified</Badge>
          </div>
        </div>
        <hr className="border-gray-100 mb-1" />
        {TABS.map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-left transition-all ${tab===t ? 'bg-amber-50 text-[#854F0B]' : 'text-gray-500 hover:bg-white hover:text-gray-800'}`}>
            {{'Overview':'📊','Fleet':'🚗','Availability':'📅','Requests':'📬','Earnings':'💰','Add Car':'➕','Add Company':'🏢'}[t]} {t}
            {t==='Requests'&&requests.length>0&&<span className="ml-auto bg-amber-400 text-white rounded-full text-xs w-4 h-4 flex items-center justify-center">{requests.length}</span>}
          </button>
        ))}
      </aside>

      {/* Main */}
      <main className="flex-1 p-5 min-w-0">
        {/* OVERVIEW */}
        {tab==='Overview' && (
          <div>
            <div className="flex items-center justify-between mb-5">
              <div><h1 className="text-xl font-bold">Dashboard</h1><p className="text-sm text-gray-500 mt-0.5">Welcome back, Samicar 👋</p></div>
              <Button variant="primary" size="sm" onClick={() => setTab('Add Car')}>+ Add Vehicle</Button>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
              <StatCard icon="💰" label="Revenue / Month" value="78,000 MAD" sub="↑ +26% vs last month" subColor="text-green-600" />
              <StatCard icon="📅" label="Active Bookings" value="8" sub={`${requests.length} pending approval`} subColor="text-amber-600" />
              <StatCard icon="🚗" label="Fleet Size" value={fleet.length} sub="3 available · 1 rented" />
              <StatCard icon="⭐" label="Avg Rating" value="4.8" sub="127 total reviews" />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
              <Card>
                <div className="flex items-center justify-between mb-3"><div className="font-semibold">Revenue 2025</div><Badge variant="gray">Jan – Jun</Badge></div>
                <MiniBar data={REV_DATA} labels={MONTHS} />
              </Card>
              <Card>
                <div className="font-semibold mb-3">Fleet Status</div>
                {[['Available',3,4,'success'],['Rented',1,4,'warning'],['Maintenance',0,4,'danger']].map(([l,v,t,c])=>(
                  <div key={l} className="mb-3 last:mb-0">
                    <div className="flex justify-between text-xs mb-1"><span className="text-gray-600">{l}</span><span className="font-semibold">{v}/{t}</span></div>
                    <ProgressBar value={v} max={t} color={c==='success'?'#16a34a':c==='warning'?'#d97706':'#dc2626'} />
                  </div>
                ))}
              </Card>
            </div>
            <Card>
              <div className="flex items-center justify-between mb-3"><div className="font-semibold">Pending Requests</div><span onClick={() => setTab('Requests')} className="text-xs text-[#BA7517] cursor-pointer hover:text-[#854F0B]">View all →</span></div>
              {requests.length === 0 ? <div className="text-center py-6 text-gray-400 text-sm">🎉 All caught up!</div>
                : requests.slice(0,2).map(r => <RequestCard key={r.id} req={r} onAccept={accept} onDecline={decline} />)}
            </Card>
          </div>
        )}

        {/* FLEET */}
        {tab==='Fleet' && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h1 className="text-xl font-bold">Fleet Management</h1>
              <Button variant="primary" size="sm" onClick={() => setTab('Add Car')}>+ Add Vehicle</Button>
            </div>
            <Card>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-gray-100 text-left text-xs text-gray-500 font-medium uppercase tracking-wide">
                    {['Vehicle','Plate','Status','Rate/day','Trips','Actions'].map(h=><th key={h} className="pb-3 pr-4">{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {fleet.map(f=>(
                      <tr key={f.id} className="border-b border-gray-50 last:border-0">
                        <td className="py-3 pr-4 font-semibold">{f.brand} {f.model} <span className="text-gray-400 font-normal">({f.year})</span></td>
                        <td className="py-3 pr-4"><code className="bg-gray-100 px-2 py-0.5 rounded text-xs">{f.plate}</code></td>
                        <td className="py-3 pr-4"><Badge variant={STATUS_BADGE[f.status]||'gray'}>{f.status}</Badge></td>
                        <td className="py-3 pr-4 font-semibold text-[#BA7517]">{f.rate} MAD</td>
                        <td className="py-3 pr-4 text-gray-600">{f.trips}</td>
                        <td className="py-3">
                          <div className="flex gap-1.5">
                            <button className="text-xs px-2 py-1 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors">✏️ Edit</button>
                            <button onClick={() => removeVehicle(f.id)} className="text-xs px-2 py-1 bg-red-50 text-red-600 border border-red-100 rounded-lg hover:bg-red-100 transition-colors">🗑</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {/* AVAILABILITY */}
        {tab==='Availability' && (
          <div>
            <div className="mb-4">
              <h1 className="text-xl font-bold">Availability Calendar</h1>
              <p className="text-sm text-gray-500 mt-0.5">Click any date to block / unblock it</p>
            </div>
            <AvailabilityCalendar />
          </div>
        )}

        {/* REQUESTS */}
        {tab==='Requests' && (
          <div>
            <h1 className="text-xl font-bold mb-4">Booking Requests <Badge variant="warning">{requests.length}</Badge></h1>
            {requests.length === 0
              ? <div className="text-center py-16 text-gray-400"><div className="text-5xl mb-4">🎉</div><div className="font-semibold">All caught up!</div><div className="text-sm mt-1">No pending requests.</div></div>
              : <div className="flex flex-col gap-3">{requests.map(r=><RequestCard key={r.id} req={r} onAccept={accept} onDecline={decline} />)}</div>}
          </div>
        )}

        {/* EARNINGS */}
        {tab==='Earnings' && (
          <div>
            <h1 className="text-xl font-bold mb-4">Earnings</h1>
            <div className="grid grid-cols-3 gap-3 mb-4">
              <StatCard icon="📈" label="This Month" value="78,000 MAD" sub="↑ +26%" subColor="text-green-600" />
              <StatCard icon="💼" label="Total Earned" value="326,000 MAD" sub="Since Jan 2024" />
              <StatCard icon="⏳" label="Pending Payout" value="12,400 MAD" sub="Releases in 2 days" subColor="text-amber-600" />
            </div>
            <Card>
              <div className="font-semibold mb-4">Monthly Revenue</div>
              <MiniBar data={REV_DATA} labels={MONTHS} />
            </Card>
          </div>
        )}

        {/* ADD CAR */}
        {tab==='Add Car' && <AddCar onSuccess={() => setTab('Fleet')} />}

        {/* ADD COMPANY */}
        {tab==='Add Company' && <AddCompany onSuccess={() => setTab('Overview')} />}
      </main>
    </div>
  );
}
