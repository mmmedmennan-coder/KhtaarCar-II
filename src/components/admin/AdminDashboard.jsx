import React, { useState } from 'react';
import { Badge, Button, Card } from '../shared';

const AGENCIES = [
  { id:1, name:'AutoLux Maroc', city:'Casablanca', status:'Verified', fleet:8, rev:'124,000 MAD', rating:'4.9' },
  { id:2, name:'Samicar',       city:'Casablanca', status:'Verified', fleet:4, rev:'78,000 MAD',  rating:'4.8' },
  { id:3, name:'Yacout Cars',   city:'Tanger',     status:'Pending',  fleet:3, rev:'—',            rating:'—'   },
  { id:4, name:'Medloc Maroc',  city:'Rabat',      status:'Verified', fleet:6, rev:'55,000 MAD',  rating:'4.5' },
  { id:5, name:'Marrakech Rent',city:'Marrakech',  status:'Suspended',fleet:2, rev:'12,000 MAD',  rating:'3.8' },
];
const USERS = [
  { id:1, name:'Yassine Benali', email:'yassine@gmail.com', role:'Renter', status:'Active',  joined:'Jan 2024' },
  { id:2, name:'Amal Khoury',   email:'amal@hotmail.com',  role:'Renter', status:'Active',  joined:'Mar 2024' },
  { id:3, name:'Hassan Tazi',   email:'h.tazi@gmail.com',  role:'Renter', status:'Flagged', joined:'Nov 2023' },
  { id:4, name:'Omar Lahlou',   email:'omar@samicar.ma',   role:'Agency', status:'Active',  joined:'Mar 2023' },
];
const VEHICLES = [
  { id:1, v:'Toyota RAV4 2023', agency:'Samicar',  status:'Active',  rate:'380 MAD', city:'Casablanca' },
  { id:2, v:'BMW X5 2023',      agency:'AutoLux',  status:'Pending', rate:'900 MAD', city:'Casablanca' },
  { id:3, v:'Dacia Logan 2022', agency:'Medloc',   status:'Active',  rate:'150 MAD', city:'Rabat'      },
  { id:4, v:'Hyundai Tucson',   agency:'Yacout',   status:'Pending', rate:'320 MAD', city:'Tanger'     },
];
const BOOKINGS = [
  { id:1, renter:'Yassine Benali', v:'Toyota RAV4', dates:'28–30 Mai', total:'1,140 MAD', method:'Card',     status:'Confirmed' },
  { id:2, renter:'Amal Khoury',   v:'BMW X5',       dates:'1–5 Jun',  total:'4,500 MAD', method:'Transfer', status:'Pending'   },
  { id:3, renter:'Hassan Tazi',   v:'Dacia Logan',   dates:'3 Jun',    total:'150 MAD',   method:'Cash',     status:'Flagged'   },
];
const FLAGS = [
  { id:1, type:'User Report',    subject:'Hassan Tazi — suspected fraud account',     date:'25 May', sev:'High'   },
  { id:2, type:'Review Abuse',   subject:'5-star self-review on Marrakech Rent',       date:'24 May', sev:'Medium' },
  { id:3, type:'Price Violation',subject:'AutoLux pricing outside allowed policy range',date:'23 May', sev:'Low'    },
  { id:4, type:'Vehicle Dispute',subject:'Car condition mismatch reported by renter',   date:'22 May', sev:'High'   },
];
const ACTIVITY = [
  { icon:'🏢', msg:'Yacout Cars submitted for verification', time:'2 min ago', v:'warning' },
  { icon:'✅', msg:'Booking #2841 confirmed — BMW X5, Casablanca', time:'14 min ago', v:'success' },
  { icon:'🚩', msg:'User Hassan Tazi flagged by 2 agencies', time:'1 hr ago', v:'danger' },
  { icon:'➕', msg:'New vehicle added — Duster, Medloc Maroc', time:'3 hrs ago', v:'info' },
];

const MONTHS = ['Jan','Fév','Mar','Avr','Mai','Jun'];

function MiniBar({ data, labels, color='#BA7517' }) {
  const max = Math.max(...data);
  return (
    <div className="flex items-end gap-1" style={{height:120}}>
      {data.map((v,i)=>(
        <div key={i} className="flex-1 flex flex-col items-center gap-1">
          <div className="w-full rounded-t-sm" style={{height:`${(v/max)*100}%`,background:color,opacity:0.75+(i/data.length)*0.25}}/>
          <div className="text-xs text-gray-400">{labels[i]}</div>
        </div>
      ))}
    </div>
  );
}

function DonutChart({ data, labels, colors }) {
  const total = data.reduce((a,b)=>a+b,0);
  let offset = 0;
  const slices = data.map((v,i)=>{
    const pct = (v/total)*100;
    const slice = { pct, offset, color: colors[i], label: labels[i] };
    offset += pct;
    return slice;
  });
  const r=15.9155, cx=20, cy=20;
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 40 40" className="w-24 h-24 -rotate-90">
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="#f3f4f6" strokeWidth="6"/>
        {slices.map((s,i)=>(
          <circle key={i} cx={cx} cy={cy} r={r} fill="none" stroke={s.color} strokeWidth="6"
            strokeDasharray={`${s.pct} ${100-s.pct}`} strokeDashoffset={-s.offset} style={{transition:'stroke-dasharray .5s'}}/>
        ))}
      </svg>
      <div className="flex flex-col gap-1.5">
        {slices.map((s,i)=>(
          <div key={i} className="flex items-center gap-1.5 text-xs">
            <div className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{background:s.color}}/>
            <span className="text-gray-600">{s.label}</span>
            <span className="font-semibold ml-auto pl-2">{data[i]}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const TABS = ['Overview','Agencies','Users','Vehicles','Bookings','Reports','Flagged'];
const SEV_BADGE = { High:'danger', Medium:'warning', Low:'info' };
const STATUS_AG = { Verified:'success', Pending:'warning', Suspended:'danger' };
const STATUS_US = { Active:'success', Flagged:'danger' };
const STATUS_BK = { Confirmed:'success', Pending:'warning', Flagged:'danger' };

export default function AdminDashboard() {
  const [tab, setTab] = useState('Overview');
  const [agencies, setAgencies] = useState(AGENCIES);
  const [flags, setFlags] = useState(FLAGS);

  const verifyAgency = (id) => setAgencies(as => as.map(a => a.id===id ? {...a,status:'Verified'} : a));
  const suspendAgency = (id) => setAgencies(as => as.map(a => a.id===id ? {...a,status:'Suspended'} : a));
  const resolveFlag = (id) => setFlags(fs => fs.filter(f => f.id!==id));

  return (
    <div className="flex min-h-screen">
      {/* Sidebar */}
      <aside className="w-52 flex-shrink-0 bg-stone-50 border-r border-gray-100 p-3 flex flex-col gap-1 sticky top-12 h-[calc(100vh-3rem)] overflow-y-auto">
        <div className="p-2 mb-2">
          <div className="text-xs font-bold text-gray-800">Super Admin</div>
          <Badge variant="amber">Root Access</Badge>
        </div>
        <hr className="border-gray-100 mb-1"/>
        {TABS.map(t=>(
          <button key={t} onClick={()=>setTab(t)}
            className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-left transition-all ${tab===t?'bg-amber-50 text-[#854F0B]':'text-gray-500 hover:bg-white hover:text-gray-800'}`}>
            {{'Overview':'📊','Agencies':'🏢','Users':'👥','Vehicles':'🚗','Bookings':'📅','Reports':'📈','Flagged':'🚩'}[t]} {t}
            {t==='Flagged'&&flags.length>0&&<span className="ml-auto bg-red-400 text-white rounded-full text-xs w-4 h-4 flex items-center justify-center">{flags.length}</span>}
          </button>
        ))}
      </aside>

      <main className="flex-1 p-5 min-w-0">
        {/* OVERVIEW */}
        {tab==='Overview'&&(
          <div>
            <div className="flex items-center justify-between mb-5">
              <div><h1 className="text-xl font-bold">Platform Overview</h1><p className="text-sm text-gray-500 mt-0.5">KhtaarCar Admin Panel</p></div>
              <Badge variant="success">🟢 All systems live</Badge>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
              {[['👥','Total Users','12,847','↑ +340 this week','text-green-600'],['🏢','Active Agencies','58','7 pending review','text-amber-600'],['💰','Monthly Revenue','2.4M MAD','↑ +18%','text-green-600'],['📅','Bookings Today','143','89 confirmed · 54 pending','text-gray-500']].map(([ic,l,v,s,sc])=>(
                <div key={l} className="bg-stone-50 border border-gray-100 rounded-xl p-4">
                  <div className="text-xl mb-2">{ic}</div>
                  <div className="text-2xl font-bold">{v}</div>
                  <div className="text-xs text-gray-500 uppercase tracking-wide font-medium mt-0.5">{l}</div>
                  <div className={`text-xs mt-1 font-medium ${sc}`}>{s}</div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
              <Card>
                <div className="font-semibold mb-3">Revenue (6 months)</div>
                <MiniBar data={[1800,2000,2100,2200,2350,2400]} labels={MONTHS} />
                <div className="text-xs text-gray-400 mt-1 text-right">× 1,000 MAD</div>
              </Card>
              <Card>
                <div className="font-semibold mb-3">Bookings by City</div>
                <DonutChart data={[42,28,18,12]} labels={['Casablanca','Marrakech','Rabat','Other']} colors={['#BA7517','#EF9F27','#FAC775','#FAEEDA']}/>
              </Card>
            </div>
            <Card>
              <div className="font-semibold mb-3">Recent Activity</div>
              <div className="flex flex-col gap-2">
                {ACTIVITY.map((a,i)=>(
                  <div key={i} className="flex items-center gap-3 p-3 bg-stone-50 rounded-xl">
                    <div className="text-xl">{a.icon}</div>
                    <div className="flex-1"><div className="text-sm text-gray-800">{a.msg}</div><div className="text-xs text-gray-400 mt-0.5">{a.time}</div></div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}

        {/* AGENCIES */}
        {tab==='Agencies'&&(
          <div>
            <h1 className="text-xl font-bold mb-4">Agencies</h1>
            <Card>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-gray-100 text-left text-xs text-gray-500 font-medium uppercase tracking-wide">
                    {['Agency','City','Status','Fleet','Revenue','Rating','Actions'].map(h=><th key={h} className="pb-3 pr-4">{h}</th>)}
                  </tr></thead>
                  <tbody>{agencies.map(a=>(
                    <tr key={a.id} className="border-b border-gray-50 last:border-0">
                      <td className="py-3 pr-4 font-semibold">{a.name}</td>
                      <td className="py-3 pr-4 text-gray-600">{a.city}</td>
                      <td className="py-3 pr-4"><Badge variant={STATUS_AG[a.status]||'gray'}>{a.status}</Badge></td>
                      <td className="py-3 pr-4 text-gray-600">{a.fleet}</td>
                      <td className="py-3 pr-4 text-gray-600">{a.rev}</td>
                      <td className="py-3 pr-4 text-amber-500">{a.rating !== '—' ? '★ '+a.rating : '—'}</td>
                      <td className="py-3">
                        <div className="flex gap-1.5">
                          {a.status==='Pending'&&<button onClick={()=>verifyAgency(a.id)} className="text-xs px-2 py-1 bg-green-50 text-green-700 border border-green-100 rounded-lg hover:bg-green-100 transition-colors">✓ Verify</button>}
                          {a.status!=='Suspended'&&<button onClick={()=>suspendAgency(a.id)} className="text-xs px-2 py-1 bg-red-50 text-red-600 border border-red-100 rounded-lg hover:bg-red-100 transition-colors">Ban</button>}
                        </div>
                      </td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {/* USERS */}
        {tab==='Users'&&(
          <div>
            <h1 className="text-xl font-bold mb-4">Users</h1>
            <Card>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-gray-100 text-left text-xs text-gray-500 font-medium uppercase tracking-wide">
                    {['User','Email','Role','Status','Joined','Actions'].map(h=><th key={h} className="pb-3 pr-4">{h}</th>)}
                  </tr></thead>
                  <tbody>{USERS.map(u=>(
                    <tr key={u.id} className="border-b border-gray-50 last:border-0">
                      <td className="py-3 pr-4 font-semibold">{u.name}</td>
                      <td className="py-3 pr-4 text-gray-500 text-xs">{u.email}</td>
                      <td className="py-3 pr-4"><Badge variant="gray">{u.role}</Badge></td>
                      <td className="py-3 pr-4"><Badge variant={STATUS_US[u.status]||'warning'}>{u.status}</Badge></td>
                      <td className="py-3 pr-4 text-gray-500">{u.joined}</td>
                      <td className="py-3"><div className="flex gap-1.5">
                        <button className="text-xs px-2 py-1 border border-gray-200 rounded-lg hover:bg-gray-50">👁 View</button>
                        <button className="text-xs px-2 py-1 bg-red-50 text-red-600 border border-red-100 rounded-lg hover:bg-red-100">🚩</button>
                      </div></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {/* VEHICLES */}
        {tab==='Vehicles'&&(
          <div>
            <div className="flex items-center justify-between mb-4">
              <h1 className="text-xl font-bold">Vehicles</h1>
              <Badge variant="warning">🕐 {VEHICLES.filter(v=>v.status==='Pending').length} awaiting verification</Badge>
            </div>
            <Card>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-gray-100 text-left text-xs text-gray-500 font-medium uppercase tracking-wide">
                    {['Vehicle','Agency','Status','Rate/day','City','Actions'].map(h=><th key={h} className="pb-3 pr-4">{h}</th>)}
                  </tr></thead>
                  <tbody>{VEHICLES.map(v=>(
                    <tr key={v.id} className="border-b border-gray-50 last:border-0">
                      <td className="py-3 pr-4 font-semibold">{v.v}</td>
                      <td className="py-3 pr-4 text-gray-600">{v.agency}</td>
                      <td className="py-3 pr-4"><Badge variant={v.status==='Active'?'success':'warning'}>{v.status}</Badge></td>
                      <td className="py-3 pr-4 font-semibold text-[#BA7517]">{v.rate}</td>
                      <td className="py-3 pr-4 text-gray-600">{v.city}</td>
                      <td className="py-3"><div className="flex gap-1.5">
                        {v.status==='Pending'&&<button className="text-xs px-2 py-1 bg-green-50 text-green-700 border border-green-100 rounded-lg">✓ Approve</button>}
                        <button className="text-xs px-2 py-1 bg-red-50 text-red-600 border border-red-100 rounded-lg">🗑</button>
                      </div></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {/* BOOKINGS */}
        {tab==='Bookings'&&(
          <div>
            <h1 className="text-xl font-bold mb-4">All Bookings</h1>
            <Card>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-gray-100 text-left text-xs text-gray-500 font-medium uppercase tracking-wide">
                    {['Renter','Vehicle','Dates','Total','Method','Status','Actions'].map(h=><th key={h} className="pb-3 pr-4">{h}</th>)}
                  </tr></thead>
                  <tbody>{BOOKINGS.map(b=>(
                    <tr key={b.id} className="border-b border-gray-50 last:border-0">
                      <td className="py-3 pr-4 font-semibold">{b.renter}</td>
                      <td className="py-3 pr-4 text-gray-600">{b.v}</td>
                      <td className="py-3 pr-4 text-gray-500">{b.dates}</td>
                      <td className="py-3 pr-4 font-semibold text-[#BA7517]">{b.total}</td>
                      <td className="py-3 pr-4"><Badge variant="gray">{b.method}</Badge></td>
                      <td className="py-3 pr-4"><Badge variant={STATUS_BK[b.status]||'gray'}>{b.status}</Badge></td>
                      <td className="py-3"><button className="text-xs px-2 py-1 border border-gray-200 rounded-lg hover:bg-gray-50">👁 View</button></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {/* REPORTS */}
        {tab==='Reports'&&(
          <div>
            <h1 className="text-xl font-bold mb-4">Platform Reports</h1>
            <div className="grid grid-cols-3 gap-3 mb-4">
              {[['💸','Commission Earned','243K MAD','10% avg rate'],['📊','Avg Booking Value','1,840 MAD','↑ from 1,620'],['⚖️','Dispute Rate','1.4%','↓ from 2.1%']].map(([ic,l,v,s])=>(
                <div key={l} className="bg-stone-50 border border-gray-100 rounded-xl p-4">
                  <div className="text-xl mb-2">{ic}</div>
                  <div className="text-xl font-bold">{v}</div>
                  <div className="text-xs text-gray-500 uppercase tracking-wide font-medium mt-0.5">{l}</div>
                  <div className="text-xs text-gray-400 mt-1">{s}</div>
                </div>
              ))}
            </div>
            <Card>
              <div className="font-semibold mb-4">Monthly Bookings Trend</div>
              <MiniBar data={[980,870,1100,1250,1420,1180]} labels={MONTHS} />
            </Card>
          </div>
        )}

        {/* FLAGGED */}
        {tab==='Flagged'&&(
          <div>
            <h1 className="text-xl font-bold mb-4">Flagged Content <Badge variant="danger">{flags.length}</Badge></h1>
            {flags.length===0
              ? <div className="text-center py-16 text-gray-400"><div className="text-5xl mb-4">✅</div><div className="font-semibold">All clear!</div></div>
              : <div className="flex flex-col gap-3">{flags.map(f=>(
                  <Card key={f.id}>
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="font-semibold text-sm">{f.subject}</div>
                        <div className="text-xs text-gray-500 mt-0.5">{f.type} · {f.date}</div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <Badge variant={SEV_BADGE[f.sev]||'gray'}>{f.sev}</Badge>
                        <button onClick={()=>resolveFlag(f.id)} className="text-xs px-3 py-1.5 bg-green-50 text-green-700 border border-green-100 rounded-lg hover:bg-green-100 transition-colors">✓ Resolve</button>
                        <button className="text-xs px-3 py-1.5 bg-red-50 text-red-600 border border-red-100 rounded-lg hover:bg-red-100 transition-colors">Escalate</button>
                      </div>
                    </div>
                  </Card>
                ))}</div>
            }
          </div>
        )}
      </main>
    </div>
  );
}
