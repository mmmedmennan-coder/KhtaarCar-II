import React, { useState } from 'react';
import { UploadZone, Badge, Button, Modal } from '../shared';

const DOC_CONFIGS = {
  renter: [
    { key: 'cin', label: 'National ID (CIN) or Passport', icon: '🪪', hint: 'Both sides required · JPG/PNG/PDF · Max 5MB', required: true },
    { key: 'license', label: "Driver's License", icon: '🚗', hint: 'Front and back · JPG/PNG/PDF', required: true },
    { key: 'selfie', label: 'Selfie with ID', icon: '📸', hint: 'Hold your ID next to your face', required: false },
  ],
  agency: [
    { key: 'rc', label: 'Registre de Commerce (RC)', icon: '📄', hint: 'Official company registration · PDF', required: true },
    { key: 'ice', label: 'ICE / Numéro Fiscal', icon: '🔢', hint: 'Tax identification number document', required: true },
    { key: 'patente', label: 'Patente Fiscale', icon: '📋', hint: 'Business license · PDF', required: true },
    { key: 'cin', label: 'CIN du Gérant', icon: '🪪', hint: 'Manager\'s national ID', required: true },
  ],
  vehicle: [
    { key: 'carte_grise', label: 'Carte Grise', icon: '📑', hint: 'Vehicle registration card', required: true },
    { key: 'assurance', label: 'Assurance', icon: '🛡️', hint: 'Current insurance certificate · PDF', required: true },
    { key: 'controle', label: 'Contrôle Technique', icon: '🔧', hint: 'Technical inspection certificate', required: false },
  ],
};

const STATUS_CONFIG = {
  pending: { label: 'Pending Review', color: 'warning', icon: '⏳' },
  verified: { label: 'Verified', color: 'success', icon: '✅' },
  rejected: { label: 'Rejected', color: 'danger', icon: '❌' },
  missing: { label: 'Not uploaded', color: 'gray', icon: '📎' },
};

function DocCard({ config, status = 'missing', onUpload, onView }) {
  const [dragging, setDragging] = useState(false);
  const sc = STATUS_CONFIG[status];

  return (
    <div className={`border rounded-xl p-4 transition-all ${status === 'verified' ? 'border-green-200 bg-green-50' : status === 'rejected' ? 'border-red-200 bg-red-50' : 'border-gray-200 bg-white'}`}>
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="text-2xl">{config.icon}</span>
          <div>
            <div className="font-semibold text-sm">{config.label}</div>
            <div className="text-xs text-gray-400 mt-0.5">{config.hint}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {config.required && status !== 'verified' && <Badge variant="amber">Required</Badge>}
          <Badge variant={sc.color === 'success' ? 'success' : sc.color === 'warning' ? 'warning' : sc.color === 'danger' ? 'danger' : 'gray'}>
            {sc.icon} {sc.label}
          </Badge>
        </div>
      </div>

      {status === 'rejected' && (
        <div className="mb-3 p-2 bg-red-100 rounded-lg text-xs text-red-700">
          ⚠️ Document rejected: Image too blurry. Please upload a clearer photo.
        </div>
      )}

      {status === 'verified' ? (
        <div className="flex gap-2">
          <Button variant="default" size="sm" onClick={onView}>👁️ View</Button>
          <Button variant="default" size="sm" onClick={() => onUpload?.()}>🔄 Replace</Button>
        </div>
      ) : (
        <div
          onDrop={(e) => { e.preventDefault(); setDragging(false); onUpload?.(e.dataTransfer.files[0]); }}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          className={`border-2 border-dashed rounded-lg p-4 text-center transition-colors relative cursor-pointer ${dragging ? 'border-amber-400 bg-amber-50' : 'border-gray-200 hover:border-amber-300 hover:bg-amber-50'}`}
        >
          <input type="file" accept=".jpg,.jpeg,.png,.pdf" onChange={(e) => onUpload?.(e.target.files[0])} className="absolute inset-0 opacity-0 cursor-pointer" />
          <div className="text-xl mb-1">📤</div>
          <div className="text-xs font-medium text-gray-600">Drag & drop or click to upload</div>
          <div className="text-xs text-gray-400">JPG, PNG, PDF · Max 5MB</div>
        </div>
      )}
    </div>
  );
}

export default function DocumentUpload({ type = 'renter', existingDocs = {}, onDocUploaded }) {
  const [docStates, setDocStates] = useState({
    cin: 'pending', license: 'verified', selfie: 'missing',
    rc: 'verified', ice: 'pending', patente: 'missing', carte_grise: 'verified', assurance: 'pending', controle: 'missing',
    ...existingDocs,
  });
  const [viewDoc, setViewDoc] = useState(null);
  const configs = DOC_CONFIGS[type] || DOC_CONFIGS.renter;

  const handleUpload = (key, file) => {
    if (!file) return;
    setDocStates(s => ({ ...s, [key]: 'pending' }));
    onDocUploaded?.({ key, file });
  };

  const allRequired = configs.filter(c => c.required).every(c => ['pending','verified'].includes(docStates[c.key]));
  const allVerified = configs.filter(c => c.required).every(c => docStates[c.key] === 'verified');

  return (
    <div>
      {/* Progress Summary */}
      <div className={`flex items-center gap-3 p-4 rounded-xl mb-5 ${allVerified ? 'bg-green-50 border border-green-200' : allRequired ? 'bg-amber-50 border border-amber-200' : 'bg-red-50 border border-red-200'}`}>
        <span className="text-2xl">{allVerified ? '✅' : allRequired ? '⏳' : '📋'}</span>
        <div>
          <div className="font-semibold text-sm">{allVerified ? 'All documents verified' : allRequired ? 'Under review' : 'Documents required'}</div>
          <div className="text-xs text-gray-500">
            {configs.filter(c => docStates[c.key] === 'verified').length} of {configs.filter(c => c.required).length} required docs verified
          </div>
        </div>
        {allVerified && <Badge variant="success" className="ml-auto">Account Fully Verified</Badge>}
      </div>

      <div className="flex flex-col gap-3">
        {configs.map(c => (
          <DocCard key={c.key} config={c} status={docStates[c.key]} onUpload={(f) => handleUpload(c.key, f)} onView={() => setViewDoc(c)} />
        ))}
      </div>

      <Modal open={!!viewDoc} onClose={() => setViewDoc(null)} title={viewDoc?.label}>
        <div className="text-center py-8 text-gray-400">
          <div className="text-4xl mb-3">{viewDoc?.icon}</div>
          <p className="text-sm">Document preview would display here.</p>
          <p className="text-xs mt-1">Integration with secure document viewer required.</p>
        </div>
      </Modal>
    </div>
  );
}
