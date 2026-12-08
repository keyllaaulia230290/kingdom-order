-- AJRAGAMING catalog and manual-order pricing corrections. Additive and reversible by restoring prior row values.
UPDATE public.product_catalog
SET name = 'SEWA 30 AKUN BOT BANYAK FITUR',
    description = '30 akun bot; Rp250.000 per bulan; mendukung KD 1–2012; maksimal dua migrasi per bulan.',
    price_label = 'Rp250.000 / bulan',
    checkout_type = 'bot-help',
    is_active = true,
    is_coming_soon = false,
    updated_at = now()
WHERE slug = 'bot-help';

UPDATE public.product_catalog
SET name = 'FULL PRISON — 30 HERO',
    description = 'Paket tetap 30 Hero seharga Rp45.000. Pemesanan diproses bersama admin.',
    price_label = 'Rp45.000 / 30 Hero',
    checkout_type = 'prison-manual',
    is_active = true,
    is_coming_soon = false,
    updated_at = now()
WHERE slug = 'full-prison-manual';

UPDATE public.product_catalog
SET is_active = false, updated_at = now()
WHERE slug = 'gb-kills-auto';

UPDATE public.product_catalog
SET name = 'GB KILLS',
    description = 'Paket 1B dan 10B Kills. Setelah pembayaran, koordinasi Kingdom dan proses dilakukan bersama admin.',
    price_label = '1B Rp40.000 · 10B Rp350.000',
    checkout_type = 'kills-manual',
    is_active = true,
    is_coming_soon = false,
    updated_at = now()
WHERE slug = 'gb-kills-manual';
