import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Coffee,
  HeartHandshake,
  Lock,
  QrCode,
  ShieldCheck,
  Sparkles,
  Store,
  UserCheck,
  Users,
} from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { DEMO_STORES } from '../lib/demoData';
import {
  db,
  handleFirestoreError,
  isOfflineFirestoreError,
  OperationType,
} from '../lib/firebase';
import type { Business } from '../types/qspot';

interface PublicHomeProps {
  onNavigate: (path: string) => void;
}

export const PublicHome: React.FC<PublicHomeProps> = ({ onNavigate }) => {
  const [liveBusinesses, setLiveBusinesses] = useState<Business[]>(
    DEMO_STORES.map((s) => s.business)
  );
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const q = query(
      collection(db, 'businesses'),
      where('isPublished', '==', true),
      limit(24)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const fromDb = snap.docs.map((d) => d.data() as Business);
        const byId = new Map<string, Business>();
        for (const demo of DEMO_STORES) {
          byId.set(demo.business.id, demo.business);
        }
        for (const biz of fromDb) {
          byId.set(biz.id, biz);
        }
        setLiveBusinesses(Array.from(byId.values()));
      },
      (err) => {
        if (isOfflineFirestoreError(err)) return;
        handleFirestoreError(err, OperationType.LIST, 'businesses');
      }
    );
    return unsub;
  }, []);

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-20 space-y-16">
      {/* 1. Welcoming Public Hero — No Account Required */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-5">
          <p className="text-xs font-semibold text-amber-700 tracking-wide">
            Open Neighborhood Storefront Hub · No Sign-In Required to Browse
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-slate-900 leading-[1.1] text-balance">
            Connecting local shops, their teams, and walk-in neighbors.
          </h1>
          <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
            Qspot turns a counter QR code into a living community page—sharing live wait times, guest Wi-Fi, daily specials, and genuine appreciation for the people working inside. We are all working together.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                const el = document.getElementById('participating-spots');
                el?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="min-h-[46px] px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              <Store className="w-4 h-4 text-amber-400" />
              <span>Explore Participating Spots</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/spot/hearth-and-pour')}
              className="min-h-[46px] px-5 py-2.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-slate-900 text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              <QrCode className="w-4 h-4 text-amber-600" />
              <span>Preview Sample QR Spot</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 pt-1">
            <span>Free public browsing</span>
            <span aria-hidden="true">·</span>
            <span>Voluntary employee participation</span>
            <span aria-hidden="true">·</span>
            <span>No demographic tracking</span>
          </div>
        </div>

        {/* Visual Editorial Feature Card */}
        <div className="lg:col-span-5">
          <div className="bg-white rounded-3xl border border-stone-200 overflow-hidden shadow-xs">
            <div className="relative h-56 sm:h-64 bg-slate-900">
              <img
                src="/src/assets/images/spot_roastery_hero_1796590479416.jpg"
                alt="Independent coffee roastery participating on Qspot"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
              <div className="absolute bottom-4 left-5 right-5 flex items-center justify-between gap-3 text-white">
                <div>
                  <p className="text-xs text-amber-300 font-medium">Featured QR Storefront</p>
                  <p className="font-display text-lg font-bold">Hearth &amp; Pour Roastery</p>
                </div>
                <span className="px-3 py-1 rounded-full bg-emerald-600 text-white text-xs font-semibold shrink-0">
                  Open Now
                </span>
              </div>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs font-semibold text-emerald-800">
                How They Support Their Team
              </p>
              <p className="text-sm text-slate-700 leading-relaxed">
                Living base wage + pooled tips, paid coffee training hours, and 100% voluntary employee Qspot profiles.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/spot/hearth-and-pour')}
                className="w-full min-h-[42px] rounded-xl bg-stone-100 hover:bg-stone-200/80 text-slate-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Open Live Storefront</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Reciprocal Community Philosophy */}
      <section className="space-y-6">
        <div className="max-w-2xl space-y-2">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            More than reviews: a reciprocal neighborhood circle
          </h2>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Conventional review sites pit strangers against shops. Qspot recognizes businesses for how they care for their people as well as their guests.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="bg-white rounded-3xl border border-stone-200 p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
              <Building2 className="w-5 h-5" />
            </div>
            <h3 className="font-display text-lg font-bold text-slate-900">
              Business Owners Serve Both
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Owners serve guests with honest live wait times and daily specials—and serve their employees with fair pay transparency, workplace care, and respect for consent.
            </p>
          </div>

          <div className="bg-white rounded-3xl border border-stone-200 p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
              <UserCheck className="w-5 h-5" />
            </div>
            <h3 className="font-display text-lg font-bold text-slate-900">
              Employees Choose &amp; Control
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Employees serve businesses and visitors every shift—and on Qspot, participation is 100% voluntary. Staff approve their own profile, may use a nickname, and can opt out anytime.
            </p>
          </div>

          <div className="bg-white rounded-3xl border border-stone-200 p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-stone-100 border border-stone-200 flex items-center justify-center text-slate-800">
              <HeartHandshake className="w-5 h-5" />
            </div>
            <h3 className="font-display text-lg font-bold text-slate-900">
              Customers Lift the Community
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Customers share encouraging vibes, direct staff kudos, verified notes for future visitors, and private constructive feedback—building healthier local places together.
            </p>
          </div>
        </div>
      </section>

      {/* 3. Public Directory of Participating Businesses */}
      <section id="participating-spots" className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              Participating Storefronts
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Click any participating spot to explore its live pulse, approved team roster, reviews, and local openings.
            </p>
          </div>
          <span className="text-xs font-mono-num text-slate-500">
            {liveBusinesses.length} public spots available
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {liveBusinesses.map((biz) => {
            const imgBroken = failedImages[biz.id];
            return (
              <article
                key={biz.id}
                className="bg-white rounded-3xl border border-stone-200 overflow-hidden flex flex-col justify-between hover:border-amber-300 transition-colors"
              >
                <div>
                  <div className="relative h-44 bg-slate-900 overflow-hidden">
                    {!imgBroken && biz.heroImageUrl ? (
                      <img
                        src={biz.heroImageUrl}
                        alt={`${biz.name} storefront`}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [biz.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-slate-800 to-amber-950 flex items-center justify-center">
                        <Coffee className="w-10 h-10 text-amber-400/70" />
                      </div>
                    )}
                    <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                          biz.isOpen
                            ? 'bg-emerald-600/95 text-white border-emerald-400'
                            : 'bg-slate-900/90 text-stone-200 border-slate-700'
                        }`}
                      >
                        {biz.isOpen ? 'Open Now' : 'Closed'}
                      </span>
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white/95 text-slate-900 font-mono-num inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-amber-600" />
                        {biz.waitTime}
                      </span>
                    </div>
                  </div>

                  <div className="p-5 space-y-3">
                    <div>
                      <p className="text-xs font-medium text-amber-700">
                        {biz.category}
                      </p>
                      <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                        {biz.name}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">{biz.address}</p>
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed line-clamp-2">
                      {biz.tagline}
                    </p>

                    {biz.workplaceCareSummary && (
                      <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-3 space-y-1">
                        <p className="text-[11px] font-bold text-emerald-900 flex items-center gap-1">
                          <Sparkles className="w-3 h-3 text-emerald-700" />
                          <span>Workplace Support</span>
                        </p>
                        <p className="text-xs text-emerald-950/90 leading-relaxed">
                          {biz.workplaceCareSummary}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-5 pb-5">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/spot/${biz.id}`)}
                    className="w-full min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <span>Visit Storefront</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 4. Non-Negotiable Privacy & Consent Architecture */}
      <section className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-100 pb-5">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                Privacy &amp; Consent Built Into Every Layer
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Exploration is open to everyone. Account creation is optional and only used where identity protects consent or ownership.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 font-mono-num shrink-0">
            <Lock className="w-3.5 h-3.5 text-amber-600" />
            Policy v1.0 Enforced
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
          {[
            'Employee participation is strictly optional and self-approved.',
            'Business owners cannot publish or override employee consent.',
            'First names or chosen nicknames are welcome; zero demographics collected.',
            'Employees can review drafts privately and opt out with one click.',
            'Private customer feedback is never auto-published to public feeds.',
            'Job application contact details stay strictly private to the business owner.',
          ].map((rule) => (
            <div
              key={rule}
              className="flex items-start gap-2.5 rounded-2xl bg-stone-50 border border-stone-200/80 p-4"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span className="text-slate-700 leading-relaxed">{rule}</span>
            </div>
          ))}
        </div>
      </section>

      {/* 5. Optional Participation Portals (Browse First, Join Only If You Choose) */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="rounded-3xl bg-slate-900 text-white p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-amber-400">For Business Owners</p>
            <h3 className="font-display text-xl font-bold">
              Launch a Qspot QR Storefront
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              Review our plans ($19–$99/mo) and owner consent standards publicly first—then sign in only when you are ready to claim your shop.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/claim')}
            className="w-full min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold transition-colors"
          >
            View Plans &amp; Owner Setup
          </button>
        </div>

        <div className="rounded-3xl bg-white border border-stone-200 p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-emerald-700">For Employees</p>
            <h3 className="font-display text-xl font-bold text-slate-900">
              Manage Your Voluntary Profile
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Got an invite from your workplace? Review your draft privately, use a nickname if you prefer, approve publication, or opt out anytime.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/participate')}
            className="w-full min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Users className="w-4 h-4" />
            <span>Employee Participation Portal</span>
          </button>
        </div>

        <div className="rounded-3xl bg-white border border-stone-200 p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-500">For Customers &amp; Neighbors</p>
            <h3 className="font-display text-xl font-bold text-slate-900">
              Explore &amp; Support Local Spots
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Browse storefronts, check live wait times, and send kudos with zero sign-up—or sign in optionally to edit or remove your own feedback anytime.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/spot/hearth-and-pour')}
            className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-stone-50 hover:bg-stone-100 text-slate-900 text-sm font-semibold transition-colors"
          >
            Open Flagship Storefront
          </button>
        </div>
      </section>
    </main>
  );
};
