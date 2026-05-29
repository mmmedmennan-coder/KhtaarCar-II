import { useState } from 'react';
import { bookings } from '../api/endpoints';

export const useBooking = (token) => {
  const [loading, setLoading] = useState(false);
  const [error, setError]   = useState(null);

  const create = async (data) => {
    setLoading(true); setError(null);
    try { return await bookings.create(data, token); }
    catch (e) { setError(e.message); throw e; }
    finally { setLoading(false); }
  };

  const list = async (params) => {
    setLoading(true); setError(null);
    try { return await bookings.list(params, token); }
    catch (e) { setError(e.message); throw e; }
    finally { setLoading(false); }
  };

  const confirm = async (id) => {
    setLoading(true);
    try { return await bookings.confirm(id, token); }
    catch (e) { setError(e.message); throw e; }
    finally { setLoading(false); }
  };

  const cancel = async (id, reason) => {
    setLoading(true);
    try { return await bookings.cancel(id, reason, token); }
    catch (e) { setError(e.message); throw e; }
    finally { setLoading(false); }
  };

  return { create, list, confirm, cancel, loading, error };
};
