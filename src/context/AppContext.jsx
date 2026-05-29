import React, { createContext, useContext, useState, useCallback } from 'react';

const AppContext = createContext(null);

export const AppProvider = ({ children }) => {
  // Global UI state
  const [toasts, setToasts] = useState([]);
  const [modal, setModal]   = useState(null);   // { title, content }
  const [page, setPage]     = useState('home');

  const toast = useCallback((message, type = 'success') => {
    const id = Date.now();
    setToasts(t => [...t, { id, message, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3000);
  }, []);

  const openModal  = (config) => setModal(config);
  const closeModal = ()       => setModal(null);

  return (
    <AppContext.Provider value={{ page, setPage, toasts, toast, modal, openModal, closeModal }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be inside AppProvider');
  return ctx;
};
