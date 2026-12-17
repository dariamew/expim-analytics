-- Добавляется и к существующим файлам БД без повторной загрузки исходных данных.
CREATE TABLE IF NOT EXISTS operation_requests (
  request_key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  sale_id INTEGER UNIQUE REFERENCES sales,
  receipt_id INTEGER UNIQUE REFERENCES receipts,
  CHECK ((sale_id IS NULL) <> (receipt_id IS NULL))
) STRICT;
