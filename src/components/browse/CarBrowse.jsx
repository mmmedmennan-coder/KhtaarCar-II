import React, { useState } from 'react';
import { Badge, Button, Card } from '../shared';

const CARS = [
  { id:1, brand:'Mercedes-Benz', model:'E-Class', year:2023, cat:'Luxe', price:650, city:'Casablanca', rating:4.9, rev:127, seats:5, fuel:'Diesel', trans:'Auto', avail:true, co:'AutoLux' },
  { id:2, brand:'Toyota', model:'RAV4', year:2023, cat:'SUV', price:380, city:'Marrakech', rating:4.8, rev:89, seats:5, fuel:'Hybride', trans:'Auto', avail:true, co:'Samicar' },
  { id:3, brand:'Dacia', model:'Logan', year:2022, cat:'Économique', price:150, city:'Rabat', rating:4.5, rev:203, seats:5, fuel:'Essence', trans:'Manuel', avail:true, co:'Medloc' },
  { id:4, brand:'BMW', model:'X5', year:2023, cat:'SUV Premium', price:900, city:'Casablanca', rating:4.9, rev:54, seats:7, fuel:'Diesel', trans:'Auto', avail:false, co:'AutoLux' },
  { id:5, brand:'Hyundai', model:'Tucson', year:2022, cat:'SUV', price:320, city:'Tanger', rating:4.6, rev:78, seats:5, fuel:'Essence', trans:'Auto', avail:true, co:'Yacout' },
  { id:6, brand:'Volkswagen', model:'Golf 8', year:2023, cat:'Compacte', price:280, city:'Casablanca', rating:4.7, rev:112, seats:5, fuel:'Diesel', trans:'Auto', avail:true, co:'Samicar' },
  { id:7, brand:'Renault', model:'Duster', year:2022, cat:'SUV', price:220, city:'Fès', rating:4.4, rev:66, seats:5, fuel:'Diesel', trans:'Manuel', avail:true, co:'FèsRent' },
  { id:8, brand:'Peugeot', model:'3008', year:2023, cat:'SUV', price:410, city:'Agadir', rating:4.7, rev:41, seats:5, fuel:'Diesel', trans:'Auto', avail:true, co:'AgadirCars' },
];
const CITIES = ['Casablanca','Marrakech','Rabat','Tanger','Fès','Agadir'];
const CATS = ['Économique','Compacte','SUV','SUV Premium','Luxe'];
const MAP_PINS = [
  { city:'Tanger', x:'27%', y:'14%', count:12 },
  { city:'Rabat', x:'22%', y:'36%', count:18 },
  { city:'Casablanca', x:'24%', y:'49%', count:34 },
  { city:'Fès', x:'60%', y:'22%', count:9 },
  { city:'Marrakech', x:'49%', y:'64%', count:22 },
  { city:'Agadir', x:'23%', y:'80%', count:7 },
];

function CarCard({ car, onBook }) {
  return (
    <div className="bg-white border border-gray-100 rounded-xl overflow-hidden cursor-pointer hover:border-amber-300 hover:shadow-md transition-all group">
      <div className={`h-28 bg-gradient-to-br from-stone-100 to-stone-200 flex items-center justify-center relative ${!car.avail ? 'opacity-50' : ''}`}>
        <span className="text-5xl">🚗</span>
        <div className="absolute top-2 right-2"><Badge variant={car.avail ? 'success' : 'danger'}>{car.avail ? 'Available' : 'Unavailable'}</Badge></div>
        <div className="absolute top-2 left-2"><Badge variant="amber">{car.cat}</Badge></div>
      </div>
      <div className="p-3">
        <div className="flex justify-between items-start mb-2">
          <div>
            <div className="font-bold text-sm">{car.brand} {car.model}</div>
            <div className="text-xs text-gray-500 mt-0.5">📍 {car.city} · {car.co}</div>
          </div>
          <div className="text-right"><div className="text-lg font-bold text-[#BA7517]">{car.price}</div><div className="text-xs text-gray-400">MAD/day</div></div>
        </div>
        <div className="flex gap-1 flex-wrap mb-3">
          {[car.year, car.seats + ' seats', car.trans, car.fuel].map(t => (
            <span key={t} className="bg-gray-100 border border-gray-200 rounded px-1.5 py-0.5 text-xs text-gray-600">{t}</span>
          ))}
        </div>
        <div className="flex items-center justify-between">
          <div className="text-xs"><span className="text-amber-500">★</span> <span className="font-medium">{car.rating}</span> <span className="text-gray-400">({car.rev})</span></div>
          <Button variant={car.avail ? 'primary' : 'default'} size="sm" onClick={() => car.avail && onBook?.(car)} disabled={!car.avail}>
            {car.avail ? 'Book Now' : 'Unavailable'}
          </Button>
        </div>
      </div>
    </div>
  );
}

function MapView({ cars, filterCity, onPinClick }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-[1fr_280px] gap-4">
      <div>
        <div className="text-xs text-gray-500 mb-2">Click a city pin to filter</div>
        <div className="relative bg-stone-100 rounded-xl border border-gray-200 overflow-hidden" style={{ height: 320 }}>
          <svg className="absolute inset-0 w-full h-full" aria-hidden="true">
            <defs><pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(0,0,0,0.06)" strokeWidth=".5"/></pattern></defs>
            <rect width="100%" height="100%" fill="url(#grid)"/>
            <path d="M230,40 L320,22 L420,25 L490,48 L530,75 L545,140 L548,210 L530,285 L495,310 L415,315 L315,312 L235,308 L195,282 L170,245 L152,195 L145,160 L143,125 L154,90 L182,62 Z"
              fill="rgba(186,117,23,0.06)" stroke="#FAC775" strokeWidth="1.5" strokeLinejoin="round"/>
          </svg>
          {MAP_PINS.map(p => (
            <button key={p.city} onClick={() => onPinClick(p.city)}
              className={`absolute transform -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1 z-10 group`}
              style={{ left: p.x, top: p.y }}>
              <div className={`w-9 h-9 rounded-full border-2 flex items-center justify-center text-xs font-bold transition-all ${filterCity === p.city ? 'bg-[#BA7517] border-[#BA7517] text-white scale-110' : 'bg-amber-50 border-[#BA7517] text-[#854F0B] group-hover:scale-110'}`}>
                {p.count}
              </div>
              <div className="bg-white text-xs font-medium px-1.5 py-0.5 rounded border border-gray-200 whitespace-nowrap shadow-sm">{p.city}</div>
            </button>
          ))}
        </div>
      </div>
      <div>
        <div className="font-semibold text-sm mb-2">{filterCity || 'All cities'} <span className="text-gray-400 font-normal">({cars.length} cars)</span></div>
        <div className="flex flex-col gap-2 max-h-72 overflow-y-auto pr-1">
          {cars.map(c => (
            <div key={c.id} className="bg-white border border-gray-100 rounded-lg p-2.5 cursor-pointer hover:border-amber-300 transition-colors">
              <div className="flex justify-between items-start">
                <div className="font-semibold text-xs">{c.brand} {c.model}</div>
                <Badge variant="amber" className="text-xs">{c.price} MAD</Badge>
              </div>
              <div className="text-xs text-gray-500 mt-0.5">📍 {c.city} · ★ {c.rating}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function CarBrowse({ onBook }) {
  const [view, setView] = useState('list');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [city, setCity] = useState('');
  const [maxPrice, setMaxPrice] = useState(1000);

  const filtered = CARS.filter(c =>
    (!cat || c.cat === cat) &&
    (!city || c.city === city) &&
    c.price <= maxPrice &&
    (!q || (c.brand + ' ' + c.model + ' ' + c.city).toLowerCase().includes(q.toLowerCase()))
  );

  return (
    <div>
      {/* Filter bar */}
      <div className="bg-white border-b border-gray-100 px-4 py-3 flex flex-wrap items-center gap-3 sticky top-[50px] z-30">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search brand, model, city..."
          className="flex-1 min-w-40 max-w-64 border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-amber-400" />
        <select value={cat} onChange={e => setCat(e.target.value)} className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:border-amber-400 bg-white">
          <option value="">All categories</option>
          {CATS.map(c => <option key={c}>{c}</option>)}
        </select>
        <select value={city} onChange={e => setCity(e.target.value)} className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:border-amber-400 bg-white">
          <option value="">All cities</option>
          {CITIES.map(c => <option key={c}>{c}</option>)}
        </select>
        <div className="flex items-center gap-2">
          <input type="range" min={100} max={1000} step={50} value={maxPrice} onChange={e => setMaxPrice(Number(e.target.value))}
            className="w-24 accent-amber-500" />
          <span className="text-xs font-semibold text-[#BA7517] whitespace-nowrap">{maxPrice} MAD</span>
        </div>
        <div className="ml-auto flex bg-gray-100 rounded-lg p-0.5 gap-0.5">
          <button onClick={() => setView('list')} className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${view === 'list' ? 'bg-[#BA7517] text-amber-50' : 'text-gray-500'}`}>⊞ List</button>
          <button onClick={() => setView('map')} className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${view === 'map' ? 'bg-[#BA7517] text-amber-50' : 'text-gray-500'}`}>🗺 Map</button>
        </div>
      </div>

      <div className="p-4">
        <div className="text-sm text-gray-500 mb-3">{filtered.length} vehicle{filtered.length !== 1 ? 's' : ''} found</div>
        {view === 'list' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {filtered.map(c => <CarCard key={c.id} car={c} onBook={onBook} />)}
          </div>
        ) : (
          <MapView cars={filtered} filterCity={city} onPinClick={c => setCity(city === c ? '' : c)} />
        )}
      </div>
    </div>
  );
}
