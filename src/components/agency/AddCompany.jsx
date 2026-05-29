import React, { useState } from 'react';
import { Input, Select, Textarea, Button, UploadZone, Badge } from '../shared';

const CITIES = ['Casablanca','Marrakech','Rabat','Tanger','Fès','Agadir','Meknès','Oujda','Laâyoune','Dakhla'];

export default function AddCompany({ onSuccess }) {
  const [submitted, setSubmitted] = useState(false);
  const [form, setForm] = useState({ name:'', type:'', rc:'', ice:'', city:'', address:'', phone:'', email:'', whatsapp:'', instagram:'', fleet:'', desc:'' });
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  if (submitted) return (
    <div className="flex flex-col items-center justify-center py-16 text-center max-w-md mx-auto">
      <div className="w-20 h-20 rounded-full bg-amber-50 flex items-center justify-center text-4xl mb-5">🏢</div>
      <h2 className="text-xl font-bold mb-2">Application Submitted!</h2>
      <div className="bg-amber-50 border border-amber-100 rounded-xl p-4 mb-5 text-left w-full">
        <Badge variant="warning" className="mb-3">⏳ Pending Verification</Badge>
        <ul className="text-sm text-gray-600 space-y-2">
          <li>✅ Application received</li>
          <li>⏳ Document review (24–48h)</li>
          <li>⏳ Background check</li>
          <li>⏳ Account activation</li>
        </ul>
      </div>
      <p className="text-sm text-gray-500 mb-5">Our team will contact you at <strong>{form.email}</strong> within 24–48 hours.</p>
      <div className="flex gap-3">
        <Button variant="primary" onClick={onSuccess}>Go to Dashboard</Button>
        <Button variant="default" onClick={() => { setSubmitted(false); setForm({ name:'',type:'',rc:'',ice:'',city:'',address:'',phone:'',email:'',whatsapp:'',instagram:'',fleet:'',desc:'' }); }}>Register Another</Button>
      </div>
    </div>
  );

  return (
    <div className="max-w-2xl mx-auto">
      <div className="mb-5">
        <h1 className="text-xl font-bold">Register Your Agency</h1>
        <p className="text-sm text-gray-500 mt-1">Join Morocco's leading car rental marketplace</p>
      </div>

      <div className="bg-white border border-gray-100 rounded-xl p-5 space-y-5">
        {/* Logo Upload */}
        <div className="flex justify-center">
          <div className="w-32">
            <UploadZone label="Company Logo" hint="PNG or JPG" icon="🏢" />
          </div>
        </div>

        {/* Company Info */}
        <div>
          <div className="text-sm font-bold border-b border-gray-100 pb-2 mb-4">Company Information</div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Company Name" placeholder="AutoLux Maroc SARL" value={form.name} onChange={e => set('name', e.target.value)} required />
            <Select label="Business Type" value={form.type} onChange={e => set('type', e.target.value)} required>
              <option value="">Select...</option>
              <option>Agence de location (SARL)</option>
              <option>Société de vente (SA)</option>
              <option>Auto-entrepreneur</option>
              <option>Particulier (individuel)</option>
              <option>Flotte corporate</option>
            </Select>
            <Input label="RC Number" placeholder="RC-CS-12345" value={form.rc} onChange={e => set('rc', e.target.value)} required />
            <Input label="ICE / Tax Number" placeholder="002345678000023" value={form.ice} onChange={e => set('ice', e.target.value)} required />
          </div>
        </div>

        {/* Location */}
        <div>
          <div className="text-sm font-bold border-b border-gray-100 pb-2 mb-4">Location & Contact</div>
          <div className="grid grid-cols-2 gap-3">
            <Select label="City" value={form.city} onChange={e => set('city', e.target.value)} required>
              <option value="">Select city...</option>
              {CITIES.map(c => <option key={c}>{c}</option>)}
            </Select>
            <Input label="Full Address" placeholder="Street, neighborhood..." value={form.address} onChange={e => set('address', e.target.value)} required />
            <Input label="Phone" type="tel" placeholder="+212 522 XXX XXX" value={form.phone} onChange={e => set('phone', e.target.value)} required />
            <Input label="Email" type="email" placeholder="contact@agency.ma" value={form.email} onChange={e => set('email', e.target.value)} required />
            <Input label="WhatsApp" type="tel" placeholder="+212 6XX XXX XXX" value={form.whatsapp} onChange={e => set('whatsapp', e.target.value)} />
            <Input label="Instagram" placeholder="@your_agency" value={form.instagram} onChange={e => set('instagram', e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3 mt-1">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">Opening Hours</div>
              <div className="grid grid-cols-2 gap-2">
                <Input placeholder="08:00" label="Open" />
                <Input placeholder="19:00" label="Close" />
              </div>
            </div>
            <Select label="Working Days" className="mt-0">
              <option>Mon – Sat</option><option>Mon – Fri</option><option>Mon – Sun</option>
            </Select>
          </div>
        </div>

        {/* Fleet */}
        <div>
          <div className="text-sm font-bold border-b border-gray-100 pb-2 mb-4">Fleet & Services</div>
          <div className="grid grid-cols-2 gap-3">
            <Select label="Current Fleet Size" value={form.fleet} onChange={e => set('fleet', e.target.value)} required>
              <option value="">Select...</option>
              <option>1–5 cars</option><option>6–15 cars</option><option>16–30 cars</option><option>31–50 cars</option><option>50+ cars</option>
            </Select>
            <Select label="Vehicle Types">
              <option>All categories</option><option>Economy only</option><option>Luxury only</option><option>SUV focused</option>
            </Select>
          </div>
          <div className="mt-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">Services Offered</div>
            <div className="flex flex-wrap gap-2">
              {['Airport delivery','Hotel delivery','24/7 support','Young driver (<25)','Long-term rental','Corporate fleet'].map(s => (
                <label key={s} className="flex items-center gap-1.5 text-xs cursor-pointer border border-gray-200 rounded-full px-3 py-1.5 hover:border-amber-300 transition-colors">
                  <input type="checkbox" className="accent-amber-500 w-3 h-3" /> {s}
                </label>
              ))}
            </div>
          </div>
          <Textarea label="Agency Description" placeholder="Describe your agency, specialties, types of vehicles, service area..." value={form.desc} onChange={e => set('desc', e.target.value)} rows={3} className="mt-3" />
        </div>

        {/* Required Documents */}
        <div>
          <div className="text-sm font-bold border-b border-gray-100 pb-2 mb-4">Required Documents</div>
          <div className="grid grid-cols-3 gap-3">
            <UploadZone label="Certificat RC" icon="📄" />
            <UploadZone label="Patente Fiscale" icon="📋" />
            <UploadZone label="CIN du Gérant" icon="🪪" />
          </div>
        </div>

        {/* Terms */}
        <div className="bg-gray-50 rounded-lg p-3 text-xs text-gray-500">
          By submitting, you agree to KhtaarCar's <span className="text-[#BA7517] cursor-pointer">Terms of Service</span>, <span className="text-[#BA7517] cursor-pointer">Agency Policies</span>, and <span className="text-[#BA7517] cursor-pointer">Commission Structure</span>. Documents are reviewed within 24–48 hours.
        </div>

        <div className="flex justify-between pt-2">
          <Button variant="default" onClick={onSuccess}>Cancel</Button>
          <Button variant="primary" size="lg" onClick={() => form.name && form.email ? setSubmitted(true) : null}>
            Submit Application →
          </Button>
        </div>
      </div>
    </div>
  );
}
