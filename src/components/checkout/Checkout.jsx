import React, { useState } from 'react';
import { Button, Input, Badge, StepTracker } from '../shared';

const STEPS = ['Summary', 'Payment', 'Details', 'Confirm'];
const METHODS = [
  { id:'card', icon:'💳', label:'Credit / Debit Card', sub:'Visa, Mastercard, CMI', badge:'Recommended', badgeVariant:'success' },
  { id:'cash', icon:'💵', label:'Cash on Pickup', sub:'Pay at agency location' },
  { id:'bank', icon:'🏦', label:'Bank Transfer', sub:'CIH, Attijariwafa, BMCE' },
];

export default function Checkout({ car = { brand:'Toyota', model:'RAV4', year:2023, price:380, deposit:3000, city:'Casablanca', agency:'Samicar', cat:'SUV' } }) {
  const [step, setStep] = useState(1);
  const [method, setMethod] = useState('card');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [delivery, setDelivery] = useState(false);

  const days = startDate && endDate ? Math.max(1, Math.ceil((new Date(endDate) - new Date(startDate)) / 86400000)) : 1;
  const delFee = delivery ? 150 : 0;
  const total = car.price * days + delFee;

  const goNext = () => {
    if (step === 3) { setTimeout(() => setStep(4), 800); return; }
    setStep(s => Math.min(s + 1, 4));
  };
  const goBack = () => setStep(s => Math.max(s - 1, 1));
  const reset = () => { setStep(1); setStartDate(''); setEndDate(''); setDelivery(false); setMethod('card'); };

  return (
    <div className="max-w-xl mx-auto">
      <h1 className="text-xl font-bold mb-4">Complete Your Booking</h1>
      <StepTracker steps={STEPS} current={step} />

      <div className="bg-white border border-gray-100 rounded-xl p-5">
        {/* Step 1 — Summary */}
        {step === 1 && (
          <div>
            <div className="font-semibold mb-4">Booking Summary</div>
            <div className="flex gap-3 bg-stone-50 rounded-xl p-3 mb-4">
              <div className="w-20 h-14 bg-stone-200 rounded-lg flex items-center justify-center text-3xl flex-shrink-0">🚗</div>
              <div className="flex-1">
                <div className="font-bold">{car.brand} {car.model} {car.year}</div>
                <div className="text-xs text-gray-500 mt-0.5">📍 {car.agency} · {car.city}</div>
                <div className="flex gap-1 mt-1"><Badge variant="success">Available</Badge><Badge variant="amber">{car.cat}</Badge></div>
              </div>
              <div className="text-right"><div className="text-xl font-bold text-[#BA7517]">{car.price}</div><div className="text-xs text-gray-400">MAD/day</div></div>
            </div>
            <div className="grid grid-cols-2 gap-3 mb-3">
              <Input label="Pickup Date" type="date" value={startDate} onChange={e => setStartDate(e.target.value)} required />
              <Input label="Return Date" type="date" value={endDate} onChange={e => setEndDate(e.target.value)} required />
            </div>
            <label className="flex items-center gap-2 text-sm cursor-pointer mb-4">
              <input type="checkbox" checked={delivery} onChange={e => setDelivery(e.target.checked)} className="accent-amber-500" />
              Add delivery to your location (+150 MAD)
            </label>
            <div className="bg-gray-50 rounded-xl p-4 mb-4">
              <div className="flex justify-between text-sm text-gray-600 mb-1.5"><span>{car.price} MAD × {days} day{days !== 1 ? 's' : ''}</span><span>{(car.price * days).toLocaleString()} MAD</span></div>
              {delivery && <div className="flex justify-between text-sm text-gray-600 mb-1.5"><span>Delivery fee</span><span>150 MAD</span></div>}
              <div className="flex justify-between font-bold text-base border-t border-gray-200 pt-2 mt-2"><span>Total</span><span className="text-[#BA7517]">{total.toLocaleString()} MAD</span></div>
              <div className="text-xs text-gray-400 mt-2">🔒 Deposit: {car.deposit.toLocaleString()} MAD (refundable)</div>
            </div>
          </div>
        )}

        {/* Step 2 — Payment */}
        {step === 2 && (
          <div>
            <div className="font-semibold mb-4">Choose Payment Method</div>
            <div className="flex flex-col gap-3">
              {METHODS.map(m => (
                <div key={m.id} onClick={() => setMethod(m.id)}
                  className={`flex items-center gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all ${method === m.id ? 'border-[#BA7517] bg-amber-50' : 'border-gray-200 hover:border-amber-200'}`}>
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl ${method === m.id ? 'bg-amber-100' : 'bg-gray-100'}`}>{m.icon}</div>
                  <div className="flex-1"><div className="font-semibold text-sm">{m.label}</div><div className="text-xs text-gray-500">{m.sub}</div></div>
                  {m.badge && <Badge variant={m.badgeVariant}>{m.badge}</Badge>}
                  <div className={`w-4 h-4 rounded-full border-2 flex-shrink-0 ${method === m.id ? 'border-[#BA7517] bg-[#BA7517]' : 'border-gray-300'}`} />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Step 3 — Card Details */}
        {step === 3 && (
          <div>
            <div className="font-semibold mb-4">{method === 'card' ? 'Card Details' : method === 'cash' ? 'Cash Payment' : 'Bank Transfer'}</div>
            {method === 'card' && (
              <>
                <Input label="Cardholder Name" placeholder="Ahmed Benali" required />
                <Input label="Card Number" placeholder="0000 0000 0000 0000" maxLength={19} required />
                <div className="grid grid-cols-2 gap-3">
                  <Input label="Expiry" placeholder="MM / YY" maxLength={7} required />
                  <Input label="CVV" type="password" placeholder="•••" maxLength={3} required />
                </div>
              </>
            )}
            {method === 'cash' && (
              <div className="bg-amber-50 rounded-xl p-4 text-sm text-[#854F0B]">
                <div className="font-semibold mb-2">💵 Cash Payment Instructions</div>
                <ul className="space-y-1.5 text-xs">
                  <li>• Bring exact amount: <strong>{total.toLocaleString()} MAD</strong></li>
                  <li>• Plus deposit: <strong>{car.deposit.toLocaleString()} MAD</strong></li>
                  <li>• Payment at pickup — agency location in {car.city}</li>
                  <li>• A receipt will be provided at handover</li>
                </ul>
              </div>
            )}
            {method === 'bank' && (
              <div className="bg-blue-50 rounded-xl p-4 text-sm text-blue-800">
                <div className="font-semibold mb-2">🏦 Bank Transfer Details</div>
                <div className="grid grid-cols-2 gap-y-2 text-xs">
                  <span className="text-blue-600">Bank</span><span className="font-medium">Attijariwafa Bank</span>
                  <span className="text-blue-600">Account</span><span className="font-mono font-medium">007 780 000123456789</span>
                  <span className="text-blue-600">Amount</span><span className="font-medium">{total.toLocaleString()} MAD</span>
                  <span className="text-blue-600">Reference</span><span className="font-mono font-medium">BK-{Math.random().toString(36).substr(2,6).toUpperCase()}</span>
                </div>
              </div>
            )}
            <div className="mt-4 flex items-center gap-2 text-xs text-gray-400 bg-gray-50 rounded-lg p-3">
              🔒 Secured by 3D Secure &amp; 256-bit SSL encryption. Your payment info is never stored.
            </div>
          </div>
        )}

        {/* Step 4 — Confirmed */}
        {step === 4 && (
          <div className="text-center py-8">
            <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center text-3xl mx-auto mb-4">✅</div>
            <h2 className="text-xl font-bold mb-1">Booking Confirmed!</h2>
            <p className="text-sm text-gray-500 mb-5">{car.brand} {car.model} · {car.agency} · {car.city}</p>
            <div className="bg-gray-50 rounded-xl p-4 text-left mb-5">
              <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">Receipt</div>
              {[['Booking ref.', '#CC-2025-' + Math.floor(Math.random()*9000+1000)], ['Dates', startDate && endDate ? `${startDate} → ${endDate}` : '28 May → 30 May'], ['Vehicle', `${car.brand} ${car.model}`], ['Payment', method === 'card' ? 'Credit card' : method === 'cash' ? 'Cash on pickup' : 'Bank transfer']].map(([l,v]) => (
                <div key={l} className="flex justify-between text-sm py-1 border-b border-gray-100 last:border-0"><span className="text-gray-500">{l}</span><span className="font-medium">{v}</span></div>
              ))}
              <div className="flex justify-between font-bold pt-2 mt-1"><span>Total paid</span><span className="text-[#BA7517]">{total.toLocaleString()} MAD</span></div>
            </div>
            <div className="flex gap-2 justify-center">
              <Button variant="primary" onClick={() => window.print()}>🖨️ Print Receipt</Button>
              <Button variant="default" onClick={reset}>New Booking</Button>
            </div>
          </div>
        )}

        {/* Navigation */}
        {step < 4 && (
          <div className="flex justify-between mt-5 pt-4 border-t border-gray-100">
            <Button variant="default" onClick={goBack} className={step === 1 ? 'invisible' : ''}>← Back</Button>
            <Button variant="primary" onClick={goNext}>
              {step === 3 ? '🔒 Pay ' + total.toLocaleString() + ' MAD' : 'Continue →'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
