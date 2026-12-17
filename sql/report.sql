-- Сначала сворачиваем партии и расходы отдельно до одной строки на продажу.
WITH period_sales AS (
  SELECT * FROM sales WHERE sold_on BETWEEN $from AND $to
), costs AS (
  SELECT a.sale_id, SUM(a.qty * r.unit_cost_kopecks) AS cost
  FROM period_sales s JOIN allocations a ON a.sale_id=s.id
  JOIN receipts r ON r.id=a.receipt_id GROUP BY a.sale_id
), fees AS (
  SELECT e.sale_id,
    SUM(CASE WHEN kind='commission' THEN amount_kopecks ELSE 0 END) AS commission,
    SUM(CASE WHEN kind='logistics' THEN amount_kopecks ELSE 0 END) AS logistics,
    SUM(CASE WHEN kind='ads' THEN amount_kopecks ELSE 0 END) AS ads
  FROM period_sales s JOIN expenses e ON e.sale_id=s.id GROUP BY e.sale_id
), lines AS (
  SELECT s.id,s.sold_on AS date,s.qty,s.unit_price_kopecks AS price,
    l.product_id AS productId,p.name AS product,p.sku,m.code AS market,
    s.qty*s.unit_price_kopecks AS revenue,c.cost,
    COALESCE(f.commission,0) AS commission,COALESCE(f.logistics,0) AS logistics,
    COALESCE(f.ads,0) AS ads
  FROM period_sales s JOIN listings l ON l.id=s.listing_id
  JOIN products p ON p.id=l.product_id JOIN marketplaces m ON m.id=l.marketplace_id
  LEFT JOIN costs c ON c.sale_id=s.id LEFT JOIN fees f ON f.sale_id=s.id
)
SELECT *, commission+logistics+ads AS expenses,
       revenue-cost-commission-logistics-ads AS profit
FROM lines ORDER BY date DESC,id DESC;
