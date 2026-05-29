import React, { useState } from 'react';
import { Input, Select, Textarea, Button, UploadZone, StepTracker, Badge } from '../shared';

const STEPS = ['Vehicle Info', 'Pricing', 'Location', 'Features & Docs'];
const CATEGORIES = ['Économique','Compacte','Berline','SUV','SUV Premium','Luxe','Van','Utilitaire'];
const FEATURES = ['GPS','Climatisation','Bluetooth','Cruise Control','Sièges chauffants','Caméra recul','Toit ouvrant','4x4/AWD','Parking sensors','Apple CarPlay','Android Auto','Chargeur sans fil'];
const CITIES = ['Casablanca','Marrakech','Rabat','Tanger','Fès','Agadir','Meknès','Oujda'];

export default function AddCar({ onSuccess }) {
  const [step, setStep] = useState(1);
  const [feats, setFeats] = useState([]);
  const [bkType, setBkType] = useState('instant');
  const [submitted, setSubmitted] = useState(false);
  const [form, setForm] = useState({ brand: '', model: '', year: '', color: '', category: '', seats: '', transmission: '', fuel: '', rate: '', weekend: '', deposit: '', minDays: '1', maxDays: '30', city: '', address: '', delivery: false, desc: '' });
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const toggleFeat = (f) => setFeats(fs => fs.includes(f) ? fs.filter(x => x !== f) : [...fs, f]);

  if (submitted) return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center text-3xl mb-4">✅</div>
      <h2 className="text-xl font-bold mb-2">Vehicle Submitted!</h2>
      <p className="text-sm text-gray-500 mb-6 max-w-sm">Your vehicle has been submitted for review. Our team will verify it within 24–48 hours.</p>
      <div className="flex gap-3">
        <Button variant="primary" onClick={() => { setSubmitted(false); setStep(1); setForm({ brand:'',model:'',year:'',color:'',category:'',seats:'',transmission:'',fuel:'',rate:'',weekend:'',deposit:'',minDays:'1',maxDays:'30',city:'',address:'',delivery:false,desc:'' }); setFeats([]); }}>Add Another</Button>
        <Button variant="default" onClick={onSuccess}>Go to Dashboard</Button>
      </div>
    </div>
  );

  return (
    <div className="max-w-2xl mx-auto">
      <div className="mb-5">
        <h1 className="text-xl font-bold">Add New Vehicle</h1>
        <p className="text-sm text-gray-500 mt-1">List your vehicle on KhtaarCar</p>
      </div>

      <StepTracker steps={STEPS} current={step} />

      <div className="bg-white border border-gray-100 rounded-xl p-5">
        {/* STEP 1 — Vehicle Info */}
        {step === 1 && (
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide font-semibold mb-4">Vehicle Information</p>
            <div className="grid grid-cols-2 gap-3">
              <Input label="Brand" placeholder="Toyota, BMW..." value={form.brand} onChange={e => set('brand', e.target.value)} required />
              <Input label="Model" placeholder="RAV4, X5..." value={form.model} onChange={e => set('model', e.target.value)} required />
              <Input label="Year" type="number" placeholder="2023" value={form.year} onChange={e => set('year', e.target.value)} required />
              <Input label="Color" placeholder="Blanc, Noir..." value={form.color} onChange={e => set('color', e.target.value)} />
              <Select label="Category" value={form.category} onChange={e => set('category', e.target.value)} required>
                <option value="">Select...</option>
                {CATEGORIES.map(c => <option key={c}>{c}</option>)}
              </Select>
              <Select label="Seats" value={form.seats} onChange={e => set('seats', e.target.value)} required>
                <option value="">Select...</option>
                {[2,4,5,7,8,9].map(n => <option key={n}>{n}</option>)}
              </Select>
              <Select label="Transmission" value={form.transmission} onChange={e => set('transmission', e.target.value)}>
                <option value="">Select...</option>
                <option>Automatique</option><option>Manuelle</option>
              </Select>
              <Select label="Fuel Type" value={form.fuel} onChange={e => set('fuel', e.target.value)}>
                <option value="">Select...</option>
                <option>Essence</option><option>Diesel</option><option>Hybride</option><option>Électrique</option>
              </Select>
            </div>
            <Input label="License Plate (optional)" placeholder="A-1234-CAS" />
          </div>
        )}

        {/* STEP 2 — Pricing */}
        {step === 2 && (
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide font-semibold mb-4">Pricing Configuration</p>
            <div className="grid grid-cols-2 gap-3">
              <Input label="Daily Rate (MAD)" type="number" placeholder="350" value={form.rate} onChange={e => set('rate', e.target.value)} required />
              <Input label="Weekend Surcharge (%)" type="number" placeholder="20" value={form.weekend} onChange={e => set('weekend', e.target.value)} />
              <Input label="Security Deposit (MAD)" type="number" placeholder="3000" value={form.deposit} onChange={e => set('deposit', e.target.value)} required />
              <div />
              <Input label="Min Rental Days" type="number" value={form.minDays} onChange={e => set('minDays', e.target.value)} />
              <Input label="Max Rental Days" type="number" value={form.maxDays} onChange={e => set('maxDays', e.target.value)} />
            </div>
            <div className="bg-amber-50 border border-amber-100 rounded-lg p-3 text-sm text-[#854F0B]">
              💡 <strong>Pricing guide:</strong> Économique 150–250 MAD · SUV 300–500 MAD · Luxe 600+ MAD
            </div>
            {form.rate && (
              <div className="mt-4 bg-gray-50 rounded-lg p-4">
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Revenue estimate</div>
                <div className="grid grid-cols-3 gap-3 text-sm">
                  <div className="text-center"><div className="font-bold text-[#BA7517] text-lg">{(form.rate * 20).toLocaleString()}</div><div className="text-xs text-gray-500">MAD / month<br/>(20 days)</div></div>
                  <div className="text-center"><div className="font-bold text-[#BA7517] text-lg">{(form.rate * 25).toLocaleString()}</div><div className="text-xs text-gray-500">MAD / month<br/>(25 days)</div></div>
                  <div className="text-center"><div className="font-bold text-[#BA7517] text-lg">{(form.rate * 30).toLocaleString()}</div><div className="text-xs text-gray-500">MAD / month<br/>(full)</div></div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 3 — Location */}
        {step === 3 && (
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide font-semibold mb-4">Location & Booking Settings</p>
            <Select label="City" value={form.city} onChange={e => set('city', e.target.value)} required>
              <option value="">Select city...</option>
              {CITIES.map(c => <option key={c}>{c}</option>)}
            </Select>
            <Input label="Pickup Address" placeholder="Boulevard Zerktouni, Casablanca..." value={form.address} onChange={e => set('address', e.target.value)} required />

            <div className="mb-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">Booking Type</div>
              <div className="grid grid-cols-2 gap-3">
                <div onClick={() => setBkType('instant')} className={`p-4 rounded-xl border-2 cursor-pointer transition-all ${bkType === 'instant' ? 'border-[#BA7517] bg-[#FAEEDA]' : 'border-gray-200'}`}>
                  <div className={`font-semibold mb-1 ${bkType === 'instant' ? 'text-[#854F0B]' : 'text-gray-700'}`}>⚡ Instant Booking</div>
                  <div className={`text-xs ${bkType === 'instant' ? 'text-[#854F0B]/70' : 'text-gray-500'}`}>Auto-confirmed, no approval needed</div>
                </div>
                <div onClick={() => setBkType('manual')} className={`p-4 rounded-xl border-2 cursor-pointer transition-all ${bkType === 'manual' ? 'border-[#BA7517] bg-[#FAEEDA]' : 'border-gray-200'}`}>
                  <div className={`font-semibold mb-1 ${bkType === 'manual' ? 'text-[#854F0B]' : 'text-gray-700'}`}>👁️ Manual Approval</div>
                  <div className={`text-xs ${bkType === 'manual' ? 'text-[#854F0B]/70' : 'text-gray-500'}`}>Review each request before confirming</div>
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={form.delivery} onChange={e => set('delivery', e.target.checked)} className="accent-amber-500" />
              Offer delivery service (fee will be added to renter's total)
            </label>
          </div>
        )}

        {/* STEP 4 — Features & Docs */}
        {step === 4 && (
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide font-semibold mb-4">Features & Documents</p>
            <div className="mb-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">Vehicle Features</div>
              <div className="flex flex-wrap gap-2">
                {FEATURES.map(f => (
                  <button key={f} onClick={() => toggleFeat(f)} className={`px-3 py-1.5 rounded-full border text-xs font-medium transition-all ${feats.includes(f) ? 'bg-[#FAEEDA] text-[#854F0B] border-[#FAC775]' : 'border-gray-200 text-gray-600 hover:border-amber-300'}`}>
                    {feats.includes(f) ? '✓ ' : ''}{f}
                  </button>
                ))}
              </div>
            </div>
            <Textarea label="Description" placeholder="Describe the vehicle condition, special notes, included accessories..." value={form.desc} onChange={e => set('desc', e.target.value)} rows={3} />
            <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">Photos & Documents</div>
            <div className="grid grid-cols-2 gap-3">
              <UploadZone label="Vehicle Photos" hint="Min. 4 photos required" icon="📸" />
              <UploadZone label="Carte Grise" hint="PDF or JPG" icon="📑" />
              <UploadZone label="Assurance" hint="Current certificate" icon="🛡️" />
              <UploadZone label="Contrôle Technique" hint="PDF or JPG" icon="🔧" />
            </div>
          </div>
        )}

        {/* Navigation */}
        <div className="flex justify-between mt-6 pt-4 border-t border-gray-100">
          <Button variant="default" onClick={() => step > 1 ? setStep(s => s - 1) : null} className={step === 1 ? 'invisible' : ''}>← Back</Button>
          <Button variant="primary" onClick={() => step < 4 ? setStep(s => s + 1) : setSubmitted(true)}>
            {step < 4 ? 'Continue →' : '🚀 Submit Vehicle'}
          </Button>
        </div>
      </div>
    </div>
  );
}
