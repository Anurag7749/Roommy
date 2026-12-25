import { useState } from 'react';
import { MinusIcon, PlusIcon } from '../ui';

const FAQ_ITEMS = [
  {
    q: 'Is ROOMMY a property listing or rental marketplace?',
    a: 'No. ROOMMY focuses strictly on peer-to-peer roommate compatibility. You will not find brokerage listings, rent collection, or deposit processing here—you match with compatible people first, then decide where to live together.',
  },
  {
    q: 'How is the compatibility score calculated?',
    a: 'ROOMMY uses a transparent, deterministic model (v1.1) weighted across five categories: Lifestyle (35%), Schedule (25%), Location (15%), Budget (15%), and Move Timeline (10%). Every breakdown shows alignments, differences, must-have conflicts, and unknown fields.',
  },
  {
    q: 'What happens if someone leaves a preference blank?',
    a: 'Missing data is never treated as a perfect match. Unknown categories are excluded from the weighted average and explicitly reflected in the coverage percentage so you always know how complete a score is.',
  },
  {
    q: 'When can someone see my email, phone number, or exact schedule?',
    a: 'Discovery only shows broad details (city/area, approximate routine summaries, and bio). Private chat unlocks only after a mutual connection is accepted. Email and phone remain hidden unless you separately grant consent for each field, and you can revoke consent or block a user at any time.',
  },
  {
    q: 'How does group matchmaking avoid hiding dealbreakers?',
    a: 'Instead of showing a single misleading average, ROOMMY computes every unique pairwise combination inside a group—for n members, all n(n−1)/2 pairs—and highlights the lowest-scoring pair and any must-have conflicts.',
  },
  {
    q: 'Can I pause discovery without deleting my account?',
    a: 'Yes. From your Profile page you can pause discovery at any time to hide yourself from new matches, or permanently delete your account to anonymize your profile, clear preferences and schedules, revoke connections, and close active chats.',
  },
];

export default function FaqAccordion() {
  const [openIndex, setOpenIndex] = useState(0);

  return (
    <div className="divide-y divide-border rounded-card border border-border bg-surface shadow-card">
      {FAQ_ITEMS.map((item, idx) => {
        const isOpen = openIndex === idx;
        const panelId = `faq-panel-${idx}`;
        const buttonId = `faq-button-${idx}`;
        return (
          <div key={item.q}>
            <button
              id={buttonId}
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpenIndex(isOpen ? -1 : idx)}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 sm:px-6 sm:py-5 text-left transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
            >
              <span className="text-sm sm:text-base font-semibold text-ink">{item.q}</span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-navy-soft text-navy">
                {isOpen ? <MinusIcon size={15} /> : <PlusIcon size={15} />}
              </span>
            </button>
            {isOpen ? (
              <div
                id={panelId}
                role="region"
                aria-labelledby={buttonId}
                className="px-5 pb-5 sm:px-6 sm:pb-6 text-sm leading-relaxed text-ink-secondary rm-animate-fade"
              >
                {item.a}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
