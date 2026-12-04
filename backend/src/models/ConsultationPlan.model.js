import mongoose from 'mongoose';
import { CONSULTATION_GOALS } from '../constants/consultationGoals.js';

const consultantPriceSchema = new mongoose.Schema(
    {
        price: { type: Number, min: 0 },
        priceSAR: { type: Number, min: 0 },
        priceUSD: { type: Number, min: 0 },
        discountPercent: { type: Number, min: 0, max: 100 },
        discountPercentSAR: { type: Number, min: 0, max: 100 },
        discountPercentUSD: { type: Number, min: 0, max: 100 },
    },
    { _id: false }
);

const consultantPricingSchema = new mongoose.Schema(
    {
        umar: { type: consultantPriceSchema, default: undefined },
        team: { type: consultantPriceSchema, default: undefined },
    },
    { _id: false }
);

// A single admin-managed "program" offered under one goal — e.g. fat-loss's
// "Basic" plan. Admins can freely create/edit/delete any number of these per
// goal (see consultationPlans.controller.js); each goal starts out with the
// 3 defaults from consultationPlanDefaults.js, lazily created the first time
// that goal is read with zero plans, so no manual seeding is required.
const consultationPlanSchema = new mongoose.Schema(
    {
        goal: { type: String, enum: CONSULTATION_GOALS, required: true, index: true },
        // Admin-entered display name (e.g. "Basic", "Pro", "6-Week Reset") —
        // shown as-is on the app's plan selection screen.
        label: { type: String, required: true, trim: true },
        // Existing plans keep their month value; new plans can instead use
        // an exact day count without changing the meaning of older records.
        durationMonths: { type: Number, min: 1 },
        durationDays: { type: Number, min: 1 },
        // Admin-entered manually per currency — never derived via exchange
        // rate. `price` (PKR) is the original/required field; `priceSAR`/
        // `priceUSD` default to 0 until an admin fills them in (see
        // computeConsultationPrice in consultations.controller.js for the
        // fallback shown to visitors before that happens).
        price: { type: Number, required: true, min: 0 },
        priceSAR: { type: Number, default: 0, min: 0 },
        priceUSD: { type: Number, default: 0, min: 0 },
        // Percentage off the matching per-currency price, shown as a
        // struck-through original price on the app. Entered independently per
        // currency (never derived from one another) — `discountPercent`
        // applies to `price` (PKR), `discountPercentSAR` to `priceSAR`,
        // `discountPercentUSD` to `priceUSD`. 0 means no discount.
        discountPercent: { type: Number, default: 0, min: 0, max: 100 },
        discountPercentSAR: { type: Number, default: 0, min: 0, max: 100 },
        discountPercentUSD: { type: Number, default: 0, min: 0, max: 100 },
        // Optional per-consultant prices. Older plans without these values
        // continue using the original plan-level prices.
        consultantPricing: { type: consultantPricingSchema, default: undefined },
        // Short bullet points describing what's included — no images, per
        // product decision; the app already owns imagery at the goal level.
        features: [{ type: String, trim: true }],
        // Admin can pause a program without deleting it — the app shows it
        // blurred with a "Coming Soon" label and it can't be selected/bought.
        isPaused: { type: Boolean, default: false },
    },
    { timestamps: true }
);

export default mongoose.model('ConsultationPlan', consultationPlanSchema);
