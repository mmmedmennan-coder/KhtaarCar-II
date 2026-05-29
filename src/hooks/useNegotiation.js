import { useState } from 'react';
import { negotiations } from '../api/endpoints';

export const useNegotiation = (token) => {
  const [loading, setLoading] = useState(false);
  const [error, setError]   = useState(null);

  const run = async (fn) => {
    setLoading(true); setError(null);
    try { return await fn(); }
    catch (e) { setError(e.message); throw e; }
    finally { setLoading(false); }
  };

  return {
    loading, error,
    create:  (data)                => run(() => negotiations.create(data, token)),
    get:     (id)                  => run(() => negotiations.get(id, token)),
    counter: (id, price, message)  => run(() => negotiations.counter(id, price, message, token)),
    accept:  (id)                  => run(() => negotiations.accept(id, token)),
    decline: (id)                  => run(() => negotiations.decline(id, token)),
  };
};
