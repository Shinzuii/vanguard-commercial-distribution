-- Seed phase 2 — suppliers, products, customers. Idempotent (ON CONFLICT DO NOTHING).
select set_config('app.skip_audit', 'on', false);   -- bulk seed rows are not user actions; reset at the end of the file

insert into public.system_settings (key, value, description, is_public)
values ('seed.anchor_date', to_jsonb(current_date::text), 'Reference date the seeded history is generated against', false)
on conflict (key) do nothing;

-- ───────────── suppliers (40) ─────────────
insert into public.suppliers (id, supplier_code, name, contact_name, contact_email, phone, country, city, status, lead_time_days, created_at)
select private.seed_uuid('supplier:' || i),
       'SUP-' || lpad(i::text, 4, '0'),
       (array['Apex','Meridian','Cobalt','Evergreen','Pinnacle','Sterling','Horizon','Ironwood','Lumen','Atlas',
              'Vertex','Crestline','Redwood','Bluewater','Summit','Keystone','Orchard','Northgate','Granite','Beacon'])
         [1 + (i - 1) % 20] || ' ' ||
       (array['Manufacturing','Wholesale Supply','Industrial Goods'])[1 + (i - 1) / 20 % 3],
       f.first || ' ' || l.last,
       lower(f.first || '.' || l.last) || '@' ||
         lower(regexp_replace((array['Apex','Meridian','Cobalt','Evergreen','Pinnacle','Sterling','Horizon','Ironwood','Lumen','Atlas',
              'Vertex','Crestline','Redwood','Bluewater','Summit','Keystone','Orchard','Northgate','Granite','Beacon'])[1 + (i - 1) % 20] ||
              (array['mfg','wholesale','industrial'])[1 + (i - 1) / 20 % 3], '[^A-Za-z0-9]', '', 'g')) || '.example.com',
       '+1-555-' || lpad((1000 + floor(private.seed_rand('sph:' || i) * 8999))::int::text, 4, '0'),
       loc.country, loc.city,
       (case when i in (13, 27) then 'on_hold' when i in (38, 39) then 'inactive' else 'active' end)::public.supplier_status,
       3 + floor(private.seed_rand('lt:' || i) * 25)::int,
       private.seed_anchor() - (560 + floor(private.seed_rand('sc:' || i) * 400)::int)
  from generate_series(1, 40) i
  cross join lateral (select private.seed_pick('sf:' || i, array['Maria','James','Wei','Priya','Carlos','Anna','Hiro','Fatima','Lucas','Sofia','Omar','Elena'])  as first) f
  cross join lateral (select private.seed_pick('sl:' || i, array['Santos','Miller','Chen','Patel','Garcia','Novak','Tanaka','Haddad','Silva','Rossi','Okafor','Larsen']) as last) l
  cross join lateral (
    select v.country, v.city from (values
      (1,'United States','Chicago'),(2,'United States','Dallas'),(3,'Germany','Hamburg'),(4,'China','Shenzhen'),(5,'Vietnam','Ho Chi Minh City'),
      (6,'Mexico','Monterrey'),(7,'Netherlands','Rotterdam'),(8,'India','Pune'),(9,'Japan','Osaka'),(10,'Brazil','Sao Paulo')
    ) as v(n, country, city) where v.n = 1 + floor(private.seed_rand('sloc:' || i) * 10)::int) loc
on conflict (supplier_code) do nothing;

-- ───────────── products (300: 10 categories x 30) ─────────────
insert into public.products (id, sku, name, category, supplier_id, unit_price, unit_cost, stock_quantity, reorder_level, is_active, created_at)
select private.seed_uuid('product:' || i),
       private.seed_sku(i),
       (c.nouns)[1 + ((1 + (i - 1) / 10) - 1) % 6] || ' ' ||
         (array['(Standard)','(Premium)','(Economy)','(Value Pack)','(Bulk)'])[1 + ((1 + (i - 1) / 10) - 1) / 6],
       c.name,
       private.seed_uuid('supplier:' || (1 + floor(private.seed_rand('psup:' || i) * 36)::int)),   -- first 36 suppliers are active
       pr.price,
       round((pr.price * (0.55 + 0.25 * private.seed_rand('pc:' || i)))::numeric, 2),
       0,
       5 * (2 + floor(private.seed_rand('rl:' || i) * 11)::int),
       true,
       private.seed_anchor() - 560
  from generate_series(1, 300) i
  cross join lateral (
    select v.name, v.lo, v.hi, v.nouns from (values
      (1,'Beverages',1.5,22,array['Sparkling Water','Orange Juice','Cold Brew Coffee','Green Tea','Energy Drink','Iced Tea']),
      (2,'Snacks & Confectionery',1,14,array['Potato Chips','Chocolate Bars','Granola Bars','Salted Peanuts','Fruit Gummies','Pretzel Twists']),
      (3,'Dairy & Frozen',3,38,array['Greek Yogurt','Cheddar Block','Frozen Pizza','Ice Cream Tub','Butter','Frozen Vegetables']),
      (4,'Household Supplies',3,55,array['Laundry Detergent','Dish Soap','Paper Towels','Trash Bags','All-Purpose Cleaner','Sponge Pack']),
      (5,'Personal Care',2,48,array['Shampoo','Body Wash','Toothpaste','Hand Soap','Deodorant','Face Wipes']),
      (6,'Office Supplies',2,110,array['Copy Paper','Ballpoint Pens','Stapler','Binder Clips','Desk Organizer','Label Maker Tape']),
      (7,'Packaging & Pallets',5,280,array['Stretch Wrap','Corrugated Box','Packing Tape','Wood Pallet','Bubble Mailer','Strapping Roll']),
      (8,'Health & Wellness',4,85,array['Vitamin C','First Aid Kit','Hand Sanitizer','Protein Powder','Face Masks','Digital Thermometer']),
      (9,'Electronics Accessories',8,400,array['USB-C Cable','Wireless Mouse','Laptop Stand','Power Bank','HDMI Adapter','Bluetooth Speaker']),
      (10,'Industrial Equipment',40,900,array['Cordless Drill','Safety Helmet','Pallet Jack','LED Work Light','Air Compressor','Tool Cabinet'])
    ) as v(idx, name, lo, hi, nouns) where v.idx = 1 + (i - 1) % 10) c
  cross join lateral (
    select least(c.hi, greatest(c.lo, round((c.lo * power(c.hi / c.lo, private.seed_rand('pp:' || i)))::numeric, 2))) as price) pr
on conflict (sku) do nothing;

-- ───────────── customers (600) ─────────────
insert into public.customers (id, customer_code, company_name, contact_name, contact_email, phone, region, country, city,
                              segment, credit_limit, is_active, created_at)
select private.seed_uuid('customer:' || i),
       'CUS-' || lpad(i::text, 5, '0'),
       (array['Northwind','Summit','Harbor','Crescent','Maple Leaf','Golden Gate','Bluebird','Redstone','Silverline','Oakridge',
              'Pioneer','Lakeside','Sunrise','Ironbridge','Greenfield','Skyline','Riverbend','Stonegate','Cedar Point','Westfield',
              'Evergreen','Brightwater','Falcon','Hillcrest','Marina','Orchid','Quarry','Sapphire','Trident','Union'])[1 + (i - 1) % 30] || ' ' ||
         (array['Trading Co.','Wholesale','Supply Group','Distribution','Retail Partners','Foods','Holdings','Logistics','Enterprises',
                'Stores','Mart','Industries','Brands','Market','Provisions','Depot','Traders'])[1 + ((i - 1) / 30) % 17] ||
         case when i > 510 then ' ' || loc.city else '' end,
       cf.first || ' ' || cl.last,
       lower(cf.first || '.' || cl.last) || '@' || lower(regexp_replace(
         (array['Northwind','Summit','Harbor','Crescent','Maple Leaf','Golden Gate','Bluebird','Redstone','Silverline','Oakridge',
              'Pioneer','Lakeside','Sunrise','Ironbridge','Greenfield','Skyline','Riverbend','Stonegate','Cedar Point','Westfield',
              'Evergreen','Brightwater','Falcon','Hillcrest','Marina','Orchid','Quarry','Sapphire','Trident','Union'])[1 + (i - 1) % 30] ||
         (array['trading','wholesale','supply','dist','retail','foods','holdings','logistics','enterprises','stores','mart',
                'industries','brands','market','provisions','depot','traders'])[1 + ((i - 1) / 30) % 17] || i, '[^A-Za-z0-9]', '', 'g')) || '.example.com',
       '+' || (case loc.region when 'Europe' then '44' when 'Asia Pacific' then '65' when 'Latin America' then '55'
                               when 'Middle East & Africa' then '971' else '1' end) || '-555-' ||
         lpad((1000 + floor(private.seed_rand('cph:' || i) * 8999))::int::text, 4, '0'),
       loc.region, loc.country, loc.city,
       private.seed_segment(i),
       (case private.seed_segment(i) when 'enterprise' then 250000 when 'mid_market' then 75000
                                      when 'small_business' then 20000 else 5000 end),
       true,
       private.seed_anchor() - (30 + floor(private.seed_rand('cc:' || i) * 530)::int)
  from generate_series(1, 600) i
  cross join lateral (select private.seed_pick('cf:' || i, array['Daniel','Grace','Miguel','Aisha','Tom','Yuki','Nadia','Ravi','Chloe','Marcus','Ingrid','Samuel','Leila','Pedro','Hannah','Kenji']) as first) cf
  cross join lateral (select private.seed_pick('cl:' || i, array['Reyes','Walker','Kim','Singh','Moreau','Becker','Ito','Mensah','Costa','Ford','Nilsen','Ahmed','Bauer','Lopez','Park','Duarte']) as last) cl
  cross join lateral (
    select v.region, v.country, v.city from (values
      (1,'North America East','United States','New York'),(2,'North America East','United States','Boston'),(3,'North America East','Canada','Toronto'),(4,'North America East','United States','Atlanta'),(5,'North America West','United States','Los Angeles'),(6,'North America West','United States','Seattle'),(7,'North America West','Canada','Vancouver'),(8,'North America West','United States','Denver'),(9,'Europe','Germany','Munich'),(10,'Europe','France','Lyon'),(11,'Europe','Netherlands','Amsterdam'),(12,'Europe','Spain','Valencia'),(13,'Europe','Italy','Milan'),(14,'Europe','United Kingdom','Manchester'),(15,'Asia Pacific','Singapore','Singapore'),(16,'Asia Pacific','Australia','Sydney'),(17,'Asia Pacific','Japan','Nagoya'),(18,'Asia Pacific','Philippines','Cebu'),(19,'Asia Pacific','India','Bengaluru'),(20,'Latin America','Brazil','Curitiba'),(21,'Latin America','Mexico','Guadalajara'),(22,'Latin America','Chile','Santiago'),(23,'Latin America','Colombia','Medellin'),(24,'Middle East & Africa','United Arab Emirates','Dubai'),(25,'Middle East & Africa','South Africa','Cape Town'),(26,'Middle East & Africa','Kenya','Nairobi'),(27,'Middle East & Africa','Saudi Arabia','Riyadh')
    ) as v(n, region, country, city) where v.n = 1 + floor(private.seed_rand('cloc:' || i) * 27)::int) loc
on conflict (customer_code) do nothing;

select set_config('app.skip_audit', 'off', false);
