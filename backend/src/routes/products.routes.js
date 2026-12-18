import express from 'express';
import { listProducts, getProduct } from '../controllers/products.controller.js';
import { restrictToPakistan } from '../middleware/countryAccess.middleware.js';

const router = express.Router();

// Read-only catalogue for the storefront's server-side metadata, JSON-LD and
// sitemap. Those requests come from the Next.js server (Vercel, outside
// Pakistan), and the geo-IP check below would 403 them — which is why shared
// product links previewed as "Product Not Found" on WhatsApp etc. Ordering is
// still blocked outside Pakistan by the order routes.
router.get('/seo', listProducts);
router.get('/seo/:id', getProduct);

// Public catalogue — no auth, browsing doesn't require an account. Physical
// products only ship within Pakistan (see countryAccess.middleware.js).
router.get('/', restrictToPakistan, listProducts);
router.get('/:id', restrictToPakistan, getProduct);

export default router;
