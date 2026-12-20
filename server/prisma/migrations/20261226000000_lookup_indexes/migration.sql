-- DineMitra: guests poll their order by code every 5 s and the stamp card looks up visits by phone.
-- Without these, each lookup scanned the whole Order / Invoice table (load test: 287 -> see report).
CREATE INDEX "Order_pickupCode_idx" ON "Order"("pickupCode");
CREATE INDEX "Order_customerPhone_idx" ON "Order"("customerPhone");
CREATE INDEX "Invoice_customerPhone_idx" ON "Invoice"("customerPhone");
-- OrderItem had no index at all: loading an order's items scanned every item ever ordered.
CREATE INDEX "OrderItem_orderId_idx" ON "OrderItem"("orderId");
CREATE INDEX "OrderItem_productId_idx" ON "OrderItem"("productId");
