import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import api from '../lib/api';

const EMPTY_ROW = { category: '', level: 'FLEXIBLE' };

function toDateInput(value) {
  if (!value) return '';
  return String(value).slice(0, 10);
}

export default function Preferences() {
  const [lifestyleRows, setLifestyleRows] = useState([{ ...EMPTY_ROW }]);
  const [cityId, setCityId] = useState('');
  const [areaId, setAreaId] = useState('');
  const [locationLevel, setLocationLevel] = useState('FLEXIBLE');
  const [minMonthly, setMinMonthly] = useState('');
  const [maxMonthly, setMaxMonthly] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [expenseAssumptions, setExpenseAssumptions] = useState('');
  const [moveWindowStart, setMoveWindowStart] = useState('');
  const [moveWindowEnd, setMoveWindowEnd] = useState('');
  const [moveFlexibilityDays, setMoveFlexibilityDays] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    loadPreferences();
  }, []);

  async function loadPreferences() {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/profile/preferences');
      const prefs = res.data.preferences;
      if (prefs.lifestylePreferences && prefs.lifestylePreferences.length > 0) {
        setLifestyleRows(
          prefs.lifestylePreferences.map((item) => ({
            category: item.category,
            level: item.level,
          })),
        );
      }
      if (prefs.locationPreference) {
        setCityId(prefs.locationPreference.cityId || '');
        setAreaId(prefs.locationPreference.areaId || '');
        setLocationLevel(prefs.locationPreference.level || 'FLEXIBLE');
      }
      if (prefs.budgetPreference) {
        setMinMonthly(prefs.budgetPreference.minMonthly ?? '');
        setMaxMonthly(prefs.budgetPreference.maxMonthly ?? '');
        setCurrency(prefs.budgetPreference.currency || 'INR');
        setExpenseAssumptions(prefs.budgetPreference.expenseAssumptions || '');
      }
      if (prefs.movePreference) {
        setMoveWindowStart(toDateInput(prefs.movePreference.moveWindowStart));
        setMoveWindowEnd(toDateInput(prefs.movePreference.moveWindowEnd));
        setMoveFlexibilityDays(prefs.movePreference.moveFlexibilityDays ?? '');
      }
    } catch (err) {
      if (err.response?.status === 401) {
        navigate('/login');
        return;
      }
      setError(err.response?.data?.error?.message || 'Unable to load preferences');
    } finally {
      setLoading(false);
    }
  }

  function updateRow(index, field, value) {
    setLifestyleRows((rows) => rows.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
  }

  function addRow() {
    setLifestyleRows((rows) => [...rows, { ...EMPTY_ROW }]);
  }

  function removeRow(index) {
    setLifestyleRows((rows) => (rows.length > 1 ? rows.filter((_, i) => i !== index) : [{ ...EMPTY_ROW }]));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const cleanedLifestyle = lifestyleRows
        .filter((row) => row.category.trim().length > 0)
        .map((row) => ({ category: row.category.trim(), level: row.level }));

      await api.put('/profile/preferences', {
        lifestylePreferences: cleanedLifestyle,
        locationPreference: {
          cityId: cityId.trim() || null,
          areaId: areaId.trim() || null,
          level: locationLevel,
        },
        budgetPreference: {
          minMonthly: minMonthly === '' ? null : Number(minMonthly),
          maxMonthly: maxMonthly === '' ? null : Number(maxMonthly),
          currency: currency.trim().toUpperCase() || 'INR',
          period: 'MONTHLY',
          expenseAssumptions: expenseAssumptions.trim() || null,
        },
        movePreference: {
          moveWindowStart: moveWindowStart || null,
          moveWindowEnd: moveWindowEnd || null,
          moveFlexibilityDays: moveFlexibilityDays === '' ? null : Number(moveFlexibilityDays),
        },
      });
      navigate('/schedule');
    } catch (err) {
      if (err.response?.status === 401) {
        navigate('/login');
        return;
      }
      setError(err.response?.data?.error?.message || 'Unable to save preferences');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Layout
      title="Preferences"
      subtitle="Share broad target areas, budget, move window, and lifestyle preferences."
    >
      {loading ? <p className="mt-4 text-sm text-slate-600">Loading...</p> : null}
      <form onSubmit={handleSubmit} className="mt-6 space-y-6">
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Lifestyle preferences</h2>
            <button
              type="button"
              onClick={addRow}
              className="text-sm font-medium text-slate-900 hover:underline"
            >
              + Add preference
            </button>
          </div>
          {lifestyleRows.map((row, index) => (
            <div key={index} className="flex gap-2 items-center">
              <input
                type="text"
                placeholder="e.g. Cleanliness, Guests, Quiet hours"
                value={row.category}
                onChange={(e) => updateRow(index, 'category', e.target.value)}
                className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                value={row.level}
                onChange={(e) => updateRow(index, 'level', e.target.value)}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="MUST">Must-have</option>
                <option value="PREFERRED">Preferred</option>
                <option value="FLEXIBLE">Flexible</option>
              </select>
              <button
                type="button"
                onClick={() => removeRow(index)}
                className="text-sm text-slate-500 hover:text-red-600 px-2"
                aria-label="Remove preference"
              >
                Remove
              </button>
            </div>
          ))}
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Target location (broad area only)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="cityId">City</label>
              <input
                id="cityId"
                type="text"
                placeholder="Bengaluru"
                value={cityId}
                onChange={(e) => setCityId(e.target.value)}
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="areaId">Broad area</label>
              <input
                id="areaId"
                type="text"
                placeholder="Indiranagar"
                value={areaId}
                onChange={(e) => setAreaId(e.target.value)}
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="locationLevel">Priority</label>
              <select
                id="locationLevel"
                value={locationLevel}
                onChange={(e) => setLocationLevel(e.target.value)}
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="MUST">Must-have</option>
                <option value="PREFERRED">Preferred</option>
                <option value="FLEXIBLE">Flexible</option>
              </select>
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Monthly budget</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="minMonthly">Min</label>
              <input
                id="minMonthly"
                type="number"
                min="0"
                value={minMonthly}
                onChange={(e) => setMinMonthly(e.target.value)}
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="maxMonthly">Max</label>
              <input
                id="maxMonthly"
                type="number"
                min="0"
                value={maxMonthly}
                onChange={(e) => setMaxMonthly(e.target.value)}
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="currency">Currency</label>
              <input
                id="currency"
                type="text"
                maxLength={3}
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700" htmlFor="expenseAssumptions">Included expenses (optional)</label>
            <input
              id="expenseAssumptions"
              type="text"
              placeholder="e.g. Utilities and Wi-Fi excluded"
              value={expenseAssumptions}
              onChange={(e) => setExpenseAssumptions(e.target.value)}
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Move-in window</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="moveWindowStart">From</label>
              <input
                id="moveWindowStart"
                type="date"
                value={moveWindowStart}
                onChange={(e) => setMoveWindowStart(e.target.value)}
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="moveWindowEnd">To</label>
              <input
                id="moveWindowEnd"
                type="date"
                value={moveWindowEnd}
                onChange={(e) => setMoveWindowEnd(e.target.value)}
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="moveFlexibilityDays">Flexibility (days)</label>
              <input
                id="moveFlexibilityDays"
                type="number"
                min="0"
                max="180"
                value={moveFlexibilityDays}
                onChange={(e) => setMoveFlexibilityDays(e.target.value)}
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
        </section>

        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <button
          type="submit"
          disabled={loading || saving}
          className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          {saving ? 'Saving...' : 'Save & continue to schedule'}
        </button>
      </form>
    </Layout>
  );
}
