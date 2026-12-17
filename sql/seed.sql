INSERT INTO products VALUES (1,'A','Товар А'), (2,'B','Товар Б');
INSERT INTO marketplaces VALUES (1,'Ozon'),(2,'WB');
INSERT INTO listings VALUES (1,1,1,'OZ-A'),(2,1,2,'WB-A'),(3,2,1,'OZ-B'),(4,2,2,'WB-B');
INSERT INTO receipts VALUES
 (1,1,'2026-12-01',1,80000),
 (2,1,'2026-12-03',3,100000),
 (3,2,'2026-12-04',5,60000);
INSERT INTO sales VALUES
 (1,1,'2026-12-05',2,150000),
 (2,2,'2026-12-06',1,150000),
 (3,3,'2026-12-07',2,120000);
INSERT INTO expenses VALUES
 (1,'commission',30000),(1,'logistics',10000),(1,'ads',15000),
 (2,'commission',15000),(2,'logistics',5000),(2,'ads',10000),
 (3,'commission',24000),(3,'logistics',12000),(3,'ads',8000);
