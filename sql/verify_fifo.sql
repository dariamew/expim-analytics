-- Независимая сверка с порядковыми номерами единиц товара.
-- Например, партия из трёх единиц после первой занимает места 2..4.
-- Каждое списание должно закончиться на том же месте в обеих очередях.
WITH lots AS (
  SELECT id, product_id, received_on, qty,
    SUM(qty) OVER (PARTITION BY product_id ORDER BY received_on, id) - qty AS before_lot
  FROM receipts
), orders AS (
  SELECT s.id, l.product_id, s.sold_on, s.qty,
    SUM(s.qty) OVER (PARTITION BY l.product_id ORDER BY s.sold_on, s.id) - s.qty AS before_sale
  FROM sales s JOIN listings l ON l.id=s.listing_id
), checks AS (
  SELECT o.id, o.qty AS sold, o.product_id, o.sold_on,
    r.product_id AS source_product, r.received_on, r.qty AS received,
    SUM(a.qty) OVER (PARTITION BY o.id) AS allocated,
    SUM(a.qty) OVER (PARTITION BY r.id) AS used,
    o.before_sale + SUM(a.qty) OVER (PARTITION BY o.id ORDER BY r.received_on, r.id) AS sale_end,
    r.before_lot + SUM(a.qty) OVER (PARTITION BY r.id ORDER BY o.sold_on, o.id) AS lot_end
  FROM orders o
  LEFT JOIN allocations a ON a.sale_id=o.id
  LEFT JOIN lots r ON r.id=a.receipt_id
)
SELECT id FROM checks
WHERE allocated IS NULL OR allocated<>sold OR used>received
   OR source_product IS NULL OR source_product<>product_id
   OR received_on>sold_on OR sale_end<>lot_end
ORDER BY sold_on,id LIMIT 1;
