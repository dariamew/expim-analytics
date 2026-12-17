CREATE TABLE products (
  id INTEGER PRIMARY KEY, sku TEXT UNIQUE NOT NULL, name TEXT NOT NULL
) STRICT;
CREATE TABLE marketplaces (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL
) STRICT;
CREATE TABLE listings (
  id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products,
  marketplace_id INTEGER NOT NULL REFERENCES marketplaces, external_sku TEXT NOT NULL,
  UNIQUE (marketplace_id, external_sku)
) STRICT;
CREATE TABLE receipts (
  id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products,
  received_on TEXT NOT NULL, qty INTEGER NOT NULL CHECK(qty>0),
  unit_cost_kopecks INTEGER NOT NULL CHECK(unit_cost_kopecks>=0)
) STRICT;
CREATE TABLE sales (
  id INTEGER PRIMARY KEY, listing_id INTEGER NOT NULL REFERENCES listings,
  sold_on TEXT NOT NULL, qty INTEGER NOT NULL CHECK(qty>0),
  unit_price_kopecks INTEGER NOT NULL CHECK(unit_price_kopecks>=0)
) STRICT;
CREATE TABLE expenses (
  sale_id INTEGER NOT NULL REFERENCES sales,
  kind TEXT NOT NULL CHECK(kind IN ('commission','logistics','ads')),
  amount_kopecks INTEGER NOT NULL CHECK(amount_kopecks>=0),
  PRIMARY KEY(sale_id,kind)
) STRICT;
CREATE TABLE allocations (
  sale_id INTEGER NOT NULL REFERENCES sales, receipt_id INTEGER NOT NULL REFERENCES receipts,
  qty INTEGER NOT NULL CHECK(qty>0), PRIMARY KEY(sale_id,receipt_id)
) STRICT;
CREATE INDEX receipts_fifo ON receipts(product_id,received_on,id);
CREATE INDEX sales_period ON sales(sold_on,listing_id);
CREATE INDEX allocations_batch ON allocations(receipt_id);
CREATE INDEX listings_product ON listings(product_id);
