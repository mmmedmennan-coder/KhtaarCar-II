import React from 'react';

// ── Badge ─────────────────────────────────────────
export const Badge = ({ children, variant = 'gray', className = '' }) => {
  const variants = {
    success: 'bg-green-50 text-green-800',
    warning: 'bg-amber-50 text-amber-800',
    danger: 'bg-red-50 text-red-800',
    info: 'bg-blue-50 text-blue-800',
    amber: 'bg-[#FAEEDA] text-[#854F0B]',
    gray: 'bg-gray-100 text-gray-600',
  };
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${variants[variant] || variants.gray} ${className}`}>
      {children}
    </span>
  );
};

// ── Button ────────────────────────────────────────
export const Button = ({ children, variant = 'default', size = 'md', fullWidth = false, className = '', disabled = false, onClick, type = 'button' }) => {
  const variants = {
    primary: 'bg-[#BA7517] text-amber-50 border-[#BA7517] hover:bg-[#854F0B]',
    default: 'bg-transparent border-gray-300 hover:bg-gray-50 text-gray-800',
    success: 'bg-green-50 text-green-800 border-transparent',
    danger: 'bg-red-50 text-red-800 border-transparent hover:bg-red-100',
    ghost: 'bg-transparent border-transparent hover:bg-gray-100 text-gray-600',
  };
  const sizes = { sm: 'px-3 py-1.5 text-xs', md: 'px-4 py-2 text-sm', lg: 'px-6 py-2.5 text-sm' };
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1.5 font-medium rounded-lg border transition-all ${variants[variant]} ${sizes[size]} ${fullWidth ? 'w-full' : ''} ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${className}`}
    >
      {children}
    </button>
  );
};

// ── Input ─────────────────────────────────────────
export const Input = ({ label, error, required, className = '', ...props }) => (
  <div className={`mb-3 ${className}`}>
    {label && <label className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">{label}{required && <span className="text-amber-600 ml-0.5">*</span>}</label>}
    <input {...props} className={`w-full px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:border-[#BA7517] transition-colors ${error ? 'border-red-400' : 'border-gray-300'}`} />
    {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
  </div>
);

// ── Select ────────────────────────────────────────
export const Select = ({ label, error, required, children, className = '', ...props }) => (
  <div className={`mb-3 ${className}`}>
    {label && <label className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">{label}{required && <span className="text-amber-600 ml-0.5">*</span>}</label>}
    <select {...props} className={`w-full px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:border-[#BA7517] transition-colors ${error ? 'border-red-400' : 'border-gray-300'}`}>
      {children}
    </select>
    {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
  </div>
);

// ── Textarea ──────────────────────────────────────
export const Textarea = ({ label, error, required, className = '', rows = 3, ...props }) => (
  <div className={`mb-3 ${className}`}>
    {label && <label className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">{label}{required && <span className="text-amber-600 ml-0.5">*</span>}</label>}
    <textarea rows={rows} {...props} className={`w-full px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:border-[#BA7517] transition-colors resize-y ${error ? 'border-red-400' : 'border-gray-300'}`} />
    {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
  </div>
);

// ── Card ──────────────────────────────────────────
export const Card = ({ children, className = '', onClick }) => (
  <div onClick={onClick} className={`bg-white border border-gray-100 rounded-xl p-4 ${onClick ? 'cursor-pointer hover:border-amber-300 transition-colors' : ''} ${className}`}>
    {children}
  </div>
);

// ── Avatar ────────────────────────────────────────
export const Avatar = ({ initials, size = 'md', color = '#FAEEDA', textColor = '#854F0B' }) => {
  const sizes = { sm: 'w-8 h-8 text-xs', md: 'w-10 h-10 text-sm', lg: 'w-12 h-12 text-base', xl: 'w-14 h-14 text-lg' };
  return (
    <div className={`rounded-full flex items-center justify-center font-semibold flex-shrink-0 ${sizes[size]}`} style={{ background: color, color: textColor }}>
      {initials}
    </div>
  );
};

// ── Upload Zone ───────────────────────────────────
export const UploadZone = ({ label, hint, icon = '📎', onFile, className = '' }) => {
  const handleDrop = (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f && onFile) onFile(f); };
  const handleChange = (e) => { const f = e.target.files[0]; if (f && onFile) onFile(f); };
  return (
    <div
      onDrop={handleDrop}
      onDragOver={(e) => e.preventDefault()}
      className={`border-2 border-dashed border-gray-300 rounded-lg p-4 text-center cursor-pointer hover:border-amber-400 transition-colors relative ${className}`}
    >
      <input type="file" onChange={handleChange} className="absolute inset-0 opacity-0 cursor-pointer" />
      <div className="text-2xl mb-1">{icon}</div>
      <div className="text-sm font-medium text-gray-700">{label}</div>
      {hint && <div className="text-xs text-gray-400 mt-0.5">{hint}</div>}
    </div>
  );
};

// ── Star Rating ───────────────────────────────────
export const StarRating = ({ value, max = 5, onChange, size = 'md' }) => {
  const [hover, setHover] = React.useState(0);
  const sz = size === 'sm' ? 'text-base' : 'text-2xl';
  return (
    <div className={`flex gap-0.5 ${sz}`}>
      {Array.from({ length: max }, (_, i) => i + 1).map((star) => (
        <span
          key={star}
          onClick={() => onChange?.(star)}
          onMouseEnter={() => onChange && setHover(star)}
          onMouseLeave={() => onChange && setHover(0)}
          className={`${onChange ? 'cursor-pointer' : ''} transition-colors`}
          style={{ color: star <= (hover || value) ? '#BA7517' : '#D1D5DB' }}
        >★</span>
      ))}
    </div>
  );
};

// ── Progress Bar ──────────────────────────────────
export const ProgressBar = ({ value, max = 100, color = '#BA7517', height = 6 }) => (
  <div className="w-full bg-gray-100 rounded-full overflow-hidden" style={{ height }}>
    <div className="h-full rounded-full transition-all duration-300" style={{ width: `${Math.min(100, (value / max) * 100)}%`, background: color }} />
  </div>
);

// ── Toast Container ───────────────────────────────
export const ToastContainer = ({ toasts }) => (
  <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2">
    {toasts.map((t) => (
      <div key={t.id} className="flex items-center gap-2 bg-white border border-gray-200 rounded-lg px-4 py-3 text-sm shadow-md animate-fade-in">
        <span>{t.type === 'success' ? '✅' : t.type === 'error' ? '❌' : 'ℹ️'}</span>
        {t.message}
      </div>
    ))}
  </div>
);

// ── Step Tracker ──────────────────────────────────
export const StepTracker = ({ steps, current }) => (
  <div className="flex items-center mb-6">
    {steps.map((label, i) => {
      const n = i + 1;
      const done = n < current, active = n === current;
      return (
        <React.Fragment key={n}>
          {i > 0 && <div className={`flex-1 h-0.5 mx-1.5 ${n <= current ? 'bg-amber-500' : 'bg-gray-200'}`} />}
          <div className="flex flex-col items-center gap-1">
            <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border-2 ${done ? 'bg-amber-500 border-amber-500 text-white' : active ? 'border-amber-500 text-amber-600' : 'border-gray-300 text-gray-400'}`}>
              {done ? '✓' : n}
            </div>
            <div className={`text-xs font-medium whitespace-nowrap ${active ? 'text-amber-600' : 'text-gray-400'}`}>{label}</div>
          </div>
        </React.Fragment>
      );
    })}
  </div>
);

// ── Modal ─────────────────────────────────────────
export const Modal = ({ open, onClose, title, children, width = 'max-w-lg' }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className={`bg-white rounded-xl shadow-xl w-full ${width} max-h-[90vh] overflow-y-auto`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-4 border-b">
          <div className="font-semibold text-base">{title}</div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-lg leading-none">✕</button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
};

// ── Empty State ───────────────────────────────────
export const EmptyState = ({ icon = '📭', title, body, action }) => (
  <div className="flex flex-col items-center justify-center py-12 text-center">
    <div className="text-4xl mb-3">{icon}</div>
    <div className="font-semibold text-gray-800 mb-1">{title}</div>
    {body && <div className="text-sm text-gray-500 mb-4">{body}</div>}
    {action}
  </div>
);
