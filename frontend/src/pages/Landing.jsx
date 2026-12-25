import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import LandingNavbar from '../components/landing/LandingNavbar';
import HeroPreview from '../components/landing/HeroPreview';
import FaqAccordion from '../components/landing/FaqAccordion';
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  Badge,
  BanIcon,
  BriefcaseIcon,
  CalendarIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  CompassIcon,
  EyeOffIcon,
  FlagIcon,
  GraduationCapIcon,
  GroupIcon,
  HandshakeIcon,
  LockIcon,
  Logo,
  MessageIcon,
  ScaleIcon,
  ShieldIcon,
  SlidersIcon,
  UserIcon,
} from '../components/ui';

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    title: 'Build your profile',
    description:
      'Set your display name, occupation type, short bio, and visibility—without sharing your email, phone number, or exact address.',
    Icon: UserIcon,
  },
  {
    step: '02',
    title: 'Declare preferences & routine',
    description:
      'Choose Must-have, Preferred, or Flexible priorities for lifestyle, broad area, monthly budget, move window, and recurring schedules.',
    Icon: SlidersIcon,
  },
  {
    step: '03',
    title: 'Review explainable matches',
    description:
      'Inspect category-by-category scores, coverage %, alignments, differences, and flagged conflicts before reaching out.',
    Icon: CompassIcon,
  },
  {
    step: '04',
    title: 'Connect & chat privately',
    description:
      'Private chat unlocks only after mutual acceptance. Contact fields stay hidden unless each owner explicitly grants consent.',
    Icon: MessageIcon,
  },
];

const LIFESTYLE_TRAITS = [
  { category: 'Smoking', value: 'Non-smoking', level: 'Must-have', badge: 'danger' },
  { category: 'Cleanliness', value: 'Tidy shared spaces', level: 'Preferred', badge: 'accent' },
  { category: 'Guests', value: 'Occasional visits', level: 'Flexible', badge: 'neutral' },
  { category: 'Quiet hours', value: 'Calm after 11 PM', level: 'Preferred', badge: 'accent' },
  { category: 'Pets', value: 'Pet-friendly', level: 'Flexible', badge: 'neutral' },
];

const SCHEDULE_ROWS = [
  { label: 'Sleep (Weekdays)', aStart: 75, aWidth: 25, bStart: 78, bWidth: 22, overlap: 'High overlap' },
  { label: 'Work / Study focus', aStart: 25, aWidth: 38, bStart: 28, bWidth: 34, overlap: 'Strong alignment' },
  { label: 'Quiet hours', aStart: 70, aWidth: 28, bStart: 72, bWidth: 25, overlap: 'Aligned' },
];

const SCORE_WEIGHTS = [
  { name: 'Lifestyle', weight: 35, detail: 'Priority-aware matching across declared habits with hard dealbreaker flagging.' },
  { name: 'Schedule', weight: 25, detail: 'Weekly UTC interval overlap handling overnight routines and timezones.' },
  { name: 'Location', weight: 15, detail: 'Broad city and neighborhood alignment without exposing exact addresses.' },
  { name: 'Budget', weight: 15, detail: 'Monthly range overlap with currency checks and open-ended bounds.' },
  { name: 'Move timeline', weight: 10, detail: 'Move-in window overlap adjusted by your flexibility days.' },
];

const GROUP_PAIRS = [
  { pair: 'Member A ↔ Member B', score: 94, status: 'Strong fit', tone: 'success' },
  { pair: 'Member A ↔ Member C', score: 62, status: 'Review budget gap', tone: 'warning' },
  { pair: 'Member B ↔ Member C', score: 38, status: 'Must-have conflict', tone: 'danger' },
];

const SAFETY_FEATURES = [
  {
    Icon: HandshakeIcon,
    title: 'Mutual acceptance required',
    description: 'No cold DMs. Private messaging opens only after both people accept a connection request.',
  },
  {
    Icon: LockIcon,
    title: 'Per-field contact consent',
    description: 'Email and phone stay hidden even after connecting. Grant or revoke sharing independently for each field.',
  },
  {
    Icon: EyeOffIcon,
    title: 'Privacy by default',
    description: 'Discovery shares only broad areas and approximate routine summaries—never exact timetables or addresses.',
  },
  {
    Icon: BanIcon,
    title: 'Instant block cascade',
    description: 'Blocking a user immediately revokes connections, closes chat rooms, disconnects live sockets, and withdraws consent.',
  },
  {
    Icon: FlagIcon,
    title: 'Case-bound moderation',
    description: 'Submit user, group, or message reports directly to an audited RBAC moderation queue.',
  },
  {
    Icon: ShieldIcon,
    title: 'Control over your account',
    description: 'Pause discovery anytime without losing your setup, or permanently delete and anonymize your account.',
  },
];

function SectionHeading({ eyebrow, title, description, centered = true }) {
  return (
    <div className={`space-y-3 ${centered ? 'mx-auto max-w-2xl text-center' : 'max-w-2xl'}`}>
      {eyebrow ? (
        <p className="text-xs font-semibold uppercase tracking-widest text-accent">{eyebrow}</p>
      ) : null}
      <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-navy">{title}</h2>
      {description ? <p className="text-base leading-relaxed text-ink-secondary">{description}</p> : null}
    </div>
  );
}

export default function Landing() {
  const { user } = useAuth();
  const primaryHref = user ? '/matches' : '/register';
  const primaryLabel = user ? 'Go to Discovery' : 'Find My Roommate';

  return (
    <div id="top" className="min-h-screen bg-canvas text-ink">
      <LandingNavbar />

      <main>
        {/* 1. Hero Section */}
        <section className="relative overflow-hidden border-b border-border bg-gradient-to-b from-surface via-surface to-canvas py-16 sm:py-24 lg:py-28">
          <div className="rm-container grid grid-cols-1 lg:grid-cols-12 items-center gap-12 lg:gap-10">
            <div className="lg:col-span-6 space-y-6 rm-animate-scale">
              <Badge variant="accent">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                Compatibility-first roommate matching
              </Badge>

              <h1 className="text-4xl sm:text-5xl lg:text-[3.35rem] font-extrabold leading-[1.08] tracking-tight text-navy">
                Your next home starts with the right people.
              </h1>

              <p className="max-w-xl text-base sm:text-lg leading-relaxed text-ink-secondary">
                Find roommates who match your lifestyle, daily routine, budget and preferences.
                Connect confidently before choosing where to live.
              </p>

              <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-2">
                <Link
                  to={primaryHref}
                  className="inline-flex items-center justify-center gap-2 rounded-control bg-navy px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-navy-hover hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
                >
                  <span>{primaryLabel}</span>
                  <ArrowRightIcon size={16} />
                </Link>
                <a
                  href="#how-it-works"
                  className="inline-flex items-center justify-center gap-2 rounded-control border border-border-strong bg-surface px-6 py-3.5 text-sm font-semibold text-ink transition-colors hover:bg-navy-soft focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
                >
                  How Roommy Works
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3 text-xs font-medium text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <CheckIcon size={14} className="text-accent" />
                  No property listings or brokers
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckIcon size={14} className="text-accent" />
                  Transparent scoring
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckIcon size={14} className="text-accent" />
                  Private by default
                </span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <HeroPreview />
            </div>
          </div>
        </section>

        {/* 2. How Roommy Works */}
        <section id="how-it-works" className="scroll-mt-20 py-20 sm:py-24">
          <div className="rm-container space-y-12">
            <SectionHeading
              eyebrow="How Roommy works"
              title="From preferences to private chat in four clear steps"
              description="Every step is built to protect your privacy while surfacing meaningful day-to-day compatibility."
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {HOW_IT_WORKS_STEPS.map(({ step, title, description, Icon }) => (
                <div
                  key={step}
                  className="group rounded-card border border-border bg-surface p-6 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-border hover:shadow-card-hover"
                >
                  <div className="flex items-center justify-between mb-5">
                    <span className="inline-flex h-11 w-11 items-center justify-center rounded-control bg-accent-soft text-accent transition-colors group-hover:bg-navy group-hover:text-white">
                      <Icon size={20} />
                    </span>
                    <span className="text-xs font-bold tracking-wider text-ink-muted tabular-nums">
                      {step}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-navy">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 3. Lifestyle Compatibility */}
        <section id="compatibility" className="scroll-mt-20 border-y border-border bg-surface py-20 sm:py-24">
          <div className="rm-container grid grid-cols-1 lg:grid-cols-12 items-center gap-12">
            <div className="lg:col-span-5 space-y-5">
              <SectionHeading
                centered={false}
                eyebrow="Lifestyle compatibility"
                title="Separate dealbreakers from nice-to-haves"
                description="Mark every declared habit as Must-have, Preferred, or Flexible. ROOMMY respects your non-negotiables by flagging conflicts clearly instead of burying them inside an average."
              />
              <ul className="space-y-2.5 text-sm text-ink-secondary">
                <li className="flex items-start gap-2.5">
                  <CheckCircleIcon size={17} className="mt-0.5 text-accent" />
                  <span>Filter out must-have conflicts by default during discovery.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircleIcon size={17} className="mt-0.5 text-accent" />
                  <span>Case-insensitive value matching for smoking, cleanliness, guests, pets, and more.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircleIcon size={17} className="mt-0.5 text-accent" />
                  <span>No sensitive traits like religion, caste, or politics used in matching.</span>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-card border border-border bg-canvas p-4 sm:p-6 shadow-card space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    Lifestyle priority matrix
                  </p>
                  <Badge variant="neutral">Example preview</Badge>
                </div>
                <div className="space-y-2.5">
                  {LIFESTYLE_TRAITS.map((trait) => (
                    <div
                      key={trait.category}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-surface px-4 py-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-navy">{trait.category}</p>
                        <p className="text-xs text-ink-secondary">{trait.value}</p>
                      </div>
                      <Badge variant={trait.badge}>{trait.level}</Badge>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Schedule Compatibility */}
        <section className="py-20 sm:py-24">
          <div className="rm-container grid grid-cols-1 lg:grid-cols-12 items-center gap-12">
            <div className="lg:col-span-7 order-2 lg:order-1">
              <div className="rounded-card border border-border bg-surface p-5 sm:p-6 shadow-card space-y-5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <ClockIcon size={17} className="text-accent" />
                    <p className="text-sm font-semibold text-navy">Weekly routine overlap</p>
                  </div>
                  <div className="flex items-center gap-4 text-[11px] font-medium text-ink-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-navy" /> You
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-accent/80" /> Match
                    </span>
                  </div>
                </div>

                <div className="space-y-4">
                  {SCHEDULE_ROWS.map((row) => (
                    <div key={row.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-ink">{row.label}</span>
                        <span className="font-medium text-emerald-700">{row.overlap}</span>
                      </div>
                      <div className="space-y-1">
                        <div className="relative h-2.5 w-full rounded-full bg-surface-muted overflow-hidden">
                          <div
                            className="absolute inset-y-0 rounded-full bg-navy"
                            style={{ left: `${row.aStart}%`, width: `${row.aWidth}%` }}
                          />
                        </div>
                        <div className="relative h-2.5 w-full rounded-full bg-surface-muted overflow-hidden">
                          <div
                            className="absolute inset-y-0 rounded-full bg-accent/80"
                            style={{ left: `${row.bStart}%`, width: `${row.bWidth}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <p className="rounded-control bg-surface-subtle border border-border px-3 py-2 text-xs text-ink-muted">
                  Illustrative view. Exact timestamps stay private—only overlap percentages and broad labels appear in matches.
                </p>
              </div>
            </div>

            <div className="lg:col-span-5 order-1 lg:order-2 space-y-5">
              <SectionHeading
                centered={false}
                eyebrow="Schedule compatibility"
                title="Share a home with someone on your rhythm"
                description="Living smoothly depends on sleep, study, work-from-home, and quiet hours. Add approximate recurring blocks in your own timezone and let ROOMMY measure the overlap."
              />
              <ul className="space-y-2.5 text-sm text-ink-secondary">
                <li className="flex items-start gap-2.5">
                  <CalendarIcon size={17} className="mt-0.5 text-accent" />
                  <span>Weekdays, weekends, or daily patterns supported natively.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ClockIcon size={17} className="mt-0.5 text-accent" />
                  <span>Overnight blocks (such as 11 PM – 7 AM) normalized across timezones.</span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* 5. Explainable Roommate Matching */}
        <section className="border-y border-border bg-surface py-20 sm:py-24">
          <div className="rm-container space-y-12">
            <SectionHeading
              eyebrow="Explainable matching"
              title="Know exactly why a score looks the way it does"
              description="No opaque AI guesses. ROOMMY scores every pair with a versioned, deterministic formula (v1.1) and clearly highlights unknowns and stale data."
            />

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
              {SCORE_WEIGHTS.map((cat) => (
                <div
                  key={cat.name}
                  className="rounded-card border border-border bg-surface-subtle p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <p className="text-3xl font-extrabold tracking-tight text-navy tabular-nums">
                      {cat.weight}%
                    </p>
                    <h3 className="mt-1 text-sm font-semibold text-ink">{cat.name}</h3>
                    <p className="mt-2 text-xs leading-relaxed text-ink-secondary">{cat.detail}</p>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-navy-soft overflow-hidden">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${cat.weight * 2.5}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-card border border-border bg-surface p-5 space-y-1.5">
                <ScaleIcon size={18} className="text-accent" />
                <h3 className="text-sm font-semibold text-navy">Honest coverage %</h3>
                <p className="text-xs leading-relaxed text-ink-secondary">
                  Missing fields are never counted as 100/100. They are excluded and surfaced in the coverage percentage.
                </p>
              </div>
              <div className="rounded-card border border-border bg-surface p-5 space-y-1.5">
                <AlertTriangleIcon size={18} className="text-amber-600" />
                <h3 className="text-sm font-semibold text-navy">Stale profile flags</h3>
                <p className="text-xs leading-relaxed text-ink-secondary">
                  Profiles untouched for more than 90 days are marked stale and receive a freshness adjustment factor.
                </p>
              </div>
              <div className="rounded-card border border-border bg-surface p-5 space-y-1.5">
                <CheckCircleIcon size={18} className="text-emerald-600" />
                <h3 className="text-sm font-semibold text-navy">Clear reasoning lists</h3>
                <p className="text-xs leading-relaxed text-ink-secondary">
                  Every match breakdown groups points into Alignments, Differences, Unknowns, and Must-have Conflicts.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 6. Group Matchmaking */}
        <section id="groups" className="scroll-mt-20 py-20 sm:py-24">
          <div className="rm-container grid grid-cols-1 lg:grid-cols-12 items-center gap-12">
            <div className="lg:col-span-5 space-y-5">
              <SectionHeading
                centered={false}
                eyebrow="Group matchmaking"
                title="Form a flat group without hidden friction"
                description="Looking for a 3- or 4-person setup? A group average can mask a dealbreaker between two roommates. ROOMMY checks every unique pair in the group individually."
              />
              <ul className="space-y-2.5 text-sm text-ink-secondary">
                <li className="flex items-start gap-2.5">
                  <GroupIcon size={17} className="mt-0.5 text-accent" />
                  <span>Invite accepted connections and require explicit acceptance to join.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <AlertTriangleIcon size={17} className="mt-0.5 text-amber-600" />
                  <span>Automatically spotlights the lowest-scoring pair and any must-have conflicts.</span>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-card border border-border bg-surface p-5 sm:p-6 shadow-card space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <p className="text-sm font-semibold text-navy">Pairwise compatibility view</p>
                    <p className="text-xs text-ink-muted">3 members · all 3 unique pairs checked</p>
                  </div>
                  <Badge variant="danger">1 conflict flagged</Badge>
                </div>

                <div className="space-y-2.5">
                  {GROUP_PAIRS.map((item) => (
                    <div
                      key={item.pair}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-surface-subtle px-4 py-3"
                    >
                      <span className="text-sm font-medium text-ink">{item.pair}</span>
                      <div className="flex items-center gap-3">
                        <Badge variant={item.tone}>{item.status}</Badge>
                        <span className="text-sm font-bold text-navy tabular-nums w-12 text-right">
                          {item.score}/100
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <p className="text-xs text-ink-muted">
                  Illustrative 3-person preview showing why individual pairs matter more than a single group average.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 7. Trust & Safety */}
        <section id="safety" className="scroll-mt-20 border-y border-border bg-surface py-20 sm:py-24">
          <div className="rm-container space-y-12">
            <SectionHeading
              eyebrow="Trust & safety"
              title="Built around consent, privacy, and control"
              description="ROOMMY gives you clear boundaries at every stage—from discovery to chat to contact sharing."
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {SAFETY_FEATURES.map(({ Icon, title, description }) => (
                <div
                  key={title}
                  className="rounded-card border border-border bg-surface-subtle p-6 space-y-3 transition-colors hover:border-border-strong"
                >
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-control bg-navy text-white">
                    <Icon size={18} />
                  </span>
                  <h3 className="text-base font-semibold text-navy">{title}</h3>
                  <p className="text-sm leading-relaxed text-ink-secondary">{description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 8. Benefits for Students & Professionals */}
        <section className="py-20 sm:py-24">
          <div className="rm-container space-y-12">
            <SectionHeading
              eyebrow="Who ROOMMY is for"
              title="Designed for how students and professionals actually live"
              description="Whether you are starting a semester or relocating for work, shared routines shape your everyday peace of mind."
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="rounded-card border border-border bg-surface p-7 shadow-card space-y-5">
                <div className="inline-flex h-12 w-12 items-center justify-center rounded-control bg-accent-soft text-accent">
                  <GraduationCapIcon size={24} />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-navy">For students</h3>
                  <p className="mt-1.5 text-sm text-ink-secondary">
                    Match study schedules, sleep habits, and semester budgets before signing a shared lease.
                  </p>
                </div>
                <ul className="space-y-2.5 text-sm text-ink-secondary">
                  <li className="flex items-start gap-2.5">
                    <CheckIcon size={16} className="mt-0.5 text-accent" />
                    <span>Align exam-week quiet hours and guest expectations early.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckIcon size={16} className="mt-0.5 text-accent" />
                    <span>Coordinate move-in windows with your academic calendar.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckIcon size={16} className="mt-0.5 text-accent" />
                    <span>Compare monthly budget ranges with clear utility notes.</span>
                  </li>
                </ul>
              </div>

              <div className="rounded-card border border-border bg-surface p-7 shadow-card space-y-5">
                <div className="inline-flex h-12 w-12 items-center justify-center rounded-control bg-navy-soft text-navy">
                  <BriefcaseIcon size={24} />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-navy">For working professionals</h3>
                  <p className="mt-1.5 text-sm text-ink-secondary">
                    Find considerate roommates whose work hours, WFH cadence, and lifestyle match yours.
                  </p>
                </div>
                <ul className="space-y-2.5 text-sm text-ink-secondary">
                  <li className="flex items-start gap-2.5">
                    <CheckIcon size={16} className="mt-0.5 text-navy" />
                    <span>Check weekday sleep and remote-work routine compatibility.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckIcon size={16} className="mt-0.5 text-navy" />
                    <span>Protect personal privacy until you decide to connect and share contact info.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckIcon size={16} className="mt-0.5 text-navy" />
                    <span>Form multi-person flat groups with full pairwise visibility.</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* 9. FAQ */}
        <section id="faq" className="scroll-mt-20 border-t border-border bg-surface py-20 sm:py-24">
          <div className="rm-container max-w-3xl space-y-10">
            <SectionHeading
              eyebrow="FAQ"
              title="Straight answers before you join"
              description="Everything you should know about how ROOMMY handles matching, privacy, and group compatibility."
            />
            <FaqAccordion />
          </div>
        </section>

        {/* 10. Final Call-to-Action */}
        <section className="py-20 sm:py-24 bg-canvas">
          <div className="rm-container">
            <div className="relative overflow-hidden rounded-[1.75rem] bg-navy px-6 py-14 sm:px-12 sm:py-20 text-center text-white shadow-modal">
              <div
                className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-accent/30 blur-3xl"
                aria-hidden="true"
              />
              <div
                className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl"
                aria-hidden="true"
              />

              <div className="relative mx-auto max-w-2xl space-y-6">
                <p className="text-xs font-semibold uppercase tracking-widest text-indigo-200">
                  Start matching intentionally
                </p>
                <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
                  Ready to meet roommates who actually fit your day-to-day?
                </h2>
                <p className="text-base leading-relaxed text-slate-200">
                  Create your profile in minutes, set your priorities, and explore transparent compatibility scores—with full privacy controls from day one.
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                  <Link
                    to={primaryHref}
                    className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-control bg-white px-6 py-3.5 text-sm font-semibold text-navy shadow-sm transition-colors hover:bg-slate-100"
                  >
                    <span>{primaryLabel}</span>
                    <ArrowRightIcon size={16} />
                  </Link>
                  <Link
                    to={user ? '/profile' : '/login'}
                    className="inline-flex w-full sm:w-auto items-center justify-center rounded-control border border-white/25 bg-white/10 px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-white/20"
                  >
                    {user ? 'Open my profile' : 'Sign in to account'}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* 11. Professional Footer */}
      <footer className="border-t border-border bg-surface">
        <div className="rm-container py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <div className="space-y-3 lg:col-span-2">
            <Logo showTagline size={34} />
            <p className="max-w-sm text-xs leading-relaxed text-ink-muted">
              Peer-to-peer roommate matchmaking focused on lifestyle, schedule, budget, and timeline compatibility. Not a property listing or brokerage marketplace.
            </p>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-navy">Product</h3>
            <ul className="space-y-2 text-sm text-ink-secondary">
              <li><a href="#how-it-works" className="hover:text-navy">How it works</a></li>
              <li><a href="#compatibility" className="hover:text-navy">Compatibility</a></li>
              <li><a href="#groups" className="hover:text-navy">Group matchmaking</a></li>
              <li><a href="#safety" className="hover:text-navy">Trust &amp; safety</a></li>
              <li><a href="#faq" className="hover:text-navy">FAQ</a></li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-navy">Get started</h3>
            <ul className="space-y-2 text-sm text-ink-secondary">
              <li><Link to="/register" className="hover:text-navy">Create account</Link></li>
              <li><Link to="/login" className="hover:text-navy">Sign in</Link></li>
              <li><Link to="/matches" className="hover:text-navy">Discovery</Link></li>
              <li><Link to="/forgot-password" className="hover:text-navy">Account recovery</Link></li>
            </ul>
          </div>
        </div>

        <div className="border-t border-border">
          <div className="rm-container py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-ink-muted">
            <p>© {new Date().getFullYear()} ROOMMY. All rights reserved.</p>
            <p>18+ only · Scores indicate declared preference alignment, not safety or tenancy guarantees.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
