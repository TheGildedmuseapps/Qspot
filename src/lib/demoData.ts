import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { Business, JobPosting, Review, StaffMember } from '../types/qspot';

export interface DemoStoreBundle {
  business: Business;
  staff: StaffMember[];
  jobs: JobPosting[];
  reviews: Review[];
}

export const DEMO_STORES: DemoStoreBundle[] = [
  {
    business: {
      id: 'hearth-and-pour',
      ownerId: 'demo-owner',
      name: 'Hearth & Pour Roastery',
      category: 'Specialty Coffee',
      tagline: 'Small-batch single-origin pour-overs, roasted on site every Tuesday morning.',
      address: '418 Oakwood Ave · Downtown',
      hours: 'Mon–Fri 6:30am–6:00pm · Sat–Sun 7:30am–5:00pm',
      isOpen: true,
      isPublished: true,
      waitTime: '5–10 min',
      wifiName: 'Hearth_Guest_5G',
      wifiPassword: 'pourover2026',
      dailySpecialTitle: 'Cardamom Brown Sugar Cortado',
      dailySpecialDescription: 'Double ristretto pulled over freshly ground green cardamom, raw demerara syrup, and textured oat or whole milk.',
      workplaceCareSummary: 'Living base wage + pooled tips, paid coffee training hours, and 100% voluntary employee Qspot profiles.',
      heroImageUrl: '/src/assets/images/spot_roastery_hero_1796590479416.jpg',
      vibeCounts: {
        greatMusic: 42,
        fastService: 38,
        cozyVibes: 64,
        friendlyStaff: 57,
      },
      tier: 'pro',
      isDemo: true,
    },
    staff: [
      {
        id: 'demo-maya',
        businessId: 'hearth-and-pour',
        firstName: 'Maya',
        role: 'Head Roaster & Barista',
        askMeAbout: 'Washed Ethiopian pour-overs & home grind settings',
        tipUrl: 'https://venmo.com',
        onShift: true,
        consentApproved: true,
        optedOut: false,
        kudosCount: 29,
      },
      {
        id: 'demo-julian',
        businessId: 'hearth-and-pour',
        firstName: 'Julian',
        role: 'Espresso Lead',
        askMeAbout: 'Latte art classes & seasonal tonic espresso blends',
        tipUrl: 'https://cash.app',
        onShift: true,
        consentApproved: true,
        optedOut: false,
        kudosCount: 18,
      },
      {
        id: 'demo-sana',
        businessId: 'hearth-and-pour',
        firstName: 'Sana',
        role: 'Pastry & Bar Support',
        askMeAbout: 'Morning kouign-amann bake times & dairy-free pairings',
        tipUrl: '',
        onShift: false,
        consentApproved: true,
        optedOut: false,
        kudosCount: 14,
      },
    ],
    jobs: [
      {
        id: 'demo-barista-am',
        businessId: 'hearth-and-pour',
        title: 'Morning Shift Barista',
        payRange: '$19 – $23/hr + tips',
        schedule: 'Tue–Sat · 6:15am – 1:30pm',
        description: 'Dial in espresso, craft pour-overs, and welcome neighborhood regulars. Paid coffee education included.',
        isActive: true,
      },
      {
        id: 'demo-roast-apprentice',
        businessId: 'hearth-and-pour',
        title: 'Production & Packing Assistant',
        payRange: '$18 – $21/hr',
        schedule: 'Mon & Thu · 9:00am – 4:00pm',
        description: 'Bag wholesale coffee orders, cup new green lots with Maya, and manage local bike deliveries.',
        isActive: true,
      },
    ],
    reviews: [
      {
        id: 'demo-rev-1',
        businessId: 'hearth-and-pour',
        authorName: 'Claire D.',
        rating: 5,
        comment: 'The cardamom cortado is unreal and the acoustic playlist is dialed in for deep focus work.',
        vibeTags: ['Great Music', 'Cozy Vibes'],
        verifiedOnSite: true,
        isApproved: true,
        createdAt: new Date(Date.now() - 1000 * 60 * 35),
      },
      {
        id: 'demo-rev-2',
        businessId: 'hearth-and-pour',
        authorName: 'Marcus T.',
        rating: 5,
        comment: 'Line looked long at 8:30am but moved in 6 minutes flat. Maya walked me through two Kenyan roasts.',
        vibeTags: ['Fast Service', 'Friendly Staff'],
        verifiedOnSite: true,
        isApproved: true,
        createdAt: new Date(Date.now() - 1000 * 60 * 140),
      },
    ],
  },
  {
    business: {
      id: 'flour-and-stone',
      ownerId: 'demo-owner',
      name: 'Flour & Stone Bread Co.',
      category: 'Artisan Bakery',
      tagline: 'Naturally leavened sourdough loaves, laminated viennoiserie, and cultured butter.',
      address: '89 Mercer St · Market Square',
      hours: 'Wed–Sun 7:00am–3:00pm (Closed Mon–Tue)',
      isOpen: true,
      isPublished: true,
      waitTime: '15–20 min',
      wifiName: 'FlourStone_Patio',
      wifiPassword: 'sourdoughcrust',
      dailySpecialTitle: 'Warm Fig & Pistachio Croissant',
      dailySpecialDescription: 'Fresh out of the deck oven at 9:00am & 11:30am — roasted Black Mission figs with house pistachio frangipane.',
      workplaceCareSummary: 'Predictable morning-only schedules, paid family leave, and employee-approved shift spotlights.',
      heroImageUrl: '/src/assets/images/spot_bakery_hero_1796590479902.jpg',
      vibeCounts: {
        greatMusic: 19,
        fastService: 31,
        cozyVibes: 52,
        friendlyStaff: 48,
      },
      tier: 'growth',
      isDemo: true,
    },
    staff: [
      {
        id: 'demo-elena',
        businessId: 'flour-and-stone',
        firstName: 'Elena',
        role: 'Head Baker',
        askMeAbout: 'Keeping a sourdough starter alive & stone-milled grains',
        tipUrl: 'https://venmo.com',
        onShift: true,
        consentApproved: true,
        optedOut: false,
        kudosCount: 34,
      },
      {
        id: 'demo-toby',
        businessId: 'flour-and-stone',
        firstName: 'Toby',
        role: 'Counter Host',
        askMeAbout: 'Which loaves slice best for grilled cheese & weekend pre-orders',
        tipUrl: '',
        onShift: true,
        consentApproved: true,
        optedOut: false,
        kudosCount: 22,
      },
    ],
    jobs: [
      {
        id: 'demo-counter-host',
        businessId: 'flour-and-stone',
        title: 'Weekend Counter & Espresso Host',
        payRange: '$20 – $24/hr + pooled tips',
        schedule: 'Fri–Sun · 6:45am – 2:30pm',
        description: 'Wrap warm loaves, pull morning cappuccinos, and keep the pastry case looking crisp during weekend rush.',
        isActive: true,
      },
    ],
    reviews: [
      {
        id: 'demo-rev-fs-1',
        businessId: 'flour-and-stone',
        authorName: 'Nora K.',
        rating: 5,
        comment: 'Timed my walk for the 11:30am croissant batch—still flaky and warm when I got to the corner.',
        vibeTags: ['Cozy Vibes', 'Friendly Staff'],
        verifiedOnSite: true,
        isApproved: true,
        createdAt: new Date(Date.now() - 1000 * 60 * 52),
      },
    ],
  },
  {
    business: {
      id: 'spin-and-story',
      ownerId: 'demo-owner',
      name: 'The Spin & Story',
      category: 'Bookstore & Cafe',
      tagline: 'Independent neighborhood bookshop, curated jazz vinyl, and afternoon matcha bar.',
      address: '214 Linden Row · Arts District',
      hours: 'Daily 9:00am–8:00pm',
      isOpen: true,
      isPublished: true,
      waitTime: 'No Wait',
      wifiName: 'SpinAndStory_Read',
      wifiPassword: 'vinylchapters',
      dailySpecialTitle: 'Ceremonial Uji Matcha & Yuzu Tonic',
      dailySpecialDescription: 'Hand-whisked ceremonial matcha layered over sparkling cold-pressed yuzu—available while listening to today’s Bill Evans pressing.',
      workplaceCareSummary: '40% staff book & vinyl discount, ergonomic shifts, and voluntary team appreciation links.',
      heroImageUrl: '/src/assets/images/spot_bookstore_hero_1796590479650.jpg',
      vibeCounts: {
        greatMusic: 73,
        fastService: 27,
        cozyVibes: 81,
        friendlyStaff: 44,
      },
      tier: 'pro',
      isDemo: true,
    },
    staff: [
      {
        id: 'demo-devon',
        businessId: 'spin-and-story',
        firstName: 'Devon',
        role: 'Vinyl Curator & Bookseller',
        askMeAbout: 'Japanese jazz pressings & translated fiction picks',
        tipUrl: 'https://venmo.com',
        onShift: true,
        consentApproved: true,
        optedOut: false,
        kudosCount: 41,
      },
      {
        id: 'demo-priya',
        businessId: 'spin-and-story',
        firstName: 'Priya',
        role: 'Cafe & Events Lead',
        askMeAbout: 'Thursday evening author readings & custom matcha flights',
        tipUrl: 'https://cash.app',
        onShift: true,
        consentApproved: true,
        optedOut: false,
        kudosCount: 25,
      },
    ],
    jobs: [
      {
        id: 'demo-bookseller',
        businessId: 'spin-and-story',
        title: 'Evening Bookseller & Barista',
        payRange: '$19 – $22/hr + staff discount',
        schedule: 'Thu–Mon · 1:00pm – 8:30pm',
        description: 'Recommend fiction & essays, queue up turntable sets, and prepare afternoon espresso and tea drinks.',
        isActive: true,
      },
    ],
    reviews: [
      {
        id: 'demo-rev-ss-1',
        businessId: 'spin-and-story',
        authorName: 'Samir P.',
        rating: 5,
        comment: 'Best quiet corner in the city. Devon recommended a novel I finished in two days.',
        vibeTags: ['Great Music', 'Cozy Vibes', 'Friendly Staff'],
        verifiedOnSite: true,
        isApproved: true,
        createdAt: new Date(Date.now() - 1000 * 60 * 95),
      },
    ],
  },
];

export const DEMO_STORE_MAP: Record<string, DemoStoreBundle> = Object.fromEntries(
  DEMO_STORES.map((bundle) => [bundle.business.id, bundle])
);

const seededThisSession = new Set<string>();

/**
 * Lazily ensures a demo business and its initial staff/jobs/reviews exist in Firestore
 * right before a visitor writes a live review, vibe reaction, kudos, or application.
 */
export async function ensureDemoBusinessInFirestore(businessId: string): Promise<void> {
  if (seededThisSession.has(businessId)) return;
  const bundle = DEMO_STORE_MAP[businessId];
  if (!bundle) return;

  const bizRef = doc(db, 'businesses', businessId);
  try {
    const snap = await getDoc(bizRef);
    if (!snap.exists()) {
      await setDoc(bizRef, {
        ...bundle.business,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const batch = writeBatch(db);
      for (const s of bundle.staff) {
        batch.set(doc(db, 'businesses', businessId, 'staff', s.id), {
          ...s,
          createdAt: serverTimestamp(),
        });
      }
      for (const j of bundle.jobs) {
        batch.set(doc(db, 'businesses', businessId, 'jobs', j.id), {
          ...j,
          createdAt: serverTimestamp(),
        });
      }
      for (const r of bundle.reviews) {
        batch.set(doc(db, 'businesses', businessId, 'reviews', r.id), {
          ...r,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    seededThisSession.add(businessId);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${businessId}`);
  }
}
