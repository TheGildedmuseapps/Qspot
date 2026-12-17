import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import Stripe from 'stripe';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Load Firebase web config to verify Firebase ID tokens via Identity Toolkit
const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = fs.existsSync(firebaseConfigPath)
  ? JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8'))
  : { apiKey: '' };

const stripeSecretKey = process.env.STRIPE_SECRET_KEY?.trim() || '';
const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim() || '';
const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;

const SANDBOX_HMAC_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

type PlanTier = 'starter' | 'growth' | 'pro';

const PLAN_CATALOG: Record<
  PlanTier,
  { name: string; unitAmount: number; envPriceId?: string; description: string }
> = {
  starter: {
    name: 'Qspot Starter Spot',
    unitAmount: 1900,
    envPriceId: process.env.STRIPE_PRICE_STARTER?.trim(),
    description: 'Custom Qspot QR code, storefront details, live wait times, daily specials, and verified reviews.',
  },
  growth: {
    name: 'Qspot Growth Spot',
    unitAmount: 4900,
    envPriceId: process.env.STRIPE_PRICE_GROWTH?.trim(),
    description: 'Live Who\'s Working staff roster (up to 15), Kudos/tip links, and up to 3 active job listings.',
  },
  pro: {
    name: 'Qspot Multi-Spot Pro',
    unitAmount: 9900,
    envPriceId: process.env.STRIPE_PRICE_PRO?.trim(),
    description: 'Unlimited staff, unlimited job openings, and multi-location support.',
  },
};

function isPlanTier(value: unknown): value is PlanTier {
  return value === 'starter' || value === 'growth' || value === 'pro';
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseBearerToken(authHeader: string | undefined): Promise<VerifiedFirebaseUser | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || !firebaseConfig.apiKey) return null;

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId) return null;
    return {
      uid: user.localId,
      email: user.email || '',
      emailVerified: Boolean(user.emailVerified),
    };
  } catch {
    return null;
  }
}

function signSandboxToken(payload: { sessionId: string; uid: string; tier: PlanTier; issuedAt: number }): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SANDBOX_HMAC_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySandboxToken(
  token: string
): { sessionId: string; uid: string; tier: PlanTier; issuedAt: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SANDBOX_HMAC_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
      sessionId: string;
      uid: string;
      tier: PlanTier;
      issuedAt: number;
    };
    if (!parsed.sessionId || !parsed.uid || !isPlanTier(parsed.tier)) return null;
    // Token valid for 1 hour
    if (Date.now() - parsed.issuedAt > 60 * 60 * 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}

function resolveOrigin(req: express.Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0] || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0] || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Stripe Webhook must receive raw Buffer before express.json()
  app.post('/api/stripe/webhook', express.raw({ type: 'application/json' }), (req, res) => {
    if (!stripe || !stripeWebhookSecret) {
      return res.status(200).json({ received: true, mode: 'unconfigured' });
    }
    const sig = req.headers['stripe-signature'];
    if (typeof sig !== 'string') {
      return res.status(400).json({ error: 'Missing Stripe signature header' });
    }
    try {
      const event = stripe.webhooks.constructEvent(req.body, sig, stripeWebhookSecret);
      // Event verified cleanly; client session verification syncs subscription to Firestore
      return res.status(200).json({ received: true, type: event.type });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Webhook signature verification failed';
      return res.status(400).json({ error: message });
    }
  });

  app.use(express.json({ limit: '64kb' }));

  app.get('/api/stripe/config', (_req, res) => {
    res.json({
      configured: Boolean(stripe),
      mode: stripe ? 'stripe' : 'sandbox',
    });
  });

  app.post('/api/stripe/create-checkout-session', async (req, res) => {
    const verifiedUser = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!verifiedUser) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const { tier } = req.body as { tier?: unknown };
    if (!isPlanTier(tier)) {
      return res.status(400).json({ error: 'Invalid subscription tier selected' });
    }

    const plan = PLAN_CATALOG[tier];
    const origin = resolveOrigin(req);

    if (!stripe) {
      const sessionId = `sb_${crypto.randomBytes(12).toString('hex')}`;
      const token = signSandboxToken({
        sessionId,
        uid: verifiedUser.uid,
        tier,
        issuedAt: Date.now(),
      });
      return res.json({
        mode: 'sandbox',
        sessionId,
        checkoutUrl: `${origin}/claim?checkout=success&tier=${tier}&sandbox_token=${encodeURIComponent(token)}`,
      });
    }

    try {
      const lineItem: Stripe.Checkout.SessionCreateParams.LineItem = plan.envPriceId
        ? { price: plan.envPriceId, quantity: 1 }
        : {
            price_data: {
              currency: 'usd',
              product_data: {
                name: plan.name,
                description: plan.description,
              },
              unit_amount: plan.unitAmount,
              recurring: { interval: 'month' },
            },
            quantity: 1,
          };

      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        client_reference_id: verifiedUser.uid,
        customer_email: verifiedUser.email || undefined,
        line_items: [lineItem],
        metadata: {
          uid: verifiedUser.uid,
          tier,
        },
        subscription_data: {
          metadata: {
            uid: verifiedUser.uid,
            tier,
          },
        },
        success_url: `${origin}/claim?checkout=success&tier=${tier}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/claim?checkout=canceled&tier=${tier}`,
      });

      return res.json({
        mode: 'stripe',
        sessionId: session.id,
        checkoutUrl: session.url,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to create Stripe Checkout session';
      return res.status(500).json({ error: message });
    }
  });

  app.get('/api/stripe/verify-session', async (req, res) => {
    const verifiedUser = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!verifiedUser) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const sandboxToken = typeof req.query.sandbox_token === 'string' ? req.query.sandbox_token : '';
    if (sandboxToken) {
      const parsed = verifySandboxToken(sandboxToken);
      if (!parsed || parsed.uid !== verifiedUser.uid) {
        return res.status(403).json({ error: 'Invalid or expired checkout verification token' });
      }
      return res.json({
        verified: true,
        mode: 'sandbox',
        tier: parsed.tier,
        status: 'active',
        stripeCustomerId: `cus_sandbox_${verifiedUser.uid.slice(0, 10)}`,
        stripeSubscriptionId: `sub_sandbox_${parsed.sessionId.slice(3, 15)}`,
      });
    }

    const sessionId = typeof req.query.session_id === 'string' ? req.query.session_id.trim() : '';
    if (!sessionId || !stripe) {
      return res.status(400).json({ error: 'Missing checkout session identifier' });
    }

    try {
      const session = await stripe.checkout.sessions.retrieve(sessionId, {
        expand: ['subscription'],
      });
      if (session.client_reference_id !== verifiedUser.uid && session.metadata?.uid !== verifiedUser.uid) {
        return res.status(403).json({ error: 'Session does not belong to authenticated owner' });
      }

      const isComplete = session.status === 'complete' || session.payment_status === 'paid';
      const tier = isPlanTier(session.metadata?.tier) ? session.metadata.tier : 'starter';
      const subId =
        typeof session.subscription === 'string'
          ? session.subscription
          : session.subscription?.id || '';
      const custId =
        typeof session.customer === 'string'
          ? session.customer
          : session.customer?.id || '';

      return res.json({
        verified: isComplete,
        mode: 'stripe',
        tier,
        status: isComplete ? 'active' : 'inactive',
        stripeCustomerId: custId,
        stripeSubscriptionId: subId,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to verify Stripe Checkout session';
      return res.status(500).json({ error: message });
    }
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Qspot server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
