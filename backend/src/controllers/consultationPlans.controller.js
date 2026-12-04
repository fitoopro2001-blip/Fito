import asyncHandler from '../utils/asyncHandler.js';
import ConsultationPlan from '../models/ConsultationPlan.model.js';
import { CONSULTATION_GOALS } from '../constants/consultationGoals.js';
import { CONSULTATION_PLAN_DEFAULTS } from '../constants/consultationPlanDefaults.js';
import { toPublicConsultationPlan } from '../utils/serializers.js';

// Seeds a goal's default programs the first time it's read with none —
// self-healing so nothing needs to be manually seeded. Once any plan exists
// for a goal (including ones an admin later deletes down to zero — an edge
// case we accept re-seeding on), this is a no-op.
const ensureGoalHasPlans = async (goal) => {
    const count = await ConsultationPlan.countDocuments({ goal });
    if (count > 0) return;
    const defaults = CONSULTATION_PLAN_DEFAULTS.filter((d) => d.goal === goal);
    if (defaults.length) await ConsultationPlan.insertMany(defaults);
};

const cleanFeatures = (features) =>
    Array.isArray(features)
        ? features.filter((f) => typeof f === 'string' && f.trim()).map((f) => f.trim())
        : [];

// Shared by create/update — `price` (PKR) uses its own required check since
// it's mandatory; SAR/USD are optional per-call (default to 0, meaning "not
// yet entered").
const isValidOptionalPrice = (value) => value === undefined || (typeof value === 'number' && value >= 0);

// Discount percents (one per currency) are optional per-call and always
// bounded 0–100 when present.
const isValidOptionalDiscount = (value) =>
    value === undefined || (typeof value === 'number' && value >= 0 && value <= 100);

const CONSULTANT_IDS = ['umar', 'team'];
const CONSULTANT_PRICE_FIELDS = [
    'price',
    'priceSAR',
    'priceUSD',
    'discountPercent',
    'discountPercentSAR',
    'discountPercentUSD',
];

const validateConsultantPricing = (consultantPricing) => {
    if (consultantPricing === undefined) return true;
    if (!consultantPricing || typeof consultantPricing !== 'object' || Array.isArray(consultantPricing)) return false;
    if (Object.keys(consultantPricing).some((id) => !CONSULTANT_IDS.includes(id))) return false;

    return Object.values(consultantPricing).every((pricing) =>
        pricing &&
        typeof pricing === 'object' &&
        !Array.isArray(pricing) &&
        Object.keys(pricing).every((field) => CONSULTANT_PRICE_FIELDS.includes(field)) &&
        CONSULTANT_PRICE_FIELDS.every((field) => {
            const value = pricing[field];
            if (value === undefined) return true;
            return field.startsWith('discountPercent')
                ? isValidOptionalDiscount(value)
                : isValidOptionalPrice(value);
        })
    );
};

// GET /api/consultation-plans and GET /api/admin/consultation-plans — same
// shape for both; the admin route additionally requires protectAdmin (see
// route). Optional ?goal= scopes to one goal (used by the admin pricing page).
export const listConsultationPlans = asyncHandler(async (req, res) => {
    const { goal } = req.query;
    const goalFilter = CONSULTATION_GOALS.includes(goal) ? goal : null;

    if (goalFilter) {
        await ensureGoalHasPlans(goalFilter);
    } else {
        await Promise.all(CONSULTATION_GOALS.map(ensureGoalHasPlans));
    }

    const plans = await ConsultationPlan.find(goalFilter ? { goal: goalFilter } : {}).sort({
        goal: 1,
        durationDays: 1,
        durationMonths: 1,
        createdAt: 1,
    });
    res.json({ plans: plans.map(toPublicConsultationPlan) });
});

// POST /api/admin/consultation-plans — creates a new program under a goal.
export const createConsultationPlan = asyncHandler(async (req, res) => {
    const { goal, label, durationMonths, durationDays, price, priceSAR, priceUSD, discountPercent, discountPercentSAR, discountPercentUSD, consultantPricing, features, isPaused } = req.body;

    if (!CONSULTATION_GOALS.includes(goal)) {
        res.status(400);
        throw new Error(`Goal must be one of: ${CONSULTATION_GOALS.join(', ')}`);
    }
    if (!label?.trim()) {
        res.status(400);
        throw new Error('Label is required');
    }
    const hasValidDuration = (value) => Number.isInteger(value) && value >= 1;
    if (
        (durationDays === undefined && !hasValidDuration(durationMonths)) ||
        (durationMonths === undefined && !hasValidDuration(durationDays)) ||
        (durationMonths !== undefined && durationDays !== undefined)
    ) {
        res.status(400);
        throw new Error('Provide either a whole-number duration in days or months');
    }
    if (typeof price !== 'number' || price < 0) {
        res.status(400);
        throw new Error('Price must be a non-negative number');
    }
    if (!isValidOptionalPrice(priceSAR)) {
        res.status(400);
        throw new Error('SAR price must be a non-negative number');
    }
    if (!isValidOptionalPrice(priceUSD)) {
        res.status(400);
        throw new Error('USD price must be a non-negative number');
    }
    if (![discountPercent, discountPercentSAR, discountPercentUSD].every(isValidOptionalDiscount)) {
        res.status(400);
        throw new Error('Discount percent must be between 0 and 100');
    }
    if (!validateConsultantPricing(consultantPricing)) {
        res.status(400);
        throw new Error('Consultant pricing contains an invalid price or discount');
    }

    const plan = await ConsultationPlan.create({
        goal,
        label: label.trim(),
        ...(durationDays !== undefined ? { durationDays } : { durationMonths }),
        price,
        priceSAR: priceSAR ?? 0,
        priceUSD: priceUSD ?? 0,
        discountPercent: discountPercent ?? 0,
        discountPercentSAR: discountPercentSAR ?? 0,
        discountPercentUSD: discountPercentUSD ?? 0,
        ...(consultantPricing !== undefined ? { consultantPricing } : {}),
        features: cleanFeatures(features),
        isPaused: isPaused ?? false,
    });

    res.status(201).json({ plan: toPublicConsultationPlan(plan) });
});

// PATCH /api/admin/consultation-plans/:id
export const updateConsultationPlan = asyncHandler(async (req, res) => {
    const { label, durationMonths, durationDays, price, priceSAR, priceUSD, discountPercent, discountPercentSAR, discountPercentUSD, consultantPricing, features, isPaused } = req.body;

    const plan = await ConsultationPlan.findById(req.params.id);
    if (!plan) {
        res.status(404);
        throw new Error('Consultation plan not found');
    }

    if (label !== undefined) {
        if (!label.trim()) {
            res.status(400);
            throw new Error('Label is required');
        }
        plan.label = label.trim();
    }
    if (durationMonths !== undefined || durationDays !== undefined) {
        const hasValidDuration = (value) => Number.isInteger(value) && value >= 1;
        if (
            (durationDays === undefined && !hasValidDuration(durationMonths)) ||
            (durationMonths === undefined && !hasValidDuration(durationDays)) ||
            (durationMonths !== undefined && durationDays !== undefined)
        ) {
            res.status(400);
            throw new Error('Provide either a whole-number duration in days or months');
        }
        if (durationDays !== undefined) {
            plan.durationDays = durationDays;
            plan.durationMonths = undefined;
        } else {
            plan.durationMonths = durationMonths;
            plan.durationDays = undefined;
        }
    }
    if (price !== undefined) {
        if (typeof price !== 'number' || price < 0) {
            res.status(400);
            throw new Error('Price must be a non-negative number');
        }
        plan.price = price;
    }
    if (priceSAR !== undefined) {
        if (typeof priceSAR !== 'number' || priceSAR < 0) {
            res.status(400);
            throw new Error('SAR price must be a non-negative number');
        }
        plan.priceSAR = priceSAR;
    }
    if (priceUSD !== undefined) {
        if (typeof priceUSD !== 'number' || priceUSD < 0) {
            res.status(400);
            throw new Error('USD price must be a non-negative number');
        }
        plan.priceUSD = priceUSD;
    }
    for (const [field, value] of [
        ['discountPercent', discountPercent],
        ['discountPercentSAR', discountPercentSAR],
        ['discountPercentUSD', discountPercentUSD],
    ]) {
        if (value === undefined) continue;
        if (!isValidOptionalDiscount(value)) {
            res.status(400);
            throw new Error('Discount percent must be between 0 and 100');
        }
        plan[field] = value;
    }
    if (features !== undefined) plan.features = cleanFeatures(features);
    if (isPaused !== undefined) plan.isPaused = Boolean(isPaused);
    if (consultantPricing !== undefined) {
        if (!validateConsultantPricing(consultantPricing)) {
            res.status(400);
            throw new Error('Consultant pricing contains an invalid price or discount');
        }
        plan.consultantPricing = consultantPricing;
    }

    await plan.save();
    res.json({ plan: toPublicConsultationPlan(plan) });
});

// DELETE /api/admin/consultation-plans/:id
export const deleteConsultationPlan = asyncHandler(async (req, res) => {
    const plan = await ConsultationPlan.findById(req.params.id);
    if (!plan) {
        res.status(404);
        throw new Error('Consultation plan not found');
    }

    await plan.deleteOne();
    res.json({ message: 'Consultation plan deleted' });
});
