// Picks a consultation plan's price for the visitor's currency. Mirrors the
// backend's resolveConsultationPrice() (backend/src/controllers/consultations.controller.js)
// so what's shown before checkout matches what's actually charged.
//
// Each currency carries its own discount percent, so `discountPercent` on the
// returned object is the one that applies to the resolved currency — read it
// instead of `plan.discountPercent` (which is PKR-only).
//
// Falls back to PKR when the resolved currency isn't PKR but an admin hasn't
// entered that currency's price yet (still 0/undefined) — this is a "not yet
// configured" safety net, never an exchange-rate conversion.
export function resolvePlanPrice(plan, currency, consultantId = plan.consultantId ?? 'umar') {
  const pricing = plan.consultantPricing?.[consultantId] ?? plan;
  if (currency === 'SAR' && pricing.priceSAR > 0) {
    return {
      currency: 'SAR',
      price: pricing.priceSAR,
      discountedPrice: pricing.discountedPriceSAR ?? pricing.priceSAR,
      discountPercent: pricing.discountPercentSAR ?? 0,
    };
  }
  if (currency === 'USD' && pricing.priceUSD > 0) {
    return {
      currency: 'USD',
      price: pricing.priceUSD,
      discountedPrice: pricing.discountedPriceUSD ?? pricing.priceUSD,
      discountPercent: pricing.discountPercentUSD ?? 0,
    };
  }
  return {
    currency: 'PKR',
    price: pricing.price,
    discountedPrice: pricing.discountedPrice ?? pricing.price,
    discountPercent: pricing.discountPercent ?? 0,
  };
}
