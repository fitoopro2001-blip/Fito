import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Input, InputNumber, Card, Tag, Spin, message, Empty, Result, Select } from 'antd';
import { ArrowLeftOutlined, PlusOutlined, CloseOutlined, PauseCircleOutlined, PlayCircleOutlined } from '@ant-design/icons';
import ConfirmDeleteButton from '../../components/molecules/ConfirmDeleteButton';
import { CONSULTATION_GOALS } from '../../constants/consultationGoals';
import { ROUTES } from '../../constants/routes';
import {
    fetchConsultationPlans,
    createConsultationPlan,
    updateConsultationPlan,
    deleteConsultationPlan,
} from '../../api/adminConsultationPlans.api';

const apiError = (err, fallback) => err?.response?.data?.message || fallback;

// One column per currency. Price and discount are both entered manually per
// currency — never derived from one another or via exchange rate. Mirrors
// backend/src/utils/serializers.js#toPublicConsultationPlan.
const CURRENCY_FIELDS = [
    { code: 'PKR', prefix: 'Rs.', priceKey: 'price', discountKey: 'discountPercent' },
    { code: 'SAR', prefix: 'SAR', priceKey: 'priceSAR', discountKey: 'discountPercentSAR' },
    { code: 'USD', prefix: 'USD', priceKey: 'priceUSD', discountKey: 'discountPercentUSD' },
];

const CONSULTANTS = [
    { value: 'umar', label: 'Dietitian Umar' },
    { value: 'team', label: 'FITOO Team' },
];

const emptyConsultantPricing = () => ({
    umar: { price: 0, priceSAR: 0, priceUSD: 0, discountPercent: 0, discountPercentSAR: 0, discountPercentUSD: 0 },
    team: { price: 0, priceSAR: 0, priceUSD: 0, discountPercent: 0, discountPercentSAR: 0, discountPercentUSD: 0 },
});

const emptyPlan = () => ({
    key: `new-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    isNew: true,
    label: '',
    durationUnit: 'days',
    durationValue: 14,
    price: 0,
    priceSAR: 0,
    priceUSD: 0,
    discountPercent: 0,
    discountPercentSAR: 0,
    discountPercentUSD: 0,
    consultantPricing: emptyConsultantPricing(),
    pricingConsultant: 'umar',
    features: [''],
    isPaused: false,
});

const normalizePlan = (plan) => {
    const legacyPricing = Object.fromEntries(
        CURRENCY_FIELDS.flatMap(({ priceKey, discountKey }) => [
            [priceKey, plan[priceKey] ?? 0],
            [discountKey, plan[discountKey] ?? 0],
        ])
    );
    return {
        ...plan,
        consultantPricing: Object.fromEntries(
            CONSULTANTS.map(({ value }) => [
                value,
                { ...legacyPricing, ...plan.consultantPricing?.[value] },
            ])
        ),
        pricingConsultant: 'umar',
        durationUnit: plan.durationDays !== undefined ? 'days' : 'months',
        durationValue: plan.durationDays ?? plan.durationMonths ?? 1,
    };
};

// Matches computeDiscountedPrice on the backend (rounded to 2 decimals).
const discountedPrice = (price, discountPercent) => {
    const base = price || 0;
    return discountPercent > 0 ? Math.round(base * (1 - discountPercent / 100) * 100) / 100 : base;
};

export default function ConsultationPlanPricingPage() {
    const navigate = useNavigate();
    const { goalId } = useParams();
    const goal = CONSULTATION_GOALS.find((g) => g.id === goalId);

    const [plans, setPlans] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!goal) return undefined;

        let cancelled = false;
        setLoading(true);
        fetchConsultationPlans(goal.id)
            .then((data) => {
                if (!cancelled) setPlans(data.map((p) => ({ ...normalizePlan(p), key: p.id })));
            })
            .catch((err) => {
                if (!cancelled) message.error(apiError(err, 'Failed to load plan pricing'));
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [goal]);

    if (!goal) {
        return (
            <Result
                status="404"
                title="Unknown goal"
                subTitle="This consultation category doesn't exist."
                extra={
                    <Button type="primary" onClick={() => navigate(ROUTES.CONSULTATIONS)}>
                        Back to Consultations
                    </Button>
                }
            />
        );
    }

    const updatePlan = (key, patch) => {
        setPlans((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));
    };

    const updateConsultantPricing = (key, consultantId, patch) => {
        setPlans((prev) =>
            prev.map((plan) => {
                if (plan.key !== key) return plan;
                return {
                    ...plan,
                    ...(consultantId === 'umar' ? patch : {}),
                    consultantPricing: {
                        ...plan.consultantPricing,
                        [consultantId]: { ...plan.consultantPricing[consultantId], ...patch },
                    },
                };
            })
        );
    };

    const updateFeature = (key, index, value) => {
        setPlans((prev) =>
            prev.map((p) =>
                p.key === key ? { ...p, features: p.features.map((f, i) => (i === index ? value : f)) } : p
            )
        );
    };

    const addFeature = (key) => {
        setPlans((prev) =>
            prev.map((p) => (p.key === key ? { ...p, features: [...p.features, ''] } : p))
        );
    };

    const removeFeature = (key, index) => {
        setPlans((prev) =>
            prev.map((p) => (p.key === key ? { ...p, features: p.features.filter((_, i) => i !== index) } : p))
        );
    };

    const addProgram = () => setPlans((prev) => [...prev, emptyPlan()]);

    const togglePause = async (plan) => {
        const isPaused = !plan.isPaused;
        if (plan.isNew) {
            updatePlan(plan.key, { isPaused });
            return;
        }
        try {
            await updateConsultationPlan(plan.id, { isPaused });
            updatePlan(plan.key, { isPaused });
            message.success(isPaused ? 'Program paused' : 'Program resumed');
        } catch (err) {
            message.error(apiError(err, 'Failed to update program status'));
        }
    };

    const removePlan = async (plan) => {
        if (plan.isNew) {
            setPlans((prev) => prev.filter((p) => p.key !== plan.key));
            return;
        }
        try {
            await deleteConsultationPlan(plan.id);
            setPlans((prev) => prev.filter((p) => p.key !== plan.key));
            message.success('Program removed');
        } catch (err) {
            message.error(apiError(err, 'Failed to remove program'));
        }
    };

    const validate = () => {
        for (const p of plans) {
            if (!p.label.trim()) return 'Every program needs a name';
            if (!Number.isInteger(p.durationValue) || p.durationValue < 1) {
                return 'Duration must be a whole number of at least 1';
            }
            for (const { value: consultantId, label } of CONSULTANTS) {
                const pricing = p.consultantPricing[consultantId];
                for (const { code, priceKey, discountKey } of CURRENCY_FIELDS) {
                    const price = pricing[priceKey];
                    if (price === null || price === undefined || price < 0)
                        return `${label} ${code} price must be a non-negative number`;
                    const pct = pricing[discountKey];
                    if (pct === null || pct === undefined || pct < 0 || pct > 100)
                        return `${label} ${code} discount must be between 0 and 100`;
                }
            }
        }
        return null;
    };

    const handleSaveAll = async () => {
        const error = validate();
        if (error) {
            message.error(error);
            return;
        }

        const cleaned = plans.map((p) => ({ ...p, features: p.features.map((f) => f.trim()).filter(Boolean) }));

        setSaving(true);
        try {
            const saved = await Promise.all(
                cleaned.map((p) => {
                    const payload = {
                        label: p.label.trim(),
                        ...(p.durationUnit === 'days'
                            ? { durationDays: p.durationValue }
                            : { durationMonths: p.durationValue }),
                        price: p.price,
                        priceSAR: p.priceSAR ?? 0,
                        priceUSD: p.priceUSD ?? 0,
                        discountPercent: p.discountPercent ?? 0,
                        discountPercentSAR: p.discountPercentSAR ?? 0,
                        discountPercentUSD: p.discountPercentUSD ?? 0,
                        // Send only the editable fields — the server response also
                        // carries read-only discountedPrice* values, which the
                        // backend rejects as unknown keys.
                        consultantPricing: Object.fromEntries(
                            CONSULTANTS.map(({ value }) => [
                                value,
                                Object.fromEntries(
                                    CURRENCY_FIELDS.flatMap(({ priceKey, discountKey }) => [
                                        [priceKey, p.consultantPricing[value]?.[priceKey] ?? 0],
                                        [discountKey, p.consultantPricing[value]?.[discountKey] ?? 0],
                                    ])
                                ),
                            ])
                        ),
                        features: p.features,
                        isPaused: p.isPaused ?? false,
                    };
                    return p.isNew ? createConsultationPlan(goal.id, payload) : updateConsultationPlan(p.id, payload);
                })
            );
            setPlans(saved.map((p) => ({ ...normalizePlan(p), key: p.id })));
            message.success('Pricing saved');
        } catch (err) {
            message.error(apiError(err, 'Failed to save pricing'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div>
            <div className="flex items-center gap-3 mb-1">
                <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate(ROUTES.CONSULTATIONS)} />
                <div>
                    <h1 className="text-2xl font-semibold text-gray-900 m-0">
                        {goal.icon} {goal.title} — Pricing
                    </h1>
                    <p className="text-sm text-gray-500 mt-1 mb-0">
                        Manage the programs offered for this goal — pricing, discounts and what's included.
                    </p>
                </div>
            </div>

            <div className="flex justify-end gap-2 my-4">
                <Button icon={<PlusOutlined />} onClick={addProgram}>
                    Add Program
                </Button>
                <Button type="primary" loading={saving} onClick={handleSaveAll}>
                    Save Changes
                </Button>
            </div>

            <Spin spinning={loading}>
                {plans.length === 0 && !loading ? (
                    <Empty description="No programs yet — add one to get started" />
                ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {plans.map((plan) => (
                            <Card
                                key={plan.key}
                                title={
                                    <div className="flex items-center gap-2">
                                        <Input
                                            value={plan.label}
                                            onChange={(e) => updatePlan(plan.key, { label: e.target.value })}
                                            placeholder="Program name, e.g. Basic"
                                            variant="borderless"
                                            className="!px-0 font-semibold"
                                        />
                                        {plan.isPaused && <Tag color="orange">Paused</Tag>}
                                    </div>
                                }
                                extra={
                                    <div className="flex items-center gap-1">
                                        <Button
                                            type="text"
                                            icon={plan.isPaused ? <PlayCircleOutlined /> : <PauseCircleOutlined />}
                                            onClick={() => togglePause(plan)}
                                            title={plan.isPaused ? 'Resume program' : 'Pause program'}
                                        >
                                            {plan.isPaused ? 'Resume' : 'Pause'}
                                        </Button>
                                        <ConfirmDeleteButton title="Remove this program?" onConfirm={() => removePlan(plan)} />
                                    </div>
                                }
                            >
                                {plan.isPaused && (
                                    <div className="text-xs text-orange-600 bg-orange-50 border border-orange-200 rounded px-2 py-1 mb-3">
                                        Paused — shown as &quot;Coming Soon&quot; and blurred on the app; customers can&apos;t select or buy it.
                                    </div>
                                )}
                                <div className="mb-3">
                                    <div className="text-xs text-gray-500 mb-1">Duration</div>
                                    <div className="flex gap-2">
                                        <InputNumber
                                            min={1}
                                            precision={0}
                                            value={plan.durationValue}
                                            onChange={(v) => updatePlan(plan.key, { durationValue: v })}
                                            className="w-full sm:w-1/2"
                                        />
                                        <Select
                                            value={plan.durationUnit}
                                            onChange={(durationUnit) => updatePlan(plan.key, { durationUnit })}
                                            options={[
                                                { value: 'days', label: 'Days' },
                                                { value: 'months', label: 'Months' },
                                            ]}
                                            className="w-32"
                                        />
                                    </div>
                                </div>

                                <div className="text-xs text-gray-500 mb-2">
                                    Consultant-specific pricing &amp; discounts — entered manually per currency
                                </div>
                                <div className="mb-3">
                                    <div className="text-xs text-gray-500 mb-1">Pricing for consultant</div>
                                    <Select
                                        value={plan.pricingConsultant}
                                        onChange={(pricingConsultant) => updatePlan(plan.key, { pricingConsultant })}
                                        options={CONSULTANTS}
                                        className="w-full sm:w-1/2"
                                    />
                                </div>
                                <div className="grid grid-cols-3 gap-3 mb-4">
                                    {CURRENCY_FIELDS.map(({ code, prefix, priceKey, discountKey }) => {
                                        const pricing = plan.consultantPricing[plan.pricingConsultant];
                                        const price = pricing[priceKey] ?? 0;
                                        const pct = pricing[discountKey] ?? 0;
                                        const final = discountedPrice(price, pct);
                                        return (
                                            <div key={code} className="rounded-lg border border-gray-100 bg-gray-50 p-2">
                                                <div className="text-xs font-semibold text-gray-600 mb-2">{code}</div>
                                                <div className="text-xs text-gray-500 mb-1">Price</div>
                                                <InputNumber
                                                    min={0}
                                                    value={price}
                                                    onChange={(v) => updateConsultantPricing(plan.key, plan.pricingConsultant, { [priceKey]: v ?? 0 })}
                                                    className="w-full"
                                                />
                                                <div className="text-xs text-gray-500 mt-2 mb-1">Discount (%)</div>
                                                <InputNumber
                                                    min={0}
                                                    max={100}
                                                    value={pct}
                                                    onChange={(v) => updateConsultantPricing(plan.key, plan.pricingConsultant, { [discountKey]: v ?? 0 })}
                                                    className="w-full"
                                                />
                                                <div className="text-xs text-gray-500 mt-2">
                                                    Final:{' '}
                                                    <span className="font-semibold text-gray-800">
                                                        {prefix} {final.toLocaleString('en-US')}
                                                    </span>
                                                    {pct > 0 && (
                                                        <span className="text-green-600 font-medium ml-1">({pct}% off)</span>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                <div className="text-xs text-gray-500 mb-2">What's included</div>
                                {plan.features.map((feature, fi) => (
                                    <div key={fi} className="flex items-center gap-2 mb-2">
                                        <Input
                                            value={feature}
                                            onChange={(e) => updateFeature(plan.key, fi, e.target.value)}
                                            placeholder={`Point ${fi + 1}`}
                                        />
                                        <Button
                                            type="text"
                                            danger
                                            size="small"
                                            icon={<CloseOutlined />}
                                            onClick={() => removeFeature(plan.key, fi)}
                                        />
                                    </div>
                                ))}
                                <Button type="dashed" size="small" icon={<PlusOutlined />} onClick={() => addFeature(plan.key)}>
                                    Add point
                                </Button>
                            </Card>
                        ))}
                    </div>
                )}
            </Spin>
        </div>
    );
}
