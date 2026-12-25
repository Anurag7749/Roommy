import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import api from '../lib/api';

function toIsoWithOffset(localDateTime) {
  const date = new Date(localDateTime);
  if (Number.isNaN(date.getTime())) return localDateTime;
  return date.toISOString();
}

export default function Schedule() {
  const [schedules, setSchedules] = useState([]);
  const [category, setCategory] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [dayPattern, setDayPattern] = useState('WEEKDAYS');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [approximate, setApproximate] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    loadSchedules();
  }, []);

  async function loadSchedules() {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/schedules');
      setSchedules(res.data.schedules || []);
    } catch (err) {
      if (err.response?.status === 401) {
        navigate('/login');
        return;
      }
      setError(err.response?.data?.error?.message || 'Unable to load schedules');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await api.post('/schedules', {
        category: category.trim(),
        startTime: toIsoWithOffset(startTime),
        endTime: toIsoWithOffset(endTime),
        dayPattern: dayPattern || null,
        timezone: timezone.trim() || 'Asia/Kolkata',
        approximate,
      });
      setSchedules((prev) => [...prev, res.data.schedule]);
      setCategory('');
      setStartTime('');
      setEndTime('');
    } catch (err) {
      if (err.response?.status === 401) {
        navigate('/login');
        return;
      }
      setError(err.response?.data?.error?.message || 'Unable to save schedule');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id) {
    setError('');
    try {
      await api.delete(`/schedules/${id}`);
      setSchedules((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to delete schedule');
    }
  }

  return (
    <Layout
      title="Recurring schedule"
      subtitle="Add approximate routine blocks (sleep, work/study, quiet hours). Exact timetables are never shown publicly."
    >
      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700" htmlFor="category">Schedule category</label>
          <input
            id="category"
            type="text"
            required
            placeholder="e.g. Sleep, Work, Quiet hours"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700" htmlFor="startTime">Start time</label>
            <input
              id="startTime"
              type="datetime-local"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700" htmlFor="endTime">End time</label>
            <input
              id="endTime"
              type="datetime-local"
              required
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700" htmlFor="dayPattern">Day pattern</label>
            <select
              id="dayPattern"
              value={dayPattern}
              onChange={(e) => setDayPattern(e.target.value)}
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="WEEKDAYS">Weekdays</option>
              <option value="WEEKENDS">Weekends</option>
              <option value="DAILY">Daily</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700" htmlFor="timezone">Timezone (IANA)</label>
            <input
              id="timezone"
              type="text"
              required
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            id="approximate"
            type="checkbox"
            checked={approximate}
            onChange={(e) => setApproximate(e.target.checked)}
          />
          Mark as approximate
        </label>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <button
          type="submit"
          disabled={saving}
          className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          {saving ? 'Adding...' : 'Add schedule block'}
        </button>
      </form>

      <section className="mt-8 pt-6 border-t border-slate-200">
        <h2 className="text-base font-semibold text-slate-900">Saved blocks</h2>
        {loading ? <p className="mt-2 text-sm text-slate-600">Loading...</p> : null}
        {!loading && schedules.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No schedule blocks added yet.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {schedules.map((block) => (
              <li
                key={block.id}
                className="flex items-center justify-between rounded-md border border-slate-200 px-4 py-3 text-sm"
              >
                <div>
                  <p className="font-medium text-slate-900">
                    {block.category} {block.dayPattern ? `· ${block.dayPattern}` : ''}
                    {block.approximate ? ' (approx.)' : ''}
                  </p>
                  <p className="text-xs text-slate-600">
                    {new Date(block.startTime).toLocaleString()} → {new Date(block.endTime).toLocaleString()} ({block.timezone})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(block.id)}
                  className="text-sm text-red-600 hover:text-red-700"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Layout>
  );
}
